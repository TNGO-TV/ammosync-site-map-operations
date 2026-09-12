const QA_QUARANTINE_SCENARIO = "FORCE_VERIFICATION_EXCEPTION_WITH_QUARANTINE";
const QA_ARM_ACTION = "PRIVATE_EXCHANGE_QA_SCENARIO_ARMED";
const QA_QUARANTINE_ACTION = "PRIVATE_EXCHANGE_QA_ESCROW_QUARANTINED";
const QA_QUARANTINE_REASON = "QA_CONTROLLED_QUARANTINE";
const QA_EXCEPTION_FAILURE_CODE = "QA_CONTROLLED_AUTOMATED_EXCEPTION";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type QuarantineContext = {
  lotId: string;
};

type ExistingQuarantine = {
  evidenceSha256: string;
  lotId: string;
  reasonCode: string;
  sourceType: string;
  verificationStatus: string;
};

export type PrivateExchangeQaQuarantineResult = {
  quarantined: true;
  replayed: boolean;
};

export class PrivateExchangeQaStoreError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(
    code = "PRIVATE_EXCHANGE_QA_QUARANTINE_REJECTED",
    message = "The controlled QA quarantine could not be applied.",
    status = 409,
  ) {
    super(message);
    this.name = "PrivateExchangeQaStoreError";
    this.code = code;
    this.status = status;
  }
}

export async function quarantinePrivateExchangeQaEscrow(input: {
  db: D1Database;
  directiveId: string;
  requestId: string;
  tradeId: string;
}): Promise<PrivateExchangeQaQuarantineResult> {
  assertUuid(input.directiveId);
  assertUuid(input.requestId);
  assertUuid(input.tradeId);

  const dedupeKey = quarantineDedupeKey(input.tradeId);
  const replay = await loadValidReplay(input.db, {
    dedupeKey,
    directiveId: input.directiveId,
    tradeId: input.tradeId,
  });
  if (replay) return { quarantined: true, replayed: true };

  const context = await loadQuarantineContext(input.db, input);
  if (!context) throw new PrivateExchangeQaStoreError();

  const evidenceSha256 = await quarantineEvidenceSha256({
    dedupeKey,
    directiveId: input.directiveId,
    lotId: context.lotId,
    tradeId: input.tradeId,
  });
  const directiveSha256 = await sha256(input.directiveId);
  const auditDetail = JSON.stringify({
    directiveSha256,
    evidenceSha256,
    externalProviderWrites: false,
    realFundsMoved: false,
    reasonCode: QA_QUARANTINE_REASON,
    scenario: QA_QUARANTINE_SCENARIO,
  });
  const occurredAt = Math.floor(Date.now() / 1000);

  try {
    await input.db.batch([
      input.db.prepare(`
        INSERT INTO sealed_inventory_lot_events (
          id, lot_id, dedupe_key, verification_status, source_type,
          evidence_sha256, reason_code, occurred_at
        ) VALUES (?, ?, ?, 'QUARANTINED', 'SYSTEM', ?, ?, ?)
      `).bind(
        crypto.randomUUID(),
        context.lotId,
        dedupeKey,
        evidenceSha256,
        QA_QUARANTINE_REASON,
        occurredAt,
      ),
      input.db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) VALUES (
          ?, ?, NULL, 'SYSTEM', ?, 'exchange_trade',
          (
            SELECT trade.id
            FROM exchange_trades trade
            JOIN exchange_listings listing ON listing.id = trade.listing_id
            JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
            JOIN exchange_trade_sandbox_exceptions exception ON exception.trade_id = trade.id
            JOIN custody_accounts escrow
              ON escrow.id = 'custody:exchange-trade-escrow:' || trade.id || ':' || trade.warehouse_code
            JOIN custody_lot_balances balance
              ON balance.account_id = escrow.id AND balance.lot_id = ?
            JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
            JOIN sealed_inventory_lot_events quarantine
              ON quarantine.dedupe_key = ? AND quarantine.lot_id = lot.id
            WHERE trade.id = ?
              AND trade.runtime_mode = 'DEMO'
              AND trade.payment_provider = 'SIMULATION'
              AND trade.status = 'PROCESSING'
              AND listing.seller_kind = 'MEMBER'
              AND listing.seller_member_id IS NOT NULL
              AND listing.seller_member_id <> trade.buyer_member_id
              AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
              AND sandbox.verification_outcome = 'PENDING'
              AND exception.status = 'OPEN'
              AND exception.failure_code = ?
              AND escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
              AND escrow.entity_type = 'exchange_trade'
              AND escrow.entity_id = trade.id
              AND escrow.warehouse_code = trade.warehouse_code
              AND escrow.member_id IS NULL
              AND escrow.merchant_id IS NULL
              AND lot.product_id = trade.product_id
              AND lot.warehouse_code = trade.warehouse_code
              AND balance.sealed_boxes = trade.quantity
              AND balance.sealed_boxes > 0
              AND quarantine.verification_status = 'QUARANTINED'
              AND quarantine.source_type = 'SYSTEM'
              AND quarantine.evidence_sha256 = ?
              AND quarantine.reason_code = ?
              AND quarantine.occurred_at >= sandbox.created_at
              AND quarantine.occurred_at >= exception.detected_at
              AND (
                SELECT COUNT(*) FROM custody_lot_balances positive
                WHERE positive.account_id = escrow.id AND positive.sealed_boxes > 0
              ) = 1
              AND NOT EXISTS (
                SELECT 1 FROM custody_lot_balances elsewhere
                WHERE elsewhere.lot_id = lot.id
                  AND elsewhere.account_id <> escrow.id
                  AND elsewhere.sealed_boxes > 0
              )
              AND COALESCE((
                SELECT prior.verification_status
                FROM sealed_inventory_lot_events prior
                WHERE prior.lot_id = lot.id AND prior.dedupe_key <> ?
                ORDER BY prior.sequence DESC LIMIT 1
              ), lot.verification_status) = 'VERIFIED'
              AND NOT EXISTS (
                SELECT 1 FROM sealed_inventory_lot_events later
                WHERE later.lot_id = lot.id AND later.sequence > quarantine.sequence
              )
              AND EXISTS (
                SELECT 1 FROM audit_events arm
                WHERE arm.actor_type = 'SYSTEM'
                  AND arm.action = ?
                  AND arm.entity_type = 'exchange_trade'
                  AND arm.entity_id = trade.id
                  AND arm.outcome = 'SUCCEEDED'
                  AND json_extract(arm.detail_json, '$.scenario') = ?
                  AND json_extract(arm.detail_json, '$.directiveId') = ?
                  AND json_extract(arm.detail_json, '$.runtimeMode') = 'DEMO'
                  AND json_extract(arm.detail_json, '$.realFundsMoved') = 0
                  AND json_extract(arm.detail_json, '$.externalProviderWrites') = 0
                  AND json_extract(arm.detail_json, '$.version') = 1
              )
              AND EXISTS (
                SELECT 1 FROM audit_events exception_audit
                WHERE exception_audit.actor_type = 'SYSTEM'
                  AND exception_audit.action = 'PRIVATE_EXCHANGE_EXCEPTION_RECORDED'
                  AND exception_audit.entity_type = 'exchange_trade'
                  AND exception_audit.entity_id = trade.id
                  AND exception_audit.outcome = 'SUCCEEDED'
                  AND json_extract(exception_audit.detail_json, '$.failureCode') = exception.failure_code
                  AND json_extract(exception_audit.detail_json, '$.evidenceSha256') = exception.evidence_sha256
                  AND json_extract(exception_audit.detail_json, '$.realFundsMoved') = 0
              )
          ),
          'SUCCEEDED', ?
        )
      `).bind(
        crypto.randomUUID(),
        input.requestId,
        QA_QUARANTINE_ACTION,
        context.lotId,
        dedupeKey,
        input.tradeId,
        QA_EXCEPTION_FAILURE_CODE,
        evidenceSha256,
        QA_QUARANTINE_REASON,
        dedupeKey,
        QA_ARM_ACTION,
        QA_QUARANTINE_SCENARIO,
        input.directiveId,
        auditDetail,
      ),
    ]);
  } catch (error) {
    const concurrentReplay = await loadValidReplay(input.db, {
      dedupeKey,
      directiveId: input.directiveId,
      tradeId: input.tradeId,
    });
    if (concurrentReplay) return { quarantined: true, replayed: true };
    if (error instanceof PrivateExchangeQaStoreError) throw error;
    throw new PrivateExchangeQaStoreError();
  }

  const applied = await loadValidReplay(input.db, {
    dedupeKey,
    directiveId: input.directiveId,
    tradeId: input.tradeId,
  });
  if (!applied) throw new PrivateExchangeQaStoreError();
  return { quarantined: true, replayed: false };
}

async function loadQuarantineContext(
  db: D1Database,
  input: { directiveId: string; tradeId: string },
): Promise<QuarantineContext | null> {
  return await db.prepare(`
    SELECT balance.lot_id AS lotId
    FROM exchange_trades trade
    JOIN exchange_listings listing ON listing.id = trade.listing_id
    JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
    JOIN exchange_trade_sandbox_exceptions exception ON exception.trade_id = trade.id
    JOIN custody_accounts escrow
      ON escrow.id = 'custody:exchange-trade-escrow:' || trade.id || ':' || trade.warehouse_code
    JOIN custody_lot_balances balance ON balance.account_id = escrow.id
    JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
    WHERE trade.id = ?
      AND trade.runtime_mode = 'DEMO'
      AND trade.payment_provider = 'SIMULATION'
      AND trade.status = 'PROCESSING'
      AND listing.seller_kind = 'MEMBER'
      AND listing.seller_member_id IS NOT NULL
      AND listing.seller_member_id <> trade.buyer_member_id
      AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
      AND sandbox.verification_outcome = 'PENDING'
      AND exception.status = 'OPEN'
      AND exception.failure_code = ?
      AND escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade'
      AND escrow.entity_id = trade.id
      AND escrow.warehouse_code = trade.warehouse_code
      AND escrow.member_id IS NULL
      AND escrow.merchant_id IS NULL
      AND lot.product_id = trade.product_id
      AND lot.warehouse_code = trade.warehouse_code
      AND balance.sealed_boxes = trade.quantity
      AND balance.sealed_boxes > 0
      AND (
        SELECT COUNT(*) FROM custody_lot_balances positive
        WHERE positive.account_id = escrow.id AND positive.sealed_boxes > 0
      ) = 1
      AND NOT EXISTS (
        SELECT 1 FROM custody_lot_balances elsewhere
        WHERE elsewhere.lot_id = lot.id
          AND elsewhere.account_id <> escrow.id
          AND elsewhere.sealed_boxes > 0
      )
      AND COALESCE((
        SELECT event.verification_status
        FROM sealed_inventory_lot_events event
        WHERE event.lot_id = lot.id
        ORDER BY event.sequence DESC LIMIT 1
      ), lot.verification_status) = 'VERIFIED'
      AND EXISTS (
        SELECT 1 FROM audit_events arm
        WHERE arm.actor_type = 'SYSTEM'
          AND arm.action = ?
          AND arm.entity_type = 'exchange_trade'
          AND arm.entity_id = trade.id
          AND arm.outcome = 'SUCCEEDED'
          AND json_extract(arm.detail_json, '$.scenario') = ?
          AND json_extract(arm.detail_json, '$.directiveId') = ?
          AND json_extract(arm.detail_json, '$.runtimeMode') = 'DEMO'
          AND json_extract(arm.detail_json, '$.realFundsMoved') = 0
          AND json_extract(arm.detail_json, '$.externalProviderWrites') = 0
          AND json_extract(arm.detail_json, '$.version') = 1
      )
      AND EXISTS (
        SELECT 1 FROM audit_events exception_audit
        WHERE exception_audit.actor_type = 'SYSTEM'
          AND exception_audit.action = 'PRIVATE_EXCHANGE_EXCEPTION_RECORDED'
          AND exception_audit.entity_type = 'exchange_trade'
          AND exception_audit.entity_id = trade.id
          AND exception_audit.outcome = 'SUCCEEDED'
          AND json_extract(exception_audit.detail_json, '$.failureCode') = exception.failure_code
          AND json_extract(exception_audit.detail_json, '$.evidenceSha256') = exception.evidence_sha256
          AND json_extract(exception_audit.detail_json, '$.realFundsMoved') = 0
      )
  `).bind(
    input.tradeId,
    QA_EXCEPTION_FAILURE_CODE,
    QA_ARM_ACTION,
    QA_QUARANTINE_SCENARIO,
    input.directiveId,
  ).first<QuarantineContext>();
}

async function loadValidReplay(
  db: D1Database,
  input: { dedupeKey: string; directiveId: string; tradeId: string },
): Promise<boolean> {
  const existing = await db.prepare(`
    SELECT lot_id AS lotId, verification_status AS verificationStatus,
      source_type AS sourceType, evidence_sha256 AS evidenceSha256,
      reason_code AS reasonCode
    FROM sealed_inventory_lot_events
    WHERE dedupe_key = ?
  `).bind(input.dedupeKey).first<ExistingQuarantine>();
  if (!existing) return false;

  const evidenceSha256 = await quarantineEvidenceSha256({
    dedupeKey: input.dedupeKey,
    directiveId: input.directiveId,
    lotId: existing.lotId,
    tradeId: input.tradeId,
  });
  if (
    existing.verificationStatus !== "QUARANTINED"
    || existing.sourceType !== "SYSTEM"
    || existing.reasonCode !== QA_QUARANTINE_REASON
    || existing.evidenceSha256 !== evidenceSha256
  ) {
    throw new PrivateExchangeQaStoreError();
  }

  const directiveSha256 = await sha256(input.directiveId);
  const auditDetail = JSON.stringify({
    directiveSha256,
    evidenceSha256,
    externalProviderWrites: false,
    realFundsMoved: false,
    reasonCode: QA_QUARANTINE_REASON,
    scenario: QA_QUARANTINE_SCENARIO,
  });
  const replay = await db.prepare(`
    SELECT 1 AS valid
    FROM exchange_trades trade
    JOIN exchange_listings listing ON listing.id = trade.listing_id
    JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
    JOIN exchange_trade_sandbox_exceptions exception ON exception.trade_id = trade.id
    JOIN custody_accounts escrow
      ON escrow.id = 'custody:exchange-trade-escrow:' || trade.id || ':' || trade.warehouse_code
    JOIN custody_lot_balances balance
      ON balance.account_id = escrow.id AND balance.lot_id = ?
    JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
    WHERE trade.id = ?
      AND trade.runtime_mode = 'DEMO'
      AND trade.payment_provider = 'SIMULATION'
      AND trade.status = 'PROCESSING'
      AND listing.seller_kind = 'MEMBER'
      AND listing.seller_member_id IS NOT NULL
      AND listing.seller_member_id <> trade.buyer_member_id
      AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
      AND sandbox.verification_outcome = 'PENDING'
      AND exception.status = 'OPEN'
      AND exception.failure_code = ?
      AND escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade'
      AND escrow.entity_id = trade.id
      AND escrow.warehouse_code = trade.warehouse_code
      AND escrow.member_id IS NULL
      AND escrow.merchant_id IS NULL
      AND lot.product_id = trade.product_id
      AND lot.warehouse_code = trade.warehouse_code
      AND balance.sealed_boxes = trade.quantity
      AND balance.sealed_boxes > 0
      AND (
        SELECT COUNT(*) FROM custody_lot_balances positive
        WHERE positive.account_id = escrow.id AND positive.sealed_boxes > 0
      ) = 1
      AND NOT EXISTS (
        SELECT 1 FROM custody_lot_balances elsewhere
        WHERE elsewhere.lot_id = lot.id
          AND elsewhere.account_id <> escrow.id
          AND elsewhere.sealed_boxes > 0
      )
      AND COALESCE((
        SELECT prior.verification_status
        FROM sealed_inventory_lot_events prior
        WHERE prior.lot_id = lot.id AND prior.dedupe_key <> ?
        ORDER BY prior.sequence DESC LIMIT 1
      ), lot.verification_status) = 'VERIFIED'
      AND (
        SELECT latest.dedupe_key
        FROM sealed_inventory_lot_events latest
        WHERE latest.lot_id = lot.id
        ORDER BY latest.sequence DESC LIMIT 1
      ) = ?
      AND EXISTS (
        SELECT 1 FROM audit_events arm
        WHERE arm.actor_type = 'SYSTEM'
          AND arm.action = ?
          AND arm.entity_type = 'exchange_trade'
          AND arm.entity_id = trade.id
          AND arm.outcome = 'SUCCEEDED'
          AND json_extract(arm.detail_json, '$.scenario') = ?
          AND json_extract(arm.detail_json, '$.directiveId') = ?
          AND json_extract(arm.detail_json, '$.runtimeMode') = 'DEMO'
          AND json_extract(arm.detail_json, '$.realFundsMoved') = 0
          AND json_extract(arm.detail_json, '$.externalProviderWrites') = 0
          AND json_extract(arm.detail_json, '$.version') = 1
      )
      AND EXISTS (
        SELECT 1 FROM audit_events exception_audit
        WHERE exception_audit.actor_type = 'SYSTEM'
          AND exception_audit.action = 'PRIVATE_EXCHANGE_EXCEPTION_RECORDED'
          AND exception_audit.entity_type = 'exchange_trade'
          AND exception_audit.entity_id = trade.id
          AND exception_audit.outcome = 'SUCCEEDED'
          AND json_extract(exception_audit.detail_json, '$.failureCode') = exception.failure_code
          AND json_extract(exception_audit.detail_json, '$.evidenceSha256') = exception.evidence_sha256
          AND json_extract(exception_audit.detail_json, '$.realFundsMoved') = 0
      )
      AND EXISTS (
        SELECT 1 FROM audit_events quarantine_audit
        WHERE quarantine_audit.actor_type = 'SYSTEM'
          AND quarantine_audit.action = ?
          AND quarantine_audit.entity_type = 'exchange_trade'
          AND quarantine_audit.entity_id = trade.id
          AND quarantine_audit.outcome = 'SUCCEEDED'
          AND quarantine_audit.detail_json = ?
      )
  `).bind(
    existing.lotId,
    input.tradeId,
    QA_EXCEPTION_FAILURE_CODE,
    input.dedupeKey,
    input.dedupeKey,
    QA_ARM_ACTION,
    QA_QUARANTINE_SCENARIO,
    input.directiveId,
    QA_QUARANTINE_ACTION,
    auditDetail,
  ).first<{ valid: number }>();
  if (!replay) throw new PrivateExchangeQaStoreError();
  return true;
}

function quarantineDedupeKey(tradeId: string) {
  return `exchange-trade:${tradeId}:qa-quarantine-v1`;
}

async function quarantineEvidenceSha256(input: {
  dedupeKey: string;
  directiveId: string;
  lotId: string;
  tradeId: string;
}) {
  return await sha256(JSON.stringify({
    dedupeKey: input.dedupeKey,
    directiveId: input.directiveId,
    lotId: input.lotId,
    purpose: "CONTROLLED_PRIVATE_EXCHANGE_QA_QUARANTINE_V1",
    tradeId: input.tradeId,
  }));
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function assertUuid(value: string) {
  if (!UUID_PATTERN.test(value)) {
    throw new PrivateExchangeQaStoreError(
      "PRIVATE_EXCHANGE_QA_INPUT_INVALID",
      "The controlled QA quarantine request is invalid.",
      400,
    );
  }
}
