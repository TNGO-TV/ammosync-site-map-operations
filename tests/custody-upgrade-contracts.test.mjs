import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { ensureDemoVerifiedMerchantLotsInDb } from "../lib/demo-verified-lot-upgrade.ts";

const root = new URL("../", import.meta.url);
const ledger = readFileSync(new URL("lib/custody-ledger.ts", root), "utf8");
const expiry = readFileSync(new URL("lib/buyback-expiry.ts", root), "utf8");
const health = readFileSync(new URL("lib/custody-health.ts", root), "utf8");

class NodeD1Statement {
  constructor(database, sql, bindings = []) {
    this.database = database;
    this.sql = sql;
    this.bindings = bindings;
  }

  bind(...bindings) {
    return new NodeD1Statement(this.database, this.sql, bindings);
  }

  async first() {
    return this.database.prepare(this.sql).get(...this.bindings) ?? null;
  }

  async all() {
    const results = this.database.prepare(this.sql).all(...this.bindings);
    return { success: true, results, meta: { changes: results.length } };
  }

  async run() {
    return this.execute();
  }

  execute() {
    const result = this.database.prepare(this.sql).run(...this.bindings);
    return { success: true, results: [], meta: { changes: Number(result.changes ?? 0) } };
  }
}

class NodeD1Database {
  constructor(database) {
    this.database = database;
  }

  prepare(sql) {
    return new NodeD1Statement(this.database, sql);
  }

  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = statements.map((statement) => statement.execute());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

function makeDb() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    raw.exec(readFileSync(new URL(`drizzle/${name}`, root), "utf8")
      .replaceAll("--> statement-breakpoint", ""));
  }
  return { raw, db: new NodeD1Database(raw) };
}

function accountProductTotals(raw, accountId, productId) {
  const row = raw.prepare(`
    SELECT COALESCE(SUM(balance.sealed_boxes), 0) AS boxes,
      COALESCE(SUM(balance.cost_basis_cents), 0) AS cost
    FROM custody_lot_balances balance
    JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
    WHERE balance.account_id = ? AND lot.product_id = ?
  `).get(accountId, productId);
  return { boxes: Number(row.boxes), cost: Number(row.cost) };
}

function accountLotTotals(raw, accountId, lotId) {
  const row = raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes,
      COALESCE(SUM(cost_basis_cents), 0) AS cost
    FROM custody_lot_balances
    WHERE account_id = ? AND lot_id = ?
  `).get(accountId, lotId);
  return { boxes: Number(row.boxes), cost: Number(row.cost) };
}

function insertOpeningTransfer(raw, input) {
  raw.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id,
      quantity, released_cost_cents, received_cost_cents,
      correlation_type, correlation_id, request_id, evidence_sha256, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'DEMO_SEED', ?, ?, ?, ?)
  `).run(
    input.id,
    input.dedupe,
    input.lotId,
    input.externalAccountId,
    input.destinationAccountId,
    input.boxes,
    input.cost,
    input.correlation,
    `request:${input.id}`,
    "a".repeat(64),
    100,
  );
}

test("Demo lot upgrade snapshots legacy aggregates once, then uses idempotent workflow backfills", () => {
  assert.match(ledger, /DEMO_LOT_FIXTURE_STAGED_VERSION = "commerce-fixture-v2-lots"/);
  assert.match(ledger, /DEMO_LOT_FIXTURE_VERSION = "commerce-fixture-v3-complete"/);
  assert.match(ledger, /fixtureVersion === DEMO_LOT_FIXTURE_VERSION/);
  assert.match(ledger, /fixtureVersion !== DEMO_LOT_FIXTURE_STAGED_VERSION/);
  assert.match(ledger, /UPDATE demo_accounts SET fixture_version = 'commerce-fixture-v2-lots'/);
  assert.match(ledger, /bind\(DEMO_LOT_FIXTURE_VERSION, memberId, DEMO_LOT_FIXTURE_STAGED_VERSION\)/);
  assert.ok(
    ledger.indexOf("await ensureDemoWorkflowBackfill(db, memberId)")
      < ledger.indexOf(".bind(DEMO_LOT_FIXTURE_VERSION, memberId, DEMO_LOT_FIXTURE_STAGED_VERSION).run()"),
    "the complete marker must be written only after the post-staging repair succeeds",
  );
  assert.match(ledger, /orders\.status = 'PICKUP_RESERVED'/);
  assert.match(ledger, /demo-backfill:pickup:/);
  assert.match(ledger, /receipt\.state IN \('QUARANTINE', 'REJECTED'\)/);
  assert.match(ledger, /demo-backfill:buyback-receipt:/);
  assert.match(ledger, /listing\.status IN \('ACTIVE', 'PAUSED'\)/);
  assert.match(ledger, /demo-lot-dealer:/);
  assert.match(ledger, /LEGACY_RESERVATION_PARTIAL/);
  assert.match(ledger, /LEGACY_RESERVATION_OVERCOMMITTED/);
  assert.match(ledger, /const racedBoxes = await getAccountProductBoxes/);
});

test("V21 rotates populated V19 merchant lots to verified custody once without inflating boxes or cost", async () => {
  const { raw, db } = makeDb();
  const productId = "federal-ae9ap";
  const merchantId = "mrc_0001";
  const warehouseCode = "FP-AZ-01";
  const memberId = "usr_v19_fixture_upgrade";
  const externalAccountId = `custody:external:${warehouseCode}`;
  const merchantAccountId = `custody:merchant:${merchantId}:${warehouseCode}`;
  const memberAccountId = `custody:member:${memberId}:${warehouseCode}`;
  const legacyMerchantLotId = "lot:demo:merchant:v19-populated";
  const legacyMemberLotId = `lot:demo:member:${memberId}:${productId}`;
  const legacyMerchantBoxes = 8;
  const legacyMerchantCost = 11_224;

  raw.prepare(`
    INSERT INTO team_members (id, email, display_name)
    VALUES (?, 'v19-fixture-upgrade@example.test', 'V19 fixture member')
  `).run(memberId);
  raw.prepare(`
    INSERT INTO demo_accounts (member_id, fixture_version)
    VALUES (?, 'commerce-fixture-v2-lots')
  `).run(memberId);
  raw.prepare(`
    INSERT INTO custody_positions (
      member_id, product_id, sealed_boxes, total_cost_cents, status
    ) VALUES (?, ?, 5, 7015, 'AVAILABLE')
  `).run(memberId, productId);
  raw.prepare(`
    INSERT INTO custody_accounts (
      id, account_type, warehouse_code, merchant_id, member_id
    ) VALUES
      (?, 'EXTERNAL', ?, NULL, NULL),
      (?, 'MERCHANT_AVAILABLE', ?, ?, NULL),
      (?, 'MEMBER_AVAILABLE', ?, NULL, ?)
  `).run(
    externalAccountId, warehouseCode,
    merchantAccountId, warehouseCode, merchantId,
    memberAccountId, warehouseCode, memberId,
  );
  raw.prepare(`
    INSERT INTO sealed_inventory_lots (
      id, product_id, warehouse_code, manufacturer_lot_code, source_type,
      source_reference, verification_status, declared_boxes, rounds_per_box,
      received_at
    ) VALUES
      (?, ?, ?, 'V19-MERCHANT-LEGACY', 'LEGACY_UNVERIFIED',
        'v19-merchant-receipt', 'LEGACY_UNVERIFIED', ?, 50, 100),
      (?, ?, ?, 'V19-MEMBER-LEGACY', 'LEGACY_UNVERIFIED',
        'v19-member-receipt', 'LEGACY_UNVERIFIED', 5, 50, 100)
  `).run(
    legacyMerchantLotId, productId, warehouseCode, legacyMerchantBoxes,
    legacyMemberLotId, productId, warehouseCode,
  );
  insertOpeningTransfer(raw, {
    id: "transfer_v19_merchant_open",
    dedupe: "v19:merchant:open",
    lotId: legacyMerchantLotId,
    externalAccountId,
    destinationAccountId: merchantAccountId,
    boxes: legacyMerchantBoxes,
    cost: legacyMerchantCost,
    correlation: "v19-merchant-seed",
  });
  insertOpeningTransfer(raw, {
    id: "transfer_v19_member_open",
    dedupe: "v19:member:open",
    lotId: legacyMemberLotId,
    externalAccountId,
    destinationAccountId: memberAccountId,
    boxes: 5,
    cost: 7_015,
    correlation: "v19-member-seed",
  });

  const before = {
    merchant: accountProductTotals(raw, merchantAccountId, productId),
    member: accountProductTotals(raw, memberAccountId, productId),
    position: { ...raw.prepare(`
      SELECT sealed_boxes AS boxes, total_cost_cents AS cost
      FROM custody_positions WHERE member_id = ? AND product_id = ?
    `).get(memberId, productId) },
    inventory: { ...raw.prepare(`
      SELECT available_boxes AS boxes, updated_at AS updatedAt
      FROM inventory_balances
      WHERE merchant_id = ? AND product_id = ? AND warehouse_code = ?
    `).get(merchantId, productId, warehouseCode) },
    lots: Number(raw.prepare("SELECT COUNT(*) AS count FROM sealed_inventory_lots").get().count),
    transfers: Number(raw.prepare("SELECT COUNT(*) AS count FROM custody_lot_transfers").get().count),
  };
  assert.deepEqual(before.merchant, { boxes: legacyMerchantBoxes, cost: legacyMerchantCost });
  assert.deepEqual(before.member, { boxes: 5, cost: 7_015 });

  let uuidSequence = 0;
  const options = {
    merchantId,
    accountIds: {
      external: (code) => `custody:external:${code}`,
      merchantAvailable: (id, code) => `custody:merchant:${id}:${code}`,
    },
    now: () => 200,
    randomUUID: () => `v21-rotation-transfer-${++uuidSequence}`,
  };
  await ensureDemoVerifiedMerchantLotsInDb(db, options);

  const sourceLotKey = createHash("sha256").update(legacyMerchantLotId).digest("hex").slice(0, 24);
  const verifiedLotId = `lot:demo:merchant-v21:${sourceLotKey}`;
  assert.deepEqual({ ...raw.prepare(`
    SELECT product_id AS productId, warehouse_code AS warehouseCode,
      source_type AS sourceType, verification_status AS verificationStatus,
      declared_boxes AS boxes, rounds_per_box AS roundsPerBox
    FROM sealed_inventory_lots WHERE id = ?
  `).get(verifiedLotId) }, {
    productId,
    warehouseCode,
    sourceType: "SUPPLIER_RECEIPT",
    verificationStatus: "VERIFIED",
    boxes: legacyMerchantBoxes,
    roundsPerBox: 50,
  });
  assert.deepEqual(accountProductTotals(raw, merchantAccountId, productId), before.merchant);
  assert.deepEqual(accountProductTotals(raw, memberAccountId, productId), before.member);
  assert.deepEqual({ ...raw.prepare(`
    SELECT sealed_boxes AS boxes, total_cost_cents AS cost
    FROM custody_positions WHERE member_id = ? AND product_id = ?
  `).get(memberId, productId) }, before.position);
  assert.deepEqual({ ...raw.prepare(`
    SELECT available_boxes AS boxes, updated_at AS updatedAt
    FROM inventory_balances
    WHERE merchant_id = ? AND product_id = ? AND warehouse_code = ?
  `).get(merchantId, productId, warehouseCode) }, before.inventory);
  assert.deepEqual(accountLotTotals(raw, merchantAccountId, legacyMerchantLotId), { boxes: 0, cost: 0 });
  assert.deepEqual({ ...raw.prepare(`
    SELECT sealed_boxes AS boxes, cost_basis_cents AS cost
    FROM custody_lot_balances WHERE account_id = ? AND lot_id = ?
  `).get(merchantAccountId, verifiedLotId) }, {
    boxes: legacyMerchantBoxes,
    cost: legacyMerchantCost,
  });
  const rotationRows = raw.prepare(`
    SELECT dedupe_key AS dedupeKey, lot_id AS lotId,
      from_account_id AS fromAccountId, to_account_id AS toAccountId,
      quantity, released_cost_cents AS releasedCost,
      received_cost_cents AS receivedCost, correlation_type AS correlationType
    FROM custody_lot_transfers
    WHERE dedupe_key LIKE 'demo-merchant-v21-%'
    ORDER BY dedupe_key
  `).all().map((row) => ({ ...row }));
  assert.deepEqual(rotationRows, [
    {
      dedupeKey: `demo-merchant-v21-receive:${sourceLotKey}`,
      lotId: verifiedLotId,
      fromAccountId: externalAccountId,
      toAccountId: merchantAccountId,
      quantity: legacyMerchantBoxes,
      releasedCost: 0,
      receivedCost: legacyMerchantCost,
      correlationType: "DEMO_SEED",
    },
    {
      dedupeKey: `demo-merchant-v21-retire:${sourceLotKey}`,
      lotId: legacyMerchantLotId,
      fromAccountId: merchantAccountId,
      toAccountId: externalAccountId,
      quantity: legacyMerchantBoxes,
      releasedCost: legacyMerchantCost,
      receivedCost: 0,
      correlationType: "ADJUSTMENT",
    },
  ]);
  const afterFirstRun = {
    merchant: accountProductTotals(raw, merchantAccountId, productId),
    member: accountProductTotals(raw, memberAccountId, productId),
    lots: Number(raw.prepare("SELECT COUNT(*) AS count FROM sealed_inventory_lots").get().count),
    transfers: Number(raw.prepare("SELECT COUNT(*) AS count FROM custody_lot_transfers").get().count),
  };
  assert.equal(afterFirstRun.lots, before.lots + 1);
  assert.equal(afterFirstRun.transfers, before.transfers + 2);

  await ensureDemoVerifiedMerchantLotsInDb(db, options);
  assert.deepEqual({
    merchant: accountProductTotals(raw, merchantAccountId, productId),
    member: accountProductTotals(raw, memberAccountId, productId),
    lots: Number(raw.prepare("SELECT COUNT(*) AS count FROM sealed_inventory_lots").get().count),
    transfers: Number(raw.prepare("SELECT COUNT(*) AS count FROM custody_lot_transfers").get().count),
  }, afterFirstRun);
  assert.equal(uuidSequence, 2);
  assert.equal(raw.prepare(`
    SELECT fixture_version AS fixtureVersion FROM demo_accounts WHERE member_id = ?
  `).get(memberId).fixtureVersion, "commerce-fixture-v2-lots");
  assert.deepEqual(raw.prepare("PRAGMA foreign_key_check").all(), []);
});

test("legacy expired offers close without inventing a lot release and remain race guarded", () => {
  assert.match(expiry, /correlation_type = 'BUYBACK_RESERVE' AND correlation_id = \?/);
  assert.match(expiry, /AND NOT EXISTS \(\s*SELECT 1 FROM custody_lot_transfers\s*WHERE correlation_type = 'BUYBACK_RESERVE'/s);
  assert.match(expiry, /Firm offer expired · legacy request closed/);
  assert.match(expiry, /concurrent upgrade reservation won the race/);
});

test("custody health expects dealer inventory only after it is listed and physically received", () => {
  const dealerExpected = health.match(/SELECT 'DEALER_CONSIGNMENT'[\s\S]*?AND listing\.quantity_available > 0/)?.[0] ?? "";
  assert.match(dealerExpected, /consignment\.status = 'LISTED'/);
  assert.doesNotMatch(dealerExpected, /SUBMITTED/);
});
