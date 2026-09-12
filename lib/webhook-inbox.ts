import {
  canonicalJsonWithSha256,
  loadVerifiedWebhookFence,
  loadWorkflowCommandByProviderCorrelation,
  sha256Hex,
  type JsonObject,
  type WorkflowCommand,
  type WorkflowCommandStatus,
  type WorkflowOutcome,
} from "./workflow-commands.ts";
import { finalizeWorkflowTerminalOutcome } from "./workflow-domain-outcomes.ts";

export const WEBHOOK_PROVIDERS = [
  "IDENTITY",
  "PAYMENTS",
  "WAREHOUSE",
  "CARRIER",
  "NOTIFICATIONS",
  "PAYOUTS",
] as const;
export type WebhookProvider = typeof WEBHOOK_PROVIDERS[number];

export type VerifiedWebhookEvent = {
  externalEventId: string;
  eventType: string;
  correlationKey: string | null;
  commandId: string | null;
  deliverySequence: number | null;
  expectedCommandStatus: WorkflowCommandStatus | null;
  payload: JsonObject;
  outcome: WorkflowOutcome;
};

export type WebhookVerifier = (input: {
  providerKey: WebhookProvider;
  rawBody: Uint8Array;
  signatureHeader: string;
}) => Promise<{
  verified: boolean;
  verifierVersion: string;
  verificationEvidenceSha256: string;
}>;

export type WebhookEventExtractor = (input: {
  providerKey: WebhookProvider;
  parsedBody: JsonObject;
}) => VerifiedWebhookEvent;

export type PreparedWebhookReceipt = {
  inboxId: string;
  rawEvidenceId: string;
  deliveryId: string;
  providerKey: WebhookProvider;
  externalEventId: string;
  eventType: string;
  correlationKey: string | null;
  commandId: string | null;
  deliverySequence: number | null;
  expectedCommandStatus: WorkflowCommandStatus | null;
  payloadJson: string;
  payloadSha256: string;
  verificationEvidenceSha256: string;
  signatureVerifiedAt: number;
  rawBodySha256: string;
  rawBodyByteLength: number;
  signatureHeaderSha256: string;
  verifierVersion: string;
  verifiedEventSha256: string;
  outcomeKind: WorkflowOutcome["kind"];
  outcomeResultJson: string;
  outcomeResultSha256: string;
  outcomeProviderReference: string | null;
  outcomeErrorCode: string | null;
  outcomeReasonCode: string | null;
  outcomeEvidenceSha256: string;
  receivedAt: number;
};

export type ExistingWebhookEvidence = {
  payloadSha256: string;
  latestDeliverySequence: number | null;
  applied: boolean;
  predecessorSatisfied: boolean;
};

export type WebhookResolution =
  | "READY"
  | "WAITING_PREDECESSOR"
  | "DUPLICATE"
  | "CONFLICT"
  | "RECONCILIATION_REQUIRED";

export class WebhookInboxError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "WebhookInboxError";
    this.code = code;
  }
}

function bytesFromBody(body: ArrayBuffer | Uint8Array | string): Uint8Array {
  if (typeof body === "string") return new TextEncoder().encode(body);
  return body instanceof Uint8Array ? body : new Uint8Array(body);
}

async function sha256BytesHex(bytes: Uint8Array): Promise<string> {
  const stableBytes = new Uint8Array(bytes.byteLength);
  stableBytes.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", stableBytes.buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function assertCanonicalIdentity(value: string, label: string, minimum: number, maximum: number): string {
  const normalized = value.trim();
  if (normalized.length < minimum || normalized.length > maximum) {
    throw new WebhookInboxError("MALFORMED_WEBHOOK_EVENT", `${label} has an invalid length.`);
  }
  return normalized;
}

function parseObject(rawBody: Uint8Array): JsonObject {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(rawBody));
  } catch {
    throw new WebhookInboxError("MALFORMED_WEBHOOK_BODY", "The verified webhook body is not valid UTF-8 JSON.");
  }
  if (value === null || Array.isArray(value) || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new WebhookInboxError("MALFORMED_WEBHOOK_BODY", "The verified webhook body must be a JSON object.");
  }
  return value as JsonObject;
}

type VerifiedRawWebhookEnvelope = {
  rawBody: Uint8Array;
  rawBodySha256: string;
  rawBodyByteLength: number;
  signatureHeaderSha256: string;
  verifierVersion: string;
  verificationEvidenceSha256: string;
  receivedAt: number;
};

async function verifyRawWebhookEnvelope(input: {
  providerKey: WebhookProvider;
  body: ArrayBuffer | Uint8Array | string;
  signatureHeader: string;
  verify: WebhookVerifier;
  now?: number;
}): Promise<VerifiedRawWebhookEnvelope> {
  if (!WEBHOOK_PROVIDERS.includes(input.providerKey)) {
    throw new WebhookInboxError("UNKNOWN_WEBHOOK_PROVIDER", "Webhook provider is not registered.");
  }
  const rawBody = bytesFromBody(input.body);
  if (rawBody.byteLength < 2 || rawBody.byteLength > 2 * 1024 * 1024) {
    throw new WebhookInboxError("WEBHOOK_BODY_SIZE_INVALID", "Webhook raw body must be 2 bytes–2 MiB.");
  }
  if (typeof input.signatureHeader !== "string" || input.signatureHeader.length < 8 || input.signatureHeader.length > 8_192) {
    throw new WebhookInboxError("WEBHOOK_SIGNATURE_REQUIRED", "A bounded provider signature header is required.");
  }

  // Verification deliberately precedes UTF-8 decoding and JSON parsing.
  const verification = await input.verify({
    providerKey: input.providerKey,
    rawBody,
    signatureHeader: input.signatureHeader,
  });
  if (!verification.verified) {
    throw new WebhookInboxError("WEBHOOK_SIGNATURE_INVALID", "Webhook signature verification failed.");
  }
  if (!/^[a-f0-9]{64}$/.test(verification.verificationEvidenceSha256)) {
    throw new WebhookInboxError("INVALID_VERIFICATION_EVIDENCE", "Webhook verifier evidence is malformed.");
  }
  const verifierVersion = assertCanonicalIdentity(verification.verifierVersion, "verifier version", 1, 120);
  const receivedAt = input.now ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(receivedAt) || receivedAt < 0) {
    throw new WebhookInboxError("INVALID_WEBHOOK_TIME", "Webhook receipt time is invalid.");
  }
  return {
    rawBody,
    rawBodySha256: await sha256BytesHex(rawBody),
    rawBodyByteLength: rawBody.byteLength,
    signatureHeaderSha256: await sha256Hex(input.signatureHeader),
    verifierVersion,
    verificationEvidenceSha256: verification.verificationEvidenceSha256,
    receivedAt,
  };
}

async function prepareVerifiedWebhookReceiptFromEnvelope(input: {
  providerKey: WebhookProvider;
  envelope: VerifiedRawWebhookEnvelope;
  extract: WebhookEventExtractor;
}): Promise<PreparedWebhookReceipt> {
  const parsedBody = parseObject(input.envelope.rawBody);
  const event = input.extract({ providerKey: input.providerKey, parsedBody });
  const externalEventId = assertCanonicalIdentity(event.externalEventId, "external event ID", 1, 255);
  const eventType = assertCanonicalIdentity(event.eventType, "event type", 1, 120);
  if (event.correlationKey !== null) assertCanonicalIdentity(event.correlationKey, "correlation key", 3, 180);
  if (event.deliverySequence !== null && (!Number.isSafeInteger(event.deliverySequence) || event.deliverySequence < 1)) {
    throw new WebhookInboxError("INVALID_WEBHOOK_SEQUENCE", "Webhook delivery sequence must be a positive integer.");
  }
  const payload = await canonicalJsonWithSha256(event.payload);
  if (payload.json.length > 32_768) {
    throw new WebhookInboxError("WEBHOOK_PAYLOAD_TOO_LARGE", "Sanitized webhook evidence exceeds 32 KiB.");
  }
  const outcomeResult = await canonicalJsonWithSha256(event.outcome.result);
  const outcomeProviderReference = "providerReference" in event.outcome
    ? event.outcome.providerReference ?? null
    : null;
  const outcomeErrorCode = "errorCode" in event.outcome ? event.outcome.errorCode : null;
  const outcomeReasonCode = "reasonCode" in event.outcome ? event.outcome.reasonCode ?? null : null;
  if (["SUCCEEDED", "REJECTED", "PENDING"].includes(event.outcome.kind) && !outcomeProviderReference) {
    throw new WebhookInboxError("PROVIDER_REFERENCE_REQUIRED", "Signed terminal and pending webhook outcomes require a provider reference.");
  }
  if (event.outcome.kind === "REJECTED" && (!outcomeErrorCode || !outcomeReasonCode)) {
    throw new WebhookInboxError("MALFORMED_WEBHOOK_OUTCOME", "A rejected webhook outcome requires error and reason codes.");
  }
  if (event.outcome.kind === "SUCCEEDED" && !outcomeReasonCode) {
    throw new WebhookInboxError("MALFORMED_WEBHOOK_OUTCOME", "A successful webhook outcome requires a reason code.");
  }
  if (["UNKNOWN", "RETRYABLE_FAILURE"].includes(event.outcome.kind) && !outcomeErrorCode) {
    throw new WebhookInboxError("MALFORMED_WEBHOOK_OUTCOME", "An uncertain webhook outcome requires an error code.");
  }
  const outcomeEvidence = await canonicalJsonWithSha256({
    errorCode: outcomeErrorCode,
    outcomeKind: event.outcome.kind,
    providerKey: input.providerKey,
    providerReference: outcomeProviderReference,
    reasonCode: outcomeReasonCode,
    resultSha256: outcomeResult.sha256,
  });
  const verifiedEventSha256 = await sha256Hex(JSON.stringify({
    eventType,
    externalEventId,
    payloadSha256: payload.sha256,
    providerKey: input.providerKey,
    rawBodySha256: input.envelope.rawBodySha256,
    outcomeEvidenceSha256: outcomeEvidence.sha256,
    verificationEvidenceSha256: input.envelope.verificationEvidenceSha256,
  }));
  return {
    inboxId: crypto.randomUUID(),
    rawEvidenceId: crypto.randomUUID(),
    deliveryId: crypto.randomUUID(),
    providerKey: input.providerKey,
    externalEventId,
    eventType,
    correlationKey: event.correlationKey,
    commandId: event.commandId,
    deliverySequence: event.deliverySequence,
    expectedCommandStatus: event.expectedCommandStatus,
    payloadJson: payload.json,
    payloadSha256: payload.sha256,
    verificationEvidenceSha256: input.envelope.verificationEvidenceSha256,
    signatureVerifiedAt: input.envelope.receivedAt,
    rawBodySha256: input.envelope.rawBodySha256,
    rawBodyByteLength: input.envelope.rawBodyByteLength,
    signatureHeaderSha256: input.envelope.signatureHeaderSha256,
    verifierVersion: input.envelope.verifierVersion,
    verifiedEventSha256,
    outcomeKind: event.outcome.kind,
    outcomeResultJson: outcomeResult.json,
    outcomeResultSha256: outcomeResult.sha256,
    outcomeProviderReference,
    outcomeErrorCode,
    outcomeReasonCode,
    outcomeEvidenceSha256: outcomeEvidence.sha256,
    receivedAt: input.envelope.receivedAt,
  };
}

export async function prepareVerifiedWebhookReceipt(input: {
  providerKey: WebhookProvider;
  body: ArrayBuffer | Uint8Array | string;
  signatureHeader: string;
  verify: WebhookVerifier;
  extract: WebhookEventExtractor;
  now?: number;
}): Promise<PreparedWebhookReceipt> {
  const envelope = await verifyRawWebhookEnvelope(input);
  return await prepareVerifiedWebhookReceiptFromEnvelope({
    providerKey: input.providerKey,
    envelope,
    extract: input.extract,
  });
}

async function persistVerifiedWebhookRejection(input: {
  db: D1Database;
  providerKey: WebhookProvider;
  envelope: VerifiedRawWebhookEnvelope;
  errorCode: string;
}): Promise<void> {
  const evidence = await canonicalJsonWithSha256({
    errorCode: input.errorCode,
    providerKey: input.providerKey,
    rawBodySha256: input.envelope.rawBodySha256,
    receivedAt: input.envelope.receivedAt,
    signatureHeaderSha256: input.envelope.signatureHeaderSha256,
    verificationEvidenceSha256: input.envelope.verificationEvidenceSha256,
    verifierVersion: input.envelope.verifierVersion,
  });
  await input.db.prepare(`
    INSERT INTO provider_webhook_rejections (
      id, provider_key, raw_body_sha256, raw_body_byte_length,
      signature_header_sha256, verifier_version, verification_evidence_sha256,
      error_code, evidence_sha256, received_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID(),
    input.providerKey,
    input.envelope.rawBodySha256,
    input.envelope.rawBodyByteLength,
    input.envelope.signatureHeaderSha256,
    input.envelope.verifierVersion,
    input.envelope.verificationEvidenceSha256,
    input.errorCode,
    evidence.sha256,
    input.envelope.receivedAt,
  ).run();
}

export function classifyWebhookDelivery(
  receipt: PreparedWebhookReceipt,
  existing: ExistingWebhookEvidence | null,
): WebhookResolution {
  if (existing && existing.payloadSha256 !== receipt.payloadSha256) return "CONFLICT";
  if (existing?.applied) return "DUPLICATE";
  if (!existing) return receipt.deliverySequence !== null && receipt.deliverySequence > 1
    ? "WAITING_PREDECESSOR"
    : "READY";
  if (receipt.deliverySequence !== null && existing.latestDeliverySequence !== null) {
    if (receipt.deliverySequence <= existing.latestDeliverySequence) return "DUPLICATE";
    if (receipt.deliverySequence > existing.latestDeliverySequence + 1) return "WAITING_PREDECESSOR";
  }
  if (!existing.predecessorSatisfied) return "WAITING_PREDECESSOR";
  return "READY";
}

async function webhookDeliveryEvidenceSha256(
  receipt: PreparedWebhookReceipt,
  resolution: WebhookResolution,
): Promise<string> {
  return await sha256Hex(JSON.stringify({
    outcomeEvidenceSha256: receipt.outcomeEvidenceSha256,
    payloadSha256: receipt.payloadSha256,
    rawBodySha256: receipt.rawBodySha256,
    resolution,
    verifiedEventSha256: receipt.verifiedEventSha256,
  }));
}

export async function webhookReceiptStatements(input: {
  db: D1Database;
  receipt: PreparedWebhookReceipt;
  resolution: WebhookResolution;
}): Promise<D1PreparedStatement[]> {
  const evidenceSha256 = await webhookDeliveryEvidenceSha256(input.receipt, input.resolution);
  const receivedAtIso = new Date(input.receipt.receivedAt * 1000).toISOString();
  return [
    input.db.prepare(`
      INSERT INTO integration_webhook_inbox (
        id, provider_key, external_event_id, event_type, correlation_key,
        payload_json, payload_sha256, verification_evidence_sha256,
        signature_verified_at, status, received_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'RECEIVED', ?)
      ON CONFLICT(provider_key, external_event_id) DO NOTHING
    `).bind(
      input.receipt.inboxId,
      input.receipt.providerKey,
      input.receipt.externalEventId,
      input.receipt.eventType,
      input.receipt.correlationKey,
      input.receipt.payloadJson,
      input.receipt.payloadSha256,
      input.receipt.verificationEvidenceSha256,
      input.receipt.signatureVerifiedAt,
      receivedAtIso,
    ),
    input.db.prepare(`
      INSERT INTO provider_webhook_raw_evidence (
        id, inbox_id, provider_key, external_event_id, raw_body_sha256,
        raw_body_byte_length, signature_header_sha256, verifier_version,
        verified_event_sha256, received_at
      )
      SELECT ?, inbox.id, ?, ?, ?, ?, ?, ?, ?, ?
      FROM integration_webhook_inbox inbox
      WHERE inbox.provider_key = ? AND inbox.external_event_id = ?
    `).bind(
      input.receipt.rawEvidenceId,
      input.receipt.providerKey,
      input.receipt.externalEventId,
      input.receipt.rawBodySha256,
      input.receipt.rawBodyByteLength,
      input.receipt.signatureHeaderSha256,
      input.receipt.verifierVersion,
      input.receipt.verifiedEventSha256,
      input.receipt.receivedAt,
      input.receipt.providerKey,
      input.receipt.externalEventId,
    ),
    input.db.prepare(`
      INSERT INTO workflow_webhook_deliveries (
        id, inbox_id, raw_evidence_id, command_id, delivery_sequence,
        expected_command_status, incoming_event_type, incoming_correlation_key,
        incoming_payload_sha256, outcome_evidence_sha256,
        resolution, evidence_sha256, created_at
      )
      SELECT ?, inbox.id, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      FROM integration_webhook_inbox inbox
      WHERE inbox.provider_key = ? AND inbox.external_event_id = ?
    `).bind(
      input.receipt.deliveryId,
      input.receipt.rawEvidenceId,
      input.receipt.commandId,
      input.receipt.deliverySequence,
      input.receipt.expectedCommandStatus,
      input.receipt.eventType,
      input.receipt.correlationKey,
      input.receipt.payloadSha256,
      input.receipt.outcomeEvidenceSha256,
      input.resolution,
      evidenceSha256,
      input.receipt.receivedAt,
      input.receipt.providerKey,
      input.receipt.externalEventId,
    ),
  ];
}

type WebhookDispatchLineage = {
  claimCount: number;
  attemptCount: number;
  leaseTokenSha256: string;
  dispatchStartedAt: number;
};

export type ReceivedVerifiedWebhook = {
  receipt: PreparedWebhookReceipt;
  canonicalInboxId: string;
  command: WorkflowCommand | null;
  providerOutcomeId: string | null;
  resolution: WebhookResolution;
};

async function loadWebhookDispatchLineage(
  db: D1Database,
  commandId: string,
  receivedAt: number,
): Promise<WebhookDispatchLineage | null> {
  return await db.prepare(`
    SELECT claim_count AS claimCount, attempt_count AS attemptCount,
      lease_token_sha256 AS leaseTokenSha256,
      occurred_at AS dispatchStartedAt
    FROM workflow_command_attempt_events
    WHERE command_id = ? AND event_type = 'DISPATCH_STARTED'
      AND occurred_at <= ?
    ORDER BY attempt_count DESC, claim_count DESC, occurred_at DESC
    LIMIT 1
  `).bind(commandId, receivedAt).first<WebhookDispatchLineage>();
}

async function classifyDurableWebhook(input: {
  db: D1Database;
  receipt: PreparedWebhookReceipt;
  command: WorkflowCommand | null;
  lineage: WebhookDispatchLineage | null;
}): Promise<WebhookResolution> {
  const canonical = await input.db.prepare(`
    SELECT id, event_type AS eventType, correlation_key AS correlationKey,
      payload_sha256 AS payloadSha256
    FROM integration_webhook_inbox
    WHERE provider_key = ? AND external_event_id = ?
    LIMIT 1
  `).bind(input.receipt.providerKey, input.receipt.externalEventId).first<{
    id: string;
    eventType: string;
    correlationKey: string | null;
    payloadSha256: string;
  }>();
  if (canonical && (
    canonical.eventType !== input.receipt.eventType
    || canonical.correlationKey !== input.receipt.correlationKey
    || canonical.payloadSha256 !== input.receipt.payloadSha256
  )) return "CONFLICT";

  const priorInbox = canonical ? await input.db.prepare(`
    SELECT outcome_evidence_sha256 AS outcomeEvidenceSha256
    FROM workflow_webhook_deliveries
    WHERE inbox_id = ? ORDER BY created_at, id LIMIT 1
  `).bind(canonical.id).first<{ outcomeEvidenceSha256: string }>() : null;
  if (priorInbox?.outcomeEvidenceSha256 === input.receipt.outcomeEvidenceSha256) return "DUPLICATE";
  if (priorInbox) return "CONFLICT";
  if (!input.command || !input.lineage) return "RECONCILIATION_REQUIRED";
  if (input.receipt.outcomeKind === "UNKNOWN" || input.receipt.outcomeKind === "RETRYABLE_FAILURE") {
    return "RECONCILIATION_REQUIRED";
  }

  if (input.receipt.deliverySequence !== null) {
    const sameSequence = await input.db.prepare(`
      SELECT outcome_evidence_sha256 AS outcomeEvidenceSha256
      FROM workflow_webhook_deliveries
      WHERE command_id = ? AND delivery_sequence = ?
      ORDER BY created_at, id LIMIT 1
    `).bind(input.command.id, input.receipt.deliverySequence)
      .first<{ outcomeEvidenceSha256: string }>();
    if (sameSequence) {
      return sameSequence.outcomeEvidenceSha256 === input.receipt.outcomeEvidenceSha256
        ? "DUPLICATE"
        : "CONFLICT";
    }
    if (input.receipt.deliverySequence > 1) {
      const predecessor = await input.db.prepare(`
        SELECT id FROM workflow_webhook_resolution_events
        WHERE command_id = ? AND delivery_sequence = ?
          AND resolution IN ('OBSERVED', 'APPLIED')
        LIMIT 1
      `).bind(input.command.id, input.receipt.deliverySequence - 1).first<{ id: string }>();
      if (!predecessor) return "WAITING_PREDECESSOR";
    }
  }
  if (input.command.status === "IN_FLIGHT") return "WAITING_PREDECESSOR";
  if (input.command.status === "WAITING_PROVIDER" || input.command.status === "RECONCILIATION_REQUIRED") {
    if (input.command.providerReference
      && input.command.providerReference !== input.receipt.outcomeProviderReference) {
      return "RECONCILIATION_REQUIRED";
    }
    return "READY";
  }
  if (input.command.status === "SUCCEEDED" || input.command.status === "REJECTED") {
    return input.command.status === input.receipt.outcomeKind
      && input.command.resultSha256 === input.receipt.outcomeResultSha256
      && input.command.providerReference === input.receipt.outcomeProviderReference
      ? "READY"
      : "RECONCILIATION_REQUIRED";
  }
  return "RECONCILIATION_REQUIRED";
}

function webhookProviderOutcomeStatement(input: {
  db: D1Database;
  receipt: PreparedWebhookReceipt;
  command: WorkflowCommand;
  lineage: WebhookDispatchLineage;
  providerOutcomeId: string;
}): D1PreparedStatement {
  return input.db.prepare(`
    INSERT INTO workflow_provider_outcomes (
      id, command_id, source_type, webhook_delivery_id,
      claim_count, attempt_count, provider_key, provider_reference,
      outcome_kind, result_json, result_sha256, error_code, reason_code,
      lease_token_sha256, outcome_evidence_sha256, received_at
    ) VALUES (?, ?, 'WEBHOOK', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(webhook_delivery_id) WHERE source_type = 'WEBHOOK' DO NOTHING
  `).bind(
    input.providerOutcomeId,
    input.command.id,
    input.receipt.deliveryId,
    input.lineage.claimCount,
    input.lineage.attemptCount,
    input.command.providerKey,
    input.receipt.outcomeProviderReference,
    input.receipt.outcomeKind,
    input.receipt.outcomeResultJson,
    input.receipt.outcomeResultSha256,
    input.receipt.outcomeErrorCode,
    input.receipt.outcomeReasonCode,
    input.lineage.leaseTokenSha256,
    input.receipt.outcomeEvidenceSha256,
    input.receipt.receivedAt,
  );
}

export async function receiveVerifiedWebhook(input: {
  db: D1Database;
  providerKey: WebhookProvider;
  body: ArrayBuffer | Uint8Array | string;
  signatureHeader: string;
  verify: WebhookVerifier;
  extract: WebhookEventExtractor;
  now?: number;
}): Promise<ReceivedVerifiedWebhook> {
  const envelope = await verifyRawWebhookEnvelope(input);
  let prepared: PreparedWebhookReceipt;
  try {
    prepared = await prepareVerifiedWebhookReceiptFromEnvelope({
      providerKey: input.providerKey,
      envelope,
      extract: input.extract,
    });
  } catch (error) {
    const normalized = error instanceof WebhookInboxError
      ? error
      : new WebhookInboxError("WEBHOOK_EXTRACTOR_FAILED", "The verified webhook could not be normalized safely.");
    await persistVerifiedWebhookRejection({
      db: input.db,
      providerKey: input.providerKey,
      envelope,
      errorCode: normalized.code,
    });
    throw normalized;
  }
  const command = prepared.correlationKey
    ? await loadWorkflowCommandByProviderCorrelation(input.db, prepared.providerKey, prepared.correlationKey)
    : null;
  const receipt: PreparedWebhookReceipt = { ...prepared, commandId: command?.id ?? null };
  const lineage = command
    ? await loadWebhookDispatchLineage(input.db, command.id, receipt.receivedAt)
    : null;

  for (let pass = 0; pass < 2; pass += 1) {
    const resolution = await classifyDurableWebhook({ db: input.db, receipt, command, lineage });
    const providerOutcomeId = command && lineage
      && resolution !== "DUPLICATE" && resolution !== "CONFLICT"
      ? `webhook-outcome:${receipt.deliveryId}`
      : null;
    const statements = await webhookReceiptStatements({ db: input.db, receipt, resolution });
    if (providerOutcomeId && command && lineage) {
      statements.push(webhookProviderOutcomeStatement({
        db: input.db,
        receipt,
        command,
        lineage,
        providerOutcomeId,
      }));
    }
    if (["DUPLICATE", "CONFLICT", "RECONCILIATION_REQUIRED"].includes(resolution)) {
      const deliveryEvidenceSha256 = await webhookDeliveryEvidenceSha256(receipt, resolution);
      statements.push(input.db.prepare(`
        INSERT INTO workflow_webhook_resolution_events (
          id, delivery_id, inbox_id, command_id, provider_outcome_id,
          resolution, delivery_sequence, outcome_evidence_sha256,
          projection_token, evidence_sha256, detail_json, occurred_at
        )
        SELECT ?, delivery.id, delivery.inbox_id, delivery.command_id, ?,
          ?, delivery.delivery_sequence, delivery.outcome_evidence_sha256,
          NULL, ?, '{}', ?
        FROM workflow_webhook_deliveries delivery WHERE delivery.id = ?
      `).bind(
        crypto.randomUUID(),
        providerOutcomeId,
        resolution,
        deliveryEvidenceSha256,
        receipt.receivedAt,
        receipt.deliveryId,
      ));
    }
    try {
      await input.db.batch(statements);
      const stored = await input.db.prepare(`
        SELECT delivery.inbox_id AS inboxId
        FROM workflow_webhook_deliveries delivery WHERE delivery.id = ?
      `).bind(receipt.deliveryId).first<{ inboxId: string }>();
      if (!stored) throw new WebhookInboxError("WEBHOOK_RECEIPT_NOT_PERSISTED", "Verified webhook evidence was not persisted.");
      return {
        receipt,
        canonicalInboxId: stored.inboxId,
        command,
        providerOutcomeId,
        resolution,
      };
    } catch (error) {
      if (pass === 1) throw error;
      // A concurrent first receipt can win the primary-delivery unique fence.
      // Reclassify once against its now-committed evidence.
    }
  }
  throw new WebhookInboxError("WEBHOOK_RECEIPT_NOT_PERSISTED", "Verified webhook evidence was not persisted.");
}

type DrainableWebhookDelivery = {
  deliveryId: string;
  inboxId: string;
  commandId: string;
  providerOutcomeId: string;
  deliveryResolution: "READY" | "WAITING_PREDECESSOR";
  deliverySequence: number | null;
  outcomeEvidenceSha256: string;
  outcomeKind: WorkflowOutcome["kind"];
  resultJson: string;
  resultSha256: string;
  providerReference: string | null;
  errorCode: string | null;
  reasonCode: string | null;
  commandStatus: WorkflowCommandStatus;
  commandResultSha256: string | null;
  commandProviderReference: string | null;
  existingProjectionToken: string | null;
  webhookStateEventExists: number;
};

function terminalOutcomeFromDelivery(
  delivery: DrainableWebhookDelivery,
): Extract<WorkflowOutcome, { kind: "SUCCEEDED" | "REJECTED" }> {
  const result = JSON.parse(delivery.resultJson) as JsonObject;
  if (delivery.outcomeKind === "SUCCEEDED") {
    return {
      kind: "SUCCEEDED",
      providerReference: delivery.providerReference,
      result,
      reasonCode: delivery.reasonCode ?? "WEBHOOK_PROVIDER_SUCCEEDED",
    };
  }
  if (delivery.outcomeKind === "REJECTED") {
    return {
      kind: "REJECTED",
      providerReference: delivery.providerReference,
      result,
      errorCode: delivery.errorCode ?? "WEBHOOK_PROVIDER_REJECTED",
      reasonCode: delivery.reasonCode ?? "WEBHOOK_PROVIDER_REJECTED",
    };
  }
  throw new WebhookInboxError("WEBHOOK_TERMINAL_OUTCOME_REQUIRED", "The webhook delivery is not terminal.");
}

function inboxProcessingStatements(
  db: D1Database,
  inboxId: string,
  now: number,
  terminalStatus: "PROCESSED" | "FAILED",
  errorCode: string | null = null,
): D1PreparedStatement[] {
  return [
    db.prepare(`
      UPDATE integration_webhook_inbox
      SET status = 'PROCESSING', attempt_count = attempt_count + 1,
        last_error_code = NULL
      WHERE id = ? AND status IN ('RECEIVED', 'FAILED') AND attempt_count < 100
    `).bind(inboxId),
    db.prepare(`
      UPDATE integration_webhook_inbox
      SET status = ?, last_error_code = ?,
        processed_at = CASE WHEN ? = 'PROCESSED' THEN datetime(?, 'unixepoch') ELSE processed_at END
      WHERE id = ? AND status = 'PROCESSING'
    `).bind(terminalStatus, errorCode, terminalStatus, now, inboxId),
  ];
}

export async function drainVerifiedWebhookDeliveries(input: {
  db: D1Database;
  batchSize?: number;
  now?: number;
}): Promise<{ observed: number; applied: number; duplicates: number; failed: number }> {
  const batchSize = input.batchSize ?? 25;
  const now = input.now ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new WebhookInboxError("INVALID_WEBHOOK_BATCH", "Webhook batch size must be 1–100.");
  }
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new WebhookInboxError("INVALID_WEBHOOK_TIME", "Webhook drain time is invalid.");
  }
  let observed = 0;
  let applied = 0;
  let duplicates = 0;
  let failed = 0;

  for (let index = 0; index < batchSize; index += 1) {
    const delivery = await input.db.prepare(`
      SELECT delivery.id AS deliveryId, delivery.inbox_id AS inboxId,
        delivery.command_id AS commandId, outcome.id AS providerOutcomeId,
        delivery.resolution AS deliveryResolution,
        delivery.delivery_sequence AS deliverySequence,
        delivery.outcome_evidence_sha256 AS outcomeEvidenceSha256,
        outcome.outcome_kind AS outcomeKind, outcome.result_json AS resultJson,
        outcome.result_sha256 AS resultSha256,
        outcome.provider_reference AS providerReference,
        outcome.error_code AS errorCode, outcome.reason_code AS reasonCode,
        command.status AS commandStatus,
        command.result_sha256 AS commandResultSha256,
        command.provider_reference AS commandProviderReference,
        projection.projection_token AS existingProjectionToken,
        CASE WHEN EXISTS (
          SELECT 1 FROM workflow_state_events state_event
          WHERE state_event.command_id = command.id
            AND state_event.webhook_inbox_id = delivery.inbox_id
            AND state_event.source_type = 'WEBHOOK'
            AND state_event.evidence_sha256 = outcome.result_sha256
        ) THEN 1 ELSE 0 END AS webhookStateEventExists
      FROM workflow_webhook_deliveries delivery
      JOIN workflow_provider_outcomes outcome
        ON outcome.webhook_delivery_id = delivery.id AND outcome.source_type = 'WEBHOOK'
      JOIN workflow_commands command ON command.id = delivery.command_id
      LEFT JOIN workflow_domain_projections projection
        ON projection.command_id = command.id
        AND projection.command_status = command.status
        AND projection.evidence_sha256 = outcome.result_sha256
      WHERE delivery.resolution IN ('READY', 'WAITING_PREDECESSOR')
        AND (
          command.status IN ('WAITING_PROVIDER', 'RECONCILIATION_REQUIRED')
          OR (command.status = outcome.outcome_kind
            AND command.status IN ('SUCCEEDED', 'REJECTED')
            AND command.result_sha256 = outcome.result_sha256
            AND command.provider_reference IS outcome.provider_reference)
          OR (delivery.resolution = 'WAITING_PREDECESSOR'
            AND command.status IN ('SUCCEEDED', 'REJECTED'))
        )
        AND NOT EXISTS (
          SELECT 1 FROM workflow_webhook_resolution_events handled
          WHERE handled.delivery_id = delivery.id
            AND handled.resolution IN ('OBSERVED', 'APPLIED', 'DUPLICATE', 'CONFLICT', 'RECONCILIATION_REQUIRED')
        )
        AND (
          (delivery.resolution = 'WAITING_PREDECESSOR'
            AND command.status IN ('SUCCEEDED', 'REJECTED'))
          OR delivery.delivery_sequence IS NULL
          OR delivery.delivery_sequence = 1
          OR EXISTS (
            SELECT 1 FROM workflow_webhook_resolution_events predecessor
            WHERE predecessor.command_id = delivery.command_id
              AND predecessor.delivery_sequence = delivery.delivery_sequence - 1
              AND predecessor.resolution IN ('OBSERVED', 'APPLIED')
          )
        )
      ORDER BY delivery.created_at, delivery.id
      LIMIT 1
    `).first<DrainableWebhookDelivery>();
    if (!delivery) break;

    if (delivery.outcomeKind === "PENDING") {
      const evidence = await canonicalJsonWithSha256({
        deliveryId: delivery.deliveryId,
        outcomeEvidenceSha256: delivery.outcomeEvidenceSha256,
        resolution: "OBSERVED",
      });
      try {
        await input.db.batch([
          input.db.prepare(`
            INSERT INTO workflow_webhook_resolution_events (
              id, delivery_id, inbox_id, command_id, provider_outcome_id,
              resolution, delivery_sequence, outcome_evidence_sha256,
              projection_token, evidence_sha256, detail_json, occurred_at
            ) VALUES (?, ?, ?, ?, ?, 'OBSERVED', ?, ?, NULL, ?, '{}', ?)
          `).bind(
            crypto.randomUUID(),
            delivery.deliveryId,
            delivery.inboxId,
            delivery.commandId,
            delivery.providerOutcomeId,
            delivery.deliverySequence,
            delivery.outcomeEvidenceSha256,
            evidence.sha256,
            now,
          ),
          ...inboxProcessingStatements(input.db, delivery.inboxId, now, "PROCESSED"),
        ]);
        observed += 1;
      } catch {
        const alreadyObserved = await input.db.prepare(`
          SELECT id FROM workflow_webhook_resolution_events
          WHERE delivery_id = ? AND resolution = 'OBSERVED' LIMIT 1
        `).bind(delivery.deliveryId).first<{ id: string }>();
        if (!alreadyObserved) {
          failed += 1;
          break;
        }
      }
      continue;
    }

    if (
      delivery.deliveryResolution === "WAITING_PREDECESSOR"
      && (delivery.commandStatus === "SUCCEEDED" || delivery.commandStatus === "REJECTED")
      && (
        delivery.commandStatus !== delivery.outcomeKind
        || delivery.commandResultSha256 !== delivery.resultSha256
        || delivery.commandProviderReference !== delivery.providerReference
      )
    ) {
      const conflictDetail = {
        commandProviderReference: delivery.commandProviderReference,
        commandResultSha256: delivery.commandResultSha256,
        commandStatus: delivery.commandStatus,
        outcomeKind: delivery.outcomeKind,
        providerReference: delivery.providerReference,
        resultSha256: delivery.resultSha256,
        terminalRaceRecovered: true,
      } as const;
      const conflictEvidence = await canonicalJsonWithSha256({
        deliveryId: delivery.deliveryId,
        outcomeEvidenceSha256: delivery.outcomeEvidenceSha256,
        resolution: "CONFLICT",
        ...conflictDetail,
      });
      try {
        await input.db.batch([
          input.db.prepare(`
            INSERT INTO workflow_webhook_resolution_events (
              id, delivery_id, inbox_id, command_id, provider_outcome_id,
              resolution, delivery_sequence, outcome_evidence_sha256,
              projection_token, evidence_sha256, detail_json, occurred_at
            ) VALUES (?, ?, ?, ?, ?, 'CONFLICT', ?, ?, NULL, ?, ?, ?)
          `).bind(
            crypto.randomUUID(),
            delivery.deliveryId,
            delivery.inboxId,
            delivery.commandId,
            delivery.providerOutcomeId,
            delivery.deliverySequence,
            delivery.outcomeEvidenceSha256,
            conflictEvidence.sha256,
            JSON.stringify(conflictDetail),
            now,
          ),
          ...inboxProcessingStatements(
            input.db,
            delivery.inboxId,
            now,
            "FAILED",
            "WEBHOOK_TERMINAL_CONFLICT",
          ),
        ]);
        failed += 1;
      } catch {
        const alreadyHandled = await input.db.prepare(`
          SELECT id FROM workflow_webhook_resolution_events
          WHERE delivery_id = ? AND resolution = 'CONFLICT' LIMIT 1
        `).bind(delivery.deliveryId).first<{ id: string }>();
        if (!alreadyHandled) {
          failed += 1;
          break;
        }
      }
      continue;
    }

    if (delivery.outcomeKind !== "SUCCEEDED" && delivery.outcomeKind !== "REJECTED") {
      break;
    }
    if (
      delivery.commandStatus === delivery.outcomeKind
      && delivery.existingProjectionToken
      && Number(delivery.webhookStateEventExists) === 0
    ) {
      const duplicateEvidence = await canonicalJsonWithSha256({
        deliveryId: delivery.deliveryId,
        outcomeEvidenceSha256: delivery.outcomeEvidenceSha256,
        projectionToken: delivery.existingProjectionToken,
        resolution: "DUPLICATE",
        terminalProjectionSource: "NON_WEBHOOK",
      });
      try {
        await input.db.batch([
          input.db.prepare(`
            INSERT INTO workflow_webhook_resolution_events (
              id, delivery_id, inbox_id, command_id, provider_outcome_id,
              resolution, delivery_sequence, outcome_evidence_sha256,
              projection_token, evidence_sha256, detail_json, occurred_at
            ) VALUES (?, ?, ?, ?, ?, 'DUPLICATE', ?, ?, NULL, ?, ?, ?)
          `).bind(
            crypto.randomUUID(),
            delivery.deliveryId,
            delivery.inboxId,
            delivery.commandId,
            delivery.providerOutcomeId,
            delivery.deliverySequence,
            delivery.outcomeEvidenceSha256,
            duplicateEvidence.sha256,
            JSON.stringify({ terminalProjectionSource: "NON_WEBHOOK" }),
            now,
          ),
          ...inboxProcessingStatements(input.db, delivery.inboxId, now, "PROCESSED"),
        ]);
        duplicates += 1;
      } catch {
        const alreadyHandled = await input.db.prepare(`
          SELECT id FROM workflow_webhook_resolution_events
          WHERE delivery_id = ? AND resolution = 'DUPLICATE' LIMIT 1
        `).bind(delivery.deliveryId).first<{ id: string }>();
        if (!alreadyHandled) {
          failed += 1;
          break;
        }
      }
      continue;
    }
    const fence = await loadVerifiedWebhookFence({
      db: input.db,
      commandId: delivery.commandId,
      webhookDeliveryId: delivery.deliveryId,
      providerOutcomeId: delivery.providerOutcomeId,
    });
    if (!fence) {
      failed += 1;
      break;
    }
    try {
      const outcome = terminalOutcomeFromDelivery(delivery);
      const result = await finalizeWorkflowTerminalOutcome({
        db: input.db,
        fence,
        outcome,
        source: {
          sourceType: "WEBHOOK",
          webhookInboxId: delivery.inboxId,
          webhookDeliveryId: delivery.deliveryId,
          providerOutcomeId: delivery.providerOutcomeId,
          detail: {
            outcomeEvidenceSha256: delivery.outcomeEvidenceSha256,
            verifiedWebhook: true,
          },
        },
        now,
      });
      const projection = await input.db.prepare(`
        SELECT projection_token AS projectionToken
        FROM workflow_domain_projections
        WHERE command_id = ? AND evidence_sha256 = ?
        LIMIT 1
      `).bind(delivery.commandId, delivery.resultSha256)
        .first<{ projectionToken: string }>();
      if (!result.applied && !projection) {
        throw new WebhookInboxError("WEBHOOK_PROJECTION_NOT_APPLIED", "The terminal webhook did not produce a domain projection.");
      }
      if (!projection) {
        throw new WebhookInboxError("WEBHOOK_PROJECTION_NOT_FOUND", "The webhook domain projection could not be verified.");
      }
      const resolutionEvidence = await canonicalJsonWithSha256({
        deliveryId: delivery.deliveryId,
        outcomeEvidenceSha256: delivery.outcomeEvidenceSha256,
        projectionToken: projection.projectionToken,
        resolution: "APPLIED",
      });
      await input.db.batch([
        input.db.prepare(`
          INSERT INTO workflow_webhook_resolution_events (
            id, delivery_id, inbox_id, command_id, provider_outcome_id,
            resolution, delivery_sequence, outcome_evidence_sha256,
            projection_token, evidence_sha256, detail_json, occurred_at
          ) VALUES (?, ?, ?, ?, ?, 'APPLIED', ?, ?, ?, ?, '{}', ?)
        `).bind(
          crypto.randomUUID(),
          delivery.deliveryId,
          delivery.inboxId,
          delivery.commandId,
          delivery.providerOutcomeId,
          delivery.deliverySequence,
          delivery.outcomeEvidenceSha256,
          projection.projectionToken,
          resolutionEvidence.sha256,
          now,
        ),
        ...inboxProcessingStatements(input.db, delivery.inboxId, now, "PROCESSED"),
      ]);
      applied += 1;
    } catch (error) {
      const errorCode = error instanceof WebhookInboxError
        ? error.code
        : error instanceof Error
          && "code" in error
          && typeof error.code === "string"
          ? error.code
          : "WEBHOOK_PROJECTION_FAILED";
      try {
        await input.db.batch(inboxProcessingStatements(input.db, delivery.inboxId, now, "FAILED", errorCode));
      } catch {
        // The provider outcome remains durable; a later maintenance pass can retry.
      }
      failed += 1;
      break;
    }
  }
  return { observed, applied, duplicates, failed };
}
