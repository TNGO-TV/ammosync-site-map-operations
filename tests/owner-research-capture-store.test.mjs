import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { OwnerCaptureHttpError } from "../lib/owner-research-capture-error.ts";
import { postEncryptedOwnerCapture } from "../lib/owner-research-capture-client.ts";
import {
  listOwnerCaptureQueue,
  ownerCaptureHmacBase64Url,
  ownerCaptureQueueReceiptPayload,
  ownerCaptureStorageReceiptPayload,
  parseOwnerCaptureManifest,
  storeOwnerCapture,
} from "../lib/owner-research-capture-store.ts";

const migration = readFileSync(new URL("../drizzle/0020_reflective_dakota_north.sql", import.meta.url), "utf8");
const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const KEY_ID = "c".repeat(64);
const ENGINE_KEY_ID = "d".repeat(64);

class D1StatementAdapter {
  constructor(statement) {
    this.statement = statement;
    this.values = [];
  }
  bind(...values) {
    this.values = values;
    return this;
  }
  async first() {
    return this.statement.get(...this.values) ?? null;
  }
  async run() {
    const result = this.statement.run(...this.values);
    return { success: true, meta: { changes: Number(result.changes) } };
  }
  async all() {
    return { success: true, results: this.statement.all(...this.values) };
  }
}

class D1DatabaseAdapter {
  constructor(sqlite) {
    this.sqlite = sqlite;
  }
  prepare(sql) {
    return new D1StatementAdapter(this.sqlite.prepare(sql));
  }
  async batch(statements) {
    this.sqlite.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }
}

class FakeR2Bucket {
  constructor() {
    this.objects = new Map();
    this.putCalls = 0;
  }
  async head(key) {
    const value = this.objects.get(key);
    return value ? {
      key,
      size: value.bytes.byteLength,
      etag: value.etag,
      customMetadata: value.customMetadata,
    } : null;
  }
  async putCreateOnly(key, bytes, metadata) {
    this.putCalls += 1;
    if (this.objects.has(key)) return;
    this.objects.set(key, {
      bytes: Uint8Array.from(bytes),
      etag: `etag-${this.objects.size + 1}`,
      customMetadata: metadata,
    });
    return await this.head(key);
  }
}

function applyMigration(sqlite) {
  for (const statement of migration.split("--> statement-breakpoint").map((value) => value.trim()).filter(Boolean)) {
    sqlite.exec(statement);
  }
}

function fixture() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(`
    CREATE TABLE team_members (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE commerce_quotes (id TEXT PRIMARY KEY);
    CREATE TABLE commerce_orders (id TEXT PRIMARY KEY);
    CREATE TABLE member_balances (member_id TEXT PRIMARY KEY, amount INTEGER NOT NULL);
  `);
  sqlite.prepare("INSERT INTO team_members VALUES (?, ?, ?, ?, ?)")
    .run("owner", "zenas.capetown@gmail.com", "Owner", "OPERATIONS", "ACTIVE");
  sqlite.prepare("INSERT INTO team_members VALUES (?, ?, ?, ?, ?)")
    .run("operator", "operator@example.test", "Operator", "OPERATIONS", "ACTIVE");
  sqlite.prepare("INSERT INTO commerce_quotes VALUES ('quote')").run();
  sqlite.prepare("INSERT INTO commerce_orders VALUES ('order')").run();
  sqlite.prepare("INSERT INTO member_balances VALUES ('owner', 123)").run();
  applyMigration(sqlite);
  const bridgeHmacSecret = new Uint8Array(32).fill(7);
  return {
    sqlite,
    db: new D1DatabaseAdapter(sqlite),
    bucket: new FakeR2Bucket(),
    configuration: {
      encryptionKeyId: KEY_ID,
      bridgeHmacSecret,
      bridgeKeyId: ENGINE_KEY_ID,
      bridgeReceiptHmacSecrets: new Map([[ENGINE_KEY_ID, bridgeHmacSecret]]),
    },
  };
}

async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes).buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function manifest(bytes, id = crypto.randomUUID()) {
  return {
    envelopeSchema: "ammosync-owner-capture-envelope-v1",
    submissionId: id,
    clientRequestId: id,
    encryptionKeyId: KEY_ID,
    wrappedKey: "A".repeat(512),
    iv: "A".repeat(16),
    ciphertextByteSize: bytes.byteLength,
    ciphertextSha256: await sha256Hex(bytes),
  };
}

test("the Site and local engine share the same 21-byte ciphertext minimum", async () => {
  const undersized = await manifest(new Uint8Array(20));
  assert.throws(
    () => parseOwnerCaptureManifest(JSON.stringify(undersized)),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "INVALID_CAPTURE_MANIFEST",
  );
  const boundary = await manifest(new Uint8Array(21));
  assert.equal(parseOwnerCaptureManifest(JSON.stringify(boundary)).ciphertextByteSize, 21);
});

test("immutable storage and queue receipt bytes match the frozen golden vector", async () => {
  const ciphertextSha256 = "a".repeat(64);
  const queueReceiptKeyId = "b".repeat(64);
  const storageObjectKey = `research/console/ciphertext/sha256/aa/${ciphertextSha256}`;
  const sealedManifest = {
    envelopeSchema: "ammosync-owner-capture-envelope-v1",
    submissionId: "00000000-0000-4000-8000-000000000001",
    clientRequestId: "00000000-0000-4000-8000-000000000001",
    encryptionKeyId: "c".repeat(64),
    wrappedKey: "A".repeat(512),
    iv: "A".repeat(16),
    ciphertextByteSize: 17,
    ciphertextSha256,
  };
  const storagePayload = ownerCaptureStorageReceiptPayload({
    objectKey: storageObjectKey,
    etag: "fixture-etag",
    ciphertextSha256,
    ciphertextByteSize: 17,
  });
  assert.equal(storagePayload,
    `{"schema":"ammosync-owner-capture-storage-receipt-v1","storageBinding":"RESEARCH_EVIDENCE","objectKey":"${storageObjectKey}","etag":"fixture-etag","ciphertextSha256":"${ciphertextSha256}","ciphertextByteSize":17}`);
  const queuePayload = ownerCaptureQueueReceiptPayload({
    queueReceiptKeyId,
    manifest: sealedManifest,
    ownerMemberId: "owner",
    objectKey: storageObjectKey,
    etag: "fixture-etag",
    storageReceiptSha256: "d".repeat(64),
    receivedAt: 1_700_000_000,
  });
  assert.equal(queuePayload,
    `{"schema":"ammosync-owner-capture-receipt-v1","queueReceiptKeyId":"${queueReceiptKeyId}","submissionId":"00000000-0000-4000-8000-000000000001","clientRequestId":"00000000-0000-4000-8000-000000000001","ownerMemberId":"owner","envelopeSchema":"ammosync-owner-capture-envelope-v1","encryptionKeyId":"${"c".repeat(64)}","wrappedKey":"${"A".repeat(512)}","iv":"${"A".repeat(16)}","ciphertextByteSize":17,"ciphertextSha256":"${ciphertextSha256}","storageBinding":"RESEARCH_EVIDENCE","storageObjectKey":"${storageObjectKey}","storageEtag":"fixture-etag","storageReceiptSha256":"${"d".repeat(64)}","receivedAt":1700000000}`);
  assert.equal(
    await ownerCaptureHmacBase64Url(new Uint8Array(32).fill(7), queuePayload),
    "-EkehxyJpULc6sDVaYUkzuPMw_U4-roKCjZuOSdRf4k",
  );
});

function rawSubmission(sqlite, owner = "owner", id = crypto.randomUUID()) {
  const now = Number(sqlite.prepare("SELECT CAST(strftime('%s', 'now') AS INTEGER) AS now").get().now);
  sqlite.prepare(`
    INSERT INTO market_research_capture_submissions (
      id, client_request_id, owner_member_id, envelope_schema, encryption_key_id,
      wrapped_key, iv, ciphertext_byte_size, ciphertext_sha256, storage_binding,
      storage_object_key, storage_etag, storage_receipt_sha256, queue_receipt_key_id,
      queue_receipt_hmac,
      received_at, recorded_at
    ) VALUES (?, ?, ?, 'ammosync-owner-capture-envelope-v1', ?, ?, ?, 17, ?,
      'RESEARCH_EVIDENCE', ?, 'etag', ?, ?, ?, ?, ?)
  `).run(
    id, id, owner, KEY_ID, "A".repeat(512), "A".repeat(16), HASH_A,
    `research/console/ciphertext/sha256/aa/${HASH_A}`, HASH_B, ENGINE_KEY_ID,
    "A".repeat(43), now, now,
  );
  return { id, now };
}

test("capture migration is owner-only, append-only and unbranched", () => {
  const { sqlite } = fixture();
  assert.throws(() => rawSubmission(sqlite, "operator"), /exact active owner/);
  const submission = rawSubmission(sqlite);
  sqlite.prepare(`
    INSERT INTO market_research_capture_events (
      id, submission_id, sequence, event_type, supersedes_event_id, actor_type,
      actor_member_id, engine_key_id, safe_code, evidence_sha256, occurred_at, recorded_at
    ) VALUES ('received', ?, 1, 'RECEIVED', NULL, 'OWNER', 'owner', NULL, NULL, ?, ?, ?)
  `).run(submission.id, HASH_A, submission.now, submission.now);
  sqlite.prepare(`
    INSERT INTO market_research_capture_events (
      id, submission_id, sequence, event_type, supersedes_event_id, actor_type,
      actor_member_id, engine_key_id, safe_code, evidence_sha256, occurred_at, recorded_at
    ) VALUES ('leased', ?, 2, 'LEASED', 'received', 'ENGINE', NULL, ?, NULL, ?, ?, ?)
  `).run(submission.id, ENGINE_KEY_ID, HASH_B, submission.now, submission.now);
  assert.throws(() => sqlite.prepare(`
    INSERT INTO market_research_capture_events (
      id, submission_id, sequence, event_type, supersedes_event_id, actor_type,
      actor_member_id, engine_key_id, safe_code, evidence_sha256, occurred_at, recorded_at
    ) VALUES ('branch', ?, 3, 'IMPORTED', 'received', 'ENGINE', NULL, ?, NULL, ?, ?, ?)
  `).run(submission.id, ENGINE_KEY_ID, HASH_A, submission.now, submission.now), /exact current head|transition is not permitted/);
  sqlite.prepare(`
    INSERT INTO market_research_capture_events (
      id, submission_id, sequence, event_type, supersedes_event_id, actor_type,
      actor_member_id, engine_key_id, safe_code, evidence_sha256, occurred_at, recorded_at
    ) VALUES ('imported', ?, 3, 'IMPORTED', 'leased', 'ENGINE', NULL, ?, NULL, ?, ?, ?)
  `).run(submission.id, ENGINE_KEY_ID, HASH_A, submission.now, submission.now);
  assert.throws(() => sqlite.prepare("UPDATE market_research_capture_submissions SET storage_etag = 'changed'").run(), /immutable/);
  assert.throws(() => sqlite.prepare("DELETE FROM market_research_capture_events").run(), /append-only/);
  assert.throws(() => sqlite.prepare(`
    INSERT INTO market_research_capture_events (
      id, submission_id, sequence, event_type, supersedes_event_id, actor_type,
      actor_member_id, engine_key_id, safe_code, evidence_sha256, occurred_at, recorded_at
    ) VALUES ('after_terminal', ?, 4, 'LEASED', 'imported', 'ENGINE', NULL, ?, NULL, ?, ?, ?)
  `).run(submission.id, ENGINE_KEY_ID, HASH_A, submission.now, submission.now), /transition is not permitted/);
  assert.deepEqual(sqlite.prepare("PRAGMA foreign_key_check").all(), []);
});

test("ciphertext storage is durable, idempotent and cannot touch commerce", async () => {
  const { sqlite, db, bucket, configuration } = fixture();
  const bytes = crypto.getRandomValues(new Uint8Array(128));
  const sealedManifest = await manifest(bytes);
  const parsed = parseOwnerCaptureManifest(JSON.stringify(sealedManifest));
  const first = await storeOwnerCapture(db, bucket, "owner", parsed, bytes, configuration);
  assert.equal(first.disposition, "QUEUED");
  const replay = await storeOwnerCapture(db, bucket, "owner", parsed, bytes, configuration);
  assert.equal(replay.disposition, "ALREADY_SAVED");
  assert.equal(replay.receiptId, first.receiptId);
  assert.equal(bucket.putCalls, 1);
  assert.equal(bucket.objects.size, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM market_research_capture_submissions").get().count, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM market_research_capture_events").get().count, 1);
  const snapshot = await listOwnerCaptureQueue(db, "owner");
  assert.deepEqual(snapshot.counts, { queued: 1, reading: 0, needsYou: 0, ready: 0, issue: 0 });
  assert.match(snapshot.snapshotAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(snapshot.oldestQueuedAt, snapshot.recent[0].receivedAt);
  assert.equal(snapshot.lastActivityAt, snapshot.recent[0].receivedAt);
  assert.equal(snapshot.recent[0].submissionId, parsed.submissionId);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM commerce_quotes").get().count, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM commerce_orders").get().count, 1);
  assert.equal(sqlite.prepare("SELECT amount FROM member_balances WHERE member_id = 'owner'").get().amount, 123);
});

test("an uncertain create response is accepted only after exact durable HEAD verification", async () => {
  const { sqlite, db, bucket, configuration } = fixture();
  const bytes = crypto.getRandomValues(new Uint8Array(112));
  const sealedManifest = await manifest(bytes);
  const create = bucket.putCreateOnly.bind(bucket);
  bucket.putCreateOnly = async (...args) => {
    await create(...args);
    throw new TypeError("response lost after object commit");
  };
  const receipt = await storeOwnerCapture(db, bucket, "owner", sealedManifest, bytes, configuration);
  assert.equal(receipt.disposition, "QUEUED");
  assert.equal(bucket.putCalls, 1);
  assert.equal(bucket.objects.size, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM market_research_capture_submissions").get().count, 1);
});

test("manifest and idempotency tampering fail before a second durable record", async () => {
  const { sqlite, db, bucket, configuration } = fixture();
  const bytes = crypto.getRandomValues(new Uint8Array(64));
  const sealedManifest = await manifest(bytes);
  await storeOwnerCapture(db, bucket, "owner", sealedManifest, bytes, configuration);
  assert.throws(
    () => parseOwnerCaptureManifest(JSON.stringify({ ...sealedManifest, iv: "A".repeat(15) })),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "INVALID_CAPTURE_ENCRYPTION",
  );
  const changed = Uint8Array.from(bytes);
  changed[0] ^= 1;
  const conflict = { ...sealedManifest, ciphertextSha256: await sha256Hex(changed) };
  await assert.rejects(
    storeOwnerCapture(db, bucket, "owner", conflict, changed, configuration),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "CAPTURE_IDEMPOTENCY_CONFLICT",
  );
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM market_research_capture_submissions").get().count, 1);
  assert.equal(bucket.putCalls, 1);
  assert.equal(bucket.objects.size, 1);
});

test("a lost durable response retries the exact sealed capture without duplicating evidence", async () => {
  const { sqlite, db, bucket, configuration } = fixture();
  const ciphertext = crypto.getRandomValues(new Uint8Array(96));
  const sealed = { manifest: await manifest(ciphertext), ciphertext };
  let attempts = 0;
  const committedThenLost = async (_input, init) => {
    attempts += 1;
    assert.ok(init?.body instanceof FormData);
    const manifestSource = init.body.get("manifest");
    const ciphertextFile = init.body.get("ciphertext");
    assert.equal(typeof manifestSource, "string");
    assert.ok(ciphertextFile && typeof ciphertextFile !== "string");
    const parsed = parseOwnerCaptureManifest(manifestSource);
    const bytes = new Uint8Array(await ciphertextFile.arrayBuffer());
    const receipt = await storeOwnerCapture(db, bucket, "owner", parsed, bytes, configuration);
    bytes.fill(0);
    if (attempts === 1) throw new TypeError("response lost after durable commit");
    return Response.json(receipt, { status: receipt.disposition === "QUEUED" ? 201 : 200 });
  };

  await assert.rejects(postEncryptedOwnerCapture(sealed, committedThenLost), /response lost/);
  const receipt = await postEncryptedOwnerCapture(sealed, committedThenLost);
  assert.equal(receipt.schema, "ammosync-owner-capture-receipt-v1");
  assert.equal(receipt.submissionId, sealed.manifest.submissionId);
  assert.equal(receipt.disposition, "ALREADY_SAVED");
  assert.equal(attempts, 2);
  assert.equal(bucket.putCalls, 1);
  assert.equal(bucket.objects.size, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM market_research_capture_submissions").get().count, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM market_research_capture_events").get().count, 1);

  const invalidReceipt = async () => Response.json({ ...receipt, submissionId: crypto.randomUUID() });
  await assert.rejects(postEncryptedOwnerCapture(sealed, invalidReceipt), /invalid receipt/);
  const invalidStatus = async () => Response.json(receipt, { status: 201 });
  await assert.rejects(postEncryptedOwnerCapture(sealed, invalidStatus), /invalid receipt/);
  const invalidMediaType = async () => new Response(JSON.stringify(receipt), {
    status: 200,
    headers: { "content-type": "text/plain" },
  });
  await assert.rejects(postEncryptedOwnerCapture(sealed, invalidMediaType), /invalid receipt/);
});

test("RSA rotation permits only an exact existing retry under the retired capture key", async () => {
  const { sqlite, db, bucket, configuration } = fixture();
  const ciphertext = crypto.getRandomValues(new Uint8Array(88));
  const original = await manifest(ciphertext);
  await storeOwnerCapture(db, bucket, "owner", original, ciphertext, configuration);
  const rotated = { ...configuration, encryptionKeyId: "e".repeat(64) };
  const replay = await storeOwnerCapture(db, bucket, "owner", original, ciphertext, rotated);
  assert.equal(replay.disposition, "ALREADY_SAVED");
  const newUnderRetiredKey = await manifest(ciphertext);
  await assert.rejects(
    storeOwnerCapture(db, bucket, "owner", newUnderRetiredKey, ciphertext, rotated),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "CAPTURE_ENCRYPTION_KEY_RETIRED",
  );
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM market_research_capture_submissions").get().count, 1);
  assert.equal(bucket.putCalls, 1);
  assert.equal(bucket.objects.size, 1);
});
