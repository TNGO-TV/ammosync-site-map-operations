import { OwnerCaptureHttpError } from "./owner-research-capture-error.ts";
import {
  OWNER_CAPTURE_ENVELOPE_SCHEMA,
  OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES,
  OWNER_CAPTURE_MIN_CIPHERTEXT_BYTES,
  OWNER_CAPTURE_RECEIPT_SCHEMA,
  type OwnerCaptureCiphertextManifest,
  type OwnerCaptureQueueSnapshot,
  type OwnerCaptureQueueStatus,
} from "./owner-research-capture-contract.ts";
import type { OwnerCaptureServerConfiguration } from "./owner-research-capture-config.ts";
import type { OwnerCaptureEvidenceStore } from "./owner-research-capture-evidence-store.ts";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const HEX_64 = /^[0-9a-f]{64}$/u;
const BASE64URL = /^[A-Za-z0-9_-]+$/u;

type StoredCaptureRow = {
  id: string;
  clientRequestId: string;
  ownerMemberId: string;
  envelopeSchema: typeof OWNER_CAPTURE_ENVELOPE_SCHEMA;
  encryptionKeyId: string;
  wrappedKey: string;
  iv: string;
  ciphertextByteSize: number;
  ciphertextSha256: string;
  storageObjectKey: string;
  storageEtag: string;
  storageReceiptSha256: string;
  queueReceiptKeyId: string;
  queueReceiptHmac: string;
  receivedAt: number;
};

type LatestEventRow = {
  submissionId: string;
  receivedAt: number;
  eventType: "RECEIVED" | "LEASED" | "IMPORTED" | "NEEDS_OWNER_REVIEW" | "REJECTED" | "DELIVERY_FAILED";
  eventOccurredAt: number;
  safeCode: string | null;
};

type EventCountRow = { eventType: LatestEventRow["eventType"]; count: number };
type QueueTimeRow = { oldestQueuedAt: number | null; lastActivityAt: number | null };

const OWNER_CAPTURE_LEASE_SECONDS = 300;

export type StoredOwnerCaptureReceipt = {
  schema: typeof OWNER_CAPTURE_RECEIPT_SCHEMA;
  submissionId: string;
  disposition: "QUEUED" | "ALREADY_SAVED";
  status: "QUEUED";
  receivedAt: string;
  receiptId: string;
};

function arrayBufferBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (bytes.buffer instanceof ArrayBuffer) return bytes as Uint8Array<ArrayBuffer>;
  return Uint8Array.from(bytes);
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function decodeBase64Url(value: string): Uint8Array {
  if (!BASE64URL.test(value)) throw new Error("invalid base64url");
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

async function sha256Hex(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const digest = await crypto.subtle.digest("SHA-256", arrayBufferBytes(bytes));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function ownerCaptureHmacBase64Url(secret: Uint8Array, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    arrayBufferBytes(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return base64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}

function assertOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
  const unexpected = Object.keys(value).find((key) => !allowed.includes(key));
  if (unexpected) throw new OwnerCaptureHttpError(400, "UNEXPECTED_CAPTURE_FIELD", "The encrypted capture manifest contains an unexpected field.");
  const missing = allowed.find((key) => !(key in value));
  if (missing) throw new OwnerCaptureHttpError(400, "MISSING_CAPTURE_FIELD", "The encrypted capture manifest is incomplete.");
}

export function parseOwnerCaptureManifest(source: string): OwnerCaptureCiphertextManifest {
  if (source.length < 2 || source.length > 4_096) {
    throw new OwnerCaptureHttpError(400, "INVALID_CAPTURE_MANIFEST", "The encrypted capture manifest is invalid.");
  }
  let unknown: unknown;
  try {
    unknown = JSON.parse(source) as unknown;
  } catch {
    throw new OwnerCaptureHttpError(400, "INVALID_CAPTURE_MANIFEST", "The encrypted capture manifest must be valid JSON.");
  }
  if (!unknown || Array.isArray(unknown) || typeof unknown !== "object") {
    throw new OwnerCaptureHttpError(400, "INVALID_CAPTURE_MANIFEST", "The encrypted capture manifest is invalid.");
  }
  const value = unknown as Record<string, unknown>;
  assertOnlyKeys(value, [
    "envelopeSchema",
    "submissionId",
    "clientRequestId",
    "encryptionKeyId",
    "wrappedKey",
    "iv",
    "ciphertextByteSize",
    "ciphertextSha256",
  ]);
  if (value.envelopeSchema !== OWNER_CAPTURE_ENVELOPE_SCHEMA
    || typeof value.submissionId !== "string" || !UUID_V4.test(value.submissionId)
    || value.clientRequestId !== value.submissionId
    || typeof value.encryptionKeyId !== "string" || !HEX_64.test(value.encryptionKeyId)
    || typeof value.wrappedKey !== "string" || !BASE64URL.test(value.wrappedKey)
    || typeof value.iv !== "string" || !BASE64URL.test(value.iv)
    || !Number.isSafeInteger(value.ciphertextByteSize)
    || Number(value.ciphertextByteSize) < OWNER_CAPTURE_MIN_CIPHERTEXT_BYTES
    || Number(value.ciphertextByteSize) > OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES
    || typeof value.ciphertextSha256 !== "string" || !HEX_64.test(value.ciphertextSha256)) {
    throw new OwnerCaptureHttpError(400, "INVALID_CAPTURE_MANIFEST", "The encrypted capture manifest failed validation.");
  }
  try {
    const wrappedKey = decodeBase64Url(value.wrappedKey);
    const iv = decodeBase64Url(value.iv);
    if (wrappedKey.byteLength !== 384 || base64Url(wrappedKey) !== value.wrappedKey
      || iv.byteLength !== 12 || base64Url(iv) !== value.iv) {
      throw new Error("invalid encryption parameters");
    }
  } catch {
    throw new OwnerCaptureHttpError(400, "INVALID_CAPTURE_ENCRYPTION", "The encrypted capture parameters are invalid.");
  }
  return value as OwnerCaptureCiphertextManifest;
}

export function ownerCaptureStorageReceiptPayload(input: {
  objectKey: string;
  etag: string;
  ciphertextSha256: string;
  ciphertextByteSize: number;
}): string {
  return JSON.stringify({
    schema: "ammosync-owner-capture-storage-receipt-v1",
    storageBinding: "RESEARCH_EVIDENCE",
    objectKey: input.objectKey,
    etag: input.etag,
    ciphertextSha256: input.ciphertextSha256,
    ciphertextByteSize: input.ciphertextByteSize,
  });
}

export function ownerCaptureQueueReceiptPayload(input: {
  queueReceiptKeyId: string;
  manifest: OwnerCaptureCiphertextManifest;
  ownerMemberId: string;
  objectKey: string;
  etag: string;
  storageReceiptSha256: string;
  receivedAt: number;
}): string {
  return JSON.stringify({
    schema: OWNER_CAPTURE_RECEIPT_SCHEMA,
    queueReceiptKeyId: input.queueReceiptKeyId,
    submissionId: input.manifest.submissionId,
    clientRequestId: input.manifest.clientRequestId,
    ownerMemberId: input.ownerMemberId,
    envelopeSchema: input.manifest.envelopeSchema,
    encryptionKeyId: input.manifest.encryptionKeyId,
    wrappedKey: input.manifest.wrappedKey,
    iv: input.manifest.iv,
    ciphertextByteSize: input.manifest.ciphertextByteSize,
    ciphertextSha256: input.manifest.ciphertextSha256,
    storageBinding: "RESEARCH_EVIDENCE",
    storageObjectKey: input.objectKey,
    storageEtag: input.etag,
    storageReceiptSha256: input.storageReceiptSha256,
    receivedAt: input.receivedAt,
  });
}

function receivedEventPayload(submissionId: string, ownerMemberId: string, receivedAt: number): string {
  return JSON.stringify({
    schema: "ammosync-owner-capture-event-evidence-v1",
    submissionId,
    sequence: 1,
    eventType: "RECEIVED",
    actorType: "OWNER",
    actorMemberId: ownerMemberId,
    occurredAt: receivedAt,
  });
}

async function findStoredCapture(
  db: D1Database,
  ownerMemberId: string,
  clientRequestId: string,
): Promise<StoredCaptureRow | null> {
  return await db.prepare(`
    SELECT id,
      client_request_id AS clientRequestId,
      owner_member_id AS ownerMemberId,
      envelope_schema AS envelopeSchema,
      encryption_key_id AS encryptionKeyId,
      wrapped_key AS wrappedKey,
      iv,
      ciphertext_byte_size AS ciphertextByteSize,
      ciphertext_sha256 AS ciphertextSha256,
      storage_object_key AS storageObjectKey,
      storage_etag AS storageEtag,
      storage_receipt_sha256 AS storageReceiptSha256,
      queue_receipt_key_id AS queueReceiptKeyId,
      queue_receipt_hmac AS queueReceiptHmac,
      received_at AS receivedAt
    FROM market_research_capture_submissions
    WHERE owner_member_id = ? AND client_request_id = ?
    LIMIT 1
  `).bind(ownerMemberId, clientRequestId).first<StoredCaptureRow>();
}

function sameManifest(row: StoredCaptureRow, manifest: OwnerCaptureCiphertextManifest): boolean {
  return row.id === manifest.submissionId
    && row.clientRequestId === manifest.clientRequestId
    && row.envelopeSchema === manifest.envelopeSchema
    && row.encryptionKeyId === manifest.encryptionKeyId
    && row.wrappedKey === manifest.wrappedKey
    && row.iv === manifest.iv
    && row.ciphertextByteSize === manifest.ciphertextByteSize
    && row.ciphertextSha256 === manifest.ciphertextSha256;
}

async function verifyStoredCapture(
  row: StoredCaptureRow,
  manifest: OwnerCaptureCiphertextManifest,
  evidenceStore: OwnerCaptureEvidenceStore,
  configuration: OwnerCaptureServerConfiguration,
): Promise<string> {
  if (!sameManifest(row, manifest)) {
    throw new OwnerCaptureHttpError(409, "CAPTURE_IDEMPOTENCY_CONFLICT", "That private capture identity is already bound to different encrypted evidence.");
  }
  const expectedObjectKey = `research/console/ciphertext/sha256/${manifest.ciphertextSha256.slice(0, 2)}/${manifest.ciphertextSha256}`;
  const durable = await evidenceStore.head(row.storageObjectKey);
  if (row.storageObjectKey !== expectedObjectKey || !durable
    || durable.size !== manifest.ciphertextByteSize
    || durable.etag !== row.storageEtag
    || durable.customMetadata?.ciphertextSha256 !== manifest.ciphertextSha256
    || durable.customMetadata?.envelopeSchema !== manifest.envelopeSchema
    || durable.customMetadata?.encryptionKeyId !== manifest.encryptionKeyId
    || durable.customMetadata?.evidenceClass !== "OWNER_RESEARCH_CAPTURE_CIPHERTEXT") {
    throw new OwnerCaptureHttpError(503, "CAPTURE_CIPHERTEXT_UNAVAILABLE", "The private encrypted capture no longer matches its durable storage receipt.");
  }
  const storageReceiptSha256 = await sha256Hex(ownerCaptureStorageReceiptPayload({
    objectKey: row.storageObjectKey,
    etag: row.storageEtag,
    ciphertextSha256: manifest.ciphertextSha256,
    ciphertextByteSize: manifest.ciphertextByteSize,
  }));
  const receiptPayload = ownerCaptureQueueReceiptPayload({
    queueReceiptKeyId: row.queueReceiptKeyId,
    manifest,
    ownerMemberId: row.ownerMemberId,
    objectKey: row.storageObjectKey,
    etag: row.storageEtag,
    storageReceiptSha256,
    receivedAt: row.receivedAt,
  });
  const receiptSecret = configuration.bridgeReceiptHmacSecrets.get(row.queueReceiptKeyId);
  if (!receiptSecret) {
    throw new OwnerCaptureHttpError(503, "CAPTURE_RECEIPT_KEY_UNAVAILABLE", "The private capture receipt key is unavailable.");
  }
  const receiptHmac = await ownerCaptureHmacBase64Url(receiptSecret, receiptPayload);
  if (storageReceiptSha256 !== row.storageReceiptSha256 || receiptHmac !== row.queueReceiptHmac) {
    throw new OwnerCaptureHttpError(503, "CAPTURE_RECEIPT_MISMATCH", "The private capture receipt failed its integrity check.");
  }
  return await sha256Hex(receiptPayload);
}

async function putCiphertextImmutable(
  evidenceStore: OwnerCaptureEvidenceStore,
  manifest: OwnerCaptureCiphertextManifest,
  ciphertext: Uint8Array,
): Promise<{ objectKey: string; etag: string; storageReceiptSha256: string }> {
  const objectKey = `research/console/ciphertext/sha256/${manifest.ciphertextSha256.slice(0, 2)}/${manifest.ciphertextSha256}`;
  let durable = await evidenceStore.head(objectKey);
  if (!durable) {
    try {
      durable = await evidenceStore.putCreateOnly(objectKey, ciphertext, {
        ciphertextSha256: manifest.ciphertextSha256,
        envelopeSchema: manifest.envelopeSchema,
        encryptionKeyId: manifest.encryptionKeyId,
        evidenceClass: "OWNER_RESEARCH_CAPTURE_CIPHERTEXT",
      });
    } catch {
      try {
        durable = await evidenceStore.head(objectKey);
      } catch {
        durable = null;
      }
    }
  }
  if (!durable || durable.size !== ciphertext.byteLength
    || durable.customMetadata?.ciphertextSha256 !== manifest.ciphertextSha256
    || durable.customMetadata?.envelopeSchema !== manifest.envelopeSchema
    || durable.customMetadata?.encryptionKeyId !== manifest.encryptionKeyId
    || durable.customMetadata?.evidenceClass !== "OWNER_RESEARCH_CAPTURE_CIPHERTEXT") {
    throw new OwnerCaptureHttpError(503, "CAPTURE_STORAGE_FAILED", "The encrypted capture did not produce a matching durable storage receipt.");
  }
  return {
    objectKey,
    etag: durable.etag,
    storageReceiptSha256: await sha256Hex(ownerCaptureStorageReceiptPayload({
      objectKey,
      etag: durable.etag,
      ciphertextSha256: manifest.ciphertextSha256,
      ciphertextByteSize: ciphertext.byteLength,
    })),
  };
}

export async function storeOwnerCapture(
  db: D1Database,
  evidenceStore: OwnerCaptureEvidenceStore,
  ownerMemberId: string,
  manifest: OwnerCaptureCiphertextManifest,
  ciphertext: Uint8Array,
  configuration: OwnerCaptureServerConfiguration,
): Promise<StoredOwnerCaptureReceipt> {
  if (ciphertext.byteLength !== manifest.ciphertextByteSize
    || await sha256Hex(ciphertext) !== manifest.ciphertextSha256) {
    throw new OwnerCaptureHttpError(400, "CAPTURE_CIPHERTEXT_MISMATCH", "The encrypted capture bytes do not match their manifest.");
  }
  const existing = await findStoredCapture(db, ownerMemberId, manifest.clientRequestId);
  if (existing) {
    return {
      schema: OWNER_CAPTURE_RECEIPT_SCHEMA,
      submissionId: existing.id,
      disposition: "ALREADY_SAVED",
      status: "QUEUED",
      receivedAt: new Date(existing.receivedAt * 1000).toISOString(),
      receiptId: await verifyStoredCapture(existing, manifest, evidenceStore, configuration),
    };
  }
  if (manifest.encryptionKeyId !== configuration.encryptionKeyId) {
    throw new OwnerCaptureHttpError(409, "CAPTURE_ENCRYPTION_KEY_RETIRED", "That capture key can replay existing evidence but cannot create a new submission.");
  }

  const storage = await putCiphertextImmutable(evidenceStore, manifest, ciphertext);
  const clock = await db.prepare("SELECT CAST(strftime('%s', 'now') AS INTEGER) AS receivedAt")
    .first<{ receivedAt: number }>();
  const receivedAt = Number(clock?.receivedAt);
  if (!Number.isSafeInteger(receivedAt) || receivedAt < 0) {
    throw new OwnerCaptureHttpError(503, "CAPTURE_CLOCK_UNAVAILABLE", "The trusted capture clock is unavailable.");
  }
  const receiptPayload = ownerCaptureQueueReceiptPayload({
    queueReceiptKeyId: configuration.bridgeKeyId,
    manifest,
    ownerMemberId,
    objectKey: storage.objectKey,
    etag: storage.etag,
    storageReceiptSha256: storage.storageReceiptSha256,
    receivedAt,
  });
  const queueReceiptHmac = await ownerCaptureHmacBase64Url(configuration.bridgeHmacSecret, receiptPayload);
  const receivedEvidenceSha256 = await sha256Hex(receivedEventPayload(manifest.submissionId, ownerMemberId, receivedAt));
  try {
    await db.batch([
      db.prepare(`
        INSERT INTO market_research_capture_submissions (
          id, client_request_id, owner_member_id, envelope_schema,
          encryption_key_id, wrapped_key, iv, ciphertext_byte_size,
          ciphertext_sha256, storage_binding, storage_object_key, storage_etag,
          storage_receipt_sha256, queue_receipt_key_id, queue_receipt_hmac,
          received_at, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'RESEARCH_EVIDENCE', ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        manifest.submissionId,
        manifest.clientRequestId,
        ownerMemberId,
        manifest.envelopeSchema,
        manifest.encryptionKeyId,
        manifest.wrappedKey,
        manifest.iv,
        manifest.ciphertextByteSize,
        manifest.ciphertextSha256,
        storage.objectKey,
        storage.etag,
        storage.storageReceiptSha256,
        configuration.bridgeKeyId,
        queueReceiptHmac,
        receivedAt,
        receivedAt,
      ),
      db.prepare(`
        INSERT INTO market_research_capture_events (
          id, submission_id, sequence, event_type, supersedes_event_id,
          actor_type, actor_member_id, engine_key_id, safe_code,
          evidence_sha256, occurred_at, recorded_at
        ) VALUES (?, ?, 1, 'RECEIVED', NULL, 'OWNER', ?, NULL, NULL, ?, ?, ?)
      `).bind(crypto.randomUUID(), manifest.submissionId, ownerMemberId, receivedEvidenceSha256, receivedAt, receivedAt),
    ]);
  } catch (error) {
    const concurrent = await findStoredCapture(db, ownerMemberId, manifest.clientRequestId);
    if (!concurrent) throw error;
    return {
      schema: OWNER_CAPTURE_RECEIPT_SCHEMA,
      submissionId: concurrent.id,
      disposition: "ALREADY_SAVED",
      status: "QUEUED",
      receivedAt: new Date(concurrent.receivedAt * 1000).toISOString(),
      receiptId: await verifyStoredCapture(concurrent, manifest, evidenceStore, configuration),
    };
  }
  return {
    schema: OWNER_CAPTURE_RECEIPT_SCHEMA,
    submissionId: manifest.submissionId,
    disposition: "QUEUED",
    status: "QUEUED",
    receivedAt: new Date(receivedAt * 1000).toISOString(),
    receiptId: await sha256Hex(receiptPayload),
  };
}

function queueStatus(
  eventType: LatestEventRow["eventType"],
  eventOccurredAt: number,
  trustedAt: number,
): OwnerCaptureQueueStatus {
  if (eventType === "LEASED") {
    return eventOccurredAt <= trustedAt - OWNER_CAPTURE_LEASE_SECONDS ? "QUEUED" : "READING";
  }
  if (eventType === "IMPORTED") return "READY";
  if (eventType === "NEEDS_OWNER_REVIEW") return "NEEDS_YOU";
  if (eventType === "REJECTED" || eventType === "DELIVERY_FAILED") return "ISSUE";
  return "QUEUED";
}

export async function listOwnerCaptureQueue(
  db: D1Database,
  ownerMemberId: string,
): Promise<OwnerCaptureQueueSnapshot> {
  const clock = await db.prepare("SELECT CAST(strftime('%s', 'now') AS INTEGER) AS trustedAt")
    .first<{ trustedAt: number }>();
  const trustedAt = Number(clock?.trustedAt);
  if (!Number.isSafeInteger(trustedAt) || trustedAt < 0) {
    throw new OwnerCaptureHttpError(503, "CAPTURE_CLOCK_UNAVAILABLE", "The private capture clock is unavailable.");
  }
  const latestPredicate = `NOT EXISTS (
    SELECT 1 FROM market_research_capture_events later
    WHERE later.submission_id = event.submission_id AND later.sequence > event.sequence
  )`;
  const [countsResult, recentResult, timeResult] = await Promise.all([
    db.prepare(`
      SELECT CASE
          WHEN event.event_type = 'LEASED' AND event.occurred_at <= ? - ${OWNER_CAPTURE_LEASE_SECONDS}
            THEN 'RECEIVED'
          ELSE event.event_type
        END AS eventType,
        COUNT(*) AS count
      FROM market_research_capture_submissions submission
      JOIN market_research_capture_events event ON event.submission_id = submission.id
      WHERE submission.owner_member_id = ? AND ${latestPredicate}
      GROUP BY event.event_type
    `).bind(trustedAt, ownerMemberId).all<EventCountRow>(),
    db.prepare(`
      SELECT submission.id AS submissionId, submission.received_at AS receivedAt,
        event.event_type AS eventType, event.occurred_at AS eventOccurredAt,
        event.safe_code AS safeCode
      FROM market_research_capture_submissions submission
      JOIN market_research_capture_events event ON event.submission_id = submission.id
      WHERE submission.owner_member_id = ? AND ${latestPredicate}
      ORDER BY submission.received_at DESC, submission.id DESC
      LIMIT 12
    `).bind(ownerMemberId).all<LatestEventRow>(),
    db.prepare(`
      SELECT MIN(CASE
          WHEN event.event_type = 'RECEIVED'
            OR (event.event_type = 'LEASED' AND event.occurred_at <= ? - ${OWNER_CAPTURE_LEASE_SECONDS})
          THEN submission.received_at
          ELSE NULL
        END) AS oldestQueuedAt,
        MAX(event.occurred_at) AS lastActivityAt
      FROM market_research_capture_submissions submission
      JOIN market_research_capture_events event ON event.submission_id = submission.id
      WHERE submission.owner_member_id = ? AND ${latestPredicate}
    `).bind(trustedAt, ownerMemberId).first<QueueTimeRow>(),
  ]);
  const counts = { queued: 0, reading: 0, needsYou: 0, ready: 0, issue: 0 };
  for (const row of countsResult.results) {
    const value = Number(row.count ?? 0);
    const status = queueStatus(row.eventType, trustedAt, trustedAt);
    if (status === "QUEUED") counts.queued += value;
    else if (status === "READING") counts.reading += value;
    else if (status === "READY") counts.ready += value;
    else if (status === "NEEDS_YOU") counts.needsYou += value;
    else counts.issue += value;
  }
  const isoOrNull = (value: number | null | undefined) => {
    if (value === null || value === undefined) return null;
    const numeric = Number(value);
    return Number.isSafeInteger(numeric) && numeric >= 0
      ? new Date(numeric * 1000).toISOString()
      : null;
  };
  return {
    counts,
    snapshotAt: new Date(trustedAt * 1000).toISOString(),
    oldestQueuedAt: isoOrNull(timeResult?.oldestQueuedAt),
    lastActivityAt: isoOrNull(timeResult?.lastActivityAt),
    recent: recentResult.results.map((row) => ({
      submissionId: row.submissionId,
      receivedAt: new Date(Number(row.receivedAt) * 1000).toISOString(),
      status: queueStatus(row.eventType, Number(row.eventOccurredAt), trustedAt),
      safeCode: row.safeCode,
    })),
  };
}
