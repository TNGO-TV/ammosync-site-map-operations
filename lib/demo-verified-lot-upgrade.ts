type DemoVerifiedLotAccountIds = {
  external: (warehouseCode: string) => string;
  merchantAvailable: (merchantId: string, warehouseCode: string) => string;
};

type DemoVerifiedLotUpgradeOptions = {
  merchantId: string;
  accountIds: DemoVerifiedLotAccountIds;
  now?: () => number;
  randomUUID?: () => string;
};

type LegacyMerchantLotBalance = {
  lotId: string;
  sealedBoxes: number;
  costBasisCents: number;
  productId: string;
  warehouseCode: string;
  roundsPerBox: number;
  mpn: string;
};

export async function ensureDemoVerifiedMerchantLotsInDb(
  db: D1Database,
  options: DemoVerifiedLotUpgradeOptions,
): Promise<void> {
  const legacyBalances = await db.prepare(`
    SELECT balance.lot_id AS lotId, balance.sealed_boxes AS sealedBoxes,
      balance.cost_basis_cents AS costBasisCents,
      lot.product_id AS productId, lot.warehouse_code AS warehouseCode,
      lot.rounds_per_box AS roundsPerBox, product.mpn
    FROM custody_lot_balances balance
    JOIN custody_accounts account ON account.id = balance.account_id
    JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
    JOIN products product ON product.id = lot.product_id
    WHERE account.account_type = 'MERCHANT_AVAILABLE'
      AND account.merchant_id = ? AND balance.sealed_boxes > 0
      AND COALESCE((
        SELECT event.verification_status FROM sealed_inventory_lot_events event
        WHERE event.lot_id = lot.id ORDER BY event.sequence DESC LIMIT 1
      ), lot.verification_status) = 'LEGACY_UNVERIFIED'
    ORDER BY lot.product_id, lot.id
  `).bind(options.merchantId).all<LegacyMerchantLotBalance>();

  for (const row of legacyBalances.results ?? []) {
    const occurredAt = options.now?.() ?? Math.floor(Date.now() / 1000);
    const randomUUID = options.randomUUID ?? (() => crypto.randomUUID());
    const externalAccountId = options.accountIds.external(row.warehouseCode);
    const merchantAccountId = options.accountIds.merchantAvailable(
      options.merchantId,
      row.warehouseCode,
    );
    const sourceLotKey = (await sha256(row.lotId)).slice(0, 24);
    const verifiedLotId = `lot:demo:merchant-v21:${sourceLotKey}`;
    const retirementDedupe = `demo-merchant-v21-retire:${sourceLotKey}`;
    const receiptDedupe = `demo-merchant-v21-receive:${sourceLotKey}`;
    const retirementEvidence = await sha256(JSON.stringify({
      fromAccountId: merchantAccountId,
      legacyLotId: row.lotId,
      quantity: Number(row.sealedBoxes),
      purpose: "DEMO_VERIFIED_SUPPLY_ROTATION_V21",
      toAccountId: externalAccountId,
    }));
    const receiptEvidence = await sha256(JSON.stringify({
      lotId: verifiedLotId,
      fromAccountId: externalAccountId,
      toAccountId: merchantAccountId,
      quantity: Number(row.sealedBoxes),
      receivedCostCents: Number(row.costBasisCents),
      dedupeKey: receiptDedupe,
      correlationId: row.productId,
      requestId: "demo-merchant-v21-rotation",
      occurredAt,
      requiredTransferDedupeKey: retirementDedupe,
    }));

    await db.batch([
      db.prepare(`
        INSERT OR IGNORE INTO custody_accounts (
          id, account_type, warehouse_code, merchant_id, member_id, entity_type, entity_id
        ) VALUES (?, 'EXTERNAL', ?, NULL, NULL, NULL, NULL)
      `).bind(externalAccountId, row.warehouseCode),
      db.prepare(`
        INSERT OR IGNORE INTO sealed_inventory_lots (
          id, product_id, warehouse_code, manufacturer_lot_code, source_type,
          source_reference, verification_status, evidence_sha256, declared_boxes,
          rounds_per_box, received_at
        )
        SELECT ?, ?, ?, ?, 'SUPPLIER_RECEIPT', ?, 'VERIFIED', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM custody_lot_balances balance
          WHERE balance.account_id = ? AND balance.lot_id = ?
            AND balance.sealed_boxes = ? AND balance.cost_basis_cents = ?
        ) AND NOT EXISTS (
          SELECT 1 FROM custody_lot_transfers WHERE dedupe_key = ?
        )
      `).bind(
        verifiedLotId,
        row.productId,
        row.warehouseCode,
        `DEMO-VERIFIED-MERCHANT-${row.mpn}-${sourceLotKey}`.slice(0, 120),
        `demo-merchant-v21:${row.productId}:${sourceLotKey}`,
        "c585b5542d6dd46a2d859ad01820a8c9ef7441fced5cbe14fcebbce001fb24bf",
        Number(row.sealedBoxes),
        Number(row.roundsPerBox),
        occurredAt,
        merchantAccountId,
        row.lotId,
        Number(row.sealedBoxes),
        Number(row.costBasisCents),
        retirementDedupe,
      ),
      db.prepare(`
        INSERT INTO custody_lot_transfers (
          id, dedupe_key, lot_id, from_account_id, to_account_id,
          quantity, released_cost_cents, received_cost_cents,
          correlation_type, correlation_id, request_id,
          evidence_sha256, occurred_at
        )
        SELECT ?, ?, ?, ?, ?, ?, ?, 0,
          'ADJUSTMENT', ?, 'demo-merchant-v21-rotation', ?, ?
        WHERE EXISTS (
          SELECT 1 FROM custody_lot_balances balance
          WHERE balance.account_id = ? AND balance.lot_id = ?
            AND balance.sealed_boxes = ? AND balance.cost_basis_cents = ?
        ) AND NOT EXISTS (
          SELECT 1 FROM custody_lot_transfers WHERE dedupe_key = ?
        )
      `).bind(
        randomUUID(), retirementDedupe, row.lotId,
        merchantAccountId, externalAccountId, Number(row.sealedBoxes),
        Number(row.costBasisCents), `demo-merchant-v21:${row.productId}`,
        retirementEvidence, occurredAt,
        merchantAccountId, row.lotId, Number(row.sealedBoxes),
        Number(row.costBasisCents), retirementDedupe,
      ),
      db.prepare(`
        INSERT INTO custody_lot_transfers (
          id, dedupe_key, lot_id, from_account_id, to_account_id,
          quantity, released_cost_cents, received_cost_cents,
          correlation_type, correlation_id, request_id,
          evidence_sha256, occurred_at
        )
        SELECT ?, ?, ?, ?, ?, ?, 0, ?, 'DEMO_SEED', ?, ?, ?, ?
        WHERE NOT EXISTS (
          SELECT 1 FROM custody_lot_transfers WHERE dedupe_key = ?
        ) AND EXISTS (
          SELECT 1 FROM custody_lot_transfers WHERE dedupe_key = ?
        )
      `).bind(
        randomUUID(),
        receiptDedupe,
        verifiedLotId,
        externalAccountId,
        merchantAccountId,
        Number(row.sealedBoxes),
        Number(row.costBasisCents),
        row.productId,
        "demo-merchant-v21-rotation",
        receiptEvidence,
        occurredAt,
        receiptDedupe,
        retirementDedupe,
      ),
    ]);
  }
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
