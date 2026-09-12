import {
  captureBridgeSha256Hex,
} from "./owner-research-capture-bridge-auth.ts";
import type { OwnerCaptureServerConfiguration } from "./owner-research-capture-config.ts";
import type { OwnerCaptureEvidenceStore } from "./owner-research-capture-evidence-store.ts";
import {
  OWNER_CAPTURE_ENVELOPE_SCHEMA,
  OWNER_CAPTURE_RECEIPT_SCHEMA,
  type OwnerCaptureCiphertextManifest,
} from "./owner-research-capture-contract.ts";
import { OwnerCaptureHttpError } from "./owner-research-capture-error.ts";
import {
  ownerCaptureHmacBase64Url,
  ownerCaptureQueueReceiptPayload,
  ownerCaptureStorageReceiptPayload,
} from "./owner-research-capture-store.ts";

const LEASE_SECONDS = 300;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

type CaptureHeadRow = {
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
  eventId: string;
  eventSequence: number;
  eventType: "RECEIVED" | "LEASED" | "DELIVERY_FAILED";
  eventOccurredAt: number;
  eventEngineKeyId: string | null;
};

export type OwnerCaptureBridgeLease = {
  schema: "ammosync-owner-capture-bridge-lease-v1";
  leaseEventId: string;
  leaseSequence: number;
  leasedAt: string;
  leaseExpiresAt: string;
  submission: {
    manifest: OwnerCaptureCiphertextManifest;
    ownerMemberId: string;
    receivedAt: string;
    storageBinding: "RESEARCH_EVIDENCE";
    storageObjectKey: string;
    storageEtag: string;
    storageReceiptSha256: string;
    queueReceiptSchema: typeof OWNER_CAPTURE_RECEIPT_SCHEMA;
    queueReceiptKeyId: string;
    queueReceiptHmac: string;
    downloadPath: string;
  };
};

export type OwnerCaptureAcknowledgement = {
  submissionId: string;
  leaseEventId: string;
  leaseSequence: number;
  outcome: "IMPORTED" | "NEEDS_OWNER_REVIEW" | "REJECTED" | "DELIVERY_FAILED";
  safeCode: string | null;
};

function manifest(row: CaptureHeadRow): OwnerCaptureCiphertextManifest {
  return {
    envelopeSchema: row.envelopeSchema,
    submissionId: row.id,
    clientRequestId: row.clientRequestId,
    encryptionKeyId: row.encryptionKeyId,
    wrappedKey: row.wrappedKey,
    iv: row.iv,
    ciphertextByteSize: Number(row.ciphertextByteSize),
    ciphertextSha256: row.ciphertextSha256,
  };
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return mismatch === 0;
}

async function verifyQueueReceipt(
  row: CaptureHeadRow,
  configuration: OwnerCaptureServerConfiguration,
): Promise<void> {
  const captureManifest = manifest(row);
  const expectedStorageReceipt = await captureBridgeSha256Hex(ownerCaptureStorageReceiptPayload({
    objectKey: row.storageObjectKey,
    etag: row.storageEtag,
    ciphertextSha256: row.ciphertextSha256,
    ciphertextByteSize: Number(row.ciphertextByteSize),
  }));
  const receiptSecret = configuration.bridgeReceiptHmacSecrets.get(row.queueReceiptKeyId);
  if (!receiptSecret) {
    throw new OwnerCaptureHttpError(503, "BRIDGE_QUEUE_RECEIPT_KEY_UNKNOWN", "The queued capture receipt key is unavailable.");
  }
  const expectedQueueHmac = await ownerCaptureHmacBase64Url(
    receiptSecret,
    ownerCaptureQueueReceiptPayload({
      queueReceiptKeyId: row.queueReceiptKeyId,
      manifest: captureManifest,
      ownerMemberId: row.ownerMemberId,
      objectKey: row.storageObjectKey,
      etag: row.storageEtag,
      storageReceiptSha256: expectedStorageReceipt,
      receivedAt: Number(row.receivedAt),
    }),
  );
  if (expectedStorageReceipt !== row.storageReceiptSha256
    || !constantTimeEqual(expectedQueueHmac, row.queueReceiptHmac)) {
    throw new OwnerCaptureHttpError(503, "BRIDGE_QUEUE_RECEIPT_INVALID", "The queued capture failed its immutable receipt check.");
  }
}

async function trustedNow(db: D1Database): Promise<number> {
  const row = await db.prepare("SELECT CAST(strftime('%s', 'now') AS INTEGER) AS trustedAt")
    .first<{ trustedAt: number }>();
  const value = Number(row?.trustedAt);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new OwnerCaptureHttpError(503, "BRIDGE_CLOCK_UNAVAILABLE", "The capture bridge trusted clock is unavailable.");
  }
  return value;
}

async function leaseCandidate(db: D1Database, at: number): Promise<CaptureHeadRow | null> {
  return await db.prepare(`
    SELECT submission.id,
      submission.client_request_id AS clientRequestId,
      submission.owner_member_id AS ownerMemberId,
      submission.envelope_schema AS envelopeSchema,
      submission.encryption_key_id AS encryptionKeyId,
      submission.wrapped_key AS wrappedKey,
      submission.iv,
      submission.ciphertext_byte_size AS ciphertextByteSize,
      submission.ciphertext_sha256 AS ciphertextSha256,
      submission.storage_object_key AS storageObjectKey,
      submission.storage_etag AS storageEtag,
      submission.storage_receipt_sha256 AS storageReceiptSha256,
      submission.queue_receipt_key_id AS queueReceiptKeyId,
      submission.queue_receipt_hmac AS queueReceiptHmac,
      submission.received_at AS receivedAt,
      event.id AS eventId,
      event.sequence AS eventSequence,
      event.event_type AS eventType,
      event.occurred_at AS eventOccurredAt,
      event.engine_key_id AS eventEngineKeyId
    FROM market_research_capture_submissions submission
    JOIN market_research_capture_events event ON event.submission_id = submission.id
    WHERE NOT EXISTS (
      SELECT 1 FROM market_research_capture_events later
      WHERE later.submission_id = event.submission_id AND later.sequence > event.sequence
    )
      AND (
        event.event_type IN ('RECEIVED', 'DELIVERY_FAILED')
        OR (event.event_type = 'LEASED' AND event.occurred_at <= ? - ${LEASE_SECONDS})
      )
    ORDER BY CASE event.event_type
        WHEN 'RECEIVED' THEN 0
        WHEN 'LEASED' THEN 1
        ELSE 2
      END,
      submission.received_at,
      submission.id
    LIMIT 1
  `).bind(at).first<CaptureHeadRow>();
}

function leaseEventEvidence(row: CaptureHeadRow, eventId: string, sequence: number, keyId: string, at: number): string {
  return JSON.stringify({
    schema: "ammosync-owner-capture-event-evidence-v1",
    eventId,
    submissionId: row.id,
    sequence,
    eventType: "LEASED",
    supersedesEventId: row.eventId,
    actorType: "ENGINE",
    engineKeyId: keyId,
    occurredAt: at,
  });
}

export async function leaseOwnerCapture(
  db: D1Database,
  configuration: OwnerCaptureServerConfiguration,
): Promise<OwnerCaptureBridgeLease | null> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const at = await trustedNow(db);
    const row = await leaseCandidate(db, at);
    if (!row) return null;
    await verifyQueueReceipt(row, configuration);
    const eventId = crypto.randomUUID();
    const sequence = Number(row.eventSequence) + 1;
    const evidenceSha256 = await captureBridgeSha256Hex(
      leaseEventEvidence(row, eventId, sequence, configuration.bridgeKeyId, at),
    );
    try {
      await db.prepare(`
        INSERT INTO market_research_capture_events (
          id, submission_id, sequence, event_type, supersedes_event_id,
          actor_type, actor_member_id, engine_key_id, safe_code,
          evidence_sha256, occurred_at, recorded_at
        ) VALUES (?, ?, ?, 'LEASED', ?, 'ENGINE', NULL, ?, NULL, ?, ?, ?)
      `).bind(
        eventId,
        row.id,
        sequence,
        row.eventId,
        configuration.bridgeKeyId,
        evidenceSha256,
        at,
        at,
      ).run();
    } catch {
      continue;
    }
    return {
      schema: "ammosync-owner-capture-bridge-lease-v1",
      leaseEventId: eventId,
      leaseSequence: sequence,
      leasedAt: new Date(at * 1000).toISOString(),
      leaseExpiresAt: new Date((at + LEASE_SECONDS) * 1000).toISOString(),
      submission: {
        manifest: manifest(row),
        ownerMemberId: row.ownerMemberId,
        receivedAt: new Date(Number(row.receivedAt) * 1000).toISOString(),
        storageBinding: "RESEARCH_EVIDENCE",
        storageObjectKey: row.storageObjectKey,
        storageEtag: row.storageEtag,
        storageReceiptSha256: row.storageReceiptSha256,
        queueReceiptSchema: OWNER_CAPTURE_RECEIPT_SCHEMA,
        queueReceiptKeyId: row.queueReceiptKeyId,
        queueReceiptHmac: row.queueReceiptHmac,
        downloadPath: `/api/operations/research-captures/bridge/submissions/${row.id}/ciphertext`,
      },
    };
  }
  throw new OwnerCaptureHttpError(409, "BRIDGE_LEASE_CONTENDED", "The next capture was leased concurrently; retry shortly.");
}

function acknowledgementEvidence(input: OwnerCaptureAcknowledgement, eventId: string, sequence: number, keyId: string, at: number): string {
  return JSON.stringify({
    schema: "ammosync-owner-capture-event-evidence-v1",
    eventId,
    submissionId: input.submissionId,
    sequence,
    eventType: input.outcome,
    supersedesEventId: input.leaseEventId,
    actorType: "ENGINE",
    engineKeyId: keyId,
    safeCode: input.safeCode,
    occurredAt: at,
  });
}

type StoredAcknowledgementRow = {
  eventId: string;
  eventSequence: number;
  outcome: OwnerCaptureAcknowledgement["outcome"];
  safeCode: string | null;
  acknowledgedAt: number;
};

async function readStoredAcknowledgement(
  db: D1Database,
  input: OwnerCaptureAcknowledgement,
  bridgeKeyId: string,
): Promise<StoredAcknowledgementRow | null> {
  return await db.prepare(`
    SELECT event.id AS eventId,
      event.sequence AS eventSequence,
      event.event_type AS outcome,
      event.safe_code AS safeCode,
      event.occurred_at AS acknowledgedAt
    FROM market_research_capture_events event
    WHERE event.submission_id = ?
      AND event.supersedes_event_id = ?
      AND event.sequence = ?
      AND event.actor_type = 'ENGINE'
      AND event.engine_key_id = ?
      AND event.event_type IN ('IMPORTED', 'NEEDS_OWNER_REVIEW', 'REJECTED', 'DELIVERY_FAILED')
    LIMIT 1
  `).bind(
    input.submissionId,
    input.leaseEventId,
    input.leaseSequence + 1,
    bridgeKeyId,
  ).first<StoredAcknowledgementRow>();
}

function acknowledgedResult(row: StoredAcknowledgementRow): {
  eventId: string;
  eventSequence: number;
  outcome: OwnerCaptureAcknowledgement["outcome"];
  acknowledgedAt: string;
} {
  return {
    eventId: row.eventId,
    eventSequence: Number(row.eventSequence),
    outcome: row.outcome,
    acknowledgedAt: new Date(Number(row.acknowledgedAt) * 1000).toISOString(),
  };
}

function matchesAcknowledgement(row: StoredAcknowledgementRow, input: OwnerCaptureAcknowledgement): boolean {
  return row.outcome === input.outcome && row.safeCode === input.safeCode;
}

export async function acknowledgeOwnerCapture(
  db: D1Database,
  input: OwnerCaptureAcknowledgement,
  configuration: OwnerCaptureServerConfiguration,
): Promise<{ eventId: string; eventSequence: number; outcome: OwnerCaptureAcknowledgement["outcome"]; acknowledgedAt: string }> {
  if (!UUID_V4.test(input.submissionId) || !UUID_V4.test(input.leaseEventId)
    || !Number.isSafeInteger(input.leaseSequence) || input.leaseSequence < 2) {
    throw new OwnerCaptureHttpError(400, "BRIDGE_ACK_INVALID", "The capture acknowledgement identity is invalid.");
  }
  const stored = await readStoredAcknowledgement(db, input, configuration.bridgeKeyId);
  if (stored) {
    if (matchesAcknowledgement(stored, input)) return acknowledgedResult(stored);
    throw new OwnerCaptureHttpError(409, "BRIDGE_ACK_STALE", "The capture acknowledgement conflicts with the recorded outcome.");
  }
  const at = await trustedNow(db);
  const lease = await db.prepare(`
    SELECT event.id, event.sequence, event.event_type AS eventType,
      event.engine_key_id AS engineKeyId, event.occurred_at AS occurredAt
    FROM market_research_capture_events event
    WHERE event.submission_id = ?
      AND event.id = ?
      AND event.sequence = ?
      AND event.event_type = 'LEASED'
      AND event.engine_key_id = ?
      AND NOT EXISTS (
        SELECT 1 FROM market_research_capture_events later
        WHERE later.submission_id = event.submission_id AND later.sequence > event.sequence
      )
    LIMIT 1
  `).bind(
    input.submissionId,
    input.leaseEventId,
    input.leaseSequence,
    configuration.bridgeKeyId,
  ).first<{ id: string; sequence: number; eventType: string; engineKeyId: string; occurredAt: number }>();
  if (!lease) {
    throw new OwnerCaptureHttpError(409, "BRIDGE_ACK_STALE", "The capture acknowledgement does not match the current active lease.");
  }
  const eventId = crypto.randomUUID();
  const eventSequence = Number(lease.sequence) + 1;
  const evidenceSha256 = await captureBridgeSha256Hex(
    acknowledgementEvidence(input, eventId, eventSequence, configuration.bridgeKeyId, at),
  );
  try {
    await db.prepare(`
      INSERT INTO market_research_capture_events (
        id, submission_id, sequence, event_type, supersedes_event_id,
        actor_type, actor_member_id, engine_key_id, safe_code,
        evidence_sha256, occurred_at, recorded_at
      ) VALUES (?, ?, ?, ?, ?, 'ENGINE', NULL, ?, ?, ?, ?, ?)
    `).bind(
      eventId,
      input.submissionId,
      eventSequence,
      input.outcome,
      input.leaseEventId,
      configuration.bridgeKeyId,
      input.safeCode,
      evidenceSha256,
      at,
      at,
    ).run();
  } catch {
    const replay = await readStoredAcknowledgement(db, input, configuration.bridgeKeyId);
    if (replay && matchesAcknowledgement(replay, input)) return acknowledgedResult(replay);
    throw new OwnerCaptureHttpError(409, "BRIDGE_ACK_STALE", "The capture acknowledgement lost its active lease.");
  }
  return { eventId, eventSequence, outcome: input.outcome, acknowledgedAt: new Date(at * 1000).toISOString() };
}

export async function readLeasedOwnerCaptureCiphertext(
  db: D1Database,
  evidenceStore: OwnerCaptureEvidenceStore,
  submissionId: string,
  configuration: OwnerCaptureServerConfiguration,
): Promise<Uint8Array> {
  if (!UUID_V4.test(submissionId)) {
    throw new OwnerCaptureHttpError(404, "BRIDGE_CAPTURE_NOT_FOUND", "The leased capture was not found.");
  }
  const at = await trustedNow(db);
  const row = await db.prepare(`
    SELECT submission.id,
      submission.client_request_id AS clientRequestId,
      submission.owner_member_id AS ownerMemberId,
      submission.envelope_schema AS envelopeSchema,
      submission.encryption_key_id AS encryptionKeyId,
      submission.wrapped_key AS wrappedKey,
      submission.iv,
      submission.ciphertext_byte_size AS ciphertextByteSize,
      submission.ciphertext_sha256 AS ciphertextSha256,
      submission.storage_object_key AS storageObjectKey,
      submission.storage_etag AS storageEtag,
      submission.storage_receipt_sha256 AS storageReceiptSha256,
      submission.queue_receipt_key_id AS queueReceiptKeyId,
      submission.queue_receipt_hmac AS queueReceiptHmac,
      submission.received_at AS receivedAt,
      event.id AS eventId,
      event.sequence AS eventSequence,
      event.event_type AS eventType,
      event.occurred_at AS eventOccurredAt,
      event.engine_key_id AS eventEngineKeyId
    FROM market_research_capture_submissions submission
    JOIN market_research_capture_events event ON event.submission_id = submission.id
    WHERE submission.id = ?
      AND event.event_type = 'LEASED'
      AND event.engine_key_id = ?
      AND event.occurred_at > ? - ${LEASE_SECONDS}
      AND NOT EXISTS (
        SELECT 1 FROM market_research_capture_events later
        WHERE later.submission_id = event.submission_id AND later.sequence > event.sequence
      )
    LIMIT 1
  `).bind(submissionId, configuration.bridgeKeyId, at).first<CaptureHeadRow>();
  if (!row) {
    throw new OwnerCaptureHttpError(409, "BRIDGE_LEASE_REQUIRED", "A current capture lease is required before download.");
  }
  await verifyQueueReceipt(row, configuration);
  const object = await evidenceStore.getBounded(row.storageObjectKey, {
    size: Number(row.ciphertextByteSize),
    etag: row.storageEtag,
  });
  if (!object) {
    throw new OwnerCaptureHttpError(503, "BRIDGE_CIPHERTEXT_UNAVAILABLE", "The leased ciphertext failed its durable storage check.");
  }
  const bytes = object.bytes;
  if (object.size !== Number(row.ciphertextByteSize) || object.etag !== row.storageEtag
    || object.customMetadata?.ciphertextSha256 !== row.ciphertextSha256
    || object.customMetadata?.envelopeSchema !== row.envelopeSchema
    || object.customMetadata?.encryptionKeyId !== row.encryptionKeyId
    || object.customMetadata?.evidenceClass !== "OWNER_RESEARCH_CAPTURE_CIPHERTEXT") {
    bytes.fill(0);
    throw new OwnerCaptureHttpError(503, "BRIDGE_CIPHERTEXT_UNAVAILABLE", "The leased ciphertext failed its durable storage check.");
  }
  if (bytes.byteLength !== Number(row.ciphertextByteSize)
    || await captureBridgeSha256Hex(bytes) !== row.ciphertextSha256) {
    bytes.fill(0);
    throw new OwnerCaptureHttpError(503, "BRIDGE_CIPHERTEXT_MISMATCH", "The leased ciphertext failed its content digest check.");
  }
  return bytes;
}
