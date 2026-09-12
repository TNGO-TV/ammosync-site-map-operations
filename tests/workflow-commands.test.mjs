import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  applyWorkflowOutcome,
  canonicalJson,
  claimWorkflowCommand,
  enqueueWorkflowCommand,
  markWorkflowCommandDispatched,
  prepareWorkflowCommand,
  reapExpiredWorkflowLeases,
  releaseUndispatchedClaim,
  WORKFLOW_COMMAND_TYPES,
  WORKFLOW_TYPES,
  WorkflowCommandError,
} from "../lib/workflow-commands.ts";
import { getWorkflowHealth } from "../lib/workflow-health.ts";
import { runWorkflowMaintenance } from "../lib/workflow-runner.ts";

const root = new URL("../", import.meta.url);

function plain(row) {
  return row ? { ...row } : row;
}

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
    return {
      success: true,
      results: [],
      meta: { changes: Number(result.changes ?? 0) },
    };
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
  const migrationNames = readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const name of migrationNames) {
    const sql = readFileSync(new URL("drizzle/" + name, root), "utf8")
      .replaceAll("--> statement-breakpoint", "");
    database.exec(sql);
  }
  database.prepare(
    "INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)",
  ).run("usr_workflow", "workflow@example.test", "Workflow member");
  return { raw: database, db: new NodeD1Database(database) };
}

function commandInput(overrides = {}) {
  return {
    workflowType: "ORDER",
    aggregateId: "order-workflow-1",
    actorMemberId: "usr_workflow",
    clientRequestId: "client-workflow-request-0001",
    requestId: "server-workflow-request-0001",
    runtimeMode: "DEMO",
    businessDate: "2026-08-27",
    dedupeKey: "order:workflow-1:payment-authorize",
    commandType: "PAYMENT_AUTHORIZE",
    payload: {
      amountCents: 5000,
      orderReference: "order-workflow-1",
    },
    sensitiveInputRef: "vaultref:payment-method-001",
    fromState: "NONE",
    expectedState: "AUTHORIZATION_PENDING",
    successState: "AUTHORIZED",
    rejectionState: "DECLINED",
    amountCents: 5000,
    currency: "USD",
    maxAttempts: 2,
    availableAt: 1000,
    now: 1000,
    requestSource: "MEMBER",
    requestActorMemberId: "usr_workflow",
    requestReasonCode: "PAYMENT_AUTHORIZATION_REQUESTED",
    requestDetail: { channel: "API" },
    ...overrides,
  };
}

test("workflow migration retains every database-enforced journal and fencing trigger", () => {
  const { raw } = makeDb();
  const requiredTriggers = [
    "workflow_commands_sensitive_insert",
    "workflow_commands_immutable_identity",
    "workflow_commands_terminal_immutable",
    "workflow_commands_no_delete",
    "workflow_commands_status_transition",
    "workflow_commands_transition_shape",
    "workflow_command_attempt_events_no_update",
    "workflow_command_attempt_events_no_delete",
    "workflow_command_attempt_events_binding",
    "workflow_command_attempt_events_monotonic",
    "workflow_commands_attempt_queued",
    "workflow_commands_attempt_transition",
    "workflow_state_events_no_update",
    "workflow_state_events_no_delete",
    "workflow_state_events_predecessor",
    "workflow_state_events_command_binding",
    "workflow_state_events_source_binding",
    "workflow_state_events_result_binding",
    "integration_webhook_inbox_verified_insert",
    "integration_webhook_inbox_immutable_identity",
    "commerce_orders_immutable_identity",
    "commerce_orders_provider_references_set_once",
    "commerce_orders_non_demo_initial_state",
    "commerce_orders_reference_shape_insert",
    "commerce_orders_status_transition",
    "commerce_orders_reference_shape",
    "commerce_orders_no_delete",
    "order_allocations_immutable_identity",
    "order_allocations_order_binding",
    "order_allocations_state_transition",
    "order_allocations_no_delete",
    "exchange_trades_immutable_identity",
    "exchange_trades_provider_reference_set_once",
    "exchange_trades_listing_binding",
    "exchange_trades_non_demo_initial_state",
    "exchange_trades_status_transition",
    "exchange_trades_non_demo_terminal_evidence",
    "exchange_trades_no_delete",
    "workflow_commands_order_aggregate_binding",
    "workflow_commands_exchange_trade_aggregate_binding",
    "workflow_domain_projections_binding",
    "workflow_domain_projections_no_update",
    "workflow_domain_projections_no_delete",
    "payment_events_non_demo_authorization_binding",
    "commerce_orders_non_demo_authorization_outcome_binding",
    "commerce_orders_non_demo_hold_requested_binding",
    "order_allocations_non_demo_projection_binding",
    "custody_lot_reversal_workflow_binding",
    "exchange_trade_transfer_workflow_binding",
    "workflow_state_events_order_projection_binding",
    "workflow_state_events_exchange_projection_binding",
    "exchange_settlement_states_refund_binding",
    "exchange_trades_refund_terminal_evidence",
    "workflow_provider_outcomes_binding",
    "workflow_webhook_deliveries_binding",
    "workflow_webhook_resolution_events_binding",
  ];
  const present = new Set(
    raw.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all()
      .map((row) => row.name),
  );
  assert.deepEqual(requiredTriggers.filter((name) => !present.has(name)), []);
});

test("non-Demo commands cannot outlive a failed aggregate creation", async () => {
  const { raw, db } = makeDb();
  await assert.rejects(
    () => enqueueWorkflowCommand(db, commandInput({
      runtimeMode: "PILOT",
      expectedState: "PAYMENT_AUTHORIZATION_PENDING",
    })),
    /workflow command order binding mismatch/,
  );
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM workflow_commands").get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM workflow_state_events").get().count, 0);
});

test("workflow evidence is canonical and rejects nested secrets", () => {
  assert.equal(
    canonicalJson({ z: 1, nested: { y: 2, a: true }, a: "first" }),
    '{"a":"first","nested":{"a":true,"y":2},"z":1}',
  );
  assert.throws(
    () => canonicalJson({ provider: { payment_method_token: "should-never-persist" } }),
    (error) => error instanceof WorkflowCommandError
      && error.code === "FORBIDDEN_SENSITIVE_FIELD",
  );
  assert.throws(
    () => canonicalJson({ events: [{ rawBody: "provider-body" }] }),
    (error) => error instanceof WorkflowCommandError
      && error.code === "FORBIDDEN_SENSITIVE_FIELD",
  );
});

test("workflow and command types must match their exact application-owned matrix before D1", async () => {
  const allowed = {
    ORDER: new Set([
      "PAYMENT_AUTHORIZE",
      "PAYMENT_CAPTURE",
      "PAYMENT_VOID",
      "PAYMENT_REFUND",
      "WAREHOUSE_HOLD_CREATE",
      "WAREHOUSE_HOLD_RELEASE",
      "WAREHOUSE_CUSTODY_CONFIRM",
    ]),
    EXCHANGE_TRADE: new Set([
      "PAYMENT_AUTHORIZE",
      "PAYMENT_CAPTURE",
      "PAYMENT_VOID",
      "PAYMENT_REFUND",
    ]),
    BUYBACK_SETTLEMENT: new Set(["BUYBACK_CASH_RELEASE"]),
    MEMBER_PAYOUT: new Set(["PAYOUT_CREATE"]),
  };
  const moneyCommands = new Set([
    "PAYMENT_AUTHORIZE",
    "PAYMENT_CAPTURE",
    "PAYMENT_REFUND",
    "BUYBACK_CASH_RELEASE",
    "PAYOUT_CREATE",
  ]);
  const compensationCommands = new Set([
    "PAYMENT_VOID",
    "PAYMENT_REFUND",
    "WAREHOUSE_HOLD_RELEASE",
  ]);
  let d1Touched = false;
  const forbiddenDb = {
    prepare() {
      d1Touched = true;
      throw new Error("D1 must not be reached for an invalid workflow-command pair.");
    },
    batch() {
      d1Touched = true;
      throw new Error("D1 must not be reached for an invalid workflow-command pair.");
    },
  };

  for (const workflowType of WORKFLOW_TYPES) {
    for (const commandType of WORKFLOW_COMMAND_TYPES) {
      const amountCents = moneyCommands.has(commandType) ? 5000 : undefined;
      const input = commandInput({
        workflowType,
        commandType,
        aggregateId: `${workflowType.toLowerCase()}-matrix-test`,
        dedupeKey: `${workflowType.toLowerCase()}:${commandType.toLowerCase()}:matrix-test`,
        amountCents,
        currency: amountCents === undefined ? undefined : "USD",
        compensatesCommandId: compensationCommands.has(commandType)
          ? "original-workflow-command"
          : undefined,
      });
      if (allowed[workflowType].has(commandType)) {
        await assert.doesNotReject(() => prepareWorkflowCommand(input));
      } else {
        await assert.rejects(
          () => enqueueWorkflowCommand(forbiddenDb, input),
          (error) => error instanceof WorkflowCommandError
            && error.code === "INVALID_WORKFLOW_COMMAND_PAIR",
        );
      }
    }
  }
  assert.equal(d1Touched, false);
});

test("enqueue is idempotent, conflicting replay fails, and journals are automatic", async () => {
  const { raw, db } = makeDb();
  const first = await enqueueWorkflowCommand(db, commandInput());
  assert.equal(first.replayed, false);
  assert.equal(first.command.status, "PENDING");

  const replay = await enqueueWorkflowCommand(db, commandInput({
    requestId: "server-workflow-request-0002",
    now: 1001,
    availableAt: 1001,
  }));
  assert.equal(replay.replayed, true);
  assert.equal(replay.command.id, first.command.id);

  await assert.rejects(
    () => enqueueWorkflowCommand(db, commandInput({
      requestId: "server-workflow-request-0003",
      payload: { amountCents: 5001, orderReference: "order-workflow-1" },
    })),
    (error) => error instanceof WorkflowCommandError
      && error.code === "IDEMPOTENCY_CONFLICT",
  );

  assert.equal(
    raw.prepare("SELECT COUNT(*) AS count FROM workflow_commands").get().count,
    1,
  );
  assert.equal(
    raw.prepare("SELECT COUNT(*) AS count FROM workflow_command_attempt_events WHERE event_type = 'QUEUED'").get().count,
    1,
  );
  assert.deepEqual(
    plain(raw.prepare(
      "SELECT workflow_sequence AS sequence, from_state AS fromState, to_state AS toState FROM workflow_state_events",
    ).get()),
    { sequence: 1, fromState: "NONE", toState: "AUTHORIZATION_PENDING" },
  );
});

test("one worker claims, dispatch increments separately, and stale fencing cannot complete", async () => {
  const { raw, db } = makeDb();
  await enqueueWorkflowCommand(db, commandInput());
  const [first, second] = await Promise.all([
    claimWorkflowCommand(db, {
      providerKey: "PAYMENTS",
      runtimeMode: "DEMO",
      workerId: "worker-a",
      leaseSeconds: 30,
      now: 1001,
    }),
    claimWorkflowCommand(db, {
      providerKey: "PAYMENTS",
      runtimeMode: "DEMO",
      workerId: "worker-b",
      leaseSeconds: 30,
      now: 1001,
    }),
  ]);
  const lease = first ?? second;
  assert.ok(lease);
  assert.equal(Number(Boolean(first)) + Number(Boolean(second)), 1);
  assert.equal(lease.claimCount, 1);
  assert.equal(lease.attemptCount, 0);

  const fence = await markWorkflowCommandDispatched(db, lease, { now: 1002 });
  assert.ok(fence);
  assert.equal(fence.attemptCount, 1);
  assert.deepEqual(
    plain(raw.prepare("SELECT claim_count AS claims, attempt_count AS attempts FROM workflow_commands").get()),
    { claims: 1, attempts: 1 },
  );

  const stale = {
    ...fence,
    leaseToken: fence.leaseToken + ":stale",
  };
  const staleResult = await applyWorkflowOutcome(
    db,
    stale,
    {
      kind: "SUCCEEDED",
      providerReference: "pay_auth_001",
      result: { status: "AUTHORIZED" },
      reasonCode: "PAYMENT_AUTHORIZED",
    },
    { sourceType: "PROVIDER" },
    { now: 1003 },
  );
  assert.equal(staleResult.applied, false);
  assert.equal(
    raw.prepare("SELECT status FROM workflow_commands").get().status,
    "IN_FLIGHT",
  );

  const completed = await applyWorkflowOutcome(
    db,
    fence,
    {
      kind: "SUCCEEDED",
      providerReference: "pay_auth_001",
      result: { status: "AUTHORIZED" },
      reasonCode: "PAYMENT_AUTHORIZED",
    },
    { sourceType: "PROVIDER", detail: { adapterVersion: "test-v1" } },
    { now: 1003 },
  );
  assert.deepEqual(completed, { applied: true, status: "SUCCEEDED" });
  assert.deepEqual(
    plain(raw.prepare(
      "SELECT status, provider_reference AS providerReference FROM workflow_commands",
    ).get()),
    { status: "SUCCEEDED", providerReference: "pay_auth_001" },
  );
  assert.deepEqual(
    plain(raw.prepare(
      "SELECT workflow_sequence AS sequence, event_type AS eventType, from_state AS fromState, to_state AS toState FROM workflow_state_events ORDER BY workflow_sequence DESC LIMIT 1",
    ).get()),
    {
      sequence: 2,
      eventType: "COMMAND_SUCCEEDED",
      fromState: "AUTHORIZATION_PENDING",
      toState: "AUTHORIZED",
    },
  );
  assert.deepEqual(
    raw.prepare(
      "SELECT event_type AS eventType FROM workflow_command_attempt_events ORDER BY sequence",
    ).all().map((row) => row.eventType),
    ["QUEUED", "CLAIMED", "DISPATCH_STARTED", "SUCCEEDED"],
  );
  assert.throws(
    () => raw.prepare("UPDATE workflow_commands SET status = 'REJECTED'").run(),
    /terminal workflow commands are immutable|illegal workflow command status transition/,
  );
});

test("readiness closure releases an undispatched claim without consuming an attempt", async () => {
  const { raw, db } = makeDb();
  await enqueueWorkflowCommand(db, commandInput());
  const lease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "DEMO",
    workerId: "worker-readiness",
    leaseSeconds: 30,
    now: 1001,
  });
  assert.ok(lease);
  assert.equal(
    await releaseUndispatchedClaim(db, lease, {
      reasonCode: "LAUNCH_READINESS_BLOCKED",
      retryAt: 1010,
      now: 1002,
    }),
    true,
  );
  assert.deepEqual(
    plain(raw.prepare(
      "SELECT status, claim_count AS claims, attempt_count AS attempts, available_at AS availableAt FROM workflow_commands",
    ).get()),
    { status: "RETRY_WAIT", claims: 1, attempts: 0, availableAt: 1010 },
  );
  const health = await getWorkflowHealth(db, { now: 1002 });
  assert.equal(health.retryWaitCommandCount, 1);
  assert.equal(health.unresolvedCommandCount, 1);
});

test("workflow health distinguishes queued, live and stale commands without hash leaks", async () => {
  const { db } = makeDb();
  await enqueueWorkflowCommand(db, commandInput());
  const queued = await getWorkflowHealth(db, { now: 1000 });
  assert.equal(queued.pendingCommandCount, 1);
  assert.equal(queued.unresolvedCommandCount, 1);
  assert.equal(queued.unsafePayloadRowCount, 0);
  assert.equal(queued.workflowIntegrityExceptionCount, 0);

  const lease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "DEMO",
    workerId: "worker-health",
    leaseSeconds: 5,
    now: 1001,
  });
  assert.ok(lease);
  const live = await getWorkflowHealth(db, { now: 1002 });
  assert.equal(live.pendingCommandCount, 0);
  assert.equal(live.liveInFlightCommandCount, 1);
  assert.equal(live.staleInFlightCommandCount, 0);
  const stale = await getWorkflowHealth(db, { now: 1006 });
  assert.equal(stale.liveInFlightCommandCount, 0);
  assert.equal(stale.staleInFlightCommandCount, 1);
  assert.equal(stale.attemptChainAnomalyCount, 0);
});

test("bounded retry dead-letters exactly at the attempt limit without a false success", async () => {
  const { raw, db } = makeDb();
  await enqueueWorkflowCommand(db, commandInput());

  const leaseOne = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "DEMO",
    workerId: "worker-retry",
    leaseSeconds: 30,
    now: 1001,
  });
  const fenceOne = await markWorkflowCommandDispatched(db, leaseOne, { now: 1002 });
  const retry = await applyWorkflowOutcome(
    db,
    fenceOne,
    {
      kind: "RETRYABLE_FAILURE",
      result: { effect: "CONFIRMED_NONE", transport: "UNAVAILABLE" },
      errorCode: "PROVIDER_UNAVAILABLE",
      retryAt: 1005,
    },
    { sourceType: "SYSTEM" },
    { now: 1003 },
  );
  assert.deepEqual(retry, { applied: true, status: "RETRY_WAIT" });

  const leaseTwo = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "DEMO",
    workerId: "worker-retry",
    leaseSeconds: 30,
    now: 1005,
  });
  const fenceTwo = await markWorkflowCommandDispatched(db, leaseTwo, { now: 1006 });
  const exhausted = await applyWorkflowOutcome(
    db,
    fenceTwo,
    {
      kind: "RETRYABLE_FAILURE",
      result: { effect: "CONFIRMED_NONE", transport: "UNAVAILABLE" },
      errorCode: "PROVIDER_UNAVAILABLE",
      retryAt: 1010,
    },
    { sourceType: "SYSTEM" },
    { now: 1007 },
  );
  assert.deepEqual(exhausted, { applied: true, status: "DEAD_LETTER" });
  assert.equal(
    raw.prepare("SELECT status FROM workflow_commands").get().status,
    "DEAD_LETTER",
  );
  assert.equal(
    raw.prepare("SELECT COUNT(*) AS count FROM workflow_state_events WHERE event_type = 'COMMAND_SUCCEEDED'").get().count,
    0,
  );
  assert.deepEqual(
    plain(raw.prepare(
      "SELECT event_type AS eventType, to_state AS toState FROM workflow_state_events ORDER BY workflow_sequence DESC LIMIT 1",
    ).get()),
    { eventType: "MANUAL_REVIEW_REQUIRED", toState: "MANUAL_REVIEW" },
  );
  const health = await getWorkflowHealth(db, { now: 1007 });
  assert.equal(health.deadLetterCommandCount, 1);
  assert.equal(health.unresolvedCommandCount, 1);
});

test("expired undispatched leases requeue, while dispatched leases require reconciliation", async () => {
  const { raw, db } = makeDb();
  await enqueueWorkflowCommand(db, commandInput({
    aggregateId: "order-stale-before",
    clientRequestId: "client-stale-before-0001",
    requestId: "server-stale-before-0001",
    dedupeKey: "order:stale-before:payment-authorize",
    payload: { amountCents: 5000, orderReference: "order-stale-before" },
    now: 900,
    availableAt: 900,
  }));
  await enqueueWorkflowCommand(db, commandInput({
    aggregateId: "order-stale-after",
    clientRequestId: "client-stale-after-0001",
    requestId: "server-stale-after-0001",
    dedupeKey: "order:stale-after:payment-authorize",
    payload: { amountCents: 5000, orderReference: "order-stale-after" },
    now: 901,
    availableAt: 901,
  }));

  const before = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "DEMO",
    workerId: "worker-stale-before",
    leaseSeconds: 5,
    now: 902,
  });
  const after = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "DEMO",
    workerId: "worker-stale-after",
    leaseSeconds: 5,
    now: 902,
  });
  assert.ok(before);
  assert.ok(after);
  await markWorkflowCommandDispatched(db, after, { now: 903 });

  const reaped = await reapExpiredWorkflowLeases(db, {
    batchSize: 10,
    retryDelaySeconds: 5,
    now: 908,
  });
  assert.deepEqual(reaped, {
    requeuedBeforeDispatch: 1,
    reconciliationRequired: 1,
  });
  const statuses = raw.prepare(
    "SELECT aggregate_id AS aggregateId, status FROM workflow_commands ORDER BY aggregate_id",
  ).all().map(plain);
  assert.deepEqual(statuses, [
    { aggregateId: "order-stale-after", status: "RECONCILIATION_REQUIRED" },
    { aggregateId: "order-stale-before", status: "RETRY_WAIT" },
  ]);
  assert.equal(
    raw.prepare(
      "SELECT COUNT(*) AS count FROM workflow_state_events WHERE aggregate_id = 'order-stale-after' AND event_type = 'MANUAL_REVIEW_REQUIRED'",
    ).get().count,
    1,
  );
  assert.equal(
    raw.prepare(
      "SELECT COUNT(*) AS count FROM workflow_state_events WHERE aggregate_id = 'order-stale-before' AND event_type = 'MANUAL_REVIEW_REQUIRED'",
    ).get().count,
    0,
  );
  const health = await getWorkflowHealth(db, { now: 908 });
  assert.equal(health.retryWaitCommandCount, 1);
  assert.equal(health.unknownOutcomeCommandCount, 1);
  assert.equal(health.unresolvedCommandCount, 2);
});

test("scheduled maintenance recovers leases without claiming or dispatching providers", async () => {
  const { raw, db } = makeDb();
  const first = await enqueueWorkflowCommand(db, commandInput({
    aggregateId: "order-maintenance-before-dispatch",
    dedupeKey: "order:maintenance:before-dispatch",
    clientRequestId: "client-maintenance-before-dispatch",
    requestId: "server-maintenance-before-dispatch",
    now: 1000,
  }));
  await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "DEMO",
    workerId: "maintenance-worker-before",
    leaseSeconds: 5,
    now: 1000,
  });

  const second = await enqueueWorkflowCommand(db, commandInput({
    aggregateId: "order-maintenance-after-dispatch",
    dedupeKey: "order:maintenance:after-dispatch",
    clientRequestId: "client-maintenance-after-dispatch",
    requestId: "server-maintenance-after-dispatch",
    now: 1001,
  }));
  const secondLease = await claimWorkflowCommand(db, {
    providerKey: "PAYMENTS",
    runtimeMode: "DEMO",
    workerId: "maintenance-worker-after",
    leaseSeconds: 5,
    now: 1001,
  });
  assert.ok(secondLease);
  await markWorkflowCommandDispatched(db, secondLease, { now: 1002 });

  const result = await runWorkflowMaintenance(db, {
    now: 1010,
    retryDelaySeconds: 7,
  });
  assert.deepEqual(result, {
    requeuedBeforeDispatch: 1,
    reconciliationRequired: 1,
    executionPlaneImplemented: false,
    registeredCommandAdapterCount: 0,
    providerDispatchEnabled: false,
    expiredOrderHoldCount: 0,
    webhookObservedCount: 0,
    webhookAppliedCount: 0,
    webhookDuplicateCount: 0,
    webhookFailedCount: 0,
    storedOutcomeCandidateCount: 0,
    storedOutcomeAppliedCount: 0,
    storedOutcomeFailedCount: 0,
    storedOutcomeFenceLostCount: 0,
    outboxPublisherRegistered: false,
    outboxDispatchEnabled: false,
    outboxClaimedCount: 0,
    outboxPublishedCount: 0,
    outboxFailedCount: 0,
    outboxFenceLostCount: 0,
    outboxHashBackfilledCount: 0,
    outboxInvalidPayloadCount: 0,
    claimedCommandCount: 0,
    providerDispatchCount: 0,
  });
  assert.deepEqual(
    raw.prepare("SELECT id, status, attempt_count AS attempts FROM workflow_commands ORDER BY id").all()
      .map(plain)
      .sort((a, b) => a.status.localeCompare(b.status)),
    [
      { id: second.command.id, status: "RECONCILIATION_REQUIRED", attempts: 1 },
      { id: first.command.id, status: "RETRY_WAIT", attempts: 0 },
    ],
  );
});

test("database rejects null leases, sensitive payload keys and journal mutation", async () => {
  const { raw, db } = makeDb();
  const queued = await enqueueWorkflowCommand(db, commandInput());
  assert.throws(
    () => raw.prepare(
      "UPDATE workflow_commands SET status = 'IN_FLIGHT', claim_count = 1, updated_at = 1001 WHERE id = ?",
    ).run(queued.command.id),
    /CHECK constraint failed/,
  );
  assert.throws(
    () => raw.prepare(
      "UPDATE workflow_commands SET payload_json = '{\"nested\":{\"cvv\":\"123\"}}' WHERE id = ?",
    ).run(queued.command.id),
    /forbidden sensitive data|immutable|illegal workflow command status transition/,
  );
  assert.throws(
    () => raw.prepare("UPDATE workflow_state_events SET to_state = 'TAMPERED'").run(),
    /workflow state events are append-only/,
  );
  assert.throws(
    () => raw.prepare("DELETE FROM workflow_command_attempt_events").run(),
    /workflow command attempt events are append-only/,
  );
});
