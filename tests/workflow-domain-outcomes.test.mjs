import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  claimWorkflowCommand,
  enqueueWorkflowCommand,
  markWorkflowCommandDispatched,
} from "../lib/workflow-commands.ts";
import {
  finalizeExchangeAuthorizationOutcome,
  finalizeExchangeCaptureOutcome,
  finalizeExchangeRefundOutcome,
  finalizeExchangeVoidOutcome,
  finalizeWorkflowTerminalOutcome,
  finalizeOrderAuthorizationOutcome,
} from "../lib/workflow-domain-outcomes.ts";
import { finalizeOrderPhaseOutcome } from "../lib/order-workflow-outcomes.ts";
import { getWorkflowHealth } from "../lib/workflow-health.ts";
import { expireUndispatchedOrderHolds } from "../lib/order-workflow-expiry.ts";
import { recordProviderOutcomeEvidence } from "../lib/provider-outcome-evidence.ts";

const root = new URL("../", import.meta.url);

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
    return this.execute();
  }

  execute() {
    const statement = this.database.prepare(this.sql);
    if (/\bRETURNING\b/i.test(this.sql) || /^\s*(SELECT|WITH)\b/i.test(this.sql)) {
      const rows = statement.all(...this.bindings);
      return { success: true, results: rows, meta: { changes: rows.length } };
    }
    const result = statement.run(...this.bindings);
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
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql") && entry < "0018_")
    .sort()) {
    database.exec(readFileSync(new URL(`drizzle/${name}`, root), "utf8")
      .replaceAll("--> statement-breakpoint", ""));
  }
  return { raw: database, db: new NodeD1Database(database) };
}

function row(value) {
  return value ? { ...value } : value;
}

function insertVerifiedLot(raw, input) {
  raw.prepare(`
    INSERT OR IGNORE INTO custody_accounts (
      id, account_type, warehouse_code
    ) VALUES (?, 'EXTERNAL', 'FP-AZ-01')
  `).run(input.externalAccountId);
  raw.prepare(`
    INSERT INTO sealed_inventory_lots (
      id, product_id, warehouse_code, manufacturer_lot_code, source_type,
      source_reference, verification_status, declared_boxes, rounds_per_box,
      evidence_sha256, received_at
    ) VALUES (?, 'federal-ae9ap', 'FP-AZ-01', ?, 'SUPPLIER_RECEIPT', ?,
      'VERIFIED', ?, 50, ?, 900)
  `).run(input.lotId, input.lotCode, input.lotCode, input.quantity, "a".repeat(64));
}

async function orderFence() {
  const { raw, db } = makeDb();
  raw.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)")
    .run("usr_domain_order", "domain-order@example.test", "Domain order buyer");
  raw.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents,
      status, expires_at, runtime_mode, signed_payload_json, signed_payload_sha256,
      signature_sha256, signing_key_id, signed_at, eligibility_evidence_sha256
    ) VALUES ('quote_domain_order', 'usr_domain_order', 'federal-ae9ap',
      'mrc_0001', 'quote-domain-order', 2, 'STORAGE', 1428, 2856, 1446,
      'USED', 2000000000, 'PILOT', '{}', '${"a".repeat(64)}',
      '${"b".repeat(64)}', 'test-key-v18', 1000, '${"c".repeat(64)}')
  `).run();
  raw.prepare(`
    INSERT INTO commerce_orders (
      id, member_id, quote_id, product_id, merchant_id, client_request_id,
      quantity, fulfillment, amount_cents, payment_method, runtime_mode,
      business_date, status
    ) VALUES ('order_domain_auth', 'usr_domain_order', 'quote_domain_order',
      'federal-ae9ap', 'mrc_0001', 'order-domain-request', 2, 'STORAGE',
      2856, 'PAYMENTCO', 'PILOT', '2026-08-27',
      'PAYMENT_AUTHORIZATION_PENDING')
  `).run();
  raw.prepare(`
    INSERT INTO order_allocations (
      id, order_id, member_id, product_id, quantity, allocation_type,
      warehouse_code, state
    ) VALUES ('allocation_domain_order', 'order_domain_auth', 'usr_domain_order',
      'federal-ae9ap', 2, 'STORAGE', 'FP-AZ-01', 'ESCROWED')
  `).run();
  const merchantAccountId = "custody:merchant:mrc_0001:FP-AZ-01";
  const externalAccountId = "custody:external:FP-AZ-01";
  const escrowAccountId = "custody:order-escrow:order_domain_auth:FP-AZ-01";
  insertVerifiedLot(raw, {
    externalAccountId,
    lotId: "lot_domain_order",
    lotCode: "DOMAIN-ORDER-LOT",
    quantity: 2,
  });
  raw.prepare(`
    INSERT OR IGNORE INTO custody_accounts (
      id, account_type, warehouse_code, merchant_id
    ) VALUES (?, 'MERCHANT_AVAILABLE', 'FP-AZ-01', 'mrc_0001')
  `).run(merchantAccountId);
  raw.prepare(`
    INSERT INTO custody_accounts (
      id, account_type, warehouse_code, entity_type, entity_id
    ) VALUES (?, 'ORDER_ESCROW', 'FP-AZ-01', 'order', 'order_domain_auth')
  `).run(escrowAccountId);
  raw.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id, quantity,
      released_cost_cents, received_cost_cents, correlation_type,
      correlation_id, request_id, evidence_sha256, occurred_at
    ) VALUES ('open_domain_order', 'domain:order:open', 'lot_domain_order', ?, ?,
      2, 0, 2000, 'DEMO_SEED', 'domain-order-seed', 'domain-order-open', ?, 900)
  `).run(externalAccountId, merchantAccountId, "b".repeat(64));
  raw.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id, quantity,
      released_cost_cents, received_cost_cents, correlation_type,
      correlation_id, request_id, actor_member_id, evidence_sha256, occurred_at
    ) VALUES ('escrow_domain_order', 'domain:order:escrow', 'lot_domain_order', ?, ?,
      2, 2000, 2000, 'ORDER_ESCROW', 'order_domain_auth',
      'server-domain-order', 'usr_domain_order', ?, 999)
  `).run(merchantAccountId, escrowAccountId, "c".repeat(64));
  const inventoryBefore = Number(raw.prepare(`
    SELECT available_boxes AS boxes FROM inventory_balances
    WHERE product_id = 'federal-ae9ap' AND merchant_id = 'mrc_0001'
  `).get().boxes);
  raw.prepare(`
    UPDATE inventory_balances SET available_boxes = available_boxes - 2
    WHERE product_id = 'federal-ae9ap' AND merchant_id = 'mrc_0001'
  `).run();
  await enqueueWorkflowCommand(db, {
    workflowType: "ORDER",
    aggregateId: "order_domain_auth",
    actorMemberId: "usr_domain_order",
    clientRequestId: "order-domain-request",
    requestId: "server-domain-order",
    runtimeMode: "PILOT",
    businessDate: "2026-08-27",
    dedupeKey: "order:domain:payment-authorize:v1",
    commandType: "PAYMENT_AUTHORIZE",
    payload: {
      orderId: "order_domain_auth",
      quoteId: "quote_domain_order",
      merchantAccountId: "mrc_0001",
      customerReference: "usr_domain_order",
      amountCents: 2856,
      currency: "USD",
    },
    sensitiveInputRef: "vaultref:test:order-domain-payment",
    fromState: "NONE",
    expectedState: "PAYMENT_AUTHORIZATION_PENDING",
    successState: "AUTHORIZED",
    rejectionState: "DECLINED",
    amountCents: 2856,
    currency: "USD",
    now: 1000,
    requestSource: "MEMBER",
    requestActorMemberId: "usr_domain_order",
    requestReasonCode: "PAYMENT_AUTHORIZATION_REQUESTED",
  });
  const lease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "worker-domain-order",
    now: 1001,
  });
  const fence = await markWorkflowCommandDispatched(db, lease, { now: 1002 });
  return { raw, db, fence, inventoryBefore, escrowAccountId };
}

async function orderAtCaptureFence() {
  const fixture = await orderFence();
  const exactLots = [{
    lotId: "lot_domain_order",
    quantity: 2,
    verificationEvidenceSha256: "a".repeat(64),
  }];
  await finalizeOrderAuthorizationOutcome(
    fixture.db,
    fixture.fence,
    {
      kind: "SUCCEEDED",
      providerReference: "pay_auth_compensation_chain",
      result: { status: "AUTHORIZED" },
      reasonCode: "PAYMENT_AUTHORIZED",
    },
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay", authorizationExpiresAt: 3000 },
  );
  const holdLease = await claimWorkflowCommand(fixture.db, {
    providerKey: "WAREHOUSE",
    runtimeMode: "PILOT",
    workerId: "worker-compensation-hold",
    now: 1004,
  });
  const holdFence = await markWorkflowCommandDispatched(fixture.db, holdLease, { now: 1005 });
  await finalizeOrderPhaseOutcome(
    fixture.db,
    holdFence,
    {
      kind: "SUCCEEDED",
      providerReference: "warehouse_hold_compensation_chain",
      result: { status: "HELD", exactLots },
      reasonCode: "WAREHOUSE_HOLD_CONFIRMED",
    },
    { sourceType: "PROVIDER" },
    { now: 1006, providerName: "TestWarehouse" },
  );
  const captureLease = await claimWorkflowCommand(fixture.db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "worker-compensation-capture",
    now: 1007,
  });
  const captureFence = await markWorkflowCommandDispatched(fixture.db, captureLease, { now: 1008 });
  return { ...fixture, captureFence, exactLots };
}

test("order authorization success projects payment evidence while retaining exact escrow", async () => {
  const { raw, db, fence, inventoryBefore, escrowAccountId } = await orderFence();
  const outcome = {
    kind: "SUCCEEDED",
    providerReference: "pay_auth_domain_1",
    result: { status: "AUTHORIZED" },
    reasonCode: "PAYMENT_AUTHORIZED",
  };
  await recordProviderOutcomeEvidence({ db, fence, outcome, receivedAt: 1003 });
  const result = await finalizeOrderAuthorizationOutcome(
    db,
    fence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay", authorizationExpiresAt: 2000 },
  );
  assert.deepEqual(result, {
    applied: true,
    commandStatus: "SUCCEEDED",
    aggregateStatus: "WAREHOUSE_HOLD_PENDING",
  });
  assert.deepEqual(row(raw.prepare(`
    SELECT status, payment_authorization_ref AS ref,
      payment_authorization_expires_at AS expiresAt
    FROM commerce_orders WHERE id = 'order_domain_auth'
  `).get()), { status: "WAREHOUSE_HOLD_PENDING", ref: "pay_auth_domain_1", expiresAt: 2000 });
  assert.deepEqual(row(raw.prepare(`
    SELECT event_type AS eventType, provider, provider_reference AS ref
    FROM payment_events WHERE order_id = 'order_domain_auth'
  `).get()), { eventType: "AUTHORIZED", provider: "TestPay", ref: "pay_auth_domain_1" });
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 2);
  assert.equal(raw.prepare(`
    SELECT available_boxes AS boxes FROM inventory_balances
    WHERE product_id = 'federal-ae9ap' AND merchant_id = 'mrc_0001'
  `).get().boxes, inventoryBefore - 2);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM workflow_domain_projections").get().count, 1);
  const health = await getWorkflowHealth(db, { now: 1004 });
  assert.equal(health.workflowProjectionMismatchCount, 0);
  assert.equal(health.providerEvidenceMismatchCount, 0);
  raw.exec("DROP TRIGGER order_allocations_non_demo_projection_binding");
  raw.prepare(`
    UPDATE order_allocations SET state = 'RELEASED'
    WHERE order_id = 'order_domain_auth'
  `).run();
  const tampered = await getWorkflowHealth(db, { now: 1004 });
  assert.equal(tampered.workflowProjectionMismatchCount, 1);
  assert.equal(tampered.providerEvidenceMismatchCount, 0);
});

test("order authorization rejection reverses escrow and restores inventory exactly once", async () => {
  const { raw, db, fence, inventoryBefore, escrowAccountId } = await orderFence();
  const outcome = {
    kind: "REJECTED",
    providerReference: "pay_decline_domain_1",
    result: { status: "DECLINED" },
    errorCode: "PAYMENT_DECLINED",
    reasonCode: "PAYMENT_DECLINED",
  };
  const first = await finalizeOrderAuthorizationOutcome(
    db,
    fence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1003 },
  );
  assert.deepEqual(first, {
    applied: true,
    commandStatus: "REJECTED",
    aggregateStatus: "DECLINED",
  });
  assert.deepEqual(row(raw.prepare(`
    SELECT orders.status, orders.failure_code AS failureCode, allocation.state
    FROM commerce_orders orders
    JOIN order_allocations allocation ON allocation.order_id = orders.id
    WHERE orders.id = 'order_domain_auth'
  `).get()), { status: "DECLINED", failureCode: "PAYMENT_DECLINED", state: "RELEASED" });
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 0);
  assert.equal(raw.prepare(`
    SELECT available_boxes AS boxes FROM inventory_balances
    WHERE product_id = 'federal-ae9ap' AND merchant_id = 'mrc_0001'
  `).get().boxes, inventoryBefore);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM custody_lot_transfers
    WHERE reversal_of_id = 'escrow_domain_order'
  `).get().count, 1);
  const health = await getWorkflowHealth(db, { now: 1005 });
  assert.equal(health.workflowProjectionMismatchCount, 0);
  const replay = await finalizeOrderAuthorizationOutcome(
    db,
    fence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1004 },
  );
  assert.equal(replay.applied, false);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM custody_lot_transfers
    WHERE reversal_of_id = 'escrow_domain_order'
  `).get().count, 1);
});

test("V18 order success runs authorization, exact-lot hold, capture and custody in order", async () => {
  const { raw, db, fence, escrowAccountId } = await orderFence();
  await finalizeOrderAuthorizationOutcome(
    db,
    fence,
    {
      kind: "SUCCEEDED",
      providerReference: "pay_auth_v18_chain",
      result: { status: "AUTHORIZED" },
      reasonCode: "PAYMENT_AUTHORIZED",
    },
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay", authorizationExpiresAt: 3000 },
  );
  assert.equal(raw.prepare("SELECT status FROM commerce_orders WHERE id = 'order_domain_auth'").get().status, "WAREHOUSE_HOLD_PENDING");
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM payment_events
    WHERE order_id = 'order_domain_auth' AND event_type = 'CAPTURED'
  `).get().count, 0);

  const holdLease = await claimWorkflowCommand(db, {
    providerKey: "WAREHOUSE",
    runtimeMode: "PILOT",
    workerId: "worker-domain-hold",
    now: 1004,
  });
  const holdFence = await markWorkflowCommandDispatched(db, holdLease, { now: 1005 });
  const exactLots = [{
    lotId: "lot_domain_order",
    quantity: 2,
    verificationEvidenceSha256: "a".repeat(64),
  }];
  const held = await finalizeOrderPhaseOutcome(
    db,
    holdFence,
    {
      kind: "SUCCEEDED",
      providerReference: "warehouse_hold_v18_chain",
      result: { status: "HELD", exactLots },
      reasonCode: "WAREHOUSE_HOLD_CONFIRMED",
    },
    { sourceType: "PROVIDER" },
    { now: 1006, providerName: "TestWarehouse" },
  );
  assert.equal(held.aggregateStatus, "PAYMENT_CAPTURE_PENDING");

  const captureLease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "worker-domain-capture",
    now: 1007,
  });
  const captureFence = await markWorkflowCommandDispatched(db, captureLease, { now: 1008 });
  const captured = await finalizeOrderPhaseOutcome(
    db,
    captureFence,
    {
      kind: "SUCCEEDED",
      providerReference: "pay_capture_v18_chain",
      result: { status: "CAPTURED" },
      reasonCode: "PAYMENT_CAPTURED",
    },
    { sourceType: "PROVIDER" },
    { now: 1009, providerName: "TestPay" },
  );
  assert.equal(captured.aggregateStatus, "CUSTODY_CONFIRM_PENDING");
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM payment_events
    WHERE order_id = 'order_domain_auth' AND event_type = 'CAPTURED'
  `).get().count, 1);
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 2);

  const custodyLease = await claimWorkflowCommand(db, {
    providerKey: "WAREHOUSE",
    runtimeMode: "PILOT",
    workerId: "worker-domain-custody",
    now: 1010,
  });
  const custodyFence = await markWorkflowCommandDispatched(db, custodyLease, { now: 1011 });
  const allocated = await finalizeOrderPhaseOutcome(
    db,
    custodyFence,
    {
      kind: "SUCCEEDED",
      providerReference: "warehouse_custody_v18_chain",
      result: { status: "CONFIRMED", exactLots },
      reasonCode: "WAREHOUSE_CUSTODY_CONFIRMED",
    },
    { sourceType: "PROVIDER" },
    { now: 1012, providerName: "TestWarehouse" },
  );
  assert.equal(allocated.aggregateStatus, "ALLOCATED");
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 0);
  assert.deepEqual(row(raw.prepare(`
    SELECT sealed_boxes AS boxes, total_cost_cents AS cost
    FROM custody_positions
    WHERE member_id = 'usr_domain_order' AND product_id = 'federal-ae9ap'
  `).get()), { boxes: 2, cost: 2856 });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM custody_movements
    WHERE order_id = 'order_domain_auth' AND movement_type = 'PURCHASE_ALLOCATION'
  `).get().count, 1);
});

test("V18 capture rejection releases the hold, voids authorization and reverses escrow", async () => {
  const { raw, db, captureFence, inventoryBefore, escrowAccountId } = await orderAtCaptureFence();
  const rejected = await finalizeOrderPhaseOutcome(
    db,
    captureFence,
    {
      kind: "REJECTED",
      providerReference: "pay_capture_declined_chain",
      result: { status: "DECLINED" },
      errorCode: "PAYMENT_CAPTURE_DECLINED",
      reasonCode: "PAYMENT_CAPTURE_DECLINED",
    },
    { sourceType: "PROVIDER" },
    { now: 1009, providerName: "TestPay" },
  );
  assert.equal(rejected.aggregateStatus, "HOLD_RELEASE_PENDING");
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payment_events WHERE event_type = 'CAPTURED'").get().count, 0);

  const releaseLease = await claimWorkflowCommand(db, {
    providerKey: "WAREHOUSE",
    runtimeMode: "PILOT",
    workerId: "worker-compensation-release",
    now: 1010,
  });
  const releaseFence = await markWorkflowCommandDispatched(db, releaseLease, { now: 1011 });
  const released = await finalizeOrderPhaseOutcome(
    db,
    releaseFence,
    {
      kind: "SUCCEEDED",
      providerReference: "warehouse_release_chain",
      result: { status: "RELEASED" },
      reasonCode: "WAREHOUSE_HOLD_RELEASED",
    },
    { sourceType: "PROVIDER" },
    { now: 1012, providerName: "TestWarehouse" },
  );
  assert.equal(released.aggregateStatus, "VOID_PENDING");

  const voidLease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "worker-compensation-void",
    now: 1013,
  });
  const voidFence = await markWorkflowCommandDispatched(db, voidLease, { now: 1014 });
  const voided = await finalizeOrderPhaseOutcome(
    db,
    voidFence,
    {
      kind: "SUCCEEDED",
      providerReference: "pay_void_chain",
      result: { status: "VOIDED" },
      reasonCode: "PAYMENT_VOIDED",
    },
    { sourceType: "PROVIDER" },
    { now: 1015, providerName: "TestPay" },
  );
  assert.equal(voided.aggregateStatus, "CANCELLED");
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 0);
  assert.equal(raw.prepare(`
    SELECT available_boxes AS boxes FROM inventory_balances
    WHERE product_id = 'federal-ae9ap' AND merchant_id = 'mrc_0001'
  `).get().boxes, inventoryBefore);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payment_events WHERE event_type = 'VOIDED'").get().count, 1);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM custody_lot_transfers WHERE reversal_of_id = 'escrow_domain_order'").get().count, 1);
});

test("V18 custody rejection refunds captured funds before releasing exact-lot escrow", async () => {
  const { raw, db, captureFence, exactLots, inventoryBefore, escrowAccountId } = await orderAtCaptureFence();
  const captured = await finalizeOrderPhaseOutcome(
    db,
    captureFence,
    {
      kind: "SUCCEEDED",
      providerReference: "pay_capture_refund_chain",
      result: { status: "CAPTURED" },
      reasonCode: "PAYMENT_CAPTURED",
    },
    { sourceType: "PROVIDER" },
    { now: 1009, providerName: "TestPay" },
  );
  assert.equal(captured.aggregateStatus, "CUSTODY_CONFIRM_PENDING");

  const custodyLease = await claimWorkflowCommand(db, {
    providerKey: "WAREHOUSE",
    runtimeMode: "PILOT",
    workerId: "worker-refund-custody",
    now: 1010,
  });
  const custodyFence = await markWorkflowCommandDispatched(db, custodyLease, { now: 1011 });
  const custodyRejected = await finalizeOrderPhaseOutcome(
    db,
    custodyFence,
    {
      kind: "REJECTED",
      providerReference: "warehouse_custody_rejected_chain",
      result: { status: "REJECTED", exactLots },
      errorCode: "CUSTODY_CONFIRMATION_REJECTED",
      reasonCode: "CUSTODY_CONFIRMATION_REJECTED",
    },
    { sourceType: "PROVIDER" },
    { now: 1012, providerName: "TestWarehouse" },
  );
  assert.equal(custodyRejected.aggregateStatus, "REFUND_PENDING");
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 2);

  const refundLease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "worker-refund-payment",
    now: 1013,
  });
  const refundFence = await markWorkflowCommandDispatched(db, refundLease, { now: 1014 });
  const refunded = await finalizeOrderPhaseOutcome(
    db,
    refundFence,
    {
      kind: "SUCCEEDED",
      providerReference: "pay_refund_chain",
      result: { status: "REFUNDED" },
      reasonCode: "PAYMENT_REFUNDED",
    },
    { sourceType: "PROVIDER" },
    { now: 1015, providerName: "TestPay" },
  );
  assert.equal(refunded.aggregateStatus, "HOLD_RELEASE_PENDING");

  const releaseLease = await claimWorkflowCommand(db, {
    providerKey: "WAREHOUSE",
    runtimeMode: "PILOT",
    workerId: "worker-refund-release",
    now: 1016,
  });
  const releaseFence = await markWorkflowCommandDispatched(db, releaseLease, { now: 1017 });
  const released = await finalizeOrderPhaseOutcome(
    db,
    releaseFence,
    {
      kind: "SUCCEEDED",
      providerReference: "warehouse_release_refund_chain",
      result: { status: "RELEASED" },
      reasonCode: "WAREHOUSE_HOLD_RELEASED",
    },
    { sourceType: "PROVIDER" },
    { now: 1018, providerName: "TestWarehouse" },
  );
  assert.equal(released.aggregateStatus, "CANCELLED");
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payment_events WHERE event_type = 'CAPTURED'").get().count, 1);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payment_events WHERE event_type = 'REFUNDED'").get().count, 1);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payment_events WHERE event_type = 'VOIDED'").get().count, 0);
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 0);
  assert.equal(raw.prepare(`
    SELECT available_boxes AS boxes FROM inventory_balances
    WHERE product_id = 'federal-ae9ap' AND merchant_id = 'mrc_0001'
  `).get().boxes, inventoryBefore);
});

test("authorization replay retains one exact warehouse hold without capture or custody release", async () => {
  const { raw, db, fence, escrowAccountId } = await orderFence();
  const outcome = {
    kind: "SUCCEEDED",
    providerReference: "pay_auth_hold_1",
    result: { status: "AUTHORIZED" },
    reasonCode: "PAYMENT_AUTHORIZED",
  };
  await finalizeOrderAuthorizationOutcome(
    db,
    fence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay", authorizationExpiresAt: 2000 },
  );
  const replay = await finalizeOrderAuthorizationOutcome(
    db,
    fence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1004, providerName: "TestPay", authorizationExpiresAt: 2000 },
  );
  assert.equal(replay.applied, false);
  assert.deepEqual(row(raw.prepare(`
    SELECT status, payment_capture_ref AS captureRef, warehouse_hold_ref AS holdRef
    FROM commerce_orders WHERE id = 'order_domain_auth'
  `).get()), {
    status: "WAREHOUSE_HOLD_PENDING",
    captureRef: null,
    holdRef: null,
  });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_commands
    WHERE aggregate_id = 'order_domain_auth' AND command_type = 'WAREHOUSE_HOLD_CREATE'
  `).get().count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_state_events
    WHERE command_id = (
      SELECT id FROM workflow_commands
      WHERE aggregate_id = 'order_domain_auth' AND command_type = 'WAREHOUSE_HOLD_CREATE'
    ) AND event_type = 'COMMAND_REQUESTED'
  `).get().count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM payment_events
    WHERE order_id = 'order_domain_auth' AND event_type = 'CAPTURED'
  `).get().count, 0);
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 2);
  const health = await getWorkflowHealth(db, { now: 1005 });
  assert.equal(health.workflowProjectionMismatchCount, 0);
});

test("an expired payment authorization skips the warehouse and queues an exact void", async () => {
  const { raw, db, fence, escrowAccountId } = await orderFence();
  await finalizeOrderAuthorizationOutcome(
    db,
    fence,
    {
      kind: "SUCCEEDED",
      providerReference: "pay_auth_expiring_1",
      result: { status: "AUTHORIZED" },
      reasonCode: "PAYMENT_AUTHORIZED",
    },
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay", authorizationExpiresAt: 1004 },
  );
  const lease = await claimWorkflowCommand(db, {
    providerKey: "WAREHOUSE",
    runtimeMode: "PILOT",
    workerId: "worker-expired-hold",
    now: 1005,
  });
  assert.equal(lease, null);
  const expired = await expireUndispatchedOrderHolds({
    db,
    runtimeMode: "PILOT",
    now: 1005,
  });
  assert.equal(expired.expiredCount, 1);
  assert.equal(raw.prepare(`
    SELECT status FROM commerce_orders WHERE id = 'order_domain_auth'
  `).get().status, "VOID_PENDING");
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_commands
    WHERE aggregate_id = 'order_domain_auth' AND command_type = 'WAREHOUSE_HOLD_CREATE'
      AND status = 'CANCELLED'
      AND last_error_code = 'AUTHORIZATION_EXPIRED_BEFORE_HOLD_DISPATCH'
      AND claim_count = 0 AND attempt_count = 0 AND dispatch_started_at IS NULL
  `).get().count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_commands
    WHERE aggregate_id = 'order_domain_auth' AND command_type = 'PAYMENT_VOID'
      AND status = 'PENDING'
  `).get().count, 1);
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 2);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_state_events
    WHERE aggregate_id = 'order_domain_auth' AND event_type = 'COMMAND_CANCELLED'
      AND from_state = 'WAREHOUSE_HOLD_PENDING' AND to_state = 'VOID_REQUIRED'
  `).get().count, 1);
  const replay = await expireUndispatchedOrderHolds({
    db,
    runtimeMode: "PILOT",
    now: 1006,
  });
  assert.equal(replay.expiredCount, 0);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_commands
    WHERE aggregate_id = 'order_domain_auth' AND command_type = 'PAYMENT_VOID'
  `).get().count, 1);
});

test("unknown order outcome quarantines the order and a stale fence changes nothing", async () => {
  const manual = await orderFence();
  const reviewed = await finalizeOrderAuthorizationOutcome(
    manual.db,
    manual.fence,
    {
      kind: "UNKNOWN",
      providerReference: "pay_unknown_domain_1",
      result: { status: "UNKNOWN" },
      errorCode: "PROVIDER_OUTCOME_UNKNOWN",
    },
    { sourceType: "PROVIDER" },
    { now: 1003 },
  );
  assert.deepEqual(reviewed, {
    applied: true,
    commandStatus: "RECONCILIATION_REQUIRED",
    aggregateStatus: "MANUAL_REVIEW",
  });
  assert.equal(manual.raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(manual.escrowAccountId).boxes, 2);
  assert.equal(manual.raw.prepare(`
    SELECT state FROM order_allocations WHERE order_id = 'order_domain_auth'
  `).get().state, "ESCROWED");
  const manualHealth = await getWorkflowHealth(manual.db, { now: 1004 });
  assert.equal(manualHealth.workflowProjectionMismatchCount, 0);

  const stale = await orderFence();
  const staleResult = await finalizeOrderAuthorizationOutcome(
    stale.db,
    { ...stale.fence, leaseToken: `${stale.fence.leaseToken}:stale` },
    {
      kind: "SUCCEEDED",
      providerReference: "pay_auth_stale",
      result: { status: "AUTHORIZED" },
      reasonCode: "PAYMENT_AUTHORIZED",
    },
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay", authorizationExpiresAt: 2000 },
  );
  assert.equal(staleResult.applied, false);
  assert.equal(stale.raw.prepare(`
    SELECT status FROM commerce_orders WHERE id = 'order_domain_auth'
  `).get().status, "PAYMENT_AUTHORIZATION_PENDING");
  assert.equal(stale.raw.prepare("SELECT COUNT(*) AS count FROM payment_events").get().count, 0);
  assert.equal(stale.raw.prepare("SELECT COUNT(*) AS count FROM workflow_domain_projections").get().count, 0);
});

async function exchangeFence() {
  const { raw, db } = makeDb();
  raw.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)")
    .run("usr_domain_seller", "domain-seller@example.test", "Domain seller");
  raw.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)")
    .run("usr_domain_buyer", "domain-buyer@example.test", "Domain buyer");
  const externalAccountId = "custody:external:FP-AZ-01";
  const sellerAccountId = "custody:member:usr_domain_seller:FP-AZ-01";
  const reservedAccountId = "custody:exchange:listing_domain_trade:FP-AZ-01";
  const escrowAccountId = "custody:exchange-trade-escrow:trade_domain_auth:FP-AZ-01";
  insertVerifiedLot(raw, {
    externalAccountId,
    lotId: "lot_domain_exchange",
    lotCode: "DOMAIN-EXCHANGE-LOT",
    quantity: 2,
  });
  raw.prepare(`
    INSERT INTO custody_accounts (id, account_type, warehouse_code, member_id)
    VALUES (?, 'MEMBER_AVAILABLE', 'FP-AZ-01', 'usr_domain_seller')
  `).run(sellerAccountId);
  raw.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, seller_kind, seller_label,
      product_id, warehouse_code, state_code, quantity_listed,
      quantity_available, ask_unit_price_cents, status
    ) VALUES ('listing_domain_trade', 'usr_domain_seller', 'listing-domain-request',
      'MEMBER', 'Domain seller', 'federal-ae9ap', 'FP-AZ-01', 'AZ', 2, 2,
      1500, 'ACTIVE')
  `).run();
  raw.prepare(`
    INSERT INTO custody_accounts (
      id, account_type, warehouse_code, member_id, entity_type, entity_id
    ) VALUES (?, 'EXCHANGE_RESERVED', 'FP-AZ-01', 'usr_domain_seller',
      'exchange_listing', 'listing_domain_trade')
  `).run(reservedAccountId);
  raw.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id, quantity,
      released_cost_cents, received_cost_cents, correlation_type,
      correlation_id, request_id, evidence_sha256, occurred_at
    ) VALUES ('open_domain_exchange', 'domain:exchange:open', 'lot_domain_exchange', ?, ?,
      2, 0, 2000, 'DEMO_SEED', 'domain-exchange-seed', 'domain-exchange-open', ?, 900)
  `).run(externalAccountId, sellerAccountId, "d".repeat(64));
  raw.prepare(`
    INSERT INTO custody_positions (
      member_id, product_id, sealed_boxes, total_cost_cents, status
    ) VALUES ('usr_domain_seller', 'federal-ae9ap', 2, 2000, 'AVAILABLE')
  `).run();
  raw.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id, quantity,
      released_cost_cents, received_cost_cents, correlation_type,
      correlation_id, request_id, actor_member_id, evidence_sha256, occurred_at
    ) VALUES ('reserve_domain_exchange', 'domain:exchange:reserve',
      'lot_domain_exchange', ?, ?, 2, 2000, 2000, 'EXCHANGE_RESERVE',
      'listing_domain_trade', 'domain-exchange-reserve', 'usr_domain_seller', ?, 950)
  `).run(sellerAccountId, reservedAccountId, "e".repeat(64));
  raw.prepare(`
    INSERT INTO exchange_trades (
      id, listing_id, buyer_member_id, client_request_id, product_id,
      warehouse_code, state_code, quantity, unit_price_cents,
      merchandise_subtotal_cents, commission_bps, commission_cents,
      payment_cost_cents, tax_cents, handling_cents, seller_proceeds_cents,
      total_cents, payment_provider, payment_reference, runtime_mode,
      business_date, failure_code, status
    ) VALUES ('trade_domain_auth', 'listing_domain_trade', 'usr_domain_buyer',
      'trade-domain-request', 'federal-ae9ap', 'FP-AZ-01', 'AZ', 2, 1500,
      3000, 300, 90, 0, 0, 0, 2910, 3000, NULL, NULL, 'PILOT',
      '2026-08-27', NULL, 'PROCESSING')
  `).run();
  raw.prepare(`
    INSERT INTO custody_accounts (
      id, account_type, warehouse_code, entity_type, entity_id
    ) VALUES (?, 'EXCHANGE_TRADE_ESCROW', 'FP-AZ-01',
      'exchange_trade', 'trade_domain_auth')
  `).run(escrowAccountId);
  raw.prepare(`
    UPDATE exchange_listings SET quantity_available = 0, status = 'SOLD_OUT'
    WHERE id = 'listing_domain_trade'
  `).run();
  raw.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id, quantity,
      released_cost_cents, received_cost_cents, correlation_type,
      correlation_id, request_id, actor_member_id, evidence_sha256, occurred_at
    ) VALUES ('escrow_domain_exchange', 'domain:exchange:escrow',
      'lot_domain_exchange', ?, ?, 2, 2000, 2000, 'EXCHANGE_TRADE_ESCROW',
      'trade_domain_auth', 'server-domain-exchange', 'usr_domain_buyer', ?, 999)
  `).run(reservedAccountId, escrowAccountId, "f".repeat(64));
  await enqueueWorkflowCommand(db, {
    workflowType: "EXCHANGE_TRADE",
    aggregateId: "trade_domain_auth",
    actorMemberId: "usr_domain_buyer",
    clientRequestId: "trade-domain-request",
    requestId: "server-domain-exchange",
    runtimeMode: "PILOT",
    businessDate: "2026-08-27",
    dedupeKey: "exchange-trade:domain:payment-authorize:v1",
    commandType: "PAYMENT_AUTHORIZE",
    payload: {
      tradeId: "trade_domain_auth",
      listingId: "listing_domain_trade",
      buyerMemberId: "usr_domain_buyer",
      quantity: 2,
      amountCents: 3000,
      currency: "USD",
      purpose: "EXCHANGE_TRADE",
    },
    sensitiveInputRef: "vaultref:test:exchange-domain-payment",
    fromState: "NONE",
    expectedState: "PAYMENT_AUTHORIZATION_PENDING",
    successState: "PAYMENT_AUTHORIZED",
    rejectionState: "PAYMENT_AUTHORIZATION_REJECTED",
    amountCents: 3000,
    currency: "USD",
    now: 1000,
    requestSource: "MEMBER",
    requestActorMemberId: "usr_domain_buyer",
    requestReasonCode: "EXCHANGE_TRADE_RESERVED",
  });
  const authorizationCommandId = raw.prepare(`
    SELECT id FROM workflow_commands
    WHERE workflow_type = 'EXCHANGE_TRADE' AND aggregate_id = 'trade_domain_auth'
      AND command_type = 'PAYMENT_AUTHORIZE'
  `).get().id;
  raw.prepare(`
    INSERT INTO exchange_settlement_states (
      trade_id, state, authorization_command_id, legacy_imported, updated_at
    ) VALUES ('trade_domain_auth', 'AUTHORIZATION_PENDING', ?, 0, 1000)
  `).run(authorizationCommandId);
  const lease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "worker-domain-exchange",
    now: 1001,
  });
  const fence = await markWorkflowCommandDispatched(db, lease, { now: 1002 });
  return { raw, db, fence, escrowAccountId, reservedAccountId };
}

async function exchangeCaptureFence() {
  const fixture = await exchangeFence();
  const authorizationOutcome = {
    kind: "SUCCEEDED",
    providerReference: "pay_exchange_auth_void_chain",
    result: { status: "AUTHORIZED" },
    reasonCode: "PAYMENT_AUTHORIZED",
  };
  await recordProviderOutcomeEvidence({
    db: fixture.db,
    fence: fixture.fence,
    outcome: authorizationOutcome,
    receivedAt: 1003,
  });
  await finalizeExchangeAuthorizationOutcome(
    fixture.db,
    fixture.fence,
    authorizationOutcome,
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay" },
  );
  const captureLease = await claimWorkflowCommand(fixture.db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "worker-domain-exchange-capture-reject",
    now: 1004,
  });
  const captureFence = await markWorkflowCommandDispatched(fixture.db, captureLease, { now: 1005 });
  return { ...fixture, captureFence };
}

async function exchangeRefundFence({ quarantineLot = false } = {}) {
  const fixture = await exchangeCaptureFence();
  if (quarantineLot) {
    fixture.raw.prepare(`
      INSERT INTO sealed_inventory_lot_events (
        id, lot_id, dedupe_key, verification_status, source_type,
        evidence_sha256, reason_code, occurred_at
      ) VALUES (?, 'lot_domain_exchange', ?, 'QUARANTINED', 'OPERATIONS', ?, ?, ?)
    `).run(
      "lot-event-domain-exchange-quarantine",
      "lot-event:domain-exchange:quarantine",
      "9".repeat(64),
      "POST_CAPTURE_REVIEW",
      1005,
    );
  } else {
    fixture.raw.prepare(`
      UPDATE custody_positions SET sealed_boxes = 1, total_cost_cents = 1000
      WHERE member_id = 'usr_domain_seller' AND product_id = 'federal-ae9ap'
    `).run();
  }
  const captureOutcome = {
    kind: "SUCCEEDED",
    providerReference: "pay_exchange_capture_refund_chain",
    result: { provider: "TestPay", status: "CAPTURED" },
    reasonCode: "PAYMENT_CAPTURED",
  };
  await recordProviderOutcomeEvidence({
    db: fixture.db,
    fence: fixture.captureFence,
    outcome: captureOutcome,
    receivedAt: 1006,
  });
  const recovered = await finalizeWorkflowTerminalOutcome({
    db: fixture.db,
    fence: fixture.captureFence,
    outcome: captureOutcome,
    source: { sourceType: "PROVIDER" },
    now: 1006,
  });
  assert.equal(recovered.applied, true);
  const refundLease = await claimWorkflowCommand(fixture.db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "worker-domain-exchange-refund",
    now: 1007,
  });
  assert.ok(refundLease);
  assert.equal(refundLease.command.commandType, "PAYMENT_REFUND");
  const refundFence = await markWorkflowCommandDispatched(fixture.db, refundLease, { now: 1008 });
  return { ...fixture, captureOutcome, refundFence };
}

test("V18 Exchange authorization retains exact escrow and queues one capture", async () => {
  const { raw, db, fence, escrowAccountId } = await exchangeFence();
  const result = await finalizeExchangeAuthorizationOutcome(
    db,
    fence,
    {
      kind: "SUCCEEDED",
      providerReference: "pay_exchange_auth_1",
      result: { status: "AUTHORIZED" },
      reasonCode: "PAYMENT_AUTHORIZED",
    },
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay" },
  );
  assert.deepEqual(result, {
    applied: true,
    commandStatus: "SUCCEEDED",
    aggregateStatus: "PROCESSING",
  });
  assert.deepEqual(row(raw.prepare(`
    SELECT status, payment_provider AS provider, payment_reference AS ref
    FROM exchange_trades WHERE id = 'trade_domain_auth'
  `).get()), { status: "PROCESSING", provider: null, ref: null });
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 2);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM custody_positions
    WHERE member_id = 'usr_domain_buyer' AND product_id = 'federal-ae9ap'
  `).get().count, 0);
  assert.deepEqual(row(raw.prepare(`
    SELECT sealed_boxes AS boxes, total_cost_cents AS cost, status
    FROM custody_positions
    WHERE member_id = 'usr_domain_seller' AND product_id = 'federal-ae9ap'
  `).get()), { boxes: 2, cost: 2000, status: "AVAILABLE" });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_custody_movements
    WHERE trade_id = 'trade_domain_auth'
  `).get().count, 0);
  assert.deepEqual(row(raw.prepare(`
    SELECT state, authorization_reference AS authorizationReference,
      capture_command_id AS captureCommandId, capture_reference AS captureReference
    FROM exchange_settlement_states WHERE trade_id = 'trade_domain_auth'
  `).get()), {
    state: "CAPTURE_PENDING",
    authorizationReference: "pay_exchange_auth_1",
    captureCommandId: raw.prepare(`
      SELECT id FROM workflow_commands
      WHERE aggregate_id = 'trade_domain_auth' AND command_type = 'PAYMENT_CAPTURE'
    `).get().id,
    captureReference: null,
  });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_payment_events
    WHERE trade_id = 'trade_domain_auth' AND event_type = 'AUTHORIZED'
  `).get().count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_commands
    WHERE aggregate_id = 'trade_domain_auth' AND command_type = 'PAYMENT_CAPTURE'
      AND status = 'PENDING'
  `).get().count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM payout_liabilities
    WHERE source_type = 'EXCHANGE_TRADE' AND source_id = 'trade_domain_auth'
  `).get().count, 0);
});

test("V18 Exchange captures before settlement and records one exact 3% seller liability", async () => {
  const { raw, db, fence, escrowAccountId } = await exchangeFence();
  const authorizationOutcome = {
    kind: "SUCCEEDED",
    providerReference: "pay_exchange_auth_capture_1",
    result: { status: "AUTHORIZED" },
    reasonCode: "PAYMENT_AUTHORIZED",
  };
  await recordProviderOutcomeEvidence({ db, fence, outcome: authorizationOutcome, receivedAt: 1003 });
  await finalizeExchangeAuthorizationOutcome(
    db,
    fence,
    authorizationOutcome,
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay" },
  );
  const captureLease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "worker-domain-exchange-capture",
    now: 1004,
  });
  const captureFence = await markWorkflowCommandDispatched(db, captureLease, { now: 1005 });
  const captureOutcome = {
    kind: "SUCCEEDED",
    providerReference: "pay_exchange_capture_1",
    result: { status: "CAPTURED" },
    reasonCode: "PAYMENT_CAPTURED",
  };
  await recordProviderOutcomeEvidence({ db, fence: captureFence, outcome: captureOutcome, receivedAt: 1006 });
  const result = await finalizeExchangeCaptureOutcome(
    db,
    captureFence,
    captureOutcome,
    { sourceType: "PROVIDER" },
    { now: 1006, providerName: "TestPay" },
  );
  assert.deepEqual(result, {
    applied: true,
    commandStatus: "SUCCEEDED",
    aggregateStatus: "ALLOCATED",
  });
  assert.deepEqual(row(raw.prepare(`
    SELECT status, payment_provider AS provider, payment_reference AS ref
    FROM exchange_trades WHERE id = 'trade_domain_auth'
  `).get()), { status: "ALLOCATED", provider: "TestPay", ref: "pay_exchange_capture_1" });
  assert.deepEqual(row(raw.prepare(`
    SELECT state, authorization_reference AS authorizationReference,
      capture_reference AS captureReference
    FROM exchange_settlement_states WHERE trade_id = 'trade_domain_auth'
  `).get()), {
    state: "SETTLED",
    authorizationReference: "pay_exchange_auth_capture_1",
    captureReference: "pay_exchange_capture_1",
  });
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 0);
  assert.deepEqual(row(raw.prepare(`
    SELECT sealed_boxes AS boxes, total_cost_cents AS cost
    FROM custody_positions
    WHERE member_id = 'usr_domain_buyer' AND product_id = 'federal-ae9ap'
  `).get()), { boxes: 2, cost: 3000 });
  assert.deepEqual(row(raw.prepare(`
    SELECT sealed_boxes AS boxes, total_cost_cents AS cost, status
    FROM custody_positions
    WHERE member_id = 'usr_domain_seller' AND product_id = 'federal-ae9ap'
  `).get()), { boxes: 0, cost: 0, status: "CLOSED" });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_custody_movements
    WHERE trade_id = 'trade_domain_auth'
  `).get().count, 2);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_payment_events
    WHERE trade_id = 'trade_domain_auth' AND event_type IN ('AUTHORIZED', 'CAPTURED')
  `).get().count, 2);
  assert.deepEqual(row(raw.prepare(`
    SELECT buyer_amount_cents AS buyerAmountCents,
      gross_amount_cents AS grossAmountCents,
      commission_cents AS commissionCents,
      amount_cents AS sellerAmountCents,
      status, payout_command_id AS payoutCommandId
    FROM payout_liabilities
    WHERE source_type = 'EXCHANGE_TRADE' AND source_id = 'trade_domain_auth'
  `).get()), {
    buyerAmountCents: 3000,
    grossAmountCents: 3000,
    commissionCents: 90,
    sellerAmountCents: 2910,
    status: "RECORDED",
    payoutCommandId: null,
  });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_commands
    WHERE workflow_type = 'MEMBER_PAYOUT' OR command_type = 'PAYOUT_CREATE'
  `).get().count, 0);
  const replay = await finalizeExchangeCaptureOutcome(
    db,
    captureFence,
    captureOutcome,
    { sourceType: "PROVIDER" },
    { now: 1007, providerName: "TestPay" },
  );
  assert.deepEqual(replay, {
    applied: false,
    commandStatus: "SUCCEEDED",
    aggregateStatus: "ALLOCATED",
  });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM payout_liabilities
    WHERE source_type = 'EXCHANGE_TRADE' AND source_id = 'trade_domain_auth'
  `).get().count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_custody_movements
    WHERE trade_id = 'trade_domain_auth'
  `).get().count, 2);
  const health = await getWorkflowHealth(db, { now: 1008 });
  assert.equal(health.workflowProjectionMismatchCount, 0);
  assert.equal(health.providerEvidenceMismatchCount, 0);
});

test("Exchange capture rejection retains exact escrow and queues one bound void", async () => {
  const { raw, db, captureFence, escrowAccountId } = await exchangeCaptureFence();
  const outcome = {
    kind: "REJECTED",
    providerReference: "pay_exchange_capture_declined_1",
    result: { status: "DECLINED" },
    errorCode: "CAPTURE_DECLINED",
    reasonCode: "PAYMENT_CAPTURE_DECLINED",
  };
  const stale = await finalizeExchangeCaptureOutcome(
    db,
    { ...captureFence, leaseToken: `${captureFence.leaseToken}:stale` },
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1006, providerName: "TestPay" },
  );
  assert.equal(stale.applied, false);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_commands
    WHERE aggregate_id = 'trade_domain_auth' AND command_type = 'PAYMENT_VOID'
  `).get().count, 0);
  const rejected = await finalizeExchangeCaptureOutcome(
    db,
    captureFence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1006, providerName: "TestPay" },
  );
  assert.deepEqual(rejected, {
    applied: true,
    commandStatus: "REJECTED",
    aggregateStatus: "PROCESSING",
  });
  assert.deepEqual(row(raw.prepare(`
    SELECT state, failure_code AS failureCode,
      capture_command_id AS captureCommandId,
      compensation_command_id AS compensationCommandId
    FROM exchange_settlement_states WHERE trade_id = 'trade_domain_auth'
  `).get()), {
    state: "VOID_PENDING",
    failureCode: "CAPTURE_DECLINED",
    captureCommandId: captureFence.command.id,
    compensationCommandId: raw.prepare(`
      SELECT id FROM workflow_commands
      WHERE aggregate_id = 'trade_domain_auth' AND command_type = 'PAYMENT_VOID'
    `).get().id,
  });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_commands void
    WHERE void.aggregate_id = 'trade_domain_auth' AND void.command_type = 'PAYMENT_VOID'
      AND void.status = 'PENDING' AND void.predecessor_command_id = ?
      AND void.compensates_command_id = ?
  `).get(captureFence.command.id, captureFence.command.predecessorCommandId).count, 1);
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 2);
  assert.deepEqual(row(raw.prepare(`
    SELECT status, quantity_available AS quantityAvailable
    FROM exchange_listings WHERE id = 'listing_domain_trade'
  `).get()), { status: "SOLD_OUT", quantityAvailable: 0 });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_payment_events
    WHERE trade_id = 'trade_domain_auth' AND event_type IN ('CAPTURED', 'VOIDED')
  `).get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payout_liabilities").get().count, 0);
  const replay = await finalizeExchangeCaptureOutcome(
    db,
    captureFence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1007, providerName: "TestPay" },
  );
  assert.equal(replay.applied, false);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_commands
    WHERE aggregate_id = 'trade_domain_auth' AND command_type = 'PAYMENT_VOID'
  `).get().count, 1);
});

test("known Exchange capture success queues a full refund when allocation cannot project", async () => {
  const { raw, db, refundFence, captureFence, captureOutcome, escrowAccountId } = await exchangeRefundFence();
  assert.deepEqual(row(raw.prepare(`
    SELECT trade.status, settlement.state,
      settlement.capture_command_id AS captureCommandId,
      settlement.compensation_command_id AS compensationCommandId,
      settlement.capture_reference AS captureReference,
      settlement.failure_code AS failureCode,
      settlement.captured_at AS capturedAt
    FROM exchange_trades trade
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    WHERE trade.id = 'trade_domain_auth'
  `).get()), {
    status: "PROCESSING",
    state: "REFUND_PENDING",
    captureCommandId: captureFence.command.id,
    compensationCommandId: refundFence.command.id,
    captureReference: "pay_exchange_capture_refund_chain",
    failureCode: "CAPTURE_PROJECTION_FAILED",
    capturedAt: 1006,
  });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_commands
    WHERE id = ? AND workflow_type = 'EXCHANGE_TRADE'
      AND aggregate_id = 'trade_domain_auth' AND command_type = 'PAYMENT_REFUND'
      AND predecessor_command_id = ? AND compensates_command_id = ?
      AND amount_cents = 3000 AND currency = 'USD'
  `).get(refundFence.command.id, captureFence.command.id, captureFence.command.id).count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_payment_events
    WHERE trade_id = 'trade_domain_auth' AND event_type = 'CAPTURED'
      AND command_id = ? AND provider_reference = 'pay_exchange_capture_refund_chain'
  `).get(captureFence.command.id).count, 1);
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 2);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payout_liabilities").get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM exchange_custody_movements").get().count, 0);
  const replay = await finalizeWorkflowTerminalOutcome({
    db,
    fence: captureFence,
    outcome: captureOutcome,
    source: { sourceType: "PROVIDER" },
    now: 1007,
  });
  assert.equal(replay.applied, false);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_commands
    WHERE aggregate_id = 'trade_domain_auth' AND command_type = 'PAYMENT_REFUND'
  `).get().count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_payment_events
    WHERE trade_id = 'trade_domain_auth' AND event_type = 'CAPTURED'
  `).get().count, 1);
});

test("Exchange refund success releases exact escrow once and preserves capture evidence", async () => {
  const { raw, db, refundFence, escrowAccountId, reservedAccountId } = await exchangeRefundFence();
  const outcome = {
    kind: "SUCCEEDED",
    providerReference: "pay_exchange_refund_1",
    result: { status: "REFUNDED" },
    reasonCode: "PAYMENT_REFUNDED",
  };
  await recordProviderOutcomeEvidence({ db, fence: refundFence, outcome, receivedAt: 1009 });
  const refunded = await finalizeExchangeRefundOutcome(
    db,
    refundFence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1009, providerName: "TestPay" },
  );
  assert.deepEqual(refunded, {
    applied: true,
    commandStatus: "SUCCEEDED",
    aggregateStatus: "FAILED_RELEASED",
  });
  assert.deepEqual(row(raw.prepare(`
    SELECT trade.status, settlement.state,
      settlement.capture_reference AS captureReference,
      settlement.captured_at AS capturedAt,
      settlement.settled_at AS settledAt
    FROM exchange_trades trade
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    WHERE trade.id = 'trade_domain_auth'
  `).get()), {
    status: "FAILED_RELEASED",
    state: "FAILED_RELEASED",
    captureReference: "pay_exchange_capture_refund_chain",
    capturedAt: 1006,
    settledAt: null,
  });
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 0);
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(reservedAccountId).boxes, 2);
  assert.deepEqual(row(raw.prepare(`
    SELECT status, quantity_available AS quantityAvailable
    FROM exchange_listings WHERE id = 'listing_domain_trade'
  `).get()), { status: "ACTIVE", quantityAvailable: 2 });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_payment_events
    WHERE trade_id = 'trade_domain_auth' AND event_type = 'REFUNDED'
      AND command_id = ? AND provider_reference = 'pay_exchange_refund_1'
  `).get(refundFence.command.id).count, 1);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payout_liabilities").get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM exchange_custody_movements").get().count, 0);
  const health = await getWorkflowHealth(db, { now: 1009 });
  assert.equal(health.workflowProjectionMismatchCount, 0);
  assert.equal(health.providerEvidenceMismatchCount, 0);
  const replay = await finalizeExchangeRefundOutcome(
    db,
    refundFence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1010, providerName: "TestPay" },
  );
  assert.equal(replay.applied, false);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM custody_lot_transfers
    WHERE reversal_of_id = 'escrow_domain_exchange'
  `).get().count, 1);
});

test("Exchange refund rejection quarantines captured funds and retained escrow", async () => {
  const { raw, db, refundFence, escrowAccountId } = await exchangeRefundFence();
  const rejected = await finalizeExchangeRefundOutcome(
    db,
    refundFence,
    {
      kind: "REJECTED",
      providerReference: "pay_exchange_refund_declined_1",
      result: { status: "DECLINED" },
      errorCode: "REFUND_DECLINED",
      reasonCode: "PAYMENT_REFUND_DECLINED",
    },
    { sourceType: "PROVIDER" },
    { now: 1009, providerName: "TestPay" },
  );
  assert.equal(rejected.aggregateStatus, "MANUAL_REVIEW");
  assert.deepEqual(row(raw.prepare(`
    SELECT trade.status, settlement.state,
      trade.failure_code AS tradeFailure,
      settlement.failure_code AS settlementFailure
    FROM exchange_trades trade
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    WHERE trade.id = 'trade_domain_auth'
  `).get()), {
    status: "MANUAL_REVIEW",
    state: "MANUAL_REVIEW",
    tradeFailure: "REFUND_DECLINED",
    settlementFailure: "REFUND_DECLINED",
  });
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 2);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_payment_events
    WHERE trade_id = 'trade_domain_auth' AND event_type = 'REFUNDED'
  `).get().count, 0);
});

test("Exchange void success releases exact escrow without settlement or seller payout", async () => {
  const { raw, db, captureFence, escrowAccountId, reservedAccountId } = await exchangeCaptureFence();
  const captureOutcome = {
    kind: "REJECTED",
    providerReference: "pay_exchange_capture_declined_void_1",
    result: { status: "DECLINED" },
    errorCode: "CAPTURE_DECLINED",
    reasonCode: "PAYMENT_CAPTURE_DECLINED",
  };
  await recordProviderOutcomeEvidence({ db, fence: captureFence, outcome: captureOutcome, receivedAt: 1006 });
  await finalizeExchangeCaptureOutcome(
    db,
    captureFence,
    captureOutcome,
    { sourceType: "PROVIDER" },
    { now: 1006, providerName: "TestPay" },
  );
  const voidLease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "worker-domain-exchange-void",
    now: 1007,
  });
  const voidFence = await markWorkflowCommandDispatched(db, voidLease, { now: 1008 });
  const outcome = {
    kind: "SUCCEEDED",
    providerReference: "pay_exchange_void_1",
    result: { status: "VOIDED" },
    reasonCode: "PAYMENT_VOIDED",
  };
  await recordProviderOutcomeEvidence({ db, fence: voidFence, outcome, receivedAt: 1009 });
  const voided = await finalizeExchangeVoidOutcome(
    db,
    voidFence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1009, providerName: "TestPay" },
  );
  assert.deepEqual(voided, {
    applied: true,
    commandStatus: "SUCCEEDED",
    aggregateStatus: "FAILED_RELEASED",
  });
  assert.deepEqual(row(raw.prepare(`
    SELECT trade.status, settlement.state,
      settlement.compensation_command_id AS compensationCommandId
    FROM exchange_trades trade
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    WHERE trade.id = 'trade_domain_auth'
  `).get()), {
    status: "FAILED_RELEASED",
    state: "FAILED_RELEASED",
    compensationCommandId: voidFence.command.id,
  });
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 0);
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(reservedAccountId).boxes, 2);
  assert.deepEqual(row(raw.prepare(`
    SELECT status, quantity_available AS quantityAvailable
    FROM exchange_listings WHERE id = 'listing_domain_trade'
  `).get()), { status: "ACTIVE", quantityAvailable: 2 });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM custody_lot_transfers
    WHERE reversal_of_id = 'escrow_domain_exchange'
  `).get().count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_payment_events
    WHERE trade_id = 'trade_domain_auth' AND event_type = 'VOIDED'
      AND command_id = ? AND provider_reference = 'pay_exchange_void_1'
  `).get(voidFence.command.id).count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_payment_events
    WHERE trade_id = 'trade_domain_auth' AND event_type = 'CAPTURED'
  `).get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payout_liabilities").get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM exchange_custody_movements").get().count, 0);
  const replay = await finalizeExchangeVoidOutcome(
    db,
    voidFence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1010, providerName: "TestPay" },
  );
  assert.equal(replay.applied, false);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM custody_lot_transfers
    WHERE reversal_of_id = 'escrow_domain_exchange'
  `).get().count, 1);
  const health = await getWorkflowHealth(db, { now: 1011 });
  assert.equal(health.workflowProjectionMismatchCount, 0);
  assert.equal(health.providerEvidenceMismatchCount, 0);
});

test("Exchange void rejection quarantines retained escrow for Operations review", async () => {
  const { raw, db, captureFence, escrowAccountId } = await exchangeCaptureFence();
  await finalizeExchangeCaptureOutcome(
    db,
    captureFence,
    {
      kind: "REJECTED",
      providerReference: "pay_exchange_capture_declined_review_1",
      result: { status: "DECLINED" },
      errorCode: "CAPTURE_DECLINED",
      reasonCode: "PAYMENT_CAPTURE_DECLINED",
    },
    { sourceType: "PROVIDER" },
    { now: 1006, providerName: "TestPay" },
  );
  const voidLease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "worker-domain-exchange-void-review",
    now: 1007,
  });
  const voidFence = await markWorkflowCommandDispatched(db, voidLease, { now: 1008 });
  const reviewed = await finalizeExchangeVoidOutcome(
    db,
    voidFence,
    {
      kind: "REJECTED",
      providerReference: "pay_exchange_void_declined_1",
      result: { status: "DECLINED" },
      errorCode: "VOID_DECLINED",
      reasonCode: "PAYMENT_VOID_DECLINED",
    },
    { sourceType: "PROVIDER" },
    { now: 1009, providerName: "TestPay" },
  );
  assert.equal(reviewed.aggregateStatus, "MANUAL_REVIEW");
  assert.deepEqual(row(raw.prepare(`
    SELECT trade.status, settlement.state, trade.failure_code AS tradeFailure,
      settlement.failure_code AS settlementFailure
    FROM exchange_trades trade
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    WHERE trade.id = 'trade_domain_auth'
  `).get()), {
    status: "MANUAL_REVIEW",
    state: "MANUAL_REVIEW",
    tradeFailure: "VOID_DECLINED",
    settlementFailure: "VOID_DECLINED",
  });
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 2);
  assert.deepEqual(row(raw.prepare(`
    SELECT status, quantity_available AS quantityAvailable
    FROM exchange_listings WHERE id = 'listing_domain_trade'
  `).get()), { status: "SOLD_OUT", quantityAvailable: 0 });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM custody_lot_transfers
    WHERE reversal_of_id = 'escrow_domain_exchange'
  `).get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payout_liabilities").get().count, 0);
});

test("Exchange authorization rejection restores the listing with one exact reversal", async () => {
  const { raw, db, fence, escrowAccountId, reservedAccountId } = await exchangeFence();
  const result = await finalizeExchangeAuthorizationOutcome(
    db,
    fence,
    {
      kind: "REJECTED",
      providerReference: "pay_exchange_decline_1",
      result: { status: "DECLINED" },
      errorCode: "PAYMENT_DECLINED",
      reasonCode: "PAYMENT_DECLINED",
    },
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay" },
  );
  assert.deepEqual(result, {
    applied: true,
    commandStatus: "REJECTED",
    aggregateStatus: "FAILED_RELEASED",
  });
  assert.deepEqual(row(raw.prepare(`
    SELECT status, quantity_available AS quantityAvailable
    FROM exchange_listings WHERE id = 'listing_domain_trade'
  `).get()), { status: "ACTIVE", quantityAvailable: 2 });
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 0);
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(reservedAccountId).boxes, 2);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM custody_lot_transfers
    WHERE reversal_of_id = 'escrow_domain_exchange'
  `).get().count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_custody_movements
    WHERE trade_id = 'trade_domain_auth'
  `).get().count, 0);
  const health = await getWorkflowHealth(db, { now: 1004 });
  assert.equal(health.workflowProjectionMismatchCount, 0);
});

test("unknown Exchange authorization retains exact escrow for Operations review", async () => {
  const { raw, db, fence, escrowAccountId } = await exchangeFence();
  const result = await finalizeExchangeAuthorizationOutcome(
    db,
    fence,
    {
      kind: "UNKNOWN",
      providerReference: "pay_exchange_unknown_1",
      result: { status: "UNKNOWN" },
      errorCode: "PROVIDER_OUTCOME_UNKNOWN",
    },
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay" },
  );
  assert.deepEqual(result, {
    applied: true,
    commandStatus: "RECONCILIATION_REQUIRED",
    aggregateStatus: "MANUAL_REVIEW",
  });
  assert.deepEqual(row(raw.prepare(`
    SELECT status, payment_provider AS provider, payment_reference AS ref
    FROM exchange_trades WHERE id = 'trade_domain_auth'
  `).get()), {
    status: "MANUAL_REVIEW",
    provider: "TestPay",
    ref: "pay_exchange_unknown_1",
  });
  assert.equal(raw.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes
    FROM custody_lot_balances WHERE account_id = ?
  `).get(escrowAccountId).boxes, 2);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM exchange_custody_movements
    WHERE trade_id = 'trade_domain_auth'
  `).get().count, 0);
  const health = await getWorkflowHealth(db, { now: 1004 });
  assert.equal(health.workflowProjectionMismatchCount, 0);
});
