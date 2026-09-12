import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  captureBridgeRequestSignaturePayload,
  captureBridgeResponseSignaturePayload,
  captureBridgeSha256Hex,
  signedCaptureBridgeError,
  signedCaptureBridgeJson,
  signedCaptureBridgeResponse,
  verifyCaptureBridgeRequest,
} from "../lib/owner-research-capture-bridge-auth.ts";
import { OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES } from "../lib/owner-research-capture-contract.ts";
import {
  acknowledgeOwnerCapture,
  leaseOwnerCapture,
  readLeasedOwnerCaptureCiphertext,
} from "../lib/owner-research-capture-bridge-store.ts";
import { OwnerCaptureHttpError } from "../lib/owner-research-capture-error.ts";
import { listOwnerCaptureQueue, storeOwnerCapture } from "../lib/owner-research-capture-store.ts";
import { isOwnerCaptureBridgeRequest, publicPreviewRestrictionForRequest } from "../lib/public-preview.ts";

const migrations = [
  readFileSync(new URL("../drizzle/0020_reflective_dakota_north.sql", import.meta.url), "utf8"),
  readFileSync(new URL("../drizzle/0021_orange_silver_sable.sql", import.meta.url), "utf8"),
];
const KEY_ID = "a".repeat(64);

class StatementAdapter {
  constructor(statement) {
    this.statement = statement;
    this.values = [];
  }
  bind(...values) { this.values = values; return this; }
  async first() { return this.statement.get(...this.values) ?? null; }
  async run() {
    const result = this.statement.run(...this.values);
    return { success: true, meta: { changes: Number(result.changes) } };
  }
  async all() { return { success: true, results: this.statement.all(...this.values) }; }
}

class DatabaseAdapter {
  constructor(sqlite) { this.sqlite = sqlite; }
  prepare(sql) { return new StatementAdapter(this.sqlite.prepare(sql)); }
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

class Bucket {
  constructor() { this.objects = new Map(); }
  async head(key) {
    const value = this.objects.get(key);
    return value ? { key, size: value.bytes.byteLength, etag: value.etag, customMetadata: value.customMetadata } : null;
  }
  async putCreateOnly(key, bytes, metadata) {
    if (this.objects.has(key)) return;
    this.objects.set(key, {
      bytes: Uint8Array.from(bytes),
      etag: `etag-${this.objects.size + 1}`,
      customMetadata: metadata,
    });
    return await this.head(key);
  }
  async getBounded(key, expected) {
    const value = this.objects.get(key);
    if (!value) return null;
    assert.equal(value.bytes.byteLength, expected.size);
    assert.equal(value.etag, expected.etag);
    return {
      key,
      size: value.bytes.byteLength,
      etag: value.etag,
      customMetadata: value.customMetadata,
      bytes: Uint8Array.from(value.bytes),
    };
  }
}

function applyMigrations(sqlite) {
  for (const migration of migrations) {
    for (const statement of migration.split("--> statement-breakpoint").map((value) => value.trim()).filter(Boolean)) {
      sqlite.exec(statement);
    }
  }
}

async function fixture() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  sqlite.exec(`
    CREATE TABLE team_members (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
      role TEXT NOT NULL, status TEXT NOT NULL
    );
    CREATE TABLE commerce_quotes (id TEXT PRIMARY KEY);
    CREATE TABLE inventory_balances (id TEXT PRIMARY KEY);
  `);
  sqlite.prepare("INSERT INTO team_members VALUES (?, ?, ?, ?, ?)")
    .run("owner", "zenas.capetown@gmail.com", "Owner", "OPERATIONS", "ACTIVE");
  sqlite.prepare("INSERT INTO commerce_quotes VALUES ('quote')").run();
  sqlite.prepare("INSERT INTO inventory_balances VALUES ('inventory')").run();
  applyMigrations(sqlite);
  const bridgeHmacSecret = new Uint8Array(32).fill(19);
  const configuration = {
    encryptionKeyId: KEY_ID,
    bridgeHmacSecret,
    bridgeKeyId: await captureBridgeSha256Hex(bridgeHmacSecret),
  };
  configuration.bridgeReceiptHmacSecrets = new Map([[configuration.bridgeKeyId, bridgeHmacSecret]]);
  return { sqlite, db: new DatabaseAdapter(sqlite), bucket: new Bucket(), configuration };
}

async function hmacBase64Url(secret, value) {
  const key = await crypto.subtle.importKey("raw", Uint8Array.from(secret).buffer, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
  return Buffer.from(bytes).toString("base64url");
}

async function signedRequest(configuration, method, pathname, body = "", nonce = crypto.randomUUID()) {
  const timestamp = Math.floor(Date.now() / 1000);
  const bodyBytes = new TextEncoder().encode(body);
  const bodySha256 = await captureBridgeSha256Hex(bodyBytes);
  const signature = await hmacBase64Url(configuration.bridgeHmacSecret, captureBridgeRequestSignaturePayload({
    method, pathname, timestamp, nonce, bodySha256,
  }));
  return new Request(`https://ammosync.co.za${pathname}`, {
    method,
    ...(method === "POST" ? { body, headers: { "content-type": "application/json" } } : {}),
    headers: {
      ...(method === "POST" ? { "content-type": "application/json" } : {}),
      "x-ammosync-bridge-key-id": configuration.bridgeKeyId,
      "x-ammosync-bridge-timestamp": String(timestamp),
      "x-ammosync-bridge-nonce": nonce,
      "x-ammosync-bridge-body-sha256": bodySha256,
      "x-ammosync-bridge-signature": signature,
    },
  });
}

async function captureManifest(bytes, id = crypto.randomUUID()) {
  return {
    envelopeSchema: "ammosync-owner-capture-envelope-v1",
    submissionId: id,
    clientRequestId: id,
    encryptionKeyId: KEY_ID,
    wrappedKey: "A".repeat(512),
    iv: "A".repeat(16),
    ciphertextByteSize: bytes.byteLength,
    ciphertextSha256: await captureBridgeSha256Hex(bytes),
  };
}

test("machine bridge leases, downloads and acknowledges one ciphertext without commerce writes", async () => {
  const { sqlite, db, bucket, configuration } = await fixture();
  const ciphertext = crypto.getRandomValues(new Uint8Array(256));
  const manifest = await captureManifest(ciphertext);
  await storeOwnerCapture(db, bucket, "owner", manifest, ciphertext, configuration);

  const leasePath = "/api/operations/research-captures/bridge/lease";
  const leaseBody = JSON.stringify({ schema: "ammosync-owner-capture-bridge-lease-request-v1", maximumItems: 1 });
  const leaseRequest = await signedRequest(configuration, "POST", leasePath, leaseBody);
  const verifiedLease = await verifyCaptureBridgeRequest({
    request: leaseRequest, expectedMethod: "POST", expectedPathname: leasePath, db, configuration,
  });
  assert.equal(new TextDecoder().decode(verifiedLease.body), leaseBody);
  const lease = await leaseOwnerCapture(db, configuration);
  assert.equal(lease.submission.manifest.submissionId, manifest.submissionId);
  assert.equal(lease.submission.manifest.ciphertextSha256, manifest.ciphertextSha256);

  const downloadRequest = await signedRequest(configuration, "GET", lease.submission.downloadPath);
  await verifyCaptureBridgeRequest({
    request: downloadRequest, expectedMethod: "GET", expectedPathname: lease.submission.downloadPath, db, configuration,
  });
  const downloaded = await readLeasedOwnerCaptureCiphertext(db, bucket, manifest.submissionId, configuration);
  assert.deepEqual(downloaded, ciphertext);

  const acknowledgementInput = {
    submissionId: manifest.submissionId,
    leaseEventId: lease.leaseEventId,
    leaseSequence: lease.leaseSequence,
    outcome: "IMPORTED",
    safeCode: null,
  };
  const acknowledgement = await acknowledgeOwnerCapture(db, acknowledgementInput, configuration);
  assert.equal(acknowledgement.outcome, "IMPORTED");
  const replayedAcknowledgement = await acknowledgeOwnerCapture(db, acknowledgementInput, configuration);
  assert.deepEqual(replayedAcknowledgement, acknowledgement);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM market_research_capture_events").get().count, 3);
  const queue = await listOwnerCaptureQueue(db, "owner");
  assert.deepEqual(queue.counts, { queued: 0, reading: 0, needsYou: 0, ready: 1, issue: 0 });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM market_research_capture_bridge_nonces").get().count, 2);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM commerce_quotes").get().count, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM inventory_balances").get().count, 1);
});

test("a retryable delivery failure cannot starve a newly received capture", async () => {
  const { sqlite, db, bucket, configuration } = await fixture();
  const firstCiphertext = new Uint8Array(64).fill(31);
  const secondCiphertext = new Uint8Array(64).fill(47);
  const firstManifest = await captureManifest(firstCiphertext);
  const secondManifest = await captureManifest(secondCiphertext);
  await storeOwnerCapture(db, bucket, "owner", firstManifest, firstCiphertext, configuration);
  const firstLease = await leaseOwnerCapture(db, configuration);
  await acknowledgeOwnerCapture(db, {
    submissionId: firstManifest.submissionId,
    leaseEventId: firstLease.leaseEventId,
    leaseSequence: firstLease.leaseSequence,
    outcome: "DELIVERY_FAILED",
    safeCode: "DELIVERY_TEMPORARY",
  }, configuration);

  await storeOwnerCapture(db, bucket, "owner", secondManifest, secondCiphertext, configuration);
  const nextLease = await leaseOwnerCapture(db, configuration);
  assert.equal(nextLease.submission.manifest.submissionId, secondManifest.submissionId);

  const queue = await listOwnerCaptureQueue(db, "owner");
  assert.deepEqual(queue.counts, { queued: 0, reading: 1, needsYou: 0, ready: 0, issue: 1 });
  assert.equal(queue.recent.find((item) => item.submissionId === firstManifest.submissionId)?.status, "ISSUE");
  assert.equal(queue.recent.find((item) => item.submissionId === secondManifest.submissionId)?.status, "READING");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM commerce_quotes").get().count, 1);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM inventory_balances").get().count, 1);
});

test("bridge signatures, nonces and stale acknowledgements fail closed", async () => {
  const { sqlite, db, bucket, configuration } = await fixture();
  const ciphertext = crypto.getRandomValues(new Uint8Array(64));
  const manifest = await captureManifest(ciphertext);
  await storeOwnerCapture(db, bucket, "owner", manifest, ciphertext, configuration);
  const path = "/api/operations/research-captures/bridge/lease";
  const body = JSON.stringify({ schema: "ammosync-owner-capture-bridge-lease-request-v1", maximumItems: 1 });
  const nonce = crypto.randomUUID();
  const first = await signedRequest(configuration, "POST", path, body, nonce);
  await verifyCaptureBridgeRequest({ request: first, expectedMethod: "POST", expectedPathname: path, db, configuration });
  const replay = await signedRequest(configuration, "POST", path, body, nonce);
  await assert.rejects(
    verifyCaptureBridgeRequest({ request: replay, expectedMethod: "POST", expectedPathname: path, db, configuration }),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "BRIDGE_REQUEST_REPLAYED",
  );
  const bad = await signedRequest(configuration, "POST", path, `${body} `);
  bad.headers.set("x-ammosync-bridge-signature", "A".repeat(43));
  await assert.rejects(
    verifyCaptureBridgeRequest({ request: bad, expectedMethod: "POST", expectedPathname: path, db, configuration }),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "BRIDGE_SIGNATURE_INVALID",
  );
  const lease = await leaseOwnerCapture(db, configuration);
  await acknowledgeOwnerCapture(db, {
    submissionId: manifest.submissionId,
    leaseEventId: lease.leaseEventId,
    leaseSequence: lease.leaseSequence,
    outcome: "NEEDS_OWNER_REVIEW",
    safeCode: "SOURCE_REVIEW_REQUIRED",
  }, configuration);
  await assert.rejects(
    acknowledgeOwnerCapture(db, {
      submissionId: manifest.submissionId,
      leaseEventId: lease.leaseEventId,
      leaseSequence: lease.leaseSequence,
      outcome: "IMPORTED",
      safeCode: null,
    }, configuration),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "BRIDGE_ACK_STALE",
  );
  assert.throws(() => sqlite.prepare("UPDATE market_research_capture_bridge_nonces SET request_method = 'GET'").run(), /immutable/);
});

test("only exact identity-less bridge routes pass the worker allowlist and still require HMAC", async () => {
  const { db, configuration } = await fixture();
  const enabled = { AMMOSYNC_PUBLIC_PREVIEW_MODE: "ISOLATED_DEMO" };
  const leasePath = "/api/operations/research-captures/bridge/lease";
  const unauthenticated = new Request(`https://ammosync.co.za${leasePath}`, {
    method: "POST",
    body: JSON.stringify({ schema: "ammosync-owner-capture-bridge-lease-request-v1", maximumItems: 1 }),
    headers: { "content-type": "application/json" },
  });
  assert.equal(isOwnerCaptureBridgeRequest(unauthenticated), true);
  assert.equal(publicPreviewRestrictionForRequest(unauthenticated, enabled)?.code, "PUBLIC_PREVIEW_ISOLATED");
  await assert.rejects(
    verifyCaptureBridgeRequest({
      request: unauthenticated,
      expectedMethod: "POST",
      expectedPathname: leasePath,
      db,
      configuration,
    }),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "BRIDGE_AUTHENTICATION_REQUIRED",
  );

  const validId = "abcdefab-cdef-4abc-8def-abcdefabcdef";
  assert.equal(isOwnerCaptureBridgeRequest(new Request(
    "https://ammosync.co.za/api/operations/research-captures/bridge/ack",
    { method: "POST" },
  )), true);
  assert.equal(isOwnerCaptureBridgeRequest(new Request(
    `https://ammosync.co.za/api/operations/research-captures/bridge/submissions/${validId}/ciphertext`,
    { method: "GET" },
  )), true);
  for (const [method, path] of [
    ["GET", leasePath],
    ["POST", "/api/operations/research-captures/bridge/ack?retry=1"],
    ["POST", `/api/operations/research-captures/bridge/submissions/${validId}/ciphertext`],
    ["GET", `/api/operations/research-captures/bridge/submissions/${validId.toUpperCase()}/ciphertext`],
    ["GET", "/api/operations/research-captures/bridge/submissions/00000000-0000-1000-8000-000000000001/ciphertext"],
    ["GET", `/api/operations/research-captures/bridge/submissions/${validId}/ciphertext/`],
    ["GET", "/api/operations/research-captures/config"],
    ["POST", "/api/operations/research-captures"],
  ]) {
    const request = new Request(`https://ammosync.co.za${path}`, { method });
    assert.equal(isOwnerCaptureBridgeRequest(request), false, `${method} ${path} must not bypass public preview`);
    assert.equal(publicPreviewRestrictionForRequest(request, enabled)?.code, "PUBLIC_PREVIEW_ISOLATED");
  }
});

test("signed bridge responses bind request nonce, status and body digest", async () => {
  const { configuration } = await fixture();
  const requestNonce = crypto.randomUUID();
  const response = await signedCaptureBridgeJson({
    requestNonce,
    value: { schema: "fixture-v1", ok: true },
    configuration,
  });
  const body = new Uint8Array(await response.arrayBuffer());
  const timestamp = Number(response.headers.get("x-ammosync-bridge-timestamp"));
  const bodySha256 = await captureBridgeSha256Hex(body);
  assert.equal(response.headers.get("x-ammosync-bridge-body-sha256"), bodySha256);
  const expected = await hmacBase64Url(configuration.bridgeHmacSecret, captureBridgeResponseSignaturePayload({
    requestNonce, status: 200, timestamp, bodySha256,
  }));
  assert.equal(response.headers.get("x-ammosync-bridge-signature"), expected);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("receipt verification survives an authenticated bridge-key rotation without rewriting evidence", async () => {
  const first = await fixture();
  const ciphertext = crypto.getRandomValues(new Uint8Array(80));
  const manifest = await captureManifest(ciphertext);
  await storeOwnerCapture(first.db, first.bucket, "owner", manifest, ciphertext, first.configuration);
  const retiredKeyId = first.configuration.bridgeKeyId;
  const replacementSecret = new Uint8Array(32).fill(23);
  const replacementKeyId = await captureBridgeSha256Hex(replacementSecret);
  const rotated = {
    bridgeHmacSecret: replacementSecret,
    bridgeKeyId: replacementKeyId,
    bridgeReceiptHmacSecrets: new Map([
      [replacementKeyId, replacementSecret],
      [retiredKeyId, first.configuration.bridgeHmacSecret],
    ]),
  };
  const lease = await leaseOwnerCapture(first.db, rotated);
  assert.equal(lease.submission.queueReceiptKeyId, retiredKeyId);
  assert.equal(first.sqlite.prepare("SELECT engine_key_id AS keyId FROM market_research_capture_events WHERE event_type = 'LEASED'").get().keyId, replacementKeyId);
  assert.throws(
    () => first.sqlite.prepare("UPDATE market_research_capture_submissions SET queue_receipt_key_id = ?").run(replacementKeyId),
    /immutable/,
  );

  const missing = await fixture();
  const missingCiphertext = crypto.getRandomValues(new Uint8Array(72));
  await storeOwnerCapture(missing.db, missing.bucket, "owner", await captureManifest(missingCiphertext), missingCiphertext, missing.configuration);
  await assert.rejects(
    leaseOwnerCapture(missing.db, {
      bridgeHmacSecret: replacementSecret,
      bridgeKeyId: replacementKeyId,
      bridgeReceiptHmacSecrets: new Map([[replacementKeyId, replacementSecret]]),
    }),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "BRIDGE_QUEUE_RECEIPT_KEY_UNKNOWN",
  );

  const relabelled = await fixture();
  const relabelledCiphertext = crypto.getRandomValues(new Uint8Array(68));
  await storeOwnerCapture(relabelled.db, relabelled.bucket, "owner", await captureManifest(relabelledCiphertext), relabelledCiphertext, relabelled.configuration);
  await assert.rejects(
    leaseOwnerCapture(relabelled.db, {
      ...relabelled.configuration,
      bridgeReceiptHmacSecrets: new Map([[relabelled.configuration.bridgeKeyId, replacementSecret]]),
    }),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "BRIDGE_QUEUE_RECEIPT_INVALID",
  );
});

test("bridge request bodies are counted while streaming and fail closed at the bound", async () => {
  const { db, configuration } = await fixture();
  const path = "/api/operations/research-captures/bridge/lease";
  const oversized = await signedRequest(configuration, "POST", path, "x".repeat(8_193));
  await assert.rejects(
    verifyCaptureBridgeRequest({ request: oversized, expectedMethod: "POST", expectedPathname: path, db, configuration }),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "BRIDGE_REQUEST_TOO_LARGE",
  );
  const mismatch = await signedRequest(configuration, "POST", path, "{}");
  mismatch.headers.set("content-length", "1");
  await assert.rejects(
    verifyCaptureBridgeRequest({ request: mismatch, expectedMethod: "POST", expectedPathname: path, db, configuration }),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "BRIDGE_CONTENT_LENGTH_MISMATCH",
  );
  const malformed = await signedRequest(configuration, "POST", path, "{}");
  malformed.headers.set("content-length", "unknown");
  await assert.rejects(
    verifyCaptureBridgeRequest({ request: malformed, expectedMethod: "POST", expectedPathname: path, db, configuration }),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "BRIDGE_CONTENT_LENGTH_INVALID",
  );
});

test("post-authentication bridge errors are signed over status, nonce and exact body", async () => {
  const { configuration } = await fixture();
  const requestNonce = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const response = await signedCaptureBridgeError({
    requestNonce,
    requestId,
    error: new OwnerCaptureHttpError(409, "BRIDGE_ACK_STALE", "The acknowledgement is stale."),
    configuration,
  });
  assert.equal(response.status, 409);
  const body = new Uint8Array(await response.arrayBuffer());
  assert.equal(new TextDecoder().decode(body), JSON.stringify({
    schema: "ammosync-owner-capture-bridge-error-v1",
    code: "BRIDGE_ACK_STALE",
    message: "The acknowledgement is stale.",
    requestId,
  }));
  const timestamp = Number(response.headers.get("x-ammosync-bridge-timestamp"));
  const bodySha256 = await captureBridgeSha256Hex(body);
  const signature = response.headers.get("x-ammosync-bridge-signature");
  const expected = await hmacBase64Url(configuration.bridgeHmacSecret, captureBridgeResponseSignaturePayload({
    requestNonce, status: 409, timestamp, bodySha256,
  }));
  assert.equal(signature, expected);
  const tamperedBody = Uint8Array.from(body);
  tamperedBody[0] ^= 1;
  const tamperedBodySignature = await hmacBase64Url(configuration.bridgeHmacSecret, captureBridgeResponseSignaturePayload({
    requestNonce, status: 409, timestamp, bodySha256: await captureBridgeSha256Hex(tamperedBody),
  }));
  assert.notEqual(signature, tamperedBodySignature);
  const tamperedStatusSignature = await hmacBase64Url(configuration.bridgeHmacSecret, captureBridgeResponseSignaturePayload({
    requestNonce, status: 200, timestamp, bodySha256,
  }));
  assert.notEqual(signature, tamperedStatusSignature);
  const tamperedNonceSignature = await hmacBase64Url(configuration.bridgeHmacSecret, captureBridgeResponseSignaturePayload({
    requestNonce: crypto.randomUUID(), status: 409, timestamp, bodySha256,
  }));
  assert.notEqual(signature, tamperedNonceSignature);
});

test("downloaded ciphertext is zeroed before a durable metadata mismatch is rejected", async () => {
  const { db, bucket, configuration } = await fixture();
  const ciphertext = new Uint8Array(128).fill(37);
  const manifest = await captureManifest(ciphertext);
  await storeOwnerCapture(db, bucket, "owner", manifest, ciphertext, configuration);
  await leaseOwnerCapture(db, configuration);
  const getBounded = bucket.getBounded.bind(bucket);
  let returnedBytes;
  bucket.getBounded = async (...args) => {
    const object = await getBounded(...args);
    returnedBytes = object.bytes;
    return {
      ...object,
      customMetadata: { ...object.customMetadata, encryptionKeyId: "f".repeat(64) },
    };
  };
  await assert.rejects(
    readLeasedOwnerCaptureCiphertext(db, bucket, manifest.submissionId, configuration),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "BRIDGE_CIPHERTEXT_UNAVAILABLE",
  );
  assert.ok(returnedBytes.every((byte) => byte === 0));
  ciphertext.fill(0);
});

test("the 16 MiB operational ceiling stores, leases, downloads and signs within the bounded path", async () => {
  const { db, bucket, configuration } = await fixture();
  const ciphertext = new Uint8Array(OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES).fill(41);
  const manifest = await captureManifest(ciphertext);
  await storeOwnerCapture(db, bucket, "owner", manifest, ciphertext, configuration);
  const lease = await leaseOwnerCapture(db, configuration);
  assert.equal(lease.submission.manifest.ciphertextByteSize, OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES);
  const downloaded = await readLeasedOwnerCaptureCiphertext(db, bucket, manifest.submissionId, configuration);
  assert.equal(downloaded.byteLength, OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES);
  assert.equal(await captureBridgeSha256Hex(downloaded), manifest.ciphertextSha256);
  const response = await signedCaptureBridgeResponse({
    requestNonce: crypto.randomUUID(),
    status: 200,
    body: downloaded,
    contentType: "application/octet-stream",
    configuration,
  });
  assert.equal(Number(response.headers.get("content-length")), OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES);
  const delivered = new Uint8Array(await response.arrayBuffer());
  assert.equal(await captureBridgeSha256Hex(delivered), manifest.ciphertextSha256);
  ciphertext.fill(0);
  downloaded.fill(0);
  delivered.fill(0);
});
