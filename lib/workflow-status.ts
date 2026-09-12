import type { RuntimeMode } from "./integrations/readiness.ts";
import type { WorkflowType } from "./workflow-commands.ts";

export type WorkflowNextAction = "WAIT" | "CAPTURE" | "OPERATIONS" | "NONE";

export type WorkflowStatusDto = {
  commandType: string;
  commandStatus: string;
  currentState: string;
  lastErrorCode: string | null;
  updatedAt: number;
  nextAction: WorkflowNextAction;
  terminal: boolean;
};

type StoredWorkflowStatus = Omit<WorkflowStatusDto, "nextAction" | "terminal">;

const UNRESOLVED_COMMAND_STATUSES = new Set([
  "PENDING",
  "IN_FLIGHT",
  "WAITING_PROVIDER",
  "RETRY_WAIT",
]);

export function classifyWorkflowStatus(input: {
  workflowType: "ORDER" | "EXCHANGE_TRADE";
  domainStatus: string;
  runtimeMode: RuntimeMode;
  workflow: StoredWorkflowStatus | null;
}): { nextAction: WorkflowNextAction; terminal: boolean } {
  if (input.runtimeMode === "DEMO" && !input.workflow) {
    return input.workflowType === "ORDER" && input.domainStatus === "AUTHORIZED"
      ? { nextAction: "CAPTURE", terminal: true }
      : { nextAction: "NONE", terminal: true };
  }
  const workflow = input.workflow;
  if (!workflow) return { nextAction: "OPERATIONS", terminal: true };
  if (
    input.domainStatus === "MANUAL_REVIEW"
    || workflow.commandStatus === "RECONCILIATION_REQUIRED"
    || workflow.commandStatus === "DEAD_LETTER"
  ) {
    return { nextAction: "OPERATIONS", terminal: true };
  }
  if (UNRESOLVED_COMMAND_STATUSES.has(workflow.commandStatus)) {
    const domainMatchesPending = input.workflowType === "ORDER"
      ? input.domainStatus === workflow.currentState
      : input.domainStatus === "PROCESSING";
    if (!domainMatchesPending) return { nextAction: "OPERATIONS", terminal: true };
    return { nextAction: "WAIT", terminal: false };
  }
  if (input.workflowType === "ORDER") {
    if (
      input.domainStatus === "AUTHORIZED"
      && workflow.commandType === "PAYMENT_AUTHORIZE"
      && workflow.commandStatus === "SUCCEEDED"
      && workflow.currentState === "AUTHORIZED"
    ) {
      return { nextAction: "CAPTURE", terminal: true };
    }
    if (
      (input.domainStatus === "DECLINED" && workflow.commandStatus === "REJECTED")
      || (["ALLOCATED", "PICKUP_RESERVED", "CANCELLED"].includes(input.domainStatus)
        && ["SUCCEEDED", "CANCELLED"].includes(workflow.commandStatus))
    ) {
      return { nextAction: "NONE", terminal: true };
    }
    return { nextAction: "OPERATIONS", terminal: true };
  }
  if (
    input.domainStatus === "ALLOCATED"
    && workflow.commandStatus === "SUCCEEDED"
    && workflow.currentState === "PAYMENT_AUTHORIZED"
  ) {
    return { nextAction: "NONE", terminal: true };
  }
  if (
    input.domainStatus === "FAILED_RELEASED"
    && workflow.commandStatus === "REJECTED"
    && workflow.currentState === "PAYMENT_AUTHORIZATION_REJECTED"
  ) {
    return { nextAction: "NONE", terminal: true };
  }
  if (input.domainStatus === "CANCELLED" && workflow.commandStatus === "CANCELLED") {
    return { nextAction: "NONE", terminal: true };
  }
  return { nextAction: "OPERATIONS", terminal: true };
}

export async function getLatestWorkflowStatus(input: {
  db: D1Database;
  workflowType: Extract<WorkflowType, "ORDER" | "EXCHANGE_TRADE">;
  aggregateId: string;
  domainStatus: string;
  runtimeMode: RuntimeMode;
}): Promise<WorkflowStatusDto | null> {
  const workflow = await input.db.prepare(`
    SELECT command.command_type AS commandType,
      command.status AS commandStatus,
      command.last_error_code AS lastErrorCode,
      command.updated_at AS updatedAt,
      (SELECT event.to_state FROM workflow_state_events event
        WHERE event.workflow_type = command.workflow_type
          AND event.aggregate_id = command.aggregate_id
        ORDER BY event.workflow_sequence DESC LIMIT 1) AS currentState
    FROM workflow_commands command
    WHERE command.workflow_type = ? AND command.aggregate_id = ?
    ORDER BY COALESCE((
      SELECT MAX(event.workflow_sequence)
      FROM workflow_state_events event
      WHERE event.command_id = command.id
    ), 0) DESC, command.created_at DESC, command.id DESC
    LIMIT 1
  `).bind(input.workflowType, input.aggregateId).first<StoredWorkflowStatus>();
  if (!workflow) return null;
  const presentation = classifyWorkflowStatus({
    workflowType: input.workflowType,
    domainStatus: input.domainStatus,
    runtimeMode: input.runtimeMode,
    workflow,
  });
  return { ...workflow, ...presentation };
}
