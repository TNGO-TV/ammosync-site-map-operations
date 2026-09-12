import type {
  WorkflowCommand,
  WorkflowCommandType,
  WorkflowOutcome,
} from "./workflow-commands.ts";

export type OrderWorkflowState =
  | "PAYMENT_AUTHORIZATION_PENDING"
  | "AUTHORIZED"
  | "WAREHOUSE_HOLD_PENDING"
  | "WAREHOUSE_HELD"
  | "PAYMENT_CAPTURE_PENDING"
  | "PAYMENT_CAPTURED"
  | "CUSTODY_CONFIRM_PENDING"
  | "ALLOCATED"
  | "PICKUP_RESERVED"
  | "VOID_REQUIRED"
  | "VOID_PENDING"
  | "HOLD_RELEASE_REQUIRED"
  | "HOLD_RELEASE_PENDING"
  | "REFUND_REQUIRED"
  | "REFUND_PENDING"
  | "DECLINED"
  | "CANCELLED"
  | "MANUAL_REVIEW";

export type ExchangeSettlementState =
  | "AUTHORIZATION_PENDING"
  | "AUTHORIZED"
  | "CAPTURE_PENDING"
  | "CAPTURED"
  | "SETTLED"
  | "VOID_PENDING"
  | "REFUND_PENDING"
  | "FAILED_RELEASED"
  | "MANUAL_REVIEW"
  | "LEGACY_PRE_V18";

export type PlannedWorkflowStep = {
  commandType: WorkflowCommandType;
  expectedState: string;
  successState: string;
  rejectionState: string;
  compensatesCommandType: WorkflowCommandType | null;
};

export class WorkflowOrchestrationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "WorkflowOrchestrationError";
    this.code = code;
  }
}

type DispatchPreconditionRow = {
  orderStatus: string | null;
  authorizationReference: string | null;
  authorizationExpiresAt: number | null;
  predecessorType: string | null;
  predecessorStatus: string | null;
  predecessorReference: string | null;
};

export type DispatchPreconditionRejection = {
  outcome: Extract<WorkflowOutcome, { kind: "REJECTED" }>;
  detail: {
    dispatchSkipped: true;
    precondition: "ORDER_AUTHORIZATION_LIVE";
  };
};

/**
 * Fail closed before an external adapter is called when a command's durable
 * business precondition is no longer true. The terminal projector still owns
 * compensation and aggregate state changes.
 */
export async function evaluateWorkflowDispatchPrecondition(
  db: D1Database,
  command: WorkflowCommand,
  now: number,
): Promise<DispatchPreconditionRejection | null> {
  if (command.workflowType !== "ORDER" || command.commandType !== "WAREHOUSE_HOLD_CREATE") {
    return null;
  }
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new WorkflowOrchestrationError("INVALID_PREFLIGHT_TIME", "Workflow preflight time is invalid.");
  }
  const row = await db.prepare(`
    SELECT orders.status AS orderStatus,
      orders.payment_authorization_ref AS authorizationReference,
      orders.payment_authorization_expires_at AS authorizationExpiresAt,
      predecessor.command_type AS predecessorType,
      predecessor.status AS predecessorStatus,
      predecessor.provider_reference AS predecessorReference
    FROM workflow_commands command
    LEFT JOIN commerce_orders orders ON orders.id = command.aggregate_id
    LEFT JOIN workflow_commands predecessor ON predecessor.id = command.predecessor_command_id
    WHERE command.id = ?
    LIMIT 1
  `).bind(command.id).first<DispatchPreconditionRow>();
  const aligned = row
    && row.orderStatus === command.expectedState
    && row.predecessorType === "PAYMENT_AUTHORIZE"
    && row.predecessorStatus === "SUCCEEDED"
    && row.authorizationReference !== null
    && row.predecessorReference === row.authorizationReference;
  if (aligned && Number(row.authorizationExpiresAt) > now) {
    return null;
  }
  const expired = Boolean(aligned && Number(row?.authorizationExpiresAt) <= now);
  const errorCode = expired ? "ORDER_AUTHORIZATION_EXPIRED" : "ORDER_HOLD_PRECONDITION_INVALID";
  return {
    outcome: {
      kind: "REJECTED",
      providerReference: `system-preflight:${command.id}`,
      result: {
        authorizationExpiresAt: row?.authorizationExpiresAt ?? null,
        checkedAt: now,
        providerDispatched: false,
        status: expired ? "AUTHORIZATION_EXPIRED" : "PRECONDITION_INVALID",
      },
      errorCode,
      reasonCode: errorCode,
    },
    detail: {
      dispatchSkipped: true,
      precondition: "ORDER_AUTHORIZATION_LIVE",
    },
  };
}

const ORDER_SUCCESSORS: Readonly<Partial<Record<OrderWorkflowState, readonly OrderWorkflowState[]>>> = {
  PAYMENT_AUTHORIZATION_PENDING: ["AUTHORIZED", "DECLINED", "MANUAL_REVIEW"],
  AUTHORIZED: ["WAREHOUSE_HOLD_PENDING", "VOID_REQUIRED", "CANCELLED", "MANUAL_REVIEW"],
  WAREHOUSE_HOLD_PENDING: ["WAREHOUSE_HELD", "VOID_REQUIRED", "MANUAL_REVIEW"],
  WAREHOUSE_HELD: ["PAYMENT_CAPTURE_PENDING", "HOLD_RELEASE_REQUIRED", "MANUAL_REVIEW"],
  PAYMENT_CAPTURE_PENDING: ["PAYMENT_CAPTURED", "HOLD_RELEASE_REQUIRED", "MANUAL_REVIEW"],
  PAYMENT_CAPTURED: ["CUSTODY_CONFIRM_PENDING", "REFUND_REQUIRED", "MANUAL_REVIEW"],
  CUSTODY_CONFIRM_PENDING: ["ALLOCATED", "PICKUP_RESERVED", "REFUND_REQUIRED", "MANUAL_REVIEW"],
  VOID_REQUIRED: ["VOID_PENDING", "MANUAL_REVIEW"],
  VOID_PENDING: ["CANCELLED", "MANUAL_REVIEW"],
  HOLD_RELEASE_REQUIRED: ["HOLD_RELEASE_PENDING", "MANUAL_REVIEW"],
  HOLD_RELEASE_PENDING: ["VOID_REQUIRED", "REFUND_REQUIRED", "CANCELLED", "MANUAL_REVIEW"],
  REFUND_REQUIRED: ["REFUND_PENDING", "MANUAL_REVIEW"],
  REFUND_PENDING: ["HOLD_RELEASE_REQUIRED", "CANCELLED", "MANUAL_REVIEW"],
};

const EXCHANGE_SUCCESSORS: Readonly<Partial<Record<ExchangeSettlementState, readonly ExchangeSettlementState[]>>> = {
  AUTHORIZATION_PENDING: ["AUTHORIZED", "FAILED_RELEASED", "MANUAL_REVIEW"],
  AUTHORIZED: ["CAPTURE_PENDING", "VOID_PENDING", "MANUAL_REVIEW"],
  CAPTURE_PENDING: ["CAPTURED", "VOID_PENDING", "MANUAL_REVIEW"],
  CAPTURED: ["SETTLED", "REFUND_PENDING", "MANUAL_REVIEW"],
  VOID_PENDING: ["FAILED_RELEASED", "MANUAL_REVIEW"],
  REFUND_PENDING: ["FAILED_RELEASED", "MANUAL_REVIEW"],
};

export function assertOrderTransition(fromState: OrderWorkflowState, toState: OrderWorkflowState): void {
  if (!ORDER_SUCCESSORS[fromState]?.includes(toState)) {
    throw new WorkflowOrchestrationError("INVALID_ORDER_TRANSITION", `Order cannot transition from ${fromState} to ${toState}.`);
  }
}

export function assertExchangeTransition(fromState: ExchangeSettlementState, toState: ExchangeSettlementState): void {
  if (fromState === "LEGACY_PRE_V18" || !EXCHANGE_SUCCESSORS[fromState]?.includes(toState)) {
    throw new WorkflowOrchestrationError("INVALID_EXCHANGE_TRANSITION", `Exchange settlement cannot transition from ${fromState} to ${toState}.`);
  }
}

export function nextOrderSuccessStep(state: OrderWorkflowState): PlannedWorkflowStep | null {
  if (state === "AUTHORIZED") {
    return { commandType: "WAREHOUSE_HOLD_CREATE", expectedState: "WAREHOUSE_HOLD_PENDING", successState: "WAREHOUSE_HELD", rejectionState: "VOID_REQUIRED", compensatesCommandType: null };
  }
  if (state === "WAREHOUSE_HELD") {
    return { commandType: "PAYMENT_CAPTURE", expectedState: "PAYMENT_CAPTURE_PENDING", successState: "PAYMENT_CAPTURED", rejectionState: "HOLD_RELEASE_REQUIRED", compensatesCommandType: null };
  }
  if (state === "PAYMENT_CAPTURED") {
    return { commandType: "WAREHOUSE_CUSTODY_CONFIRM", expectedState: "CUSTODY_CONFIRM_PENDING", successState: "ALLOCATED", rejectionState: "REFUND_REQUIRED", compensatesCommandType: null };
  }
  return null;
}

export function nextOrderCompensationStep(state: OrderWorkflowState): PlannedWorkflowStep | null {
  if (state === "VOID_REQUIRED") {
    return { commandType: "PAYMENT_VOID", expectedState: "VOID_PENDING", successState: "CANCELLED", rejectionState: "MANUAL_REVIEW", compensatesCommandType: "PAYMENT_AUTHORIZE" };
  }
  if (state === "HOLD_RELEASE_REQUIRED") {
    return { commandType: "WAREHOUSE_HOLD_RELEASE", expectedState: "HOLD_RELEASE_PENDING", successState: "VOID_REQUIRED", rejectionState: "MANUAL_REVIEW", compensatesCommandType: "WAREHOUSE_HOLD_CREATE" };
  }
  if (state === "REFUND_REQUIRED") {
    return { commandType: "PAYMENT_REFUND", expectedState: "REFUND_PENDING", successState: "HOLD_RELEASE_REQUIRED", rejectionState: "MANUAL_REVIEW", compensatesCommandType: "PAYMENT_CAPTURE" };
  }
  return null;
}

export function nextExchangeStep(state: ExchangeSettlementState): PlannedWorkflowStep | null {
  if (state === "AUTHORIZED") {
    return { commandType: "PAYMENT_CAPTURE", expectedState: "CAPTURE_PENDING", successState: "CAPTURED", rejectionState: "VOID_PENDING", compensatesCommandType: null };
  }
  if (state === "VOID_PENDING") {
    return { commandType: "PAYMENT_VOID", expectedState: "VOID_PENDING", successState: "FAILED_RELEASED", rejectionState: "MANUAL_REVIEW", compensatesCommandType: "PAYMENT_AUTHORIZE" };
  }
  if (state === "REFUND_PENDING") {
    return { commandType: "PAYMENT_REFUND", expectedState: "REFUND_PENDING", successState: "FAILED_RELEASED", rejectionState: "MANUAL_REVIEW", compensatesCommandType: "PAYMENT_CAPTURE" };
  }
  return null;
}
