import {
  prepareWorkflowCommand,
  workflowEnqueueStatements,
} from "./workflow-commands.ts";
import type { RuntimeMode } from "./integrations/readiness.ts";

type ExpiredHold = {
  commandId: string;
  orderId: string;
  memberId: string;
  runtimeMode: "PILOT" | "PRODUCTION";
  businessDate: string;
  requestId: string;
  payloadSha256: string;
  authorizationCommandId: string;
  authorizationReference: string;
  authorizationExpiresAt: number;
};

export type ExpiredOrderHoldResult = {
  expiredCount: number;
  commandIds: string[];
};

export async function expireUndispatchedOrderHolds(input: {
  db: D1Database;
  runtimeMode: RuntimeMode;
  now: number;
  limit?: number;
}): Promise<ExpiredOrderHoldResult> {
  if (input.runtimeMode === "DEMO") return { expiredCount: 0, commandIds: [] };
  if (!Number.isSafeInteger(input.now) || input.now < 0) {
    throw new Error("Invalid order hold expiry sweep time.");
  }
  const limit = input.limit ?? 25;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("Order hold expiry sweep limit must be 1–100.");
  }
  const candidates = await input.db.prepare(`
    SELECT hold.id AS commandId, orders.id AS orderId,
      orders.member_id AS memberId, orders.runtime_mode AS runtimeMode,
      orders.business_date AS businessDate, hold.request_id AS requestId,
      hold.payload_sha256 AS payloadSha256,
      authorization.id AS authorizationCommandId,
      orders.payment_authorization_ref AS authorizationReference,
      orders.payment_authorization_expires_at AS authorizationExpiresAt
    FROM workflow_commands hold
    JOIN commerce_orders orders ON orders.id = hold.aggregate_id
    JOIN workflow_commands authorization ON authorization.id = hold.predecessor_command_id
    WHERE hold.workflow_type = 'ORDER'
      AND hold.command_type = 'WAREHOUSE_HOLD_CREATE'
      AND hold.provider_key = 'WAREHOUSE'
      AND hold.runtime_mode = ?
      AND hold.status IN ('PENDING', 'RETRY_WAIT')
      AND hold.attempt_count = 0 AND hold.dispatch_started_at IS NULL
      AND orders.status = 'WAREHOUSE_HOLD_PENDING'
      AND orders.payment_authorization_expires_at IS NOT NULL
      AND orders.payment_authorization_expires_at <= ?
      AND authorization.command_type = 'PAYMENT_AUTHORIZE'
      AND authorization.status = 'SUCCEEDED'
      AND authorization.provider_reference = orders.payment_authorization_ref
    ORDER BY orders.payment_authorization_expires_at, hold.created_at, hold.id
    LIMIT ?
  `).bind(input.runtimeMode, input.now, limit).all<ExpiredHold>();

  const commandIds: string[] = [];
  for (const candidate of candidates.results ?? []) {
    const voidCommand = await prepareWorkflowCommand({
      workflowType: "ORDER",
      aggregateId: candidate.orderId,
      actorMemberId: candidate.memberId,
      requestId: crypto.randomUUID(),
      runtimeMode: candidate.runtimeMode,
      businessDate: candidate.businessDate,
      dedupeKey: `order:${candidate.orderId}:payment-void:v1`,
      predecessorCommandId: candidate.commandId,
      compensatesCommandId: candidate.authorizationCommandId,
      commandType: "PAYMENT_VOID",
      payload: {
        authorizationReference: candidate.authorizationReference,
        orderId: candidate.orderId,
        reasonCode: "AUTHORIZATION_EXPIRED_BEFORE_HOLD_DISPATCH",
      },
      fromState: "VOID_REQUIRED",
      expectedState: "VOID_PENDING",
      successState: "CANCELLED",
      rejectionState: "MANUAL_REVIEW",
      requestSource: "SYSTEM",
      requestReasonCode: "AUTHORIZATION_EXPIRED_VOID_REQUIRED",
      requestDetail: {
        cancelledHoldCommandId: candidate.commandId,
        exactLotEscrowRetained: true,
        providerDispatched: false,
      },
      now: input.now,
    });
    const cancellationEventId = `workflow-state:${candidate.commandId}:command-cancelled`;
    const cancellationDetail = JSON.stringify({
      authorizationExpiresAt: Number(candidate.authorizationExpiresAt),
      checkedAt: input.now,
      providerDispatched: false,
    });
    const results = await input.db.batch([
      input.db.prepare(`
        UPDATE workflow_commands
        SET status = 'CANCELLED',
          last_error_code = 'AUTHORIZATION_EXPIRED_BEFORE_HOLD_DISPATCH',
          completed_at = ?, updated_at = ?
        WHERE id = ? AND status IN ('PENDING', 'RETRY_WAIT')
          AND attempt_count = 0
          AND dispatch_started_at IS NULL
          AND EXISTS (
            SELECT 1 FROM commerce_orders orders
            WHERE orders.id = workflow_commands.aggregate_id
              AND orders.status = 'WAREHOUSE_HOLD_PENDING'
              AND orders.payment_authorization_expires_at <= ?
          )
      `).bind(input.now, input.now, candidate.commandId, input.now),
      input.db.prepare(`
        UPDATE commerce_orders
        SET status = 'VOID_REQUIRED',
          failure_code = 'AUTHORIZATION_EXPIRED_BEFORE_HOLD_DISPATCH',
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'WAREHOUSE_HOLD_PENDING'
          AND payment_authorization_expires_at <= ?
          AND EXISTS (
            SELECT 1 FROM workflow_commands hold
            WHERE hold.id = ? AND hold.status = 'CANCELLED'
              AND hold.last_error_code = 'AUTHORIZATION_EXPIRED_BEFORE_HOLD_DISPATCH'
              AND hold.attempt_count = 0 AND hold.dispatch_started_at IS NULL
          )
      `).bind(candidate.orderId, input.now, candidate.commandId),
      input.db.prepare(`
        INSERT INTO workflow_state_events (
          id, workflow_type, aggregate_id, workflow_sequence, dedupe_key,
          command_id, webhook_inbox_id, actor_member_id, event_type,
          from_state, to_state, source_type, request_id, reason_code,
          provider_reference, evidence_sha256, detail_json, occurred_at
        )
        SELECT ?, hold.workflow_type, hold.aggregate_id,
          COALESCE((SELECT MAX(event.workflow_sequence) + 1
            FROM workflow_state_events event
            WHERE event.workflow_type = hold.workflow_type
              AND event.aggregate_id = hold.aggregate_id), 1),
          ?, hold.id, NULL, NULL, 'COMMAND_CANCELLED',
          hold.expected_state, hold.rejection_state, 'SYSTEM', hold.request_id,
          hold.last_error_code, NULL, hold.payload_sha256, ?, ?
        FROM workflow_commands hold
        JOIN commerce_orders orders ON orders.id = hold.aggregate_id
        WHERE hold.id = ? AND hold.status = 'CANCELLED'
          AND orders.status = 'VOID_REQUIRED'
      `).bind(
        cancellationEventId,
        cancellationEventId,
        cancellationDetail,
        input.now,
        candidate.commandId,
      ),
      ...workflowEnqueueStatements(input.db, voidCommand),
      input.db.prepare(`
        UPDATE commerce_orders
        SET status = 'VOID_PENDING', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'VOID_REQUIRED'
          AND EXISTS (
            SELECT 1 FROM workflow_commands command
            JOIN workflow_state_events event ON event.command_id = command.id
            WHERE command.id = ? AND command.status = 'PENDING'
              AND event.id = ? AND event.event_type = 'COMMAND_REQUESTED'
          )
      `).bind(candidate.orderId, voidCommand.command.id, voidCommand.stateEventId),
    ]);
    if (Number(results[0]?.meta?.changes ?? 0) === 1) commandIds.push(candidate.commandId);
  }
  return { expiredCount: commandIds.length, commandIds };
}
