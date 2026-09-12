import {
  prepareWorkflowCommand,
  sha256Hex,
  workflowEnqueueStatementsGuarded,
  workflowOutcomeStatements,
  WorkflowCommandError,
  type DispatchFence,
  type JsonObject,
  type PreparedWorkflowOutcome,
  type WorkflowOutcome,
  type WorkflowOutcomeSource,
} from "./workflow-commands.ts";

type FinalizationResult = {
  applied: boolean;
  commandStatus: PreparedWorkflowOutcome["status"];
  aggregateStatus: string;
};

type OrderPhaseContext = {
  commandStatus: string;
  projectionStatus: string | null;
  projectionEvidenceSha256: string | null;
  orderId: string;
  orderStatus: string;
  memberId: string;
  merchantId: string;
  productId: string;
  quantity: number;
  amountCents: number;
  fulfillment: "STORAGE" | "PICKUP";
  runtimeMode: "PILOT" | "PRODUCTION";
  businessDate: string;
  paymentAuthorizationRef: string;
  paymentAuthorizationExpiresAt: number;
  warehouseHoldRef: string | null;
  paymentCaptureRef: string | null;
  allocationId: string;
  allocationState: string;
  warehouseCode: string;
  escrowAccountId: string;
  escrowBoxes: number;
  escrowCostCents: number;
  predecessorCommandType: string | null;
  predecessorStatus: string | null;
  predecessorProviderReference: string | null;
  compensatedCommandType: string | null;
  compensatedStatus: string | null;
  compensatedProviderReference: string | null;
};

type ExactLot = {
  lotId: string;
  quantity: number;
  verificationEvidenceSha256: string;
};

type EscrowBalance = {
  lotId: string;
  quantity: number;
  costBasisCents: number;
  verificationStatus: string;
  verificationEvidenceSha256: string | null;
};

type OriginalTransfer = {
  id: string;
  lotId: string;
  fromAccountId: string;
  toAccountId: string;
  quantity: number;
  releasedCostCents: number;
  receivedCostCents: number;
  reversalId: string | null;
};

const SUPPORTED_PHASES = new Set([
  "WAREHOUSE_HOLD_CREATE",
  "PAYMENT_CAPTURE",
  "WAREHOUSE_CUSTODY_CONFIRM",
  "PAYMENT_VOID",
  "PAYMENT_REFUND",
  "WAREHOUSE_HOLD_RELEASE",
]);

function projectionGuardSql() {
  return "EXISTS (SELECT 1 FROM workflow_domain_projections projection WHERE projection.projection_token = ?)";
}

function commandStatusMatchesOutcomeSource(status: string, source: WorkflowOutcomeSource): boolean {
  return status === "IN_FLIGHT"
    || (source.sourceType === "WEBHOOK"
      && (status === "WAITING_PROVIDER" || status === "RECONCILIATION_REQUIRED"));
}

function projectionMarkerStatement(
  db: D1Database,
  fence: DispatchFence,
  prepared: PreparedWorkflowOutcome,
  projectionToken: string,
) {
  return db.prepare(`
    INSERT OR IGNORE INTO workflow_domain_projections (
      command_id, workflow_type, aggregate_id, command_status,
      evidence_sha256, projection_token, projected_at
    )
    SELECT id, workflow_type, aggregate_id, status,
      last_attempt_evidence_sha256, ?, ?
    FROM workflow_commands
    WHERE id = ? AND status = ? AND updated_at = ?
      AND last_attempt_evidence_sha256 = ?
  `).bind(
    projectionToken,
    prepared.transitionAt,
    fence.command.id,
    prepared.status,
    prepared.transitionAt,
    prepared.evidenceSha256,
  );
}

function projectionAssertion(
  db: D1Database,
  projectionToken: string,
  predicateSql: string,
  bindings: unknown[] = [],
) {
  return db.prepare(`
    INSERT INTO workflow_domain_projections
    SELECT projection.* FROM workflow_domain_projections projection
    WHERE projection.projection_token = ? AND NOT (${predicateSql})
  `).bind(projectionToken, ...bindings);
}

function projectionAlreadyMatches(context: OrderPhaseContext, prepared: PreparedWorkflowOutcome) {
  return context.projectionStatus === prepared.status
    && context.projectionEvidenceSha256 === prepared.evidenceSha256;
}

function providerName(value: string | undefined) {
  const normalized = value?.trim() ?? "";
  if (normalized.length < 2 || normalized.length > 120 || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new WorkflowCommandError("INVALID_PROVIDER_NAME", "A safe provider name is required for a terminal workflow outcome.");
  }
  return normalized;
}

async function loadContext(db: D1Database, commandId: string) {
  return await db.prepare(`
    SELECT command.status AS commandStatus,
      projection.command_status AS projectionStatus,
      projection.evidence_sha256 AS projectionEvidenceSha256,
      orders.id AS orderId, orders.status AS orderStatus,
      orders.member_id AS memberId, orders.merchant_id AS merchantId,
      orders.product_id AS productId, orders.quantity,
      orders.amount_cents AS amountCents, orders.fulfillment,
      orders.runtime_mode AS runtimeMode, orders.business_date AS businessDate,
      orders.payment_authorization_ref AS paymentAuthorizationRef,
      orders.payment_authorization_expires_at AS paymentAuthorizationExpiresAt,
      orders.warehouse_hold_ref AS warehouseHoldRef,
      orders.payment_capture_ref AS paymentCaptureRef,
      allocation.id AS allocationId, allocation.state AS allocationState,
      allocation.warehouse_code AS warehouseCode,
      escrow.id AS escrowAccountId,
      COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance
        WHERE balance.account_id = escrow.id), 0) AS escrowBoxes,
      COALESCE((SELECT SUM(balance.cost_basis_cents)
        FROM custody_lot_balances balance
        WHERE balance.account_id = escrow.id), 0) AS escrowCostCents,
      predecessor.command_type AS predecessorCommandType,
      predecessor.status AS predecessorStatus,
      predecessor.provider_reference AS predecessorProviderReference,
      compensated.command_type AS compensatedCommandType,
      compensated.status AS compensatedStatus,
      compensated.provider_reference AS compensatedProviderReference
    FROM workflow_commands command
    JOIN commerce_orders orders ON orders.id = command.aggregate_id
    JOIN order_allocations allocation ON allocation.order_id = orders.id
    JOIN custody_accounts escrow ON escrow.account_type = 'ORDER_ESCROW'
      AND escrow.entity_type = 'order' AND escrow.entity_id = orders.id
      AND escrow.warehouse_code = allocation.warehouse_code
    LEFT JOIN workflow_commands predecessor ON predecessor.id = command.predecessor_command_id
    LEFT JOIN workflow_commands compensated ON compensated.id = command.compensates_command_id
    LEFT JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE command.id = ?
  `).bind(commandId).first<OrderPhaseContext>();
}

async function loadEscrowBalances(db: D1Database, accountId: string) {
  const response = await db.prepare(`
    SELECT balance.lot_id AS lotId, balance.sealed_boxes AS quantity,
      balance.cost_basis_cents AS costBasisCents,
      COALESCE((
        SELECT event.verification_status
        FROM sealed_inventory_lot_events event
        WHERE event.lot_id = lot.id
        ORDER BY event.sequence DESC LIMIT 1
      ), lot.verification_status) AS verificationStatus,
      COALESCE((
        SELECT event.evidence_sha256
        FROM sealed_inventory_lot_events event
        WHERE event.lot_id = lot.id
        ORDER BY event.sequence DESC LIMIT 1
      ), lot.evidence_sha256) AS verificationEvidenceSha256
    FROM custody_lot_balances balance
    JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
    WHERE balance.account_id = ? AND balance.sealed_boxes > 0
    ORDER BY balance.lot_id
  `).bind(accountId).all<EscrowBalance>();
  return response.results ?? [];
}

function exactVerifiedLots(balances: EscrowBalance[], expectedQuantity: number): ExactLot[] {
  if (
    balances.length === 0
    || balances.reduce((sum, row) => sum + Number(row.quantity), 0) !== expectedQuantity
    || balances.some((row) => row.verificationStatus !== "VERIFIED"
      || !/^[a-f0-9]{64}$/.test(row.verificationEvidenceSha256 ?? "")
      || !Number.isInteger(Number(row.quantity))
      || Number(row.quantity) <= 0)
  ) {
    throw new WorkflowCommandError(
      "EXACT_VERIFIED_LOT_MISMATCH",
      "The order workflow is blocked because exact-lot escrow is incomplete or no longer verified.",
    );
  }
  return balances.map((row) => ({
    lotId: row.lotId,
    quantity: Number(row.quantity),
    verificationEvidenceSha256: String(row.verificationEvidenceSha256),
  }));
}

function assertOutcomeLots(result: JsonObject, expected: ExactLot[]) {
  const supplied = result.exactLots;
  if (!Array.isArray(supplied)) {
    throw new WorkflowCommandError("EXACT_LOT_CONFIRMATION_REQUIRED", "Warehouse success must confirm the exact verified lots.");
  }
  const normalized = supplied.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new WorkflowCommandError("EXACT_LOT_CONFIRMATION_INVALID", "Warehouse lot confirmation is malformed.");
    }
    const value = entry as Record<string, unknown>;
    if (typeof value.lotId !== "string"
      || !Number.isInteger(value.quantity)
      || typeof value.verificationEvidenceSha256 !== "string") {
      throw new WorkflowCommandError("EXACT_LOT_CONFIRMATION_INVALID", "Warehouse lot confirmation is malformed.");
    }
    return {
      lotId: value.lotId,
      quantity: Number(value.quantity),
      verificationEvidenceSha256: value.verificationEvidenceSha256,
    };
  }).sort((left, right) => left.lotId.localeCompare(right.lotId));
  if (JSON.stringify(normalized) !== JSON.stringify(expected)) {
    throw new WorkflowCommandError("EXACT_LOT_CONFIRMATION_MISMATCH", "Warehouse confirmation does not match current verified escrow.");
  }
}

function assertFence(
  fence: DispatchFence,
  context: OrderPhaseContext,
  transitionAt: number,
  outcomeStatus: PreparedWorkflowOutcome["status"],
) {
  const command = fence.command;
  if (!SUPPORTED_PHASES.has(command.commandType)
    || command.workflowType !== "ORDER"
    || command.runtimeMode === "DEMO"
    || context.orderId !== command.aggregateId
    || context.memberId !== command.actorMemberId
    || context.runtimeMode !== command.runtimeMode
    || context.businessDate !== command.businessDate
    || context.orderStatus !== command.expectedState
    || context.allocationState !== "ESCROWED"
    || Number(context.escrowBoxes) !== Number(context.quantity)) {
    throw new WorkflowCommandError("ORDER_PHASE_CONTEXT_MISMATCH", "The order, command lineage, and exact-lot escrow are not aligned.");
  }
  const moneyCommand = command.commandType === "PAYMENT_CAPTURE" || command.commandType === "PAYMENT_REFUND";
  if (moneyCommand
    ? Number(command.amountCents) !== Number(context.amountCents) || command.currency !== "USD"
    : command.amountCents !== null || command.currency !== null) {
    throw new WorkflowCommandError("ORDER_PHASE_MONEY_MISMATCH", "The order workflow command has invalid money semantics.");
  }
  const predecessorExpected: Record<string, string> = {
    WAREHOUSE_HOLD_CREATE: "PAYMENT_AUTHORIZE",
    PAYMENT_CAPTURE: "WAREHOUSE_HOLD_CREATE",
    WAREHOUSE_CUSTODY_CONFIRM: "PAYMENT_CAPTURE",
    PAYMENT_REFUND: "WAREHOUSE_CUSTODY_CONFIRM",
  };
  const expectedPredecessor = predecessorExpected[command.commandType];
  if (expectedPredecessor
    && (context.predecessorCommandType !== expectedPredecessor
      || !["SUCCEEDED", "REJECTED"].includes(context.predecessorStatus ?? ""))) {
    throw new WorkflowCommandError("ORDER_PHASE_LINEAGE_MISMATCH", "The order workflow predecessor is invalid.");
  }
  if (command.commandType === "WAREHOUSE_HOLD_CREATE"
    && (context.predecessorStatus !== "SUCCEEDED"
      || context.predecessorProviderReference !== context.paymentAuthorizationRef
      || (outcomeStatus === "SUCCEEDED" && context.paymentAuthorizationExpiresAt <= transitionAt))) {
    throw new WorkflowCommandError("ORDER_AUTHORIZATION_EXPIRED", "The warehouse hold is not backed by a live authorization.");
  }
  if (command.commandType === "PAYMENT_CAPTURE"
    && (context.predecessorStatus !== "SUCCEEDED"
      || context.predecessorProviderReference !== context.warehouseHoldRef)) {
    throw new WorkflowCommandError("ORDER_HOLD_LINEAGE_MISMATCH", "Capture is not backed by the succeeded warehouse hold.");
  }
  if (command.commandType === "WAREHOUSE_CUSTODY_CONFIRM"
    && (context.predecessorStatus !== "SUCCEEDED"
      || context.predecessorProviderReference !== context.paymentCaptureRef)) {
    throw new WorkflowCommandError("ORDER_CAPTURE_LINEAGE_MISMATCH", "Custody confirmation is not backed by captured payment.");
  }
  const compensationExpected: Record<string, string> = {
    PAYMENT_VOID: "PAYMENT_AUTHORIZE",
    PAYMENT_REFUND: "PAYMENT_CAPTURE",
    WAREHOUSE_HOLD_RELEASE: "WAREHOUSE_HOLD_CREATE",
  };
  const expectedCompensation = compensationExpected[command.commandType];
  if (expectedCompensation
    && (context.compensatedCommandType !== expectedCompensation
      || context.compensatedStatus !== "SUCCEEDED")) {
    throw new WorkflowCommandError("ORDER_COMPENSATION_LINEAGE_MISMATCH", "The compensation command is not bound to a succeeded effect.");
  }
  if (command.commandType === "PAYMENT_VOID"
    && context.compensatedProviderReference !== context.paymentAuthorizationRef) {
    throw new WorkflowCommandError("ORDER_VOID_REFERENCE_MISMATCH", "The void does not compensate the recorded authorization.");
  }
  if (command.commandType === "PAYMENT_REFUND"
    && context.compensatedProviderReference !== context.paymentCaptureRef) {
    throw new WorkflowCommandError("ORDER_REFUND_REFERENCE_MISMATCH", "The refund does not compensate the recorded capture.");
  }
  if (command.commandType === "WAREHOUSE_HOLD_RELEASE"
    && context.compensatedProviderReference !== context.warehouseHoldRef) {
    throw new WorkflowCommandError("ORDER_RELEASE_REFERENCE_MISMATCH", "The release does not compensate the recorded hold.");
  }
}

async function nextCommand(input: {
  context: OrderPhaseContext;
  fence: DispatchFence;
  now: number;
  commandType: "PAYMENT_CAPTURE" | "WAREHOUSE_CUSTODY_CONFIRM" | "PAYMENT_VOID" | "PAYMENT_REFUND" | "WAREHOUSE_HOLD_RELEASE";
  dedupeSuffix: string;
  fromState: string;
  expectedState: string;
  successState: string;
  rejectionState: string;
  payload: JsonObject;
  amountCents?: number;
  currency?: "USD";
  compensatesCommandId?: string;
  reasonCode: string;
}) {
  return await prepareWorkflowCommand({
    workflowType: "ORDER",
    aggregateId: input.context.orderId,
    actorMemberId: input.context.memberId,
    requestId: crypto.randomUUID(),
    runtimeMode: input.context.runtimeMode,
    businessDate: input.context.businessDate,
    dedupeKey: `order:${input.context.orderId}:${input.dedupeSuffix}:v1`,
    predecessorCommandId: input.fence.command.id,
    compensatesCommandId: input.compensatesCommandId,
    commandType: input.commandType,
    payload: input.payload,
    fromState: input.fromState,
    expectedState: input.expectedState,
    successState: input.successState,
    rejectionState: input.rejectionState,
    amountCents: input.amountCents,
    currency: input.currency,
    requestSource: "SYSTEM",
    requestReasonCode: input.reasonCode,
    requestDetail: {
      predecessorCommandId: input.fence.command.id,
      exactLotEscrowRetained: true,
    },
    now: input.now,
  });
}

function enqueueNextStatements(input: {
  db: D1Database;
  next: Awaited<ReturnType<typeof nextCommand>>;
  context: OrderPhaseContext;
  projectionToken: string;
  fromStatus: string;
  pendingStatus: string;
}) {
  const [insert, event] = workflowEnqueueStatementsGuarded(
    input.db,
    input.next,
    input.projectionToken,
  );
  if (!insert || !event) {
    throw new WorkflowCommandError("NEXT_COMMAND_NOT_PREPARED", "The next order command was not prepared completely.");
  }
  return [
    insert,
    event,
    input.db.prepare(`
      UPDATE commerce_orders SET status = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = ? AND ${projectionGuardSql()}
        AND EXISTS (
          SELECT 1 FROM workflow_commands command
          JOIN workflow_state_events state_event ON state_event.command_id = command.id
          WHERE command.id = ? AND command.status = 'PENDING'
            AND state_event.id = ? AND state_event.event_type = 'COMMAND_REQUESTED'
        )
    `).bind(
      input.pendingStatus,
      input.context.orderId,
      input.fromStatus,
      input.projectionToken,
      input.next.command.id,
      input.next.stateEventId,
    ),
  ];
}

function outboxStatement(
  db: D1Database,
  projectionToken: string,
  context: OrderPhaseContext,
  eventType: string,
  dedupeSuffix: string,
  payload: JsonObject,
) {
  return db.prepare(`
    INSERT OR IGNORE INTO integration_outbox (
      id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
    ) SELECT ?, ?, 'order', id, ?, ?
    FROM commerce_orders WHERE id = ? AND ${projectionGuardSql()}
  `).bind(
    crypto.randomUUID(),
    `order:${context.orderId}:${dedupeSuffix}:v18`,
    eventType,
    JSON.stringify(payload),
    context.orderId,
    projectionToken,
  );
}

function allocateByQuantity(total: number, quantities: number[]) {
  const quantityTotal = quantities.reduce((sum, value) => sum + value, 0);
  let remaining = total;
  return quantities.map((quantity, index) => {
    if (index === quantities.length - 1) return remaining;
    const value = Math.floor(total * quantity / quantityTotal);
    remaining -= value;
    return value;
  });
}

async function allocationTransferStatements(input: {
  db: D1Database;
  context: OrderPhaseContext;
  fence: DispatchFence;
  balances: EscrowBalance[];
  destinationAccountId: string;
  projectionToken: string;
  occurredAt: number;
}) {
  const receivedCosts = allocateByQuantity(
    Number(input.context.amountCents),
    input.balances.map((row) => Number(row.quantity)),
  );
  return await Promise.all(input.balances.map(async (row, index) => {
    const correlationType = input.context.fulfillment === "STORAGE" ? "ORDER_STORAGE" : "ORDER_PICKUP";
    const evidenceSha256 = await sha256Hex(JSON.stringify({
      correlationId: input.context.orderId,
      correlationType,
      fromAccountId: input.context.escrowAccountId,
      lotId: row.lotId,
      quantity: Number(row.quantity),
      receivedCostCents: receivedCosts[index],
      releasedCostCents: Number(row.costBasisCents),
      requestId: input.fence.command.requestId,
      toAccountId: input.destinationAccountId,
    }));
    return input.db.prepare(`
      INSERT INTO custody_lot_transfers (
        id, dedupe_key, lot_id, from_account_id, to_account_id,
        quantity, released_cost_cents, received_cost_cents,
        correlation_type, correlation_id, request_id, actor_member_id,
        evidence_sha256, occurred_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE ${projectionGuardSql()}
    `).bind(
      crypto.randomUUID(),
      `order:${input.context.orderId}:allocate:${row.lotId}:${index}`,
      row.lotId,
      input.context.escrowAccountId,
      input.destinationAccountId,
      Number(row.quantity),
      Number(row.costBasisCents),
      receivedCosts[index],
      correlationType,
      input.context.orderId,
      input.fence.command.requestId,
      input.context.memberId,
      evidenceSha256,
      input.occurredAt,
      input.projectionToken,
    );
  }));
}

async function loadOriginalEscrowTransfers(db: D1Database, orderId: string, quantity: number) {
  const response = await db.prepare(`
    SELECT original.id, original.lot_id AS lotId,
      original.from_account_id AS fromAccountId,
      original.to_account_id AS toAccountId, original.quantity,
      original.released_cost_cents AS releasedCostCents,
      original.received_cost_cents AS receivedCostCents,
      reversal.id AS reversalId
    FROM custody_lot_transfers original
    LEFT JOIN custody_lot_transfers reversal ON reversal.reversal_of_id = original.id
    WHERE original.correlation_type = 'ORDER_ESCROW'
      AND original.correlation_id = ? AND original.reversal_of_id IS NULL
    ORDER BY original.occurred_at, original.id
  `).bind(orderId).all<OriginalTransfer>();
  const originals = response.results ?? [];
  if (originals.length === 0
    || originals.some((row) => row.reversalId !== null)
    || originals.reduce((sum, row) => sum + Number(row.quantity), 0) !== quantity) {
    throw new WorkflowCommandError("ORDER_ESCROW_REVERSAL_MISMATCH", "Order escrow cannot be reversed exactly once.");
  }
  return originals;
}

async function reversalStatements(input: {
  db: D1Database;
  context: OrderPhaseContext;
  fence: DispatchFence;
  originals: OriginalTransfer[];
  projectionToken: string;
  occurredAt: number;
}) {
  return await Promise.all(input.originals.map(async (original) => {
    const evidenceSha256 = await sha256Hex(JSON.stringify({
      correlationId: input.context.orderId,
      correlationType: "REVERSAL",
      fromAccountId: original.toAccountId,
      lotId: original.lotId,
      originalTransferId: original.id,
      quantity: Number(original.quantity),
      receivedCostCents: Number(original.releasedCostCents),
      releasedCostCents: Number(original.receivedCostCents),
      requestId: input.fence.command.requestId,
      toAccountId: original.fromAccountId,
    }));
    return input.db.prepare(`
      INSERT INTO custody_lot_transfers (
        id, dedupe_key, lot_id, from_account_id, to_account_id,
        quantity, released_cost_cents, received_cost_cents,
        correlation_type, correlation_id, reversal_of_id, request_id,
        actor_member_id, evidence_sha256, occurred_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'REVERSAL', ?, ?, ?, ?, ?, ?
      WHERE ${projectionGuardSql()}
    `).bind(
      crypto.randomUUID(),
      `order:${input.context.orderId}:reverse:${original.id}`,
      original.lotId,
      original.toAccountId,
      original.fromAccountId,
      Number(original.quantity),
      Number(original.receivedCostCents),
      Number(original.releasedCostCents),
      input.context.orderId,
      original.id,
      input.fence.command.requestId,
      input.context.memberId,
      evidenceSha256,
      input.occurredAt,
      input.projectionToken,
    );
  }));
}

function manualReviewStatements(input: {
  db: D1Database;
  context: OrderPhaseContext;
  fence: DispatchFence;
  prepared: PreparedWorkflowOutcome;
  projectionToken: string;
  terminalEvent: D1PreparedStatement;
}) {
  return [
    input.db.prepare(`
      UPDATE commerce_orders
      SET status = 'MANUAL_REVIEW',
        failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = ? AND ${projectionGuardSql()}
    `).bind(
      input.fence.command.id,
      input.context.orderId,
      input.context.orderStatus,
      input.projectionToken,
    ),
    outboxStatement(
      input.db,
      input.projectionToken,
      input.context,
      "ORDER_RECONCILIATION_REQUIRED",
      `${input.fence.command.commandType.toLowerCase()}:manual-review`,
      { commandId: input.fence.command.id, escrowRetained: true, orderId: input.context.orderId },
    ),
    input.terminalEvent,
  ];
}

export async function finalizeOrderPhaseOutcome(
  db: D1Database,
  fence: DispatchFence,
  outcome: WorkflowOutcome,
  source: WorkflowOutcomeSource,
  input: { now?: number; providerName?: string } = {},
): Promise<FinalizationResult> {
  if (!SUPPORTED_PHASES.has(fence.command.commandType)) {
    throw new WorkflowCommandError("UNSUPPORTED_ORDER_PHASE", "No V18 order projector is registered for this command.");
  }
  const prepared = await workflowOutcomeStatements(db, fence, outcome, source, { now: input.now });
  const context = await loadContext(db, fence.command.id);
  if (!context) {
    throw new WorkflowCommandError("ORDER_PHASE_CONTEXT_MISSING", "The order phase context is incomplete.");
  }
  if (projectionAlreadyMatches(context, prepared)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.orderStatus };
  }
  if (!commandStatusMatchesOutcomeSource(context.commandStatus, source)) {
    return { applied: false, commandStatus: prepared.status, aggregateStatus: context.orderStatus };
  }
  assertFence(fence, context, prepared.transitionAt, prepared.status);
  if (prepared.status === "WAITING_PROVIDER" || prepared.status === "RETRY_WAIT") {
    const results = await db.batch(prepared.statements);
    return {
      applied: Number(results[0]?.meta?.changes ?? 0) === 1,
      commandStatus: prepared.status,
      aggregateStatus: context.orderStatus,
    };
  }
  const terminalEvent = prepared.statements[1];
  if (!terminalEvent) {
    throw new WorkflowCommandError("ORDER_PHASE_EVENT_MISSING", "A terminal order phase requires a state event.");
  }
  const projectionToken = `${crypto.randomUUID()}:${crypto.randomUUID()}`;
  const statements: D1PreparedStatement[] = [
    prepared.statements[0],
    projectionMarkerStatement(db, fence, prepared, projectionToken),
  ];
  const commandType = fence.command.commandType;
  const terminalProviderReference = "providerReference" in outcome
    ? outcome.providerReference ?? ""
    : "";

  if (prepared.status !== "SUCCEEDED" && prepared.status !== "REJECTED") {
    statements.push(...manualReviewStatements({ db, context, fence, prepared, projectionToken, terminalEvent }));
  } else if (commandType === "WAREHOUSE_HOLD_CREATE") {
    if (prepared.status === "SUCCEEDED") {
      const balances = await loadEscrowBalances(db, context.escrowAccountId);
      const exactLots = exactVerifiedLots(balances, Number(context.quantity));
      assertOutcomeLots(outcome.result, exactLots);
      const capture = await nextCommand({
        context,
        fence,
        now: prepared.transitionAt,
        commandType: "PAYMENT_CAPTURE",
        dedupeSuffix: "payment-capture",
        fromState: "WAREHOUSE_HELD",
        expectedState: "PAYMENT_CAPTURE_PENDING",
        successState: "PAYMENT_CAPTURED",
        rejectionState: "HOLD_RELEASE_REQUIRED",
        payload: {
          amountCents: Number(context.amountCents),
          authorizationReference: context.paymentAuthorizationRef,
          exactLots,
          holdReference: terminalProviderReference,
          orderId: context.orderId,
          currency: "USD",
        },
        amountCents: Number(context.amountCents),
        currency: "USD",
        reasonCode: "PAYMENT_CAPTURE_REQUESTED",
      });
      statements.push(
        db.prepare(`
          UPDATE commerce_orders SET status = 'WAREHOUSE_HELD',
            warehouse_hold_ref = (SELECT provider_reference FROM workflow_commands WHERE id = ?),
            failure_code = NULL, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'WAREHOUSE_HOLD_PENDING'
            AND ${projectionGuardSql()}
        `).bind(fence.command.id, context.orderId, projectionToken),
        terminalEvent,
        ...enqueueNextStatements({
          db,
          next: capture,
          context,
          projectionToken,
          fromStatus: "WAREHOUSE_HELD",
          pendingStatus: "PAYMENT_CAPTURE_PENDING",
        }),
        outboxStatement(db, projectionToken, context, "ORDER_PAYMENT_CAPTURE_REQUESTED", "capture-requested", {
          captureCommandId: capture.command.id,
          exactLotCount: exactLots.length,
          orderId: context.orderId,
        }),
      );
    } else {
      const authorization = await db.prepare(`
        SELECT id FROM workflow_commands
        WHERE workflow_type = 'ORDER' AND aggregate_id = ?
          AND command_type = 'PAYMENT_AUTHORIZE' AND status = 'SUCCEEDED'
          AND provider_reference = ? LIMIT 1
      `).bind(context.orderId, context.paymentAuthorizationRef).first<{ id: string }>();
      if (!authorization) throw new WorkflowCommandError("ORDER_AUTHORIZATION_MISSING", "The rejected hold cannot identify its authorization.");
      const voidCommand = await nextCommand({
        context,
        fence,
        now: prepared.transitionAt,
        commandType: "PAYMENT_VOID",
        dedupeSuffix: "payment-void",
        fromState: "VOID_REQUIRED",
        expectedState: "VOID_PENDING",
        successState: "CANCELLED",
        rejectionState: "MANUAL_REVIEW",
        payload: { authorizationReference: context.paymentAuthorizationRef, orderId: context.orderId, reasonCode: "WAREHOUSE_HOLD_REJECTED" },
        compensatesCommandId: authorization.id,
        reasonCode: "WAREHOUSE_HOLD_REJECTED_VOID_REQUIRED",
      });
      statements.push(
        db.prepare(`
          UPDATE commerce_orders SET status = 'VOID_REQUIRED',
            failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'WAREHOUSE_HOLD_PENDING'
            AND ${projectionGuardSql()}
        `).bind(fence.command.id, context.orderId, projectionToken),
        terminalEvent,
        ...enqueueNextStatements({ db, next: voidCommand, context, projectionToken, fromStatus: "VOID_REQUIRED", pendingStatus: "VOID_PENDING" }),
      );
    }
  } else if (commandType === "PAYMENT_CAPTURE") {
    if (prepared.status === "SUCCEEDED") {
      const balances = await loadEscrowBalances(db, context.escrowAccountId);
      const exactLots = exactVerifiedLots(balances, Number(context.quantity));
      const custody = await nextCommand({
        context,
        fence,
        now: prepared.transitionAt,
        commandType: "WAREHOUSE_CUSTODY_CONFIRM",
        dedupeSuffix: "custody-confirm",
        fromState: "PAYMENT_CAPTURED",
        expectedState: "CUSTODY_CONFIRM_PENDING",
        successState: context.fulfillment === "STORAGE" ? "ALLOCATED" : "PICKUP_RESERVED",
        rejectionState: "REFUND_REQUIRED",
        payload: {
          captureReference: terminalProviderReference,
          escrowAccountId: context.escrowAccountId,
          exactLots,
          fulfillment: context.fulfillment,
          orderId: context.orderId,
          warehouseCode: context.warehouseCode,
        },
        reasonCode: "WAREHOUSE_CUSTODY_CONFIRMATION_REQUESTED",
      });
      const safeProvider = providerName(input.providerName);
      statements.push(
        db.prepare(`
          INSERT INTO payment_events (
            id, order_id, member_id, merchant_id, event_type,
            amount_cents, provider, provider_reference
          ) SELECT ?, orders.id, orders.member_id, orders.merchant_id,
            'CAPTURED', orders.amount_cents, ?, command.provider_reference
          FROM commerce_orders orders
          JOIN workflow_commands command ON command.aggregate_id = orders.id
          WHERE orders.id = ? AND orders.status = 'PAYMENT_CAPTURE_PENDING'
            AND command.id = ? AND command.status = 'SUCCEEDED'
            AND ${projectionGuardSql()}
        `).bind(crypto.randomUUID(), safeProvider, context.orderId, fence.command.id, projectionToken),
        db.prepare(`
          UPDATE commerce_orders SET status = 'PAYMENT_CAPTURED',
            payment_capture_ref = (SELECT provider_reference FROM workflow_commands WHERE id = ?),
            failure_code = NULL, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'PAYMENT_CAPTURE_PENDING'
            AND ${projectionGuardSql()}
        `).bind(fence.command.id, context.orderId, projectionToken),
        terminalEvent,
        ...enqueueNextStatements({
          db,
          next: custody,
          context,
          projectionToken,
          fromStatus: "PAYMENT_CAPTURED",
          pendingStatus: "CUSTODY_CONFIRM_PENDING",
        }),
        outboxStatement(db, projectionToken, context, "ORDER_CUSTODY_CONFIRMATION_REQUESTED", "custody-confirm-requested", {
          captureCommandId: fence.command.id,
          custodyCommandId: custody.command.id,
          exactLotCount: exactLots.length,
          orderId: context.orderId,
        }),
      );
    } else {
      const holdRelease = await nextCommand({
        context,
        fence,
        now: prepared.transitionAt,
        commandType: "WAREHOUSE_HOLD_RELEASE",
        dedupeSuffix: "warehouse-hold-release",
        fromState: "HOLD_RELEASE_REQUIRED",
        expectedState: "HOLD_RELEASE_PENDING",
        successState: "VOID_REQUIRED",
        rejectionState: "MANUAL_REVIEW",
        payload: { holdReference: context.warehouseHoldRef ?? "", orderId: context.orderId, reasonCode: "PAYMENT_CAPTURE_REJECTED" },
        compensatesCommandId: fence.command.predecessorCommandId ?? undefined,
        reasonCode: "PAYMENT_CAPTURE_REJECTED_HOLD_RELEASE_REQUIRED",
      });
      statements.push(
        db.prepare(`
          UPDATE commerce_orders SET status = 'HOLD_RELEASE_REQUIRED',
            failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'PAYMENT_CAPTURE_PENDING'
            AND ${projectionGuardSql()}
        `).bind(fence.command.id, context.orderId, projectionToken),
        terminalEvent,
        ...enqueueNextStatements({ db, next: holdRelease, context, projectionToken, fromStatus: "HOLD_RELEASE_REQUIRED", pendingStatus: "HOLD_RELEASE_PENDING" }),
      );
    }
  } else if (commandType === "WAREHOUSE_CUSTODY_CONFIRM") {
    if (prepared.status === "SUCCEEDED") {
      const balances = await loadEscrowBalances(db, context.escrowAccountId);
      const exactLots = exactVerifiedLots(balances, Number(context.quantity));
      assertOutcomeLots(outcome.result, exactLots);
      const finalStatus = context.fulfillment === "STORAGE" ? "ALLOCATED" : "PICKUP_RESERVED";
      const allocationState = context.fulfillment === "STORAGE" ? "ALLOCATED" : "RESERVED";
      const destinationAccountId = context.fulfillment === "STORAGE"
        ? `custody:member:${context.memberId}:${context.warehouseCode}`
        : `custody:pickup:${context.orderId}:${context.warehouseCode}`;
      statements.push(
        context.fulfillment === "STORAGE"
          ? db.prepare(`
              INSERT OR IGNORE INTO custody_accounts (id, account_type, warehouse_code, member_id)
              SELECT ?, 'MEMBER_AVAILABLE', ?, ? WHERE ${projectionGuardSql()}
            `).bind(destinationAccountId, context.warehouseCode, context.memberId, projectionToken)
          : db.prepare(`
              INSERT OR IGNORE INTO custody_accounts (
                id, account_type, warehouse_code, member_id, entity_type, entity_id
              ) SELECT ?, 'PICKUP_RESERVED', ?, ?, 'order', ? WHERE ${projectionGuardSql()}
            `).bind(destinationAccountId, context.warehouseCode, context.memberId, context.orderId, projectionToken),
        db.prepare(`
          UPDATE order_allocations SET state = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND state = 'ESCROWED' AND ${projectionGuardSql()}
        `).bind(allocationState, context.allocationId, projectionToken),
        ...await allocationTransferStatements({
          db,
          context,
          fence,
          balances,
          destinationAccountId,
          projectionToken,
          occurredAt: prepared.transitionAt,
        }),
      );
      if (context.fulfillment === "STORAGE") {
        statements.push(
          db.prepare(`
            INSERT INTO custody_positions (
              member_id, product_id, sealed_boxes, total_cost_cents, status, updated_at
            ) SELECT ?, ?, ?, ?, 'AVAILABLE', CURRENT_TIMESTAMP
            WHERE ${projectionGuardSql()}
            ON CONFLICT(member_id, product_id) DO UPDATE SET
              sealed_boxes = custody_positions.sealed_boxes + excluded.sealed_boxes,
              total_cost_cents = custody_positions.total_cost_cents + excluded.total_cost_cents,
              status = 'AVAILABLE', updated_at = CURRENT_TIMESTAMP
          `).bind(context.memberId, context.productId, Number(context.quantity), Number(context.amountCents), projectionToken),
          db.prepare(`
            INSERT INTO custody_movements (
              id, member_id, product_id, order_id, movement_type,
              quantity_delta, warehouse_code
            ) SELECT ?, ?, ?, ?, 'PURCHASE_ALLOCATION', ?, ?
            WHERE ${projectionGuardSql()}
          `).bind(crypto.randomUUID(), context.memberId, context.productId, context.orderId, Number(context.quantity), context.warehouseCode, projectionToken),
        );
      }
      statements.push(
        db.prepare(`
          UPDATE commerce_orders SET status = ?, failure_code = NULL,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'CUSTODY_CONFIRM_PENDING'
            AND ${projectionGuardSql()}
            AND NOT EXISTS (
              SELECT 1 FROM custody_lot_balances balance
              WHERE balance.account_id = ? AND balance.sealed_boxes <> 0
            )
        `).bind(finalStatus, context.orderId, projectionToken, context.escrowAccountId),
        projectionAssertion(db, projectionToken, `EXISTS (
          SELECT 1 FROM commerce_orders orders
          JOIN order_allocations allocation ON allocation.order_id = orders.id
          WHERE orders.id = ? AND orders.status = ? AND allocation.state = ?
            AND NOT EXISTS (
              SELECT 1 FROM custody_lot_balances balance
              WHERE balance.account_id = ? AND balance.sealed_boxes <> 0
            )
        )`, [context.orderId, finalStatus, allocationState, context.escrowAccountId]),
        outboxStatement(db, projectionToken, context, "ORDER_CUSTODY_ALLOCATED", "custody-allocated", {
          exactLotCount: exactLots.length,
          fulfillment: context.fulfillment,
          orderId: context.orderId,
        }),
        terminalEvent,
      );
    } else {
      const refund = await nextCommand({
        context,
        fence,
        now: prepared.transitionAt,
        commandType: "PAYMENT_REFUND",
        dedupeSuffix: "payment-refund",
        fromState: "REFUND_REQUIRED",
        expectedState: "REFUND_PENDING",
        successState: "HOLD_RELEASE_REQUIRED",
        rejectionState: "MANUAL_REVIEW",
        payload: { amountCents: Number(context.amountCents), captureReference: context.paymentCaptureRef ?? "", currency: "USD", orderId: context.orderId },
        amountCents: Number(context.amountCents),
        currency: "USD",
        compensatesCommandId: fence.command.predecessorCommandId ?? undefined,
        reasonCode: "CUSTODY_REJECTED_REFUND_REQUIRED",
      });
      statements.push(
        db.prepare(`
          UPDATE commerce_orders SET status = 'REFUND_REQUIRED',
            failure_code = (SELECT last_error_code FROM workflow_commands WHERE id = ?),
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'CUSTODY_CONFIRM_PENDING'
            AND ${projectionGuardSql()}
        `).bind(fence.command.id, context.orderId, projectionToken),
        terminalEvent,
        ...enqueueNextStatements({ db, next: refund, context, projectionToken, fromStatus: "REFUND_REQUIRED", pendingStatus: "REFUND_PENDING" }),
      );
    }
  } else if (commandType === "PAYMENT_REFUND") {
    if (prepared.status === "SUCCEEDED") {
      const holdCommand = await db.prepare(`
        SELECT id FROM workflow_commands
        WHERE workflow_type = 'ORDER' AND aggregate_id = ?
          AND command_type = 'WAREHOUSE_HOLD_CREATE' AND status = 'SUCCEEDED'
          AND provider_reference = ? LIMIT 1
      `).bind(context.orderId, context.warehouseHoldRef).first<{ id: string }>();
      if (!holdCommand) throw new WorkflowCommandError("ORDER_HOLD_MISSING", "The refund cannot identify the hold to release.");
      const holdRelease = await nextCommand({
        context,
        fence,
        now: prepared.transitionAt,
        commandType: "WAREHOUSE_HOLD_RELEASE",
        dedupeSuffix: "warehouse-hold-release",
        fromState: "HOLD_RELEASE_REQUIRED",
        expectedState: "HOLD_RELEASE_PENDING",
        successState: "CANCELLED",
        rejectionState: "MANUAL_REVIEW",
        payload: { holdReference: context.warehouseHoldRef ?? "", orderId: context.orderId, reasonCode: "PAYMENT_REFUNDED" },
        compensatesCommandId: holdCommand.id,
        reasonCode: "PAYMENT_REFUNDED_HOLD_RELEASE_REQUIRED",
      });
      const safeProvider = providerName(input.providerName);
      statements.push(
        db.prepare(`
          INSERT INTO payment_events (
            id, order_id, member_id, merchant_id, event_type,
            amount_cents, provider, provider_reference
          ) SELECT ?, orders.id, orders.member_id, orders.merchant_id,
            'REFUNDED', orders.amount_cents, ?, command.provider_reference
          FROM commerce_orders orders
          JOIN workflow_commands command ON command.aggregate_id = orders.id
          WHERE orders.id = ? AND orders.status = 'REFUND_PENDING'
            AND command.id = ? AND command.status = 'SUCCEEDED'
            AND ${projectionGuardSql()}
        `).bind(crypto.randomUUID(), safeProvider, context.orderId, fence.command.id, projectionToken),
        db.prepare(`
          UPDATE commerce_orders SET status = 'HOLD_RELEASE_REQUIRED',
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'REFUND_PENDING' AND ${projectionGuardSql()}
        `).bind(context.orderId, projectionToken),
        terminalEvent,
        ...enqueueNextStatements({ db, next: holdRelease, context, projectionToken, fromStatus: "HOLD_RELEASE_REQUIRED", pendingStatus: "HOLD_RELEASE_PENDING" }),
      );
    } else {
      statements.push(...manualReviewStatements({ db, context, fence, prepared, projectionToken, terminalEvent }));
    }
  } else if (commandType === "WAREHOUSE_HOLD_RELEASE") {
    if (prepared.status === "SUCCEEDED" && fence.command.successState === "VOID_REQUIRED") {
      const authorization = await db.prepare(`
        SELECT id FROM workflow_commands
        WHERE workflow_type = 'ORDER' AND aggregate_id = ?
          AND command_type = 'PAYMENT_AUTHORIZE' AND status = 'SUCCEEDED'
          AND provider_reference = ? LIMIT 1
      `).bind(context.orderId, context.paymentAuthorizationRef).first<{ id: string }>();
      if (!authorization) throw new WorkflowCommandError("ORDER_AUTHORIZATION_MISSING", "The released hold cannot identify its authorization.");
      const voidCommand = await nextCommand({
        context,
        fence,
        now: prepared.transitionAt,
        commandType: "PAYMENT_VOID",
        dedupeSuffix: "payment-void",
        fromState: "VOID_REQUIRED",
        expectedState: "VOID_PENDING",
        successState: "CANCELLED",
        rejectionState: "MANUAL_REVIEW",
        payload: { authorizationReference: context.paymentAuthorizationRef, orderId: context.orderId, reasonCode: "CAPTURE_REJECTED" },
        compensatesCommandId: authorization.id,
        reasonCode: "PAYMENT_VOID_REQUIRED",
      });
      statements.push(
        db.prepare(`
          UPDATE commerce_orders SET status = 'VOID_REQUIRED', updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'HOLD_RELEASE_PENDING'
            AND ${projectionGuardSql()}
        `).bind(context.orderId, projectionToken),
        terminalEvent,
        ...enqueueNextStatements({ db, next: voidCommand, context, projectionToken, fromStatus: "VOID_REQUIRED", pendingStatus: "VOID_PENDING" }),
      );
    } else if (prepared.status === "SUCCEEDED" && fence.command.successState === "CANCELLED") {
      const originals = await loadOriginalEscrowTransfers(db, context.orderId, Number(context.quantity));
      statements.push(
        ...await reversalStatements({ db, context, fence, originals, projectionToken, occurredAt: prepared.transitionAt }),
        db.prepare(`
          UPDATE inventory_balances SET available_boxes = available_boxes + ?,
            updated_at = CURRENT_TIMESTAMP
          WHERE product_id = ? AND merchant_id = ? AND ${projectionGuardSql()}
        `).bind(Number(context.quantity), context.productId, context.merchantId, projectionToken),
        db.prepare(`
          UPDATE order_allocations SET state = 'RELEASED', updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND state = 'ESCROWED' AND ${projectionGuardSql()}
        `).bind(context.allocationId, projectionToken),
        db.prepare(`
          UPDATE commerce_orders SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'HOLD_RELEASE_PENDING'
            AND ${projectionGuardSql()}
        `).bind(context.orderId, projectionToken),
        terminalEvent,
        outboxStatement(db, projectionToken, context, "ORDER_REFUNDED_AND_RELEASED", "refunded-and-released", { orderId: context.orderId }),
      );
    } else {
      statements.push(...manualReviewStatements({ db, context, fence, prepared, projectionToken, terminalEvent }));
    }
  } else if (commandType === "PAYMENT_VOID") {
    if (prepared.status === "SUCCEEDED") {
      const originals = await loadOriginalEscrowTransfers(db, context.orderId, Number(context.quantity));
      const safeProvider = providerName(input.providerName);
      statements.push(
        db.prepare(`
          INSERT INTO payment_events (
            id, order_id, member_id, merchant_id, event_type,
            amount_cents, provider, provider_reference
          ) SELECT ?, orders.id, orders.member_id, orders.merchant_id,
            'VOIDED', orders.amount_cents, ?, command.provider_reference
          FROM commerce_orders orders
          JOIN workflow_commands command ON command.aggregate_id = orders.id
          WHERE orders.id = ? AND orders.status = 'VOID_PENDING'
            AND command.id = ? AND command.status = 'SUCCEEDED'
            AND ${projectionGuardSql()}
        `).bind(crypto.randomUUID(), safeProvider, context.orderId, fence.command.id, projectionToken),
        ...await reversalStatements({ db, context, fence, originals, projectionToken, occurredAt: prepared.transitionAt }),
        db.prepare(`
          UPDATE inventory_balances SET available_boxes = available_boxes + ?,
            updated_at = CURRENT_TIMESTAMP
          WHERE product_id = ? AND merchant_id = ? AND ${projectionGuardSql()}
        `).bind(Number(context.quantity), context.productId, context.merchantId, projectionToken),
        db.prepare(`
          UPDATE order_allocations SET state = 'RELEASED', updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND state = 'ESCROWED' AND ${projectionGuardSql()}
        `).bind(context.allocationId, projectionToken),
        db.prepare(`
          UPDATE commerce_orders SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'VOID_PENDING' AND ${projectionGuardSql()}
        `).bind(context.orderId, projectionToken),
        terminalEvent,
        outboxStatement(db, projectionToken, context, "ORDER_VOIDED_AND_RELEASED", "voided-and-released", { orderId: context.orderId }),
      );
    } else {
      statements.push(...manualReviewStatements({ db, context, fence, prepared, projectionToken, terminalEvent }));
    }
  }

  statements.push(
    projectionAssertion(db, projectionToken, `EXISTS (
      SELECT 1 FROM workflow_domain_projections projection
      WHERE projection.command_id = ? AND projection.command_status = ?
        AND projection.evidence_sha256 = ?
    )`, [fence.command.id, prepared.status, prepared.evidenceSha256]),
  );
  const results = await db.batch(statements);
  const projected = await db.prepare("SELECT status FROM commerce_orders WHERE id = ?")
    .bind(context.orderId).first<{ status: string }>();
  return {
    applied: Number(results[0]?.meta?.changes ?? 0) === 1,
    commandStatus: prepared.status,
    aggregateStatus: projected?.status ?? context.orderStatus,
  };
}
