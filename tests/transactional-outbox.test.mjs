import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  applyProjectionEffectExactlyOnce,
  claimOutboxEvent,
  completeOutboxPublish,
  dispatchOutboxBatch,
} from "../lib/transactional-outbox.ts";
import { getWorkflowHealth } from "../lib/workflow-health.ts";

const root = new URL("../", import.meta.url);

function sqlFor(name) {
  return readFileSync(new URL(`drizzle/${name}`, root), "utf8")
    .replaceAll("--> statement-breakpoint", "");
}

class D1StatementAdapter {
  constructor(statement) {
    this.statement = statement;
    this.parameters = [];
  }
  bind(...parameters) { this.parameters = parameters; return this; }
  first() { return this.statement.get(...this.parameters) ?? null; }
  all() { return { results: this.statement.all(...this.parameters) }; }
  run() {
    const result = this.statement.run(...this.parameters);
    return { success: true, meta: { changes: Number(result.changes) } };
  }
}

class D1DatabaseAdapter {
  constructor(database) { this.database = database; }
  prepare(sql) { return new D1StatementAdapter(this.database.prepare(sql)); }
  batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const result = statements.map((statement) => statement.run());
      this.database.exec("COMMIT");
      return result;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

function freshDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    sqlite.exec(sqlFor(name));
  }
  sqlite.prepare(`
    INSERT INTO integration_outbox (
      id, dedupe_key, aggregate_type, aggregate_id, event_type,
      payload_json, status, available_at
    ) VALUES (?, ?, 'order', 'order-outbox-v18', 'ORDER_TEST_EVENT', ?, 'PENDING', datetime(?, 'unixepoch'))
  `).run(
    "outbox-v18-0001",
    "outbox-v18-dedupe-0001",
    JSON.stringify({ orderId: "order-outbox-v18", version: 1 }),
    100,
  );
  return { sqlite, db: new D1DatabaseAdapter(sqlite) };
}

test("outbox claims are fenced, expired leases recover, and stale workers cannot publish", async () => {
  const { sqlite, db } = freshDatabase();
  const first = await claimOutboxEvent({ db, workerId: "outbox-worker-a", now: 100, leaseSeconds: 30 });
  assert.ok(first);
  assert.equal(first.attemptCount, 1);
  assert.equal(await claimOutboxEvent({ db, workerId: "outbox-worker-b", now: 110 }), null);

  const recovered = await claimOutboxEvent({ db, workerId: "outbox-worker-b", now: 131, leaseSeconds: 30 });
  assert.ok(recovered);
  assert.equal(recovered.attemptCount, 2);
  assert.equal(await completeOutboxPublish({ db, claim: first, now: 132 }), false);
  assert.equal(await completeOutboxPublish({ db, claim: recovered, now: 132 }), true);
  assert.deepEqual(
    { ...sqlite.prepare(`
      SELECT status, attempt_count AS attemptCount, lease_owner AS leaseOwner
      FROM integration_outbox WHERE id = 'outbox-v18-0001'
    `).get() },
    { status: "PUBLISHED", attemptCount: 2, leaseOwner: null },
  );
  assert.deepEqual(
    sqlite.prepare(`
      SELECT event_type AS eventType, attempt_count AS attemptCount
      FROM integration_outbox_attempt_events ORDER BY occurred_at, event_type
    `).all().map((row) => ({ ...row })),
    [
      { eventType: "CLAIMED", attemptCount: 1 },
      { eventType: "LEASE_RECLAIMED", attemptCount: 2 },
      { eventType: "PUBLISHED", attemptCount: 2 },
    ],
  );
  assert.throws(() => sqlite.prepare(`
    UPDATE integration_outbox SET payload_json = '{"tampered":true}'
    WHERE id = 'outbox-v18-0001'
  `).run(), /outbox event identity is immutable/);
});

test("dispatcher retries a failed publish and supplies the stable dedupe key", async () => {
  const { sqlite, db } = freshDatabase();
  let now = 100;
  const received = [];
  let fail = true;
  const publisher = async (event) => {
    received.push({ dedupeKey: event.dedupeKey, payloadSha256: event.payloadSha256 });
    if (fail) throw new Error("temporary transport failure");
  };
  assert.deepEqual(
    await dispatchOutboxBatch({ db, workerId: "outbox-dispatcher", batchSize: 1, now: () => now, publish: publisher }),
    { claimed: 1, published: 0, failed: 1, fenceLost: 0 },
  );
  assert.equal(sqlite.prepare("SELECT status FROM integration_outbox").get().status, "FAILED");
  now = 116;
  fail = false;
  assert.deepEqual(
    await dispatchOutboxBatch({ db, workerId: "outbox-dispatcher", batchSize: 1, now: () => now, publish: publisher }),
    { claimed: 1, published: 1, failed: 0, fenceLost: 0 },
  );
  assert.equal(received.length, 2);
  assert.equal(received[0].dedupeKey, received[1].dedupeKey);
  assert.equal(received[0].payloadSha256, received[1].payloadSha256);
});

test("dispatcher bounds publisher latency and records a retryable timeout", async () => {
  const { sqlite, db } = freshDatabase();
  const neverSettles = new Promise(() => {});

  assert.deepEqual(
    await dispatchOutboxBatch({
      db,
      workerId: "outbox-timeout-worker",
      batchSize: 1,
      leaseSeconds: 5,
      publishTimeoutMs: 5,
      retryDelaySeconds: 7,
      now: () => 100,
      publish: async () => await neverSettles,
    }),
    { claimed: 1, published: 0, failed: 1, fenceLost: 0 },
  );
  assert.deepEqual(
    { ...sqlite.prepare(`
      SELECT status, attempt_count AS attemptCount,
        last_error_code AS lastErrorCode, available_at AS availableAt,
        lease_owner AS leaseOwner, lease_token_sha256 AS leaseTokenSha256,
        lease_expires_at AS leaseExpiresAt
      FROM integration_outbox WHERE id = 'outbox-v18-0001'
    `).get() },
    {
      status: "FAILED",
      attemptCount: 1,
      lastErrorCode: "OUTBOX_PUBLISH_TIMEOUT",
      availableAt: "1970-01-01 00:01:47",
      leaseOwner: null,
      leaseTokenSha256: null,
      leaseExpiresAt: null,
    },
  );
});

test("dispatcher surfaces a lost completion fence and replays with the stable idempotency key", async () => {
  const { sqlite, db } = freshDatabase();
  let now = 100;
  let invocationCount = 0;
  const deliveredKeys = new Set();
  const received = [];
  const publisher = async (event) => {
    invocationCount += 1;
    received.push({ dedupeKey: event.dedupeKey, payloadSha256: event.payloadSha256 });
    deliveredKeys.add(event.dedupeKey);
    if (invocationCount === 1) now = 106;
  };

  assert.deepEqual(
    await dispatchOutboxBatch({
      db,
      workerId: "outbox-fence-worker-a",
      batchSize: 1,
      leaseSeconds: 5,
      publishTimeoutMs: 100,
      now: () => now,
      publish: publisher,
    }),
    { claimed: 1, published: 0, failed: 0, fenceLost: 1 },
  );
  assert.deepEqual(
    { ...sqlite.prepare(`
      SELECT status, attempt_count AS attemptCount, lease_expires_at AS leaseExpiresAt
      FROM integration_outbox WHERE id = 'outbox-v18-0001'
    `).get() },
    { status: "PROCESSING", attemptCount: 1, leaseExpiresAt: 105 },
  );

  assert.deepEqual(
    await dispatchOutboxBatch({
      db,
      workerId: "outbox-fence-worker-b",
      batchSize: 1,
      leaseSeconds: 5,
      publishTimeoutMs: 100,
      now: () => now,
      publish: publisher,
    }),
    { claimed: 1, published: 1, failed: 0, fenceLost: 0 },
  );
  assert.equal(invocationCount, 2);
  assert.equal(deliveredKeys.size, 1);
  assert.equal(received[0].dedupeKey, received[1].dedupeKey);
  assert.equal(received[0].payloadSha256, received[1].payloadSha256);
  assert.deepEqual(
    sqlite.prepare(`
      SELECT event_type AS eventType, attempt_count AS attemptCount
      FROM integration_outbox_attempt_events ORDER BY occurred_at, event_type
    `).all().map((row) => ({ ...row })),
    [
      { eventType: "CLAIMED", attemptCount: 1 },
      { eventType: "LEASE_RECLAIMED", attemptCount: 2 },
      { eventType: "PUBLISHED", attemptCount: 2 },
    ],
  );
});

test("workflow health separates actionable outbox backlog and payload integrity failures", async () => {
  const { sqlite, db } = freshDatabase();
  const claim = await claimOutboxEvent({
    db,
    workerId: "outbox-health-worker",
    now: 100,
    leaseSeconds: 30,
  });
  assert.ok(claim);

  const live = await getWorkflowHealth(db, { now: 110 });
  assert.equal(live.pendingOutboxCount, 0);
  assert.equal(live.liveProcessingOutboxCount, 1);
  assert.equal(live.staleProcessingOutboxCount, 0);
  assert.equal(live.unresolvedOutboxCount, 1);
  assert.equal(live.outboxIntegrityExceptionCount, 0);

  sqlite.exec("DROP TRIGGER integration_outbox_payload_insert");
  sqlite.prepare(`
    INSERT INTO integration_outbox (
      id, dedupe_key, aggregate_type, aggregate_id, event_type,
      payload_json, status, available_at
    ) VALUES (?, ?, 'order', 'order-outbox-malformed', 'ORDER_TEST_EVENT', ?, 'PENDING', datetime(100, 'unixepoch'))
  `).run(
    "outbox-v18-malformed",
    "outbox-v18-dedupe-malformed",
    "{bad",
  );
  sqlite.prepare(`
    INSERT INTO integration_outbox (
      id, dedupe_key, aggregate_type, aggregate_id, event_type,
      payload_json, payload_sha256, status, available_at
    ) VALUES (?, ?, 'order', 'order-outbox-hash-conflict', 'ORDER_TEST_EVENT', ?, ?, 'PENDING', datetime(100, 'unixepoch'))
  `).run(
    "outbox-v18-hash-conflict",
    "outbox-v18-dedupe-hash-conflict",
    JSON.stringify({ orderId: "order-outbox-hash-conflict" }),
    "0".repeat(64),
  );

  const stale = await getWorkflowHealth(db, { now: 131 });
  assert.deepEqual({
    pending: stale.pendingOutboxCount,
    failed: stale.failedOutboxCount,
    deadLetter: stale.deadLetterOutboxCount,
    liveProcessing: stale.liveProcessingOutboxCount,
    staleProcessing: stale.staleProcessingOutboxCount,
    published: stale.publishedOutboxCount,
    unresolved: stale.unresolvedOutboxCount,
    malformed: stale.malformedOutboxPayloadCount,
    unhashed: stale.unhashedOutboxPayloadCount,
    hashMismatch: stale.outboxPayloadHashMismatchCount,
    stateAnomaly: stale.outboxStateAnomalyCount,
    outboxIntegrity: stale.outboxIntegrityExceptionCount,
    workflowIntegrity: stale.workflowIntegrityExceptionCount,
  }, {
    pending: 2,
    failed: 0,
    deadLetter: 0,
    liveProcessing: 0,
    staleProcessing: 1,
    published: 0,
    unresolved: 3,
    malformed: 1,
    unhashed: 1,
    hashMismatch: 1,
    stateAnomaly: 0,
    outboxIntegrity: 3,
    workflowIntegrity: 0,
  });
});

test("projection business effects execute exactly once behind the new effect receipt", async () => {
  const { sqlite, db } = freshDatabase();
  const claim = await claimOutboxEvent({ db, workerId: "outbox-projection-worker", now: 100 });
  assert.ok(claim);
  assert.equal(await completeOutboxPublish({ db, claim, now: 101 }), true);
  sqlite.exec("CREATE TABLE projection_test_effects (id TEXT PRIMARY KEY, value INTEGER NOT NULL)");

  const apply = () => applyProjectionEffectExactlyOnce({
    db,
    outboxId: claim.id,
    consumerKey: "test-projection-consumer",
    effectDedupeKey: "order-outbox-v18:test-effect",
    payload: { orderId: "order-outbox-v18", version: 1 },
    now: 102,
    effectStatements: (newEffectId) => [db.prepare(`
      INSERT INTO projection_test_effects (id, value)
      SELECT 'test-effect', 1
      WHERE EXISTS (
        SELECT 1 FROM integration_projection_effects effect WHERE effect.id = ?
      )
    `).bind(newEffectId)],
  });
  assert.deepEqual(await apply(), { replayed: false });
  assert.deepEqual(await apply(), { replayed: true });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM projection_test_effects").get().count, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM integration_projection_effects").get().count, 1);
});

test("outbox insertion and health require an exact attempt and projection chain", async () => {
  const { sqlite, db } = freshDatabase();
  assert.throws(() => sqlite.prepare(`
    INSERT INTO integration_outbox (
      id, dedupe_key, aggregate_type, aggregate_id, event_type,
      payload_json, payload_sha256, status, attempt_count,
      available_at, published_at, state_updated_at
    ) VALUES (?, ?, 'order', 'forged-order', 'FORGED_PUBLISHED',
      ?, ?, 'PUBLISHED', 1, datetime(100, 'unixepoch'),
      datetime(101, 'unixepoch'), 101)
  `).run(
    "outbox-forged-published",
    "outbox:forged:published",
    JSON.stringify({ orderId: "forged-order" }),
    "a".repeat(64),
  ), /fresh pending JSON object/);

  const claim = await claimOutboxEvent({ db, workerId: "outbox-chain-worker", now: 100 });
  assert.ok(claim);
  assert.equal(await completeOutboxPublish({ db, claim, now: 101 }), true);
  const clean = await getWorkflowHealth(db, { now: 102 });
  assert.equal(clean.outboxAttemptChainAnomalyCount, 0);
  assert.equal(clean.outboxProjectionEffectMismatchCount, 0);

  sqlite.exec("DROP TRIGGER integration_outbox_attempt_events_no_delete");
  sqlite.prepare(`
    DELETE FROM integration_outbox_attempt_events
    WHERE outbox_id = ? AND event_type = 'PUBLISHED'
  `).run(claim.id);
  sqlite.exec("DROP TRIGGER integration_projection_effects_binding");
  sqlite.prepare(`
    INSERT INTO integration_projection_effects (
      id, outbox_id, consumer_key, effect_dedupe_key, payload_sha256, applied_at
    ) VALUES (?, ?, 'forged-consumer', 'forged-effect-dedupe', ?, 102)
  `).run("forged-effect", claim.id, "f".repeat(64));

  const corrupted = await getWorkflowHealth(db, { now: 103 });
  assert.equal(corrupted.outboxAttemptChainAnomalyCount, 1);
  assert.equal(corrupted.outboxProjectionEffectMismatchCount, 1);
  assert.equal(corrupted.outboxIntegrityExceptionCount, 2);
});
