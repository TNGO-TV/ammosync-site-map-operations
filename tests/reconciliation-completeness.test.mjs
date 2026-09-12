import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { getReconciliationCompleteness } from "../lib/reconciliation-completeness.ts";

const root = new URL("../", import.meta.url);
const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const HASH_C = "c".repeat(64);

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
    const rows = this.database.prepare(this.sql).all(...this.bindings);
    return { success: true, results: rows, meta: { changes: rows.length } };
  }

  async run() {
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
}

function makeDb() {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  const migrationNames = readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((name) => name.endsWith(".sql") && name < "0018_")
    .sort();
  for (const name of migrationNames) {
    const sql = readFileSync(new URL(`drizzle/${name}`, root), "utf8")
      .replaceAll("--> statement-breakpoint", "");
    database.exec(sql);
  }
  return { raw: database, db: new NodeD1Database(database) };
}

function seedMember(raw, memberId) {
  raw.prepare(`
    INSERT INTO team_members (id, email, display_name)
    VALUES (?, ?, ?)
  `).run(memberId, `${memberId}@example.test`, memberId);
}

function seedBuyback(raw, suffix, options = {}) {
  const amountCents = options.amountCents ?? 1800;
  const memberId = `usr_reconcile_${suffix}`;
  const buybackId = `buyback_reconcile_${suffix}`;
  const settlementId = `settlement_reconcile_${suffix}`;
  seedMember(raw, memberId);
  if (options.demo) {
    raw.prepare(`
      INSERT INTO demo_accounts (member_id, fixture_version) VALUES (?, 'V17_PRESERVED')
    `).run(memberId);
  }
  if (options.balance !== false) {
    raw.prepare(`
      INSERT INTO member_balances (member_id, cash_pending_cents)
      VALUES (?, ?)
    `).run(memberId, amountCents);
  }
  raw.prepare(`
    INSERT INTO buyback_requests (
      id, member_id, product_id, client_request_id, quantity,
      indicative_unit_price_cents, indicative_total_cents,
      offer_unit_price_cents, offer_total_cents,
      settlement_method, status
    ) VALUES (?, ?, 'federal-ae9ap', ?, 1, ?, ?, ?, ?, 'CASH_PAYOUT', 'PAYOUT_SCHEDULED')
  `).run(
    buybackId,
    memberId,
    `client-${buybackId}`,
    amountCents,
    amountCents,
    amountCents,
    amountCents,
  );
  raw.prepare(`
    INSERT INTO buyback_settlements (
      id, buyback_id, member_id, merchant_id, settlement_method,
      amount_cents, released_cost_cents, cash_delay_days,
      scheduled_release_at, status, provider, provider_reference
    ) VALUES (?, ?, ?, 'mrc_0001', 'CASH_PAYOUT', ?, ?, 14, 900,
      'CASH_PENDING', 'SIMULATION', ?)
  `).run(
    settlementId,
    buybackId,
    memberId,
    amountCents,
    Math.max(0, amountCents - 300),
    `simulation-${buybackId}`,
  );
  if (options.ledger !== false) {
    raw.prepare(`
      INSERT INTO value_ledger_entries (
        id, member_id, buyback_id, settlement_id, order_id,
        dedupe_key, entry_type, bucket, amount_delta_cents
      ) VALUES (?, ?, ?, ?, NULL, ?, 'CASH_SCHEDULED', 'CASH_PENDING', ?)
    `).run(
      `ledger-${buybackId}`,
      memberId,
      buybackId,
      settlementId,
      `ledger:${buybackId}:scheduled`,
      amountCents,
    );
  }
  return { amountCents, buybackId, memberId, settlementId };
}

function seedOrphanOrder(raw, suffix, runtimeMode = "PILOT") {
  const memberId = `usr_order_${suffix}`;
  const quoteId = `quote_order_${suffix}`;
  const orderId = `order_reconcile_${suffix}`;
  seedMember(raw, memberId);
  raw.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id,
      quantity, fulfillment, unit_price_cents, subtotal_cents,
      market_reference_cents, status, expires_at, runtime_mode,
      signed_payload_json, signed_payload_sha256, signature_sha256,
      signing_key_id, signed_at, eligibility_evidence_sha256
    ) VALUES (?, ?, 'federal-ae9ap', 'mrc_0001', ?, 1, 'STORAGE',
      1800, 1800, 1800, 'ACTIVE', 9999999999, ?, '{}', ?, ?,
      'test-key', 1, ?)
  `).run(
    quoteId,
    memberId,
    `client-${quoteId}`,
    runtimeMode,
    HASH_A,
    HASH_B,
    HASH_C,
  );
  raw.prepare(`
    INSERT INTO commerce_orders (
      id, member_id, quote_id, product_id, merchant_id, client_request_id,
      quantity, fulfillment, amount_cents, payment_method, runtime_mode,
      business_date, status, payment_authorization_ref
    ) VALUES (?, ?, ?, 'federal-ae9ap', 'mrc_0001', ?, 1, 'STORAGE',
      1800, 'PAYMENTCO', ?, '2026-08-27',
      'PAYMENT_AUTHORIZATION_PENDING', NULL)
  `).run(orderId, memberId, quoteId, `client-${orderId}`, runtimeMode);
  return { memberId, orderId };
}

test("money reconciliation includes a ledger-only member", async () => {
  const { raw, db } = makeDb();
  const memberId = "usr_reconcile_ledger_only";
  const buybackId = "buyback_reconcile_ledger_only";
  const settlementId = "settlement_reconcile_ledger_only";
  seedMember(raw, memberId);
  raw.prepare("INSERT INTO demo_accounts (member_id, fixture_version) VALUES (?, 'V17_PRESERVED')").run(memberId);
  raw.prepare(`
    INSERT INTO buyback_requests (
      id, member_id, product_id, client_request_id, quantity,
      indicative_unit_price_cents, indicative_total_cents,
      offer_unit_price_cents, offer_total_cents, settlement_method, status
    ) VALUES (?, ?, 'federal-ae9ap', ?, 1, 1800, 1800, 1800, 1800,
      'AMMOSYNC_CREDIT', 'SETTLED')
  `).run(buybackId, memberId, `client-${buybackId}`);
  raw.prepare(`
    INSERT INTO buyback_settlements (
      id, buyback_id, member_id, merchant_id, settlement_method,
      amount_cents, released_cost_cents, cash_delay_days,
      scheduled_release_at, status, provider, provider_reference
    ) VALUES (?, ?, ?, 'mrc_0001', 'AMMOSYNC_CREDIT', 1800, 1500, 14,
      NULL, 'CREDIT_AVAILABLE', 'SIMULATION', ?)
  `).run(settlementId, buybackId, memberId, `simulation-${buybackId}`);
  raw.prepare(`
    INSERT INTO value_ledger_entries (
      id, member_id, buyback_id, settlement_id, order_id,
      dedupe_key, entry_type, bucket, amount_delta_cents
    ) VALUES (?, ?, ?, ?, NULL, ?, 'BUYBACK_CREDIT',
      'STORE_CREDIT_AVAILABLE', 1800)
  `).run(`ledger-${buybackId}`, memberId, buybackId, settlementId, `ledger:${buybackId}:credit`);

  const evidence = await getReconciliationCompleteness(db, { now: 1000 });
  assert.equal(evidence.moneyImbalanceCents, 1800);
});

test("a due non-Demo cash buyback without a liability fails closed", async () => {
  const { raw, db } = makeDb();
  seedBuyback(raw, "missing_liability");

  const evidence = await getReconciliationCompleteness(db, { now: 1000 });
  assert.equal(evidence.buybackPayoutLiabilityMismatchCount, 1);
  assert.equal(evidence.payoutLiabilityMismatchCount, 1);
  assert.equal(evidence.buybackSourceLedgerMismatchCount, 0);
  assert.equal(evidence.buybackWorkflowCoverageMismatchCount, 1);
});

test("a substituted buyback liability is rejected and remains visible in totals", async () => {
  const { raw, db } = makeDb();
  const fixture = seedBuyback(raw, "wrong_liability");
  raw.exec("DROP TRIGGER payout_liabilities_insert_binding");
  raw.exec("PRAGMA foreign_keys = OFF");
  raw.prepare(`
    INSERT INTO payout_liabilities (
      id, source_type, source_id, beneficiary_kind,
      beneficiary_member_id, beneficiary_reference,
      buyer_amount_cents, gross_amount_cents, commission_cents,
      payment_cost_cents, tax_cents, handling_cents, amount_cents,
      currency, runtime_mode, status, originating_command_id,
      payout_command_id, evidence_sha256, created_at, updated_at
    ) VALUES (?, 'BUYBACK', ?, 'MEMBER', ?, ?, NULL, ?, 0, 0, 0, 0, ?,
      'USD', 'PILOT', 'RECORDED', 'missing-command', NULL, ?, 1000, 1000)
  `).run(
    `liability-${fixture.buybackId}`,
    fixture.buybackId,
    fixture.memberId,
    fixture.memberId,
    fixture.amountCents + 1,
    fixture.amountCents + 1,
    HASH_A,
  );
  raw.exec("PRAGMA foreign_keys = ON");

  const evidence = await getReconciliationCompleteness(db, { now: 1000 });
  assert.equal(evidence.buybackPayoutLiabilityMismatchCount, 1);
  assert.deepEqual(evidence.outstandingPayoutLiabilityTotals, [{
    status: "RECORDED",
    currency: "USD",
    liabilityCount: 1,
    amountCents: fixture.amountCents + 1,
  }]);
});

test("an orphan non-Demo order contributes workflow coverage evidence", async () => {
  const { raw, db } = makeDb();
  seedOrphanOrder(raw, "orphan");

  const evidence = await getReconciliationCompleteness(db, { now: 1000 });
  assert.equal(evidence.orderWorkflowCoverageMismatchCount, 1);
  assert.equal(evidence.domainWorkflowCoverageMismatchCount, 1);
});

test("a wrong or missing exact buyback ledger source is an exception", async () => {
  const { raw, db } = makeDb();
  seedBuyback(raw, "missing_ledger", { ledger: false });

  const evidence = await getReconciliationCompleteness(db, { now: 1000 });
  assert.equal(evidence.buybackSourceLedgerMismatchCount, 1);
  assert.equal(evidence.sourceLedgerMismatchCount, 1);
});

test("preserved V17 Demo aggregates are excluded without replay", async () => {
  const { raw, db } = makeDb();
  seedBuyback(raw, "preserved_demo", {
    demo: true,
    balance: false,
    ledger: false,
  });
  seedOrphanOrder(raw, "preserved_demo", "DEMO");

  const evidence = await getReconciliationCompleteness(db, { now: 1000 });
  assert.equal(evidence.moneyImbalanceCents, 0);
  assert.equal(evidence.payoutLiabilityMismatchCount, 0);
  assert.equal(evidence.sourceLedgerMismatchCount, 0);
  assert.equal(evidence.domainWorkflowCoverageMismatchCount, 0);
  assert.deepEqual(evidence.outstandingPayoutLiabilityTotals, []);
});
