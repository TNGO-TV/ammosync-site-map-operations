import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  applyWorkflowOutcome,
  enqueueWorkflowCommand,
  reapExpiredWorkflowLeases,
} from "../lib/workflow-commands.ts";
import {
  processOneWorkflowCommand,
  redriveStoredProviderOutcomes,
} from "../lib/workflow-processor.ts";
import { getWorkflowHealth } from "../lib/workflow-health.ts";

const root = new URL("../", import.meta.url);

class NodeD1Statement {
  constructor(database, sql, bindings = []) {
    this.database = database;
    this.sql = sql;
    this.bindings = bindings;
  }
  bind(...bindings) { return new NodeD1Statement(this.database, this.sql, bindings); }
  async first() { return this.database.prepare(this.sql).get(...this.bindings) ?? null; }
  async all() {
    const rows = this.database.prepare(this.sql).all(...this.bindings);
    return { success: true, results: rows, meta: { changes: rows.length } };
  }
  async run() { return this.execute(); }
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
  constructor(database) { this.database = database; }
  prepare(sql) { return new NodeD1Statement(this.database, sql); }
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

async function pendingPaymentCommand() {
  const fixture = makeDb();
  fixture.raw.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)")
    .run("usr_processor_v18", "processor-v18@example.test", "Processor V18");
  const queued = await enqueueWorkflowCommand(fixture.db, {
    workflowType: "ORDER",
    aggregateId: "processor_order_v18",
    actorMemberId: "usr_processor_v18",
    clientRequestId: "processor-client-request-v18",
    requestId: "processor-server-request-v18",
    runtimeMode: "DEMO",
    businessDate: "2026-08-28",
    dedupeKey: "processor:order:v18:authorize",
    commandType: "PAYMENT_AUTHORIZE",
    payload: { amountCents: 2856, currency: "USD", orderId: "processor_order_v18" },
    sensitiveInputRef: "payment-input:processor-v18",
    fromState: "NONE",
    expectedState: "PAYMENT_AUTHORIZATION_PENDING",
    successState: "AUTHORIZED",
    rejectionState: "DECLINED",
    amountCents: 2856,
    currency: "USD",
    requestSource: "SYSTEM",
    requestReasonCode: "PROCESSOR_TEST_REQUESTED",
    now: 1000,
  });
  return { ...fixture, commandId: queued.command.id };
}

const successOutcome = {
  kind: "SUCCEEDED",
  providerReference: "pay_known_success_1",
  result: { provider: "TestPay", status: "AUTHORIZED" },
  reasonCode: "PAYMENT_AUTHORIZED",
};

function adapter(dispatch) {
  return {
    providerKey: "PAYMENTS",
    implementationVersion: "test-payments-v18",
    certifiedContractSha256: "d".repeat(64),
    dispatch,
  };
}

test("known provider success is journaled before a failing domain projector", async () => {
  const { raw, db, commandId } = await pendingPaymentCommand();
  let now = 1001;
  let dispatchCount = 0;
  const result = await processOneWorkflowCommand({
    db,
    adapter: adapter(async () => {
      dispatchCount += 1;
      return successOutcome;
    }),
    runtimeMode: "DEMO",
    workerId: "processor-worker-v18",
    now: 1001,
    clock: () => now,
    leaseSeconds: 30,
    timeoutMs: 100,
    allowDemoAdapterForTests: true,
    terminalHandler: async () => { throw new Error("projection exploded"); },
  });
  assert.equal(dispatchCount, 1);
  assert.equal(result.status, "RECONCILIATION_REQUIRED");
  const command = raw.prepare(`
    SELECT status, provider_reference AS providerReference,
      last_error_code AS lastErrorCode, result_json AS resultJson,
      lease_owner AS leaseOwner
    FROM workflow_commands WHERE id = ?
  `).get(commandId);
  assert.deepEqual({ ...command }, {
    status: "RECONCILIATION_REQUIRED",
    providerReference: "pay_known_success_1",
    lastErrorCode: "DOMAIN_PROJECTION_FAILED",
    resultJson: null,
    leaseOwner: null,
  });
  const evidence = raw.prepare(`
    SELECT outcome_kind AS outcomeKind, provider_reference AS providerReference,
      result_json AS resultJson, claim_count AS claimCount,
      attempt_count AS attemptCount, received_at AS receivedAt
    FROM workflow_provider_outcomes WHERE command_id = ?
  `).get(commandId);
  assert.deepEqual({ ...evidence }, {
    outcomeKind: "SUCCEEDED",
    providerReference: "pay_known_success_1",
    resultJson: '{"provider":"TestPay","status":"AUTHORIZED"}',
    claimCount: 1,
    attemptCount: 1,
    receivedAt: 1001,
  });
  assert.equal((await getWorkflowHealth(db, { now: 1001 })).providerOutcomeEvidenceMismatchCount, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM workflow_domain_projections").get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payment_events").get().count, 0);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_command_attempt_events
    WHERE command_id = ? AND event_type = 'RECONCILIATION_REQUIRED'
      AND error_code = 'DOMAIN_PROJECTION_FAILED'
  `).get(commandId).count, 1);

  const redriven = await redriveStoredProviderOutcomes({
    db,
    now: 1002,
    terminalHandler: async ({ db: redriveDb, fence, outcome, source, now: redriveNow }) => (
      await applyWorkflowOutcome(redriveDb, fence, outcome, source, { now: redriveNow })
    ),
  });
  assert.deepEqual(redriven, {
    candidateCount: 1,
    appliedCount: 1,
    failedCount: 0,
    fenceLostCount: 0,
  });
  assert.deepEqual({ ...raw.prepare(`
    SELECT status, provider_reference AS providerReference,
      result_json AS resultJson, last_error_code AS lastErrorCode
    FROM workflow_commands WHERE id = ?
  `).get(commandId) }, {
    status: "SUCCEEDED",
    providerReference: "pay_known_success_1",
    resultJson: '{"provider":"TestPay","status":"AUTHORIZED"}',
    lastErrorCode: null,
  });
  assert.deepEqual(await redriveStoredProviderOutcomes({
    db,
    now: 1003,
    terminalHandler: async () => ({ applied: true }),
  }), {
    candidateCount: 0,
    appliedCount: 0,
    failedCount: 0,
    fenceLostCount: 0,
  });

  raw.exec("DROP TRIGGER workflow_provider_outcomes_no_update");
  raw.prepare(`
    UPDATE workflow_provider_outcomes
    SET result_json = '{"tampered":true}'
    WHERE command_id = ?
  `).run(commandId);
  const tamperedHealth = await getWorkflowHealth(db, { now: 1003 });
  assert.equal(tamperedHealth.providerOutcomeEvidenceMismatchCount, 1);
  assert.ok(tamperedHealth.providerEvidenceMismatchCount >= 1);
});

test("a lease reaper cannot erase a provider success received after the fence expires", async () => {
  const { raw, db, commandId } = await pendingPaymentCommand();
  let now = 1001;
  let resolveDispatch;
  let signalDispatched;
  const dispatched = new Promise((resolve) => { signalDispatched = resolve; });
  const outcomePromise = new Promise((resolve) => { resolveDispatch = resolve; });
  const processing = processOneWorkflowCommand({
    db,
    adapter: adapter(async () => {
      signalDispatched();
      return await outcomePromise;
    }),
    runtimeMode: "DEMO",
    workerId: "processor-race-worker-v18",
    now: 1001,
    clock: () => now,
    leaseSeconds: 5,
    timeoutMs: 4000,
    allowDemoAdapterForTests: true,
    terminalHandler: async () => ({ applied: false }),
  });
  await dispatched;
  now = 1006;
  const reaped = await reapExpiredWorkflowLeases(db, { now, retryDelaySeconds: 5 });
  assert.equal(reaped.reconciliationRequired, 1);
  resolveDispatch(successOutcome);
  const result = await processing;
  assert.equal(result.status, "FENCE_LOST");
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM workflow_provider_outcomes
    WHERE command_id = ? AND outcome_kind = 'SUCCEEDED'
      AND provider_reference = 'pay_known_success_1' AND received_at = 1006
  `).get(commandId).count, 1);
  assert.equal(raw.prepare("SELECT status FROM workflow_commands WHERE id = ?").get(commandId).status, "RECONCILIATION_REQUIRED");
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM workflow_domain_projections").get().count, 0);
});

test("stored outcome redrive rejects a corrupted provider evidence envelope", async () => {
  const { raw, db, commandId } = await pendingPaymentCommand();
  const processed = await processOneWorkflowCommand({
    db,
    adapter: adapter(async () => successOutcome),
    runtimeMode: "DEMO",
    workerId: "processor-corrupt-evidence-worker-v18",
    now: 1001,
    clock: () => 1001,
    leaseSeconds: 30,
    timeoutMs: 100,
    allowDemoAdapterForTests: true,
    terminalHandler: async () => { throw new Error("projection exploded"); },
  });
  assert.equal(processed.status, "RECONCILIATION_REQUIRED");

  raw.exec("DROP TRIGGER workflow_provider_outcomes_no_update");
  raw.prepare(`
    UPDATE workflow_provider_outcomes
    SET outcome_evidence_sha256 = ?
    WHERE command_id = ?
  `).run("0".repeat(64), commandId);
  let terminalCalls = 0;
  assert.deepEqual(await redriveStoredProviderOutcomes({
    db,
    now: 1002,
    terminalHandler: async () => {
      terminalCalls += 1;
      return { applied: true };
    },
  }), {
    candidateCount: 1,
    appliedCount: 0,
    failedCount: 1,
    fenceLostCount: 0,
  });
  assert.equal(terminalCalls, 0);
  assert.equal(raw.prepare("SELECT status FROM workflow_commands WHERE id = ?").get(commandId).status, "RECONCILIATION_REQUIRED");
});
