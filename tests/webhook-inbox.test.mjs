import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  applyWorkflowOutcome,
  claimWorkflowCommand,
  enqueueWorkflowCommand,
  markWorkflowCommandDispatched,
  sha256Hex,
} from "../lib/workflow-commands.ts";
import {
  drainVerifiedWebhookDeliveries,
  receiveVerifiedWebhook,
  WebhookInboxError,
} from "../lib/webhook-inbox.ts";
import { finalizeOrderAuthorizationOutcome } from "../lib/workflow-domain-outcomes.ts";
import { getWorkflowHealth } from "../lib/workflow-health.ts";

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
    this.failProjectionOnce = false;
    this.failAppliedResolutionOnce = false;
  }

  prepare(sql) {
    return new NodeD1Statement(this.database, sql);
  }

  async batch(statements) {
    if (this.failProjectionOnce && statements.some((statement) =>
      statement.sql.includes("INSERT OR IGNORE INTO workflow_domain_projections"))) {
      this.failProjectionOnce = false;
      throw new Error("injected projection failure");
    }
    if (this.failAppliedResolutionOnce && statements.some((statement) =>
      statement.sql.includes("workflow_webhook_resolution_events")
      && statement.sql.includes("'APPLIED'"))) {
      this.failAppliedResolutionOnce = false;
      throw new Error("injected resolution failure");
    }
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
    .filter((entry) => entry.endsWith(".sql") && entry < "0018_")
    .sort()) {
    raw.exec(readFileSync(new URL(`drizzle/${name}`, root), "utf8")
      .replaceAll("--> statement-breakpoint", ""));
  }
  return { raw, db: new NodeD1Database(raw) };
}

async function waitingOrderCommand(input = { waitForProvider: true }) {
  const { raw, db } = makeDb();
  raw.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)")
    .run("usr_webhook_v18", "webhook-v18@example.test", "Webhook V18 buyer");
  raw.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents,
      status, expires_at, runtime_mode, signed_payload_json, signed_payload_sha256,
      signature_sha256, signing_key_id, signed_at, eligibility_evidence_sha256
    ) VALUES ('quote_webhook_v18', 'usr_webhook_v18', 'federal-ae9ap',
      'mrc_0001', 'quote-webhook-v18', 2, 'STORAGE', 1428, 2856, 1446,
      'USED', 2000000000, 'PILOT', '{}', '${"a".repeat(64)}',
      '${"b".repeat(64)}', 'test-key-v18', 1000, '${"c".repeat(64)}')
  `).run();
  raw.prepare(`
    INSERT INTO commerce_orders (
      id, member_id, quote_id, product_id, merchant_id, client_request_id,
      quantity, fulfillment, amount_cents, payment_method, runtime_mode,
      business_date, status
    ) VALUES ('order_webhook_v18', 'usr_webhook_v18', 'quote_webhook_v18',
      'federal-ae9ap', 'mrc_0001', 'order-webhook-v18', 2, 'STORAGE',
      2856, 'PAYMENTCO', 'PILOT', '2026-08-28', 'PAYMENT_AUTHORIZATION_PENDING')
  `).run();
  raw.prepare(`
    INSERT INTO order_allocations (
      id, order_id, member_id, product_id, quantity, allocation_type,
      warehouse_code, state
    ) VALUES ('allocation_webhook_v18', 'order_webhook_v18', 'usr_webhook_v18',
      'federal-ae9ap', 2, 'STORAGE', 'FP-AZ-01', 'ESCROWED')
  `).run();
  raw.prepare(`
    INSERT OR IGNORE INTO custody_accounts (id, account_type, warehouse_code)
    VALUES ('custody:external:webhook-v18', 'EXTERNAL', 'FP-AZ-01')
  `).run();
  raw.prepare(`
    INSERT INTO sealed_inventory_lots (
      id, product_id, warehouse_code, manufacturer_lot_code, source_type,
      source_reference, verification_status, declared_boxes, rounds_per_box,
      evidence_sha256, received_at
    ) VALUES ('lot_webhook_v18', 'federal-ae9ap', 'FP-AZ-01', 'WEBHOOK-V18-LOT',
      'SUPPLIER_RECEIPT', 'WEBHOOK-V18-LOT', 'VERIFIED', 2, 50, ?, 900)
  `).run("d".repeat(64));
  raw.prepare(`
    INSERT OR IGNORE INTO custody_accounts (
      id, account_type, warehouse_code, merchant_id
    ) VALUES ('custody:merchant:webhook-v18', 'MERCHANT_AVAILABLE', 'FP-AZ-01', 'mrc_0001')
  `).run();
  raw.prepare(`
    INSERT INTO custody_accounts (
      id, account_type, warehouse_code, entity_type, entity_id
    ) VALUES ('custody:order-escrow:webhook-v18', 'ORDER_ESCROW', 'FP-AZ-01',
      'order', 'order_webhook_v18')
  `).run();
  raw.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id, quantity,
      released_cost_cents, received_cost_cents, correlation_type,
      correlation_id, request_id, evidence_sha256, occurred_at
    ) VALUES ('open_webhook_v18', 'webhook:v18:open', 'lot_webhook_v18',
      'custody:external:webhook-v18', 'custody:merchant:webhook-v18', 2,
      0, 2000, 'DEMO_SEED', 'webhook-v18-seed', 'webhook-v18-open', ?, 900)
  `).run("e".repeat(64));
  raw.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id, quantity,
      released_cost_cents, received_cost_cents, correlation_type,
      correlation_id, request_id, actor_member_id, evidence_sha256, occurred_at
    ) VALUES ('escrow_webhook_v18', 'webhook:v18:escrow', 'lot_webhook_v18',
      'custody:merchant:webhook-v18', 'custody:order-escrow:webhook-v18', 2,
      2000, 2000, 'ORDER_ESCROW', 'order_webhook_v18', 'server-webhook-v18',
      'usr_webhook_v18', ?, 999)
  `).run("f".repeat(64));
  raw.prepare(`
    UPDATE inventory_balances SET available_boxes = available_boxes - 2
    WHERE product_id = 'federal-ae9ap' AND merchant_id = 'mrc_0001'
  `).run();

  const queued = await enqueueWorkflowCommand(db, {
    workflowType: "ORDER",
    aggregateId: "order_webhook_v18",
    actorMemberId: "usr_webhook_v18",
    clientRequestId: "order-webhook-v18",
    requestId: "server-webhook-v18",
    runtimeMode: "PILOT",
    businessDate: "2026-08-28",
    dedupeKey: "order:webhook:v18:payment-authorize",
    commandType: "PAYMENT_AUTHORIZE",
    payload: {
      orderId: "order_webhook_v18",
      quoteId: "quote_webhook_v18",
      merchantAccountId: "mrc_0001",
      customerReference: "usr_webhook_v18",
      amountCents: 2856,
      currency: "USD",
    },
    sensitiveInputRef: "vaultref:test:webhook-v18",
    fromState: "NONE",
    expectedState: "PAYMENT_AUTHORIZATION_PENDING",
    successState: "AUTHORIZED",
    rejectionState: "DECLINED",
    amountCents: 2856,
    currency: "USD",
    now: 1000,
    requestSource: "MEMBER",
    requestActorMemberId: "usr_webhook_v18",
    requestReasonCode: "PAYMENT_AUTHORIZATION_REQUESTED",
  });
  const lease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "PILOT",
    workerId: "webhook-worker-v18",
    now: 1001,
  });
  const fence = await markWorkflowCommandDispatched(db, lease, { now: 1002 });
  if (input.waitForProvider) {
    await applyWorkflowOutcome(
      db,
      fence,
      {
        kind: "PENDING",
        providerReference: "pay_webhook_provider_v18",
        result: { status: "PENDING" },
        nextCheckAt: 1100,
      },
      { sourceType: "PROVIDER" },
      { now: 1003 },
    );
  }
  return {
    raw,
    db,
    fence,
    commandId: queued.command.id,
    correlationKey: queued.command.providerIdempotencyKey,
  };
}

const validVerifier = async ({ rawBody, signatureHeader }) => ({
  verified: signatureHeader === "valid-signature-v18" && rawBody.byteLength > 0,
  verifierVersion: "test-verifier-v18",
  verificationEvidenceSha256: "1".repeat(64),
});

const extractor = ({ parsedBody }) => parsedBody;

function webhookBody(input) {
  return JSON.stringify({
    ...(input.rawFields ?? {}),
    externalEventId: input.externalEventId,
    eventType: "payment.authorization.updated",
    correlationKey: input.correlationKey,
    commandId: input.commandId ?? "untrusted-body-command-id",
    deliverySequence: input.deliverySequence ?? 1,
    expectedCommandStatus: "WAITING_PROVIDER",
    payload: input.payload ?? { status: input.outcome.kind },
    outcome: input.outcome,
  });
}

function successOutcome(reference = "pay_webhook_provider_v18") {
  return {
    kind: "SUCCEEDED",
    providerReference: reference,
    result: {
      authorizationExpiresAt: 2000,
      provider: "TestPay",
      status: "AUTHORIZED",
    },
    reasonCode: "PAYMENT_AUTHORIZED",
  };
}

async function receive(db, body, now) {
  return await receiveVerifiedWebhook({
    db,
    providerKey: "PAYMENTS",
    body,
    signatureHeader: "valid-signature-v18",
    verify: validVerifier,
    extract: extractor,
    now,
  });
}

test("invalid signatures are rejected before JSON parsing and persist no webhook evidence", async () => {
  const { raw, db } = makeDb();
  let verifiedExactBytes = false;
  await assert.rejects(
    () => receiveVerifiedWebhook({
      db,
      providerKey: "PAYMENTS",
      body: new Uint8Array([0xff, 0xfe, 0xfd]),
      signatureHeader: "invalid-signature-v18",
      verify: async ({ rawBody }) => {
        verifiedExactBytes = rawBody[0] === 0xff && rawBody[1] === 0xfe;
        return {
          verified: false,
          verifierVersion: "test-verifier-v18",
          verificationEvidenceSha256: "2".repeat(64),
        };
      },
      extract: () => { throw new Error("extractor must not run"); },
      now: 1000,
    }),
    (error) => error instanceof WebhookInboxError && error.code === "WEBHOOK_SIGNATURE_INVALID",
  );
  assert.equal(verifiedExactBytes, true);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM integration_webhook_inbox").get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM provider_webhook_raw_evidence").get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM provider_webhook_rejections").get().count, 0);
});

test("signed malformed bodies retain immutable rejection metadata without raw content", async () => {
  const { raw, db } = makeDb();
  const sensitiveBody = '{"pan":"4111111111111111","token":"secret-token-v18","document":"passport-v18"';
  await assert.rejects(
    () => receiveVerifiedWebhook({
      db,
      providerKey: "PAYMENTS",
      body: sensitiveBody,
      signatureHeader: "valid-signature-v18",
      verify: validVerifier,
      extract: extractor,
      now: 1000,
    }),
    (error) => error instanceof WebhookInboxError && error.code === "MALFORMED_WEBHOOK_BODY",
  );
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM integration_webhook_inbox").get().count, 0);
  assert.equal(
    raw.prepare("PRAGMA table_info(provider_webhook_rejections)").all()
      .some((column) => column.name === "raw_body_base64"),
    false,
  );
  const rejection = { ...raw.prepare(`
    SELECT raw_body_sha256 AS rawBodySha256,
      raw_body_byte_length AS byteLength,
      signature_header_sha256 AS signatureHeaderSha256,
      verification_evidence_sha256 AS verificationEvidenceSha256,
      error_code AS errorCode FROM provider_webhook_rejections
  `).get() };
  assert.deepEqual(rejection, {
    rawBodySha256: await sha256Hex(sensitiveBody),
    byteLength: new TextEncoder().encode(sensitiveBody).byteLength,
    signatureHeaderSha256: await sha256Hex("valid-signature-v18"),
    verificationEvidenceSha256: "1".repeat(64),
    errorCode: "MALFORMED_WEBHOOK_BODY",
  });
  assert.equal(JSON.stringify(rejection).includes("4111111111111111"), false);
  assert.equal(JSON.stringify(rejection).includes("secret-token-v18"), false);
  assert.equal(JSON.stringify(rejection).includes("passport-v18"), false);
  assert.throws(
    () => raw.prepare("DELETE FROM provider_webhook_rejections").run(),
    /verified webhook rejection evidence is immutable/,
  );
});

test("a verified terminal webhook is bound by correlation and projects exactly once", async () => {
  const fixture = await waitingOrderCommand();
  const sensitiveValues = ["4111111111111111", "secret-token-v18", "passport-v18"];
  const body = webhookBody({
    externalEventId: "evt-webhook-success-v18",
    correlationKey: fixture.correlationKey,
    commandId: "attacker-selected-command",
    rawFields: {
      pan: sensitiveValues[0],
      token: sensitiveValues[1],
      document: sensitiveValues[2],
    },
    outcome: successOutcome(),
  });
  const received = await receive(fixture.db, body, 1004);
  assert.equal(received.resolution, "READY");
  assert.equal(received.command.id, fixture.commandId);
  assert.notEqual(received.command.id, "attacker-selected-command");
  assert.equal(fixture.raw.prepare(`
    SELECT command_id AS commandId FROM workflow_webhook_deliveries
    WHERE id = ?
  `).get(received.receipt.deliveryId).commandId, fixture.commandId);
  assert.equal(fixture.raw.prepare(`
    SELECT source_type AS sourceType FROM workflow_provider_outcomes
    WHERE id = ?
  `).get(received.providerOutcomeId).sourceType, "WEBHOOK");
  assert.equal(
    fixture.raw.prepare("PRAGMA table_info(provider_webhook_raw_evidence)").all()
      .some((column) => column.name === "raw_body_base64"),
    false,
  );
  const persistedWebhookEvidence = JSON.stringify({
    inbox: fixture.raw.prepare(`
      SELECT payload_json AS payloadJson FROM integration_webhook_inbox WHERE id = ?
    `).get(received.canonicalInboxId),
    rawMetadata: fixture.raw.prepare(`
      SELECT raw_body_sha256 AS rawBodySha256,
        raw_body_byte_length AS rawBodyByteLength,
        signature_header_sha256 AS signatureHeaderSha256,
        verifier_version AS verifierVersion,
        verified_event_sha256 AS verifiedEventSha256
      FROM provider_webhook_raw_evidence WHERE inbox_id = ?
    `).get(received.canonicalInboxId),
    outcome: fixture.raw.prepare(`
      SELECT result_json AS resultJson FROM workflow_provider_outcomes WHERE id = ?
    `).get(received.providerOutcomeId),
  });
  for (const sensitiveValue of sensitiveValues) {
    assert.equal(persistedWebhookEvidence.includes(sensitiveValue), false);
  }

  assert.deepEqual(
    await drainVerifiedWebhookDeliveries({ db: fixture.db, now: 1005 }),
    { observed: 0, applied: 1, duplicates: 0, failed: 0 },
  );
  assert.equal(fixture.raw.prepare("SELECT status FROM workflow_commands WHERE id = ?")
    .get(fixture.commandId).status, "SUCCEEDED");
  assert.equal(fixture.raw.prepare("SELECT status FROM commerce_orders WHERE id = 'order_webhook_v18'")
    .get().status, "WAREHOUSE_HOLD_PENDING");
  assert.equal(fixture.raw.prepare("SELECT status FROM integration_webhook_inbox")
    .get().status, "PROCESSED");
  assert.equal(fixture.raw.prepare("SELECT COUNT(*) AS count FROM workflow_domain_projections")
    .get().count, 1);
  const health = await getWorkflowHealth(fixture.db, { now: 1005 });
  assert.equal(health.webhookPayloadHashMismatchCount, 0);
  assert.equal(health.webhookEvidenceChainAnomalyCount, 0);
  assert.equal(health.webhookIntegrityExceptionCount, 0);
});

test("webhook insertion and health reject a forged processed receipt without evidence", async () => {
  const { raw, db } = makeDb();
  const payloadJson = JSON.stringify({ status: "FORGED" });
  const payloadSha256 = await sha256Hex(payloadJson);
  const insert = () => raw.prepare(`
    INSERT INTO integration_webhook_inbox (
      id, provider_key, external_event_id, event_type, correlation_key,
      payload_json, payload_sha256, verification_evidence_sha256,
      signature_verified_at, status, attempt_count, received_at, processed_at
    ) VALUES (?, 'PAYMENTS', 'evt-forged-processed-v18', 'payment.succeeded', NULL,
      ?, ?, ?, 1000, 'PROCESSED', 1, ?, ?)
  `).run(
    "inbox-forged-processed-v18",
    payloadJson,
    payloadSha256,
    "e".repeat(64),
    new Date(1000 * 1000).toISOString(),
    new Date(1001 * 1000).toISOString(),
  );
  assert.throws(insert, /must begin as an unprocessed receipt/);

  raw.exec("DROP TRIGGER integration_webhook_inbox_insert_shape_v18");
  insert();
  const health = await getWorkflowHealth(db, { now: 1002 });
  assert.equal(health.unverifiedWebhookCount, 0);
  assert.equal(health.unresolvedWebhookCount, 0);
  assert.equal(health.webhookPayloadHashMismatchCount, 0);
  assert.equal(health.webhookEvidenceChainAnomalyCount, 1);
  assert.equal(health.webhookIntegrityExceptionCount, 1);
});

test("a matching late webhook is deduplicated against a provider-won projection", async () => {
  const fixture = await waitingOrderCommand({ waitForProvider: false });
  const outcome = successOutcome();
  await finalizeOrderAuthorizationOutcome(
    fixture.db,
    fixture.fence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1003, providerName: "TestPay", authorizationExpiresAt: 2000 },
  );
  const received = await receive(fixture.db, webhookBody({
    externalEventId: "evt-webhook-provider-won-v18",
    correlationKey: fixture.correlationKey,
    outcome,
  }), 1004);
  assert.equal(received.resolution, "READY");
  assert.deepEqual(
    await drainVerifiedWebhookDeliveries({ db: fixture.db, now: 1005 }),
    { observed: 0, applied: 0, duplicates: 1, failed: 0 },
  );
  assert.equal(fixture.raw.prepare("SELECT COUNT(*) AS count FROM workflow_domain_projections")
    .get().count, 1);
  assert.equal(fixture.raw.prepare("SELECT COUNT(*) AS count FROM payment_events")
    .get().count, 1);
  assert.equal(fixture.raw.prepare(`
    SELECT resolution FROM workflow_webhook_resolution_events WHERE delivery_id = ?
  `).get(received.receipt.deliveryId).resolution, "DUPLICATE");

  const crossKind = await receive(fixture.db, webhookBody({
    externalEventId: "evt-webhook-provider-won-cross-kind-v18",
    correlationKey: fixture.correlationKey,
    payload: { status: "AUTHORIZED" },
    outcome: {
      kind: "REJECTED",
      providerReference: outcome.providerReference,
      result: outcome.result,
      errorCode: "PROVIDER_STATUS_CONFLICT",
      reasonCode: "PROVIDER_STATUS_CONFLICT",
    },
  }), 1006);
  assert.equal(crossKind.resolution, "CONFLICT");
});

test("an in-flight matching terminal webhook heals to a duplicate after provider projection wins", async () => {
  const fixture = await waitingOrderCommand({ waitForProvider: false });
  const outcome = successOutcome();
  const received = await receive(fixture.db, webhookBody({
    externalEventId: "evt-webhook-inflight-match-v18",
    correlationKey: fixture.correlationKey,
    outcome,
  }), 1003);
  assert.equal(received.resolution, "WAITING_PREDECESSOR");

  await finalizeOrderAuthorizationOutcome(
    fixture.db,
    fixture.fence,
    outcome,
    { sourceType: "PROVIDER" },
    { now: 1004, providerName: "TestPay", authorizationExpiresAt: 2000 },
  );
  assert.deepEqual(
    await drainVerifiedWebhookDeliveries({ db: fixture.db, now: 1005 }),
    { observed: 0, applied: 0, duplicates: 1, failed: 0 },
  );
  assert.equal(fixture.raw.prepare(`
    SELECT resolution FROM workflow_webhook_resolution_events WHERE delivery_id = ?
  `).get(received.receipt.deliveryId).resolution, "DUPLICATE");
  assert.equal(fixture.raw.prepare(`
    SELECT status FROM integration_webhook_inbox WHERE id = ?
  `).get(received.canonicalInboxId).status, "PROCESSED");
  assert.equal(fixture.raw.prepare("SELECT COUNT(*) AS count FROM workflow_domain_projections")
    .get().count, 1);
});

test("an in-flight conflicting terminal webhook heals to durable conflict evidence", async () => {
  const fixture = await waitingOrderCommand({ waitForProvider: false });
  const providerOutcome = successOutcome();
  const webhookOutcome = {
    kind: "REJECTED",
    providerReference: providerOutcome.providerReference,
    result: { provider: "TestPay", status: "DECLINED" },
    errorCode: "PAYMENT_DECLINED",
    reasonCode: "PAYMENT_DECLINED",
  };
  const received = await receive(fixture.db, webhookBody({
    externalEventId: "evt-webhook-inflight-conflict-v18",
    correlationKey: fixture.correlationKey,
    payload: { status: "DECLINED" },
    outcome: webhookOutcome,
  }), 1003);
  assert.equal(received.resolution, "WAITING_PREDECESSOR");

  await finalizeOrderAuthorizationOutcome(
    fixture.db,
    fixture.fence,
    providerOutcome,
    { sourceType: "PROVIDER" },
    { now: 1004, providerName: "TestPay", authorizationExpiresAt: 2000 },
  );
  assert.deepEqual(
    await drainVerifiedWebhookDeliveries({ db: fixture.db, now: 1005 }),
    { observed: 0, applied: 0, duplicates: 0, failed: 1 },
  );
  assert.deepEqual({ ...fixture.raw.prepare(`
    SELECT resolution, detail_json AS detailJson
    FROM workflow_webhook_resolution_events WHERE delivery_id = ?
  `).get(received.receipt.deliveryId) }, {
    resolution: "CONFLICT",
    detailJson: JSON.stringify({
      commandProviderReference: providerOutcome.providerReference,
      commandResultSha256: await sha256Hex(JSON.stringify(providerOutcome.result)),
      commandStatus: "SUCCEEDED",
      outcomeKind: "REJECTED",
      providerReference: webhookOutcome.providerReference,
      resultSha256: await sha256Hex(JSON.stringify(webhookOutcome.result)),
      terminalRaceRecovered: true,
    }),
  });
  assert.deepEqual({ ...fixture.raw.prepare(`
    SELECT status, last_error_code AS lastErrorCode
    FROM integration_webhook_inbox WHERE id = ?
  `).get(received.canonicalInboxId) }, {
    status: "FAILED",
    lastErrorCode: "WEBHOOK_TERMINAL_CONFLICT",
  });
  assert.equal(fixture.raw.prepare("SELECT status FROM workflow_commands WHERE id = ?")
    .get(fixture.commandId).status, "SUCCEEDED");
  assert.equal(fixture.raw.prepare("SELECT status FROM commerce_orders WHERE id = 'order_webhook_v18'")
    .get().status, "WAREHOUSE_HOLD_PENDING");
  assert.deepEqual(
    await drainVerifiedWebhookDeliveries({ db: fixture.db, now: 1006 }),
    { observed: 0, applied: 0, duplicates: 0, failed: 0 },
  );
});

test("exact duplicate and conflicting deliveries preserve one canonical inbox event", async () => {
  const fixture = await waitingOrderCommand();
  const body = webhookBody({
    externalEventId: "evt-webhook-duplicate-v18",
    correlationKey: fixture.correlationKey,
    outcome: successOutcome(),
  });
  const first = await receive(fixture.db, body, 1004);
  await drainVerifiedWebhookDeliveries({ db: fixture.db, now: 1005 });
  const duplicate = await receive(fixture.db, body, 1006);
  assert.equal(duplicate.resolution, "DUPLICATE");

  const conflictBody = webhookBody({
    externalEventId: "evt-webhook-duplicate-v18",
    correlationKey: fixture.correlationKey,
    payload: { status: "DECLINED" },
    outcome: {
      kind: "REJECTED",
      providerReference: "pay_webhook_conflict_v18",
      result: { provider: "TestPay", status: "DECLINED" },
      errorCode: "PAYMENT_DECLINED",
      reasonCode: "PAYMENT_DECLINED",
    },
  });
  const conflict = await receive(fixture.db, conflictBody, 1007);
  assert.equal(conflict.resolution, "CONFLICT");
  assert.equal(fixture.raw.prepare("SELECT COUNT(*) AS count FROM integration_webhook_inbox")
    .get().count, 1);
  assert.equal(fixture.raw.prepare("SELECT COUNT(*) AS count FROM provider_webhook_raw_evidence")
    .get().count, 3);
  assert.equal(fixture.raw.prepare("SELECT COUNT(*) AS count FROM workflow_webhook_deliveries")
    .get().count, 3);
  assert.equal(fixture.raw.prepare(`
    SELECT payload_sha256 AS payloadSha256 FROM integration_webhook_inbox WHERE id = ?
  `).get(first.canonicalInboxId).payloadSha256, first.receipt.payloadSha256);
  assert.deepEqual(fixture.raw.prepare(`
    SELECT resolution FROM workflow_webhook_resolution_events
    WHERE resolution IN ('DUPLICATE', 'CONFLICT') ORDER BY occurred_at
  `).all().map((entry) => entry.resolution), ["DUPLICATE", "CONFLICT"]);
});

test("out-of-order webhook deliveries wait for an observed predecessor", async () => {
  const fixture = await waitingOrderCommand();
  const secondBody = webhookBody({
    externalEventId: "evt-webhook-sequence-2-v18",
    correlationKey: fixture.correlationKey,
    deliverySequence: 2,
    outcome: successOutcome(),
  });
  const second = await receive(fixture.db, secondBody, 1004);
  assert.equal(second.resolution, "WAITING_PREDECESSOR");
  const secondDuplicate = await receive(fixture.db, secondBody, 1005);
  assert.equal(secondDuplicate.resolution, "DUPLICATE");
  assert.deepEqual(
    await drainVerifiedWebhookDeliveries({ db: fixture.db, now: 1005 }),
    { observed: 0, applied: 0, duplicates: 0, failed: 0 },
  );

  const first = await receive(fixture.db, webhookBody({
    externalEventId: "evt-webhook-sequence-1-v18",
    correlationKey: fixture.correlationKey,
    deliverySequence: 1,
    outcome: {
      kind: "PENDING",
      providerReference: "pay_webhook_provider_v18",
      result: { status: "PENDING" },
      nextCheckAt: 1200,
    },
  }), 1006);
  assert.equal(first.resolution, "READY");
  assert.deepEqual(
    await drainVerifiedWebhookDeliveries({ db: fixture.db, batchSize: 10, now: 1007 }),
    { observed: 1, applied: 1, duplicates: 0, failed: 0 },
  );
  assert.deepEqual(fixture.raw.prepare(`
    SELECT delivery_sequence AS deliverySequence, resolution
    FROM workflow_webhook_resolution_events
    WHERE command_id = ? ORDER BY delivery_sequence
  `).all(fixture.commandId).map((entry) => ({ ...entry })), [
    { deliverySequence: 1, resolution: "OBSERVED" },
    { deliverySequence: 2, resolution: "DUPLICATE" },
    { deliverySequence: 2, resolution: "APPLIED" },
  ]);
});

test("durable webhook outcomes survive projector failure and retry without re-receipt", async () => {
  const fixture = await waitingOrderCommand();
  const received = await receive(fixture.db, webhookBody({
    externalEventId: "evt-webhook-projector-retry-v18",
    correlationKey: fixture.correlationKey,
    outcome: successOutcome(),
  }), 1004);
  fixture.db.failProjectionOnce = true;
  assert.deepEqual(
    await drainVerifiedWebhookDeliveries({ db: fixture.db, now: 1005 }),
    { observed: 0, applied: 0, duplicates: 0, failed: 1 },
  );
  assert.equal(fixture.raw.prepare("SELECT status FROM workflow_commands WHERE id = ?")
    .get(fixture.commandId).status, "WAITING_PROVIDER");
  assert.equal(fixture.raw.prepare("SELECT status FROM integration_webhook_inbox WHERE id = ?")
    .get(received.canonicalInboxId).status, "FAILED");
  assert.equal(fixture.raw.prepare("SELECT COUNT(*) AS count FROM workflow_provider_outcomes WHERE id = ?")
    .get(received.providerOutcomeId).count, 1);

  assert.deepEqual(
    await drainVerifiedWebhookDeliveries({ db: fixture.db, now: 1006 }),
    { observed: 0, applied: 1, duplicates: 0, failed: 0 },
  );
  assert.equal(fixture.raw.prepare("SELECT status FROM integration_webhook_inbox WHERE id = ?")
    .get(received.canonicalInboxId).status, "PROCESSED");
});

test("a crash after domain projection heals the missing APPLIED resolution", async () => {
  const fixture = await waitingOrderCommand();
  const received = await receive(fixture.db, webhookBody({
    externalEventId: "evt-webhook-resolution-retry-v18",
    correlationKey: fixture.correlationKey,
    outcome: successOutcome(),
  }), 1004);
  fixture.db.failAppliedResolutionOnce = true;
  assert.deepEqual(
    await drainVerifiedWebhookDeliveries({ db: fixture.db, now: 1005 }),
    { observed: 0, applied: 0, duplicates: 0, failed: 1 },
  );
  assert.equal(fixture.raw.prepare("SELECT status FROM workflow_commands WHERE id = ?")
    .get(fixture.commandId).status, "SUCCEEDED");
  assert.equal(fixture.raw.prepare("SELECT COUNT(*) AS count FROM workflow_domain_projections")
    .get().count, 1);
  assert.equal(fixture.raw.prepare("SELECT COUNT(*) AS count FROM workflow_webhook_resolution_events")
    .get().count, 0);

  assert.deepEqual(
    await drainVerifiedWebhookDeliveries({ db: fixture.db, now: 1006 }),
    { observed: 0, applied: 1, duplicates: 0, failed: 0 },
  );
  assert.equal(fixture.raw.prepare(`
    SELECT resolution FROM workflow_webhook_resolution_events WHERE delivery_id = ?
  `).get(received.receipt.deliveryId).resolution, "APPLIED");
});
