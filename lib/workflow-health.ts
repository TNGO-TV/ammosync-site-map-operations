import { canonicalJson, sha256Hex, type JsonObject } from "./workflow-commands.ts";

export type WorkflowHealth = {
  throughBusinessDate: string | null;
  pendingCommandCount: number;
  retryWaitCommandCount: number;
  liveInFlightCommandCount: number;
  staleInFlightCommandCount: number;
  waitingProviderCommandCount: number;
  unknownOutcomeCommandCount: number;
  deadLetterCommandCount: number;
  unresolvedCommandCount: number;
  unsafePayloadRowCount: number;
  workflowEventChainAnomalyCount: number;
  attemptChainAnomalyCount: number;
  workflowProjectionMismatchCount: number;
  duplicateEffectAnomalyCount: number;
  workflowIntegrityExceptionCount: number;
  providerOutcomeEvidenceMismatchCount: number;
  providerEvidenceMismatchCount: number;
  unverifiedWebhookCount: number;
  unresolvedWebhookCount: number;
  webhookPayloadHashMismatchCount: number;
  webhookEvidenceChainAnomalyCount: number;
  webhookIntegrityExceptionCount: number;
  pendingOutboxCount: number;
  failedOutboxCount: number;
  deadLetterOutboxCount: number;
  liveProcessingOutboxCount: number;
  staleProcessingOutboxCount: number;
  publishedOutboxCount: number;
  unresolvedOutboxCount: number;
  malformedOutboxPayloadCount: number;
  unhashedOutboxPayloadCount: number;
  outboxPayloadHashMismatchCount: number;
  outboxStateAnomalyCount: number;
  outboxAttemptChainAnomalyCount: number;
  outboxProjectionEffectMismatchCount: number;
  outboxIntegrityExceptionCount: number;
};

type CountRow = { count: number };

type CommandCounterRow = {
  pendingCommandCount: number;
  retryWaitCommandCount: number;
  liveInFlightCommandCount: number;
  staleInFlightCommandCount: number;
  waitingProviderCommandCount: number;
  unknownOutcomeCommandCount: number;
  deadLetterCommandCount: number;
};

type HashedEvidenceRow = {
  payloadJson: string;
  payloadSha256: string;
  resultJson: string | null;
  resultSha256: string | null;
};

type OutboxCounterRow = {
  pendingOutboxCount: number;
  failedOutboxCount: number;
  deadLetterOutboxCount: number;
  liveProcessingOutboxCount: number;
  staleProcessingOutboxCount: number;
  publishedOutboxCount: number;
  outboxStateAnomalyCount: number;
};

type OutboxPayloadRow = {
  payloadJson: string;
  payloadSha256: string | null;
};

type OutboxPayloadHealth = {
  malformedOutboxPayloadCount: number;
  unhashedOutboxPayloadCount: number;
  outboxPayloadHashMismatchCount: number;
};

type WebhookPayloadRow = {
  payloadJson: string;
  payloadSha256: string;
};

type ProviderOutcomeEvidenceRow = {
  commandId: string;
  sourceType: "DISPATCH" | "WEBHOOK";
  providerKey: string;
  providerReference: string | null;
  outcomeKind: string;
  resultJson: string;
  resultSha256: string;
  errorCode: string | null;
  reasonCode: string | null;
  outcomeEvidenceSha256: string;
};

function count(value: unknown): number {
  return Number(value ?? 0);
}

async function evidenceMismatchCount(rows: HashedEvidenceRow[]): Promise<number> {
  let mismatches = 0;
  for (const row of rows) {
    try {
      const parsedPayload: unknown = JSON.parse(row.payloadJson);
      if (parsedPayload === null || Array.isArray(parsedPayload) || typeof parsedPayload !== "object") {
        mismatches += 1;
        continue;
      }
      const payloadValue = parsedPayload as JsonObject;
      const canonicalPayload = canonicalJson(payloadValue);
      if (
        canonicalPayload !== row.payloadJson
        || await sha256Hex(canonicalPayload) !== row.payloadSha256
      ) {
        mismatches += 1;
        continue;
      }
      if ((row.resultJson === null) !== (row.resultSha256 === null)) {
        mismatches += 1;
        continue;
      }
      if (row.resultJson !== null && row.resultSha256 !== null) {
        const parsedResult: unknown = JSON.parse(row.resultJson);
        if (parsedResult === null || Array.isArray(parsedResult) || typeof parsedResult !== "object") {
          mismatches += 1;
          continue;
        }
        const resultValue = parsedResult as JsonObject;
        const canonicalResult = canonicalJson(resultValue);
        if (
          canonicalResult !== row.resultJson
          || await sha256Hex(canonicalResult) !== row.resultSha256
        ) {
          mismatches += 1;
        }
      }
    } catch {
      mismatches += 1;
    }
  }
  return mismatches;
}

async function outboxPayloadHealth(rows: OutboxPayloadRow[]): Promise<OutboxPayloadHealth> {
  let malformedOutboxPayloadCount = 0;
  let unhashedOutboxPayloadCount = 0;
  let outboxPayloadHashMismatchCount = 0;
  for (const row of rows) {
    try {
      const parsed: unknown = JSON.parse(row.payloadJson);
      if (parsed === null || Array.isArray(parsed) || typeof parsed !== "object") {
        malformedOutboxPayloadCount += 1;
      }
    } catch {
      malformedOutboxPayloadCount += 1;
    }
    if (row.payloadSha256 === null) {
      unhashedOutboxPayloadCount += 1;
    } else if (await sha256Hex(row.payloadJson) !== row.payloadSha256) {
      outboxPayloadHashMismatchCount += 1;
    }
  }
  return {
    malformedOutboxPayloadCount,
    unhashedOutboxPayloadCount,
    outboxPayloadHashMismatchCount,
  };
}

async function webhookPayloadHashMismatchCount(rows: WebhookPayloadRow[]): Promise<number> {
  let mismatches = 0;
  for (const row of rows) {
    try {
      const parsed: unknown = JSON.parse(row.payloadJson);
      if (parsed === null || Array.isArray(parsed) || typeof parsed !== "object") {
        mismatches += 1;
        continue;
      }
      const canonical = canonicalJson(parsed as JsonObject);
      if (canonical !== row.payloadJson || await sha256Hex(canonical) !== row.payloadSha256) {
        mismatches += 1;
      }
    } catch {
      mismatches += 1;
    }
  }
  return mismatches;
}

async function providerOutcomeEvidenceMismatchCount(
  rows: ProviderOutcomeEvidenceRow[],
): Promise<number> {
  let mismatches = 0;
  for (const row of rows) {
    try {
      const parsedResult: unknown = JSON.parse(row.resultJson);
      if (parsedResult === null || Array.isArray(parsedResult) || typeof parsedResult !== "object") {
        mismatches += 1;
        continue;
      }
      const resultValue = parsedResult as JsonObject;
      const canonicalResult = canonicalJson(resultValue);
      if (
        canonicalResult !== row.resultJson
        || await sha256Hex(canonicalResult) !== row.resultSha256
      ) {
        mismatches += 1;
        continue;
      }
      const canonicalEvidence = canonicalJson({
        commandId: row.commandId,
        errorCode: row.errorCode,
        outcomeKind: row.outcomeKind,
        providerKey: row.providerKey,
        providerReference: row.providerReference,
        reasonCode: row.reasonCode,
        resultSha256: row.resultSha256,
        sourceType: row.sourceType,
      });
      if (await sha256Hex(canonicalEvidence) !== row.outcomeEvidenceSha256) {
        mismatches += 1;
      }
    } catch {
      mismatches += 1;
    }
  }
  return mismatches;
}

export async function getWorkflowHealth(
  db: D1Database,
  input: { now?: number; throughBusinessDate?: string | null } = {},
): Promise<WorkflowHealth> {
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const throughBusinessDate = input.throughBusinessDate ?? null;
  const commandScope = throughBusinessDate ? "WHERE business_date <= ?" : "";
  const joinedCommandScope = throughBusinessDate
    ? "AND command.business_date <= ?"
    : "";
  const commandBindings = throughBusinessDate ? [throughBusinessDate] : [];
  const joinedBindings = throughBusinessDate ? [throughBusinessDate] : [];

  const [
    counterRow,
    evidenceRows,
    stateChainRow,
    attemptChainRow,
    projectionRow,
    duplicateRow,
    providerRow,
    providerTerminalRow,
    providerOutcomeRows,
    webhookRow,
    webhookPayloadRows,
    webhookEvidenceRow,
    outboxCounterRow,
    outboxPayloadRows,
    outboxAttemptRow,
    outboxEffectRow,
  ] = await Promise.all([
    db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END), 0)
          AS pendingCommandCount,
        COALESCE(SUM(CASE WHEN status = 'RETRY_WAIT' THEN 1 ELSE 0 END), 0)
          AS retryWaitCommandCount,
        COALESCE(SUM(CASE
          WHEN status = 'IN_FLIGHT' AND lease_expires_at > ?
          THEN 1 ELSE 0 END), 0) AS liveInFlightCommandCount,
        COALESCE(SUM(CASE
          WHEN status = 'IN_FLIGHT'
            AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
          THEN 1 ELSE 0 END), 0) AS staleInFlightCommandCount,
        COALESCE(SUM(CASE WHEN status = 'WAITING_PROVIDER' THEN 1 ELSE 0 END), 0)
          AS waitingProviderCommandCount,
        COALESCE(SUM(CASE
          WHEN status = 'RECONCILIATION_REQUIRED' THEN 1 ELSE 0 END), 0)
          AS unknownOutcomeCommandCount,
        COALESCE(SUM(CASE WHEN status = 'DEAD_LETTER' THEN 1 ELSE 0 END), 0)
          AS deadLetterCommandCount
      FROM workflow_commands
      ${commandScope}
    `).bind(now, now, ...commandBindings).first<CommandCounterRow>(),
    db.prepare(`
      SELECT payload_json AS payloadJson, payload_sha256 AS payloadSha256,
        result_json AS resultJson, result_sha256 AS resultSha256
      FROM workflow_commands
      ${commandScope}
    `).bind(...commandBindings).all<HashedEvidenceRow>(),
    db.prepare(`
      WITH ordered AS (
        SELECT event.workflow_type, event.aggregate_id,
          event.workflow_sequence, event.from_state, event.to_state,
          event.occurred_at,
          ROW_NUMBER() OVER (
            PARTITION BY event.workflow_type, event.aggregate_id
            ORDER BY event.workflow_sequence
          ) AS expected_sequence,
          LAG(event.to_state) OVER (
            PARTITION BY event.workflow_type, event.aggregate_id
            ORDER BY event.workflow_sequence
          ) AS previous_state,
          LAG(event.occurred_at) OVER (
            PARTITION BY event.workflow_type, event.aggregate_id
            ORDER BY event.workflow_sequence
          ) AS previous_time
        FROM workflow_state_events event
        JOIN workflow_commands command ON command.id = event.command_id
        WHERE 1 = 1 ${joinedCommandScope}
      )
      SELECT COUNT(*) AS count
      FROM ordered
      WHERE workflow_sequence <> expected_sequence
        OR from_state <> COALESCE(previous_state, 'NONE')
        OR occurred_at < COALESCE(previous_time, 0)
    `).bind(...joinedBindings).first<CountRow>(),
    db.prepare(`
      WITH ordered AS (
        SELECT attempt.command_id, attempt.event_type, attempt.to_status,
          attempt.claim_count, attempt.attempt_count, attempt.occurred_at,
          ROW_NUMBER() OVER (
            PARTITION BY attempt.command_id ORDER BY attempt.sequence
          ) AS event_number,
          LAG(attempt.claim_count) OVER (
            PARTITION BY attempt.command_id ORDER BY attempt.sequence
          ) AS previous_claim_count,
          LAG(attempt.attempt_count) OVER (
            PARTITION BY attempt.command_id ORDER BY attempt.sequence
          ) AS previous_attempt_count,
          LAG(attempt.occurred_at) OVER (
            PARTITION BY attempt.command_id ORDER BY attempt.sequence
          ) AS previous_time
        FROM workflow_command_attempt_events attempt
        JOIN workflow_commands command ON command.id = attempt.command_id
        WHERE 1 = 1 ${joinedCommandScope}
      ), history_anomalies AS (
        SELECT command_id FROM ordered
        WHERE (event_number = 1 AND event_type <> 'QUEUED')
          OR claim_count < COALESCE(previous_claim_count, 0)
          OR attempt_count < COALESCE(previous_attempt_count, 0)
          OR occurred_at < COALESCE(previous_time, 0)
      ), latest AS (
        SELECT attempt.command_id, attempt.to_status,
          attempt.claim_count, attempt.attempt_count,
          ROW_NUMBER() OVER (
            PARTITION BY attempt.command_id ORDER BY attempt.sequence DESC
          ) AS latest_number
        FROM workflow_command_attempt_events attempt
        JOIN workflow_commands command ON command.id = attempt.command_id
        WHERE 1 = 1 ${joinedCommandScope}
      ), latest_anomalies AS (
        SELECT command.id
        FROM workflow_commands command
        LEFT JOIN latest
          ON latest.command_id = command.id AND latest.latest_number = 1
        WHERE 1 = 1 ${joinedCommandScope}
          AND (
            latest.command_id IS NULL
            OR latest.to_status <> command.status
            OR latest.claim_count <> command.claim_count
            OR latest.attempt_count <> command.attempt_count
          )
      )
      SELECT (
        SELECT COUNT(DISTINCT command_id) FROM history_anomalies
      ) + (
        SELECT COUNT(*) FROM latest_anomalies
      ) AS count
    `).bind(...joinedBindings, ...joinedBindings, ...joinedBindings)
      .first<CountRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM workflow_commands command
      WHERE 1 = 1 ${joinedCommandScope}
        AND (
          (command.status = 'SUCCEEDED' AND NOT EXISTS (
            SELECT 1 FROM workflow_state_events event
            WHERE event.command_id = command.id
              AND event.event_type = 'COMMAND_SUCCEEDED'
              AND event.to_state = command.success_state
          ))
          OR (command.status = 'REJECTED' AND NOT EXISTS (
            SELECT 1 FROM workflow_state_events event
            WHERE event.command_id = command.id
              AND event.event_type = 'COMMAND_REJECTED'
              AND event.to_state = command.rejection_state
          ))
          OR (command.status = 'CANCELLED' AND NOT EXISTS (
            SELECT 1 FROM workflow_state_events event
            WHERE event.command_id = command.id
              AND event.event_type = 'COMMAND_CANCELLED'
              AND event.to_state = command.rejection_state
          ))
          OR (command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
            AND NOT EXISTS (
              SELECT 1 FROM workflow_state_events event
              WHERE event.command_id = command.id
                AND event.event_type = 'MANUAL_REVIEW_REQUIRED'
                AND event.to_state = 'MANUAL_REVIEW'
            ))
          OR (command.runtime_mode <> 'DEMO'
            AND command.status IN ('SUCCEEDED', 'REJECTED')
            AND NOT EXISTS (
              SELECT 1 FROM workflow_domain_projections projection
              WHERE projection.command_id = command.id
                AND projection.workflow_type = command.workflow_type
                AND projection.aggregate_id = command.aggregate_id
                AND projection.command_status = command.status
                AND projection.evidence_sha256 = command.result_sha256
                AND projection.projected_at = command.updated_at
            ))
          OR (
            command.runtime_mode <> 'DEMO'
            AND command.workflow_type IN ('ORDER', 'EXCHANGE_TRADE')
            AND command.command_type = 'PAYMENT_AUTHORIZE'
            AND command.status IN (
              'SUCCEEDED', 'REJECTED', 'RECONCILIATION_REQUIRED', 'DEAD_LETTER'
            )
            AND (
              NOT EXISTS (
                SELECT 1 FROM workflow_domain_projections projection
                WHERE projection.command_id = command.id
                  AND projection.workflow_type = command.workflow_type
                  AND projection.aggregate_id = command.aggregate_id
                  AND projection.command_status = command.status
                  AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
                  AND projection.projected_at = command.updated_at
              )
              OR NOT (
                (command.workflow_type = 'ORDER' AND EXISTS (
                  SELECT 1
                  FROM commerce_orders orders
                  JOIN order_allocations allocation ON allocation.order_id = orders.id
                  WHERE orders.id = command.aggregate_id
                    AND (
                      (command.status = 'SUCCEEDED'
                        AND orders.status IN ('AUTHORIZED', 'WAREHOUSE_HOLD_PENDING')
                        AND orders.payment_authorization_ref = command.provider_reference
                        AND orders.payment_authorization_expires_at > command.updated_at
                        AND orders.failure_code IS NULL
                        AND allocation.state = 'ESCROWED'
                        AND COALESCE((
                          SELECT SUM(balance.sealed_boxes)
                          FROM custody_lot_balances balance
                          JOIN custody_accounts escrow ON escrow.id = balance.account_id
                          WHERE escrow.account_type = 'ORDER_ESCROW'
                            AND escrow.entity_type = 'order'
                            AND escrow.entity_id = orders.id
                        ), 0) = orders.quantity
                        AND EXISTS (
                          SELECT 1 FROM payment_events payment
                          WHERE payment.order_id = orders.id
                            AND payment.event_type = 'AUTHORIZED'
                            AND payment.provider_reference = command.provider_reference
                            AND payment.amount_cents = orders.amount_cents
                        ))
                      OR (command.status = 'REJECTED'
                        AND orders.status = 'DECLINED'
                        AND orders.payment_authorization_ref IS NULL
                        AND orders.payment_authorization_expires_at IS NULL
                        AND orders.failure_code = command.last_error_code
                        AND allocation.state = 'RELEASED'
                        AND COALESCE((
                          SELECT SUM(balance.sealed_boxes)
                          FROM custody_lot_balances balance
                          JOIN custody_accounts escrow ON escrow.id = balance.account_id
                          WHERE escrow.account_type = 'ORDER_ESCROW'
                            AND escrow.entity_type = 'order'
                            AND escrow.entity_id = orders.id
                        ), 0) = 0
                        AND COALESCE((
                          SELECT SUM(original.quantity)
                          FROM custody_lot_transfers original
                          WHERE original.correlation_type = 'ORDER_ESCROW'
                            AND original.correlation_id = orders.id
                            AND original.reversal_of_id IS NULL
                        ), 0) = orders.quantity
                        AND NOT EXISTS (
                          SELECT 1 FROM custody_lot_transfers original
                          WHERE original.correlation_type = 'ORDER_ESCROW'
                            AND original.correlation_id = orders.id
                            AND original.reversal_of_id IS NULL
                            AND NOT EXISTS (
                              SELECT 1 FROM custody_lot_transfers reversal
                              WHERE reversal.reversal_of_id = original.id
                            )
                        ))
                      OR (command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
                        AND orders.status = 'MANUAL_REVIEW'
                        AND orders.payment_authorization_ref IS NULL
                        AND orders.payment_authorization_expires_at IS NULL
                        AND orders.failure_code = command.last_error_code
                        AND allocation.state = 'ESCROWED'
                        AND COALESCE((
                          SELECT SUM(balance.sealed_boxes)
                          FROM custody_lot_balances balance
                          JOIN custody_accounts escrow ON escrow.id = balance.account_id
                          WHERE escrow.account_type = 'ORDER_ESCROW'
                            AND escrow.entity_type = 'order'
                            AND escrow.entity_id = orders.id
                        ), 0) = orders.quantity)
                    )
                ))
                OR (command.workflow_type = 'EXCHANGE_TRADE' AND EXISTS (
                  SELECT 1 FROM exchange_trades trade
                  WHERE trade.id = command.aggregate_id
                    AND (
                      (command.status = 'SUCCEEDED'
                        AND EXISTS (
                          SELECT 1
                          FROM exchange_settlement_states settlement
                          JOIN exchange_payment_events payment
                            ON payment.trade_id = settlement.trade_id
                            AND payment.command_id = command.id
                            AND payment.event_type = 'AUTHORIZED'
                          WHERE settlement.trade_id = trade.id
                            AND settlement.authorization_command_id = command.id
                            AND settlement.authorization_reference = command.provider_reference
                            AND payment.provider_reference = command.provider_reference
                            AND payment.amount_cents = trade.total_cents
                            AND payment.evidence_sha256 = command.result_sha256
                            AND settlement.state IN (
                              'CAPTURE_PENDING', 'VOID_PENDING',
                              'SETTLED', 'FAILED_RELEASED', 'MANUAL_REVIEW'
                            )
                        )
                        AND (
                          (trade.status = 'PROCESSING'
                            AND EXISTS (
                              SELECT 1 FROM exchange_settlement_states settlement
                              WHERE settlement.trade_id = trade.id
                                AND settlement.state IN ('CAPTURE_PENDING', 'VOID_PENDING')
                            )
                            AND COALESCE((
                              SELECT SUM(balance.sealed_boxes)
                              FROM custody_lot_balances balance
                              JOIN custody_accounts escrow ON escrow.id = balance.account_id
                              WHERE escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
                                AND escrow.entity_type = 'exchange_trade'
                                AND escrow.entity_id = trade.id
                            ), 0) = trade.quantity
                            AND NOT EXISTS (
                              SELECT 1 FROM exchange_custody_movements movement
                              WHERE movement.trade_id = trade.id
                            )
                            AND NOT EXISTS (
                              SELECT 1 FROM payout_liabilities liability
                              WHERE liability.source_type = 'EXCHANGE_TRADE'
                                AND liability.source_id = trade.id
                            ))
                          OR (trade.status = 'ALLOCATED'
                            AND trade.failure_code IS NULL
                            AND EXISTS (
                              SELECT 1
                              FROM exchange_settlement_states settlement
                              JOIN workflow_commands capture
                                ON capture.id = settlement.capture_command_id
                              JOIN exchange_payment_events payment
                                ON payment.trade_id = trade.id
                                AND payment.command_id = capture.id
                                AND payment.event_type = 'CAPTURED'
                              JOIN payout_liabilities liability
                                ON liability.source_type = 'EXCHANGE_TRADE'
                                AND liability.source_id = trade.id
                              WHERE settlement.trade_id = trade.id
                                AND settlement.state = 'SETTLED'
                                AND settlement.capture_reference = capture.provider_reference
                                AND trade.payment_reference = capture.provider_reference
                                AND length(trim(trade.payment_provider)) BETWEEN 2 AND 120
                                AND capture.command_type = 'PAYMENT_CAPTURE'
                                AND capture.status = 'SUCCEEDED'
                                AND payment.provider_reference = capture.provider_reference
                                AND payment.amount_cents = trade.total_cents
                                AND payment.evidence_sha256 = capture.result_sha256
                                AND liability.originating_command_id = capture.id
                                AND liability.buyer_amount_cents = trade.total_cents
                                AND liability.gross_amount_cents = trade.merchandise_subtotal_cents
                                AND liability.commission_cents = trade.commission_cents
                                AND liability.amount_cents = trade.seller_proceeds_cents
                                AND liability.status = 'RECORDED'
                                AND liability.payout_command_id IS NULL
                            )
                            AND COALESCE((
                              SELECT SUM(balance.sealed_boxes)
                              FROM custody_lot_balances balance
                              JOIN custody_accounts escrow ON escrow.id = balance.account_id
                              WHERE escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
                                AND escrow.entity_type = 'exchange_trade'
                                AND escrow.entity_id = trade.id
                            ), 0) = 0
                            AND COALESCE((
                              SELECT SUM(transfer.quantity)
                              FROM custody_lot_transfers transfer
                              JOIN custody_accounts source ON source.id = transfer.from_account_id
                              JOIN custody_accounts destination ON destination.id = transfer.to_account_id
                              WHERE transfer.correlation_type = 'EXCHANGE_TRADE'
                                AND transfer.correlation_id = trade.id
                                AND transfer.reversal_of_id IS NULL
                                AND source.account_type = 'EXCHANGE_TRADE_ESCROW'
                                AND source.entity_type = 'exchange_trade'
                                AND source.entity_id = trade.id
                                AND destination.account_type = 'MEMBER_AVAILABLE'
                                AND destination.member_id = trade.buyer_member_id
                                AND destination.warehouse_code = trade.warehouse_code
                            ), 0) = trade.quantity
                            AND (SELECT COUNT(*) FROM exchange_custody_movements movement
                              WHERE movement.trade_id = trade.id
                                AND movement.movement_type = 'EXCHANGE_RECEIPT'
                                AND movement.member_id = trade.buyer_member_id
                                AND movement.quantity_delta = trade.quantity) = 1
                            AND (SELECT COUNT(*) FROM exchange_custody_movements movement
                              WHERE movement.trade_id = trade.id
                                AND movement.movement_type = 'EXCHANGE_RELEASE'
                                AND movement.quantity_delta = -trade.quantity) = 1)
                          OR (trade.status = 'FAILED_RELEASED'
                            AND EXISTS (
                              SELECT 1 FROM exchange_settlement_states settlement
                              WHERE settlement.trade_id = trade.id
                                AND settlement.state = 'FAILED_RELEASED'
                            ))
                          OR (trade.status = 'MANUAL_REVIEW'
                            AND EXISTS (
                              SELECT 1 FROM exchange_settlement_states settlement
                              WHERE settlement.trade_id = trade.id
                                AND settlement.state = 'MANUAL_REVIEW'
                            ))
                        ))
                      OR (command.status = 'REJECTED'
                        AND trade.status = 'FAILED_RELEASED'
                        AND trade.payment_reference = command.provider_reference
                        AND length(trim(trade.payment_provider)) BETWEEN 2 AND 120
                        AND trade.failure_code = command.last_error_code
                        AND COALESCE((
                          SELECT SUM(balance.sealed_boxes)
                          FROM custody_lot_balances balance
                          JOIN custody_accounts escrow ON escrow.id = balance.account_id
                          WHERE escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
                            AND escrow.entity_type = 'exchange_trade'
                            AND escrow.entity_id = trade.id
                        ), 0) = 0
                        AND COALESCE((
                          SELECT SUM(original.quantity)
                          FROM custody_lot_transfers original
                          WHERE original.correlation_type = 'EXCHANGE_TRADE_ESCROW'
                            AND original.correlation_id = trade.id
                            AND original.reversal_of_id IS NULL
                        ), 0) = trade.quantity
                        AND NOT EXISTS (
                          SELECT 1 FROM custody_lot_transfers original
                          WHERE original.correlation_type = 'EXCHANGE_TRADE_ESCROW'
                            AND original.correlation_id = trade.id
                            AND original.reversal_of_id IS NULL
                            AND NOT EXISTS (
                              SELECT 1 FROM custody_lot_transfers reversal
                              WHERE reversal.reversal_of_id = original.id
                            )
                        )
                        AND NOT EXISTS (
                          SELECT 1 FROM exchange_custody_movements movement
                          WHERE movement.trade_id = trade.id
                        ))
                      OR (command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
                        AND trade.status = 'MANUAL_REVIEW'
                        AND trade.payment_reference IS command.provider_reference
                        AND ((trade.payment_reference IS NULL AND trade.payment_provider IS NULL)
                          OR (trade.payment_reference IS NOT NULL
                            AND length(trim(trade.payment_provider)) BETWEEN 2 AND 120))
                        AND trade.failure_code = command.last_error_code
                        AND COALESCE((
                          SELECT SUM(balance.sealed_boxes)
                          FROM custody_lot_balances balance
                          JOIN custody_accounts escrow ON escrow.id = balance.account_id
                          WHERE escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
                            AND escrow.entity_type = 'exchange_trade'
                            AND escrow.entity_id = trade.id
                        ), 0) = trade.quantity
                        AND NOT EXISTS (
                          SELECT 1 FROM exchange_custody_movements movement
                          WHERE movement.trade_id = trade.id
                        ))
                    )
                ))
              )
            )
          )
        )
    `).bind(...joinedBindings).first<CountRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count FROM (
        SELECT provider_key, provider_reference, command_type
        FROM workflow_commands
        WHERE provider_reference IS NOT NULL
          ${throughBusinessDate ? "AND business_date <= ?" : ""}
        GROUP BY provider_key, provider_reference, command_type
        HAVING COUNT(*) > 1
      )
    `).bind(...commandBindings).first<CountRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM workflow_commands command
      WHERE 1 = 1 ${joinedCommandScope}
        AND command.status = 'SUCCEEDED'
        AND command.provider_key <> 'INTERNAL'
        AND NOT (
          (command.workflow_type = 'ORDER'
            AND command.command_type IN (
              'PAYMENT_AUTHORIZE', 'PAYMENT_CAPTURE', 'PAYMENT_VOID', 'PAYMENT_REFUND'
            )
            AND EXISTS (
              SELECT 1
              FROM payment_events payment
              JOIN commerce_orders order_record ON order_record.id = payment.order_id
              WHERE order_record.id = command.aggregate_id
                AND payment.provider_reference = command.provider_reference
                AND payment.amount_cents = order_record.amount_cents
                AND payment.event_type = CASE command.command_type
                  WHEN 'PAYMENT_AUTHORIZE' THEN 'AUTHORIZED'
                  WHEN 'PAYMENT_CAPTURE' THEN 'CAPTURED'
                  WHEN 'PAYMENT_VOID' THEN 'VOIDED'
                  WHEN 'PAYMENT_REFUND' THEN 'REFUNDED'
                END
            ))
          OR (command.workflow_type = 'EXCHANGE_TRADE'
            AND command.command_type IN (
              'PAYMENT_AUTHORIZE', 'PAYMENT_CAPTURE', 'PAYMENT_VOID', 'PAYMENT_REFUND'
            )
            AND EXISTS (
              SELECT 1
              FROM workflow_domain_projections projection
              JOIN exchange_trades trade ON trade.id = command.aggregate_id
              JOIN exchange_payment_events payment
                ON payment.trade_id = trade.id AND payment.command_id = command.id
              WHERE projection.command_id = command.id
                AND projection.workflow_type = command.workflow_type
                AND projection.aggregate_id = command.aggregate_id
                AND projection.command_status = 'SUCCEEDED'
                AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
                AND projection.projected_at = command.updated_at
                AND payment.provider_reference = command.provider_reference
                AND payment.evidence_sha256 = command.result_sha256
                AND payment.event_type = CASE command.command_type
                  WHEN 'PAYMENT_AUTHORIZE' THEN 'AUTHORIZED'
                  WHEN 'PAYMENT_CAPTURE' THEN 'CAPTURED'
                  WHEN 'PAYMENT_VOID' THEN 'VOIDED'
                  WHEN 'PAYMENT_REFUND' THEN 'REFUNDED'
                END
                AND payment.amount_cents = trade.total_cents
                AND (command.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND')
                  OR trade.total_cents = command.amount_cents)
            ))
          OR (command.workflow_type = 'MEMBER_PAYOUT'
            AND command.command_type = 'PAYOUT_CREATE'
            AND EXISTS (
              SELECT 1
              FROM payout_liabilities liability
              JOIN workflow_domain_projections projection
                ON projection.command_id = command.id
              JOIN workflow_provider_outcomes outcome
                ON outcome.command_id = command.id
                AND outcome.provider_key = 'PAYOUTS'
                AND outcome.outcome_kind = 'SUCCEEDED'
              WHERE liability.id = command.aggregate_id
                AND liability.payout_command_id = command.id
                AND liability.status = 'RELEASED'
                AND liability.beneficiary_member_id IS command.actor_member_id
                AND liability.amount_cents = command.amount_cents
                AND liability.currency = command.currency
                AND liability.runtime_mode = command.runtime_mode
                AND projection.command_status = 'SUCCEEDED'
                AND projection.evidence_sha256 = command.result_sha256
                AND outcome.provider_reference = command.provider_reference
                AND outcome.result_sha256 = command.result_sha256
            ))
          OR (command.provider_key = 'WAREHOUSE'
            AND command.command_type IN (
              'WAREHOUSE_HOLD_CREATE', 'WAREHOUSE_HOLD_RELEASE',
              'WAREHOUSE_CUSTODY_CONFIRM'
            )
            AND EXISTS (
              SELECT 1 FROM workflow_domain_projections projection
              WHERE projection.command_id = command.id
                AND projection.workflow_type = command.workflow_type
                AND projection.aggregate_id = command.aggregate_id
                AND projection.command_status = 'SUCCEEDED'
                AND projection.evidence_sha256 = command.result_sha256
                AND projection.projected_at = command.updated_at
            ))
        )
    `).bind(...joinedBindings).first<CountRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM workflow_commands command
      WHERE 1 = 1 ${joinedCommandScope}
        AND command.provider_key <> 'INTERNAL'
        AND command.status IN ('SUCCEEDED', 'REJECTED')
        AND NOT EXISTS (
          SELECT 1 FROM workflow_provider_outcomes outcome
          WHERE outcome.command_id = command.id
            AND outcome.provider_key = command.provider_key
            AND outcome.claim_count = command.claim_count
            AND outcome.attempt_count = command.attempt_count
            AND outcome.outcome_kind = command.status
            AND outcome.provider_reference IS command.provider_reference
            AND outcome.result_json IS command.result_json
            AND outcome.result_sha256 IS command.result_sha256
            AND outcome.error_code IS command.last_error_code
        )
    `).bind(...joinedBindings).first<CountRow>(),
    db.prepare(`
      SELECT outcome.command_id AS commandId, outcome.source_type AS sourceType,
        outcome.provider_key AS providerKey,
        outcome.provider_reference AS providerReference,
        outcome.outcome_kind AS outcomeKind, outcome.result_json AS resultJson,
        outcome.result_sha256 AS resultSha256, outcome.error_code AS errorCode,
        outcome.reason_code AS reasonCode,
        outcome.outcome_evidence_sha256 AS outcomeEvidenceSha256
      FROM workflow_provider_outcomes outcome
      JOIN workflow_commands command ON command.id = outcome.command_id
      WHERE 1 = 1 ${joinedCommandScope}
    `).bind(...joinedBindings).all<ProviderOutcomeEvidenceRow>(),
    db.prepare(`
      SELECT
        COALESCE(SUM(CASE
          WHEN verification_evidence_sha256 IS NULL
            OR signature_verified_at IS NULL
          THEN 1 ELSE 0 END), 0) AS unverifiedWebhookCount,
        COALESCE(SUM(CASE
          WHEN status <> 'PROCESSED' THEN 1 ELSE 0 END), 0)
          AS unresolvedWebhookCount
      FROM integration_webhook_inbox
    `).first<{ unverifiedWebhookCount: number; unresolvedWebhookCount: number }>(),
    db.prepare(`
      SELECT payload_json AS payloadJson, payload_sha256 AS payloadSha256
      FROM integration_webhook_inbox
    `).all<WebhookPayloadRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM integration_webhook_inbox inbox
      WHERE
        (SELECT COUNT(*) FROM provider_webhook_raw_evidence raw
          WHERE raw.inbox_id = inbox.id
            AND raw.provider_key = inbox.provider_key
            AND raw.external_event_id = inbox.external_event_id) < 1
        OR EXISTS (
          SELECT 1 FROM provider_webhook_raw_evidence raw
          WHERE raw.inbox_id = inbox.id
            AND (SELECT COUNT(*) FROM workflow_webhook_deliveries delivery
              WHERE delivery.raw_evidence_id = raw.id
                AND delivery.inbox_id = inbox.id) <> 1
        )
        OR EXISTS (
          SELECT 1 FROM workflow_webhook_deliveries delivery
          WHERE delivery.inbox_id = inbox.id
            AND delivery.resolution <> 'CONFLICT'
            AND (delivery.incoming_event_type <> inbox.event_type
              OR delivery.incoming_correlation_key IS NOT inbox.correlation_key
              OR delivery.incoming_payload_sha256 <> inbox.payload_sha256)
        )
        OR EXISTS (
          SELECT 1 FROM workflow_webhook_resolution_events resolution
          JOIN workflow_webhook_deliveries delivery
            ON delivery.id = resolution.delivery_id
          WHERE resolution.inbox_id = inbox.id
            AND (delivery.inbox_id <> inbox.id
              OR resolution.outcome_evidence_sha256 <> delivery.outcome_evidence_sha256)
        )
        OR EXISTS (
          SELECT 1 FROM workflow_webhook_resolution_events resolution
          WHERE resolution.inbox_id = inbox.id
            AND resolution.resolution IN ('CONFLICT', 'RECONCILIATION_REQUIRED')
        )
        OR (inbox.status = 'PROCESSED' AND (
          inbox.processed_at IS NULL
          OR inbox.last_error_code IS NOT NULL
          OR NOT EXISTS (
            SELECT 1 FROM workflow_webhook_resolution_events resolution
            WHERE resolution.inbox_id = inbox.id
              AND resolution.resolution IN ('OBSERVED', 'APPLIED', 'DUPLICATE')
          )
        ))
        OR EXISTS (
          SELECT 1
          FROM workflow_webhook_resolution_events resolution
          JOIN workflow_webhook_deliveries delivery
            ON delivery.id = resolution.delivery_id
          LEFT JOIN workflow_provider_outcomes outcome
            ON outcome.id = resolution.provider_outcome_id
            AND outcome.webhook_delivery_id = delivery.id
          LEFT JOIN workflow_commands command ON command.id = resolution.command_id
          WHERE resolution.inbox_id = inbox.id
            AND resolution.resolution = 'APPLIED'
            AND (
              outcome.id IS NULL
              OR command.id IS NULL
              OR command.status <> outcome.outcome_kind
              OR command.result_sha256 <> outcome.result_sha256
              OR command.provider_reference IS NOT outcome.provider_reference
              OR NOT EXISTS (
                SELECT 1 FROM workflow_domain_projections projection
                WHERE projection.command_id = command.id
                  AND projection.command_status = command.status
                  AND projection.evidence_sha256 = outcome.result_sha256
                  AND projection.projection_token = resolution.projection_token
              )
              OR NOT EXISTS (
                SELECT 1 FROM workflow_state_events state_event
                WHERE state_event.command_id = command.id
                  AND state_event.webhook_inbox_id = inbox.id
                  AND state_event.source_type = 'WEBHOOK'
                  AND state_event.evidence_sha256 = outcome.result_sha256
              )
            )
        )
    `).first<CountRow>(),
    db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END), 0)
          AS pendingOutboxCount,
        COALESCE(SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END), 0)
          AS failedOutboxCount,
        COALESCE(SUM(CASE WHEN status = 'DEAD_LETTER' THEN 1 ELSE 0 END), 0)
          AS deadLetterOutboxCount,
        COALESCE(SUM(CASE
          WHEN status = 'PROCESSING' AND lease_expires_at > ?
          THEN 1 ELSE 0 END), 0) AS liveProcessingOutboxCount,
        COALESCE(SUM(CASE
          WHEN status = 'PROCESSING'
            AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
          THEN 1 ELSE 0 END), 0) AS staleProcessingOutboxCount,
        COALESCE(SUM(CASE WHEN status = 'PUBLISHED' THEN 1 ELSE 0 END), 0)
          AS publishedOutboxCount,
        COALESCE(SUM(CASE WHEN
          (status = 'PROCESSING' AND (
            payload_sha256 IS NULL
            OR length(trim(COALESCE(lease_owner, ''))) NOT BETWEEN 3 AND 120
            OR length(COALESCE(lease_token_sha256, '')) <> 64
            OR lease_token_sha256 GLOB '*[^0-9a-f]*'
            OR lease_expires_at IS NULL
            OR state_updated_at IS NULL
            OR lease_expires_at <= state_updated_at
            OR published_at IS NOT NULL
            OR last_error_code IS NOT NULL
          ))
          OR (status <> 'PROCESSING' AND (
            lease_owner IS NOT NULL
            OR lease_token_sha256 IS NOT NULL
            OR lease_expires_at IS NOT NULL
          ))
          OR (status = 'PUBLISHED' AND (
            published_at IS NULL OR last_error_code IS NOT NULL
          ))
          OR (status IN ('FAILED', 'DEAD_LETTER') AND (
            published_at IS NOT NULL
            OR length(trim(COALESCE(last_error_code, ''))) NOT BETWEEN 3 AND 80
          ))
          OR (status = 'PENDING' AND (
            published_at IS NOT NULL OR last_error_code IS NOT NULL
          ))
          THEN 1 ELSE 0 END), 0) AS outboxStateAnomalyCount
      FROM integration_outbox
    `).bind(now, now).first<OutboxCounterRow>(),
    db.prepare(`
      SELECT payload_json AS payloadJson, payload_sha256 AS payloadSha256
      FROM integration_outbox
    `).all<OutboxPayloadRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM integration_outbox outbox
      WHERE (
        outbox.attempt_count <> (
          SELECT COUNT(*) FROM integration_outbox_attempt_events attempt
          WHERE attempt.outbox_id = outbox.id
            AND attempt.event_type IN ('CLAIMED', 'LEASE_RECLAIMED')
        )
        OR (outbox.status = 'PENDING' AND (
          outbox.attempt_count <> 0
          OR EXISTS (
            SELECT 1 FROM integration_outbox_attempt_events attempt
            WHERE attempt.outbox_id = outbox.id
          )
        ))
        OR (outbox.status <> 'PENDING' AND NOT EXISTS (
          SELECT 1 FROM integration_outbox_attempt_events latest
          WHERE latest.outbox_id = outbox.id
            AND latest.attempt_count = outbox.attempt_count
            AND latest.evidence_sha256 = outbox.payload_sha256
            AND latest.event_type = CASE outbox.status
              WHEN 'PROCESSING' THEN CASE WHEN EXISTS (
                SELECT 1 FROM integration_outbox_attempt_events reclaimed
                WHERE reclaimed.outbox_id = outbox.id
                  AND reclaimed.attempt_count = outbox.attempt_count
                  AND reclaimed.event_type = 'LEASE_RECLAIMED'
              ) THEN 'LEASE_RECLAIMED' ELSE 'CLAIMED' END
              WHEN 'PUBLISHED' THEN 'PUBLISHED'
              WHEN 'FAILED' THEN 'FAILED'
              WHEN 'DEAD_LETTER' THEN 'DEAD_LETTER'
            END
        ))
      )
    `).first<CountRow>(),
    db.prepare(`
      SELECT COUNT(*) AS count
      FROM integration_projection_effects effect
      JOIN integration_outbox outbox ON outbox.id = effect.outbox_id
      WHERE effect.payload_sha256 <> outbox.payload_sha256
    `).first<CountRow>(),
  ]);

  const counters = counterRow ?? {
    pendingCommandCount: 0,
    retryWaitCommandCount: 0,
    liveInFlightCommandCount: 0,
    staleInFlightCommandCount: 0,
    waitingProviderCommandCount: 0,
    unknownOutcomeCommandCount: 0,
    deadLetterCommandCount: 0,
  };
  const pendingCommandCount = count(counters.pendingCommandCount);
  const retryWaitCommandCount = count(counters.retryWaitCommandCount);
  const liveInFlightCommandCount = count(counters.liveInFlightCommandCount);
  const staleInFlightCommandCount = count(counters.staleInFlightCommandCount);
  const waitingProviderCommandCount = count(counters.waitingProviderCommandCount);
  const unknownOutcomeCommandCount = count(counters.unknownOutcomeCommandCount);
  const deadLetterCommandCount = count(counters.deadLetterCommandCount);
  const [
    unsafePayloadRowCount,
    payloadHealth,
    providerOutcomeMismatchCount,
    webhookPayloadMismatchCount,
  ] = await Promise.all([
    evidenceMismatchCount(evidenceRows.results ?? []),
    outboxPayloadHealth(outboxPayloadRows.results ?? []),
    providerOutcomeEvidenceMismatchCount(providerOutcomeRows.results ?? []),
    webhookPayloadHashMismatchCount(webhookPayloadRows.results ?? []),
  ]);
  const workflowEventChainAnomalyCount = count(stateChainRow?.count);
  const attemptChainAnomalyCount = count(attemptChainRow?.count);
  const workflowProjectionMismatchCount = count(projectionRow?.count);
  const duplicateEffectAnomalyCount = count(duplicateRow?.count);
  const providerEvidenceMismatchCount = count(providerRow?.count)
    + count(providerTerminalRow?.count)
    + providerOutcomeMismatchCount;
  const outboxCounters = outboxCounterRow ?? {
    pendingOutboxCount: 0,
    failedOutboxCount: 0,
    deadLetterOutboxCount: 0,
    liveProcessingOutboxCount: 0,
    staleProcessingOutboxCount: 0,
    publishedOutboxCount: 0,
    outboxStateAnomalyCount: 0,
  };
  const pendingOutboxCount = count(outboxCounters.pendingOutboxCount);
  const failedOutboxCount = count(outboxCounters.failedOutboxCount);
  const deadLetterOutboxCount = count(outboxCounters.deadLetterOutboxCount);
  const liveProcessingOutboxCount = count(outboxCounters.liveProcessingOutboxCount);
  const staleProcessingOutboxCount = count(outboxCounters.staleProcessingOutboxCount);
  const publishedOutboxCount = count(outboxCounters.publishedOutboxCount);
  const outboxStateAnomalyCount = count(outboxCounters.outboxStateAnomalyCount);
  const outboxAttemptChainAnomalyCount = count(outboxAttemptRow?.count);
  const outboxProjectionEffectMismatchCount = count(outboxEffectRow?.count);
  const outboxIntegrityExceptionCount = payloadHealth.malformedOutboxPayloadCount
    + payloadHealth.unhashedOutboxPayloadCount
    + payloadHealth.outboxPayloadHashMismatchCount
    + outboxStateAnomalyCount
    + outboxAttemptChainAnomalyCount
    + outboxProjectionEffectMismatchCount;
  const webhookEvidenceChainAnomalyCount = count(webhookEvidenceRow?.count);
  const webhookIntegrityExceptionCount = webhookPayloadMismatchCount
    + webhookEvidenceChainAnomalyCount;

  return {
    throughBusinessDate,
    pendingCommandCount,
    retryWaitCommandCount,
    liveInFlightCommandCount,
    staleInFlightCommandCount,
    waitingProviderCommandCount,
    unknownOutcomeCommandCount,
    deadLetterCommandCount,
    unresolvedCommandCount: pendingCommandCount
      + retryWaitCommandCount
      + liveInFlightCommandCount
      + staleInFlightCommandCount
      + waitingProviderCommandCount
      + unknownOutcomeCommandCount
      + deadLetterCommandCount,
    unsafePayloadRowCount,
    workflowEventChainAnomalyCount,
    attemptChainAnomalyCount,
    workflowProjectionMismatchCount,
    duplicateEffectAnomalyCount,
    workflowIntegrityExceptionCount: unsafePayloadRowCount
      + workflowEventChainAnomalyCount
      + attemptChainAnomalyCount
      + workflowProjectionMismatchCount
      + duplicateEffectAnomalyCount,
    providerOutcomeEvidenceMismatchCount: providerOutcomeMismatchCount,
    providerEvidenceMismatchCount,
    unverifiedWebhookCount: count(webhookRow?.unverifiedWebhookCount),
    unresolvedWebhookCount: count(webhookRow?.unresolvedWebhookCount),
    webhookPayloadHashMismatchCount: webhookPayloadMismatchCount,
    webhookEvidenceChainAnomalyCount,
    webhookIntegrityExceptionCount,
    pendingOutboxCount,
    failedOutboxCount,
    deadLetterOutboxCount,
    liveProcessingOutboxCount,
    staleProcessingOutboxCount,
    publishedOutboxCount,
    unresolvedOutboxCount: pendingOutboxCount
      + failedOutboxCount
      + deadLetterOutboxCount
      + liveProcessingOutboxCount
      + staleProcessingOutboxCount,
    ...payloadHealth,
    outboxStateAnomalyCount,
    outboxAttemptChainAnomalyCount,
    outboxProjectionEffectMismatchCount,
    outboxIntegrityExceptionCount,
  };
}
