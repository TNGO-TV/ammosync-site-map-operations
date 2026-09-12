import { canonicalJsonWithSha256, sha256Hex, type JsonObject } from "./workflow-commands.ts";

export type PreparedProjectionEffect = {
  id: string;
  outboxId: string;
  consumerKey: string;
  effectDedupeKey: string;
  payloadSha256: string;
  appliedAt: number;
};

export class ProjectionEffectError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ProjectionEffectError";
    this.code = code;
  }
}

function bounded(value: string, label: string, minimum: number, maximum: number): string {
  const normalized = value.trim();
  if (normalized.length < minimum || normalized.length > maximum) {
    throw new ProjectionEffectError("INVALID_PROJECTION_IDENTITY", `${label} has an invalid length.`);
  }
  return normalized;
}

export async function prepareProjectionEffect(input: {
  outboxId: string;
  consumerKey: string;
  effectDedupeKey: string;
  payload: JsonObject;
  now?: number;
}): Promise<PreparedProjectionEffect> {
  const outboxId = bounded(input.outboxId, "outboxId", 1, 128);
  const consumerKey = bounded(input.consumerKey, "consumerKey", 2, 120);
  const effectDedupeKey = bounded(input.effectDedupeKey, "effectDedupeKey", 3, 180);
  const payload = await canonicalJsonWithSha256(input.payload);
  const appliedAt = input.now ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(appliedAt) || appliedAt < 0) {
    throw new ProjectionEffectError("INVALID_PROJECTION_TIME", "Projection time is invalid.");
  }
  return {
    id: crypto.randomUUID(),
    outboxId,
    consumerKey,
    effectDedupeKey,
    payloadSha256: payload.sha256,
    appliedAt,
  };
}

export function projectionEffectStatement(
  db: D1Database,
  effect: PreparedProjectionEffect,
): D1PreparedStatement {
  return db.prepare(`
    INSERT INTO integration_projection_effects (
      id, outbox_id, consumer_key, effect_dedupe_key, payload_sha256, applied_at
    ) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(consumer_key, effect_dedupe_key) DO NOTHING
  `).bind(
    effect.id,
    effect.outboxId,
    effect.consumerKey,
    effect.effectDedupeKey,
    effect.payloadSha256,
    effect.appliedAt,
  );
}

export async function assertProjectionEffectResult(
  db: D1Database,
  effect: PreparedProjectionEffect,
): Promise<{ replayed: boolean }> {
  const stored = await db.prepare(`
    SELECT id, outbox_id AS outboxId, payload_sha256 AS payloadSha256
    FROM integration_projection_effects
    WHERE consumer_key = ? AND effect_dedupe_key = ?
    LIMIT 1
  `).bind(effect.consumerKey, effect.effectDedupeKey).first<{
    id: string;
    outboxId: string;
    payloadSha256: string;
  }>();
  if (!stored) {
    throw new ProjectionEffectError("PROJECTION_EFFECT_NOT_PERSISTED", "Exactly-once projection evidence was not persisted.");
  }
  if (stored.outboxId !== effect.outboxId || stored.payloadSha256 !== effect.payloadSha256) {
    throw new ProjectionEffectError("PROJECTION_EFFECT_CONFLICT", "The projection dedupe key belongs to a different outbox payload.");
  }
  return { replayed: stored.id !== effect.id };
}

export type OutboxClaim = {
  id: string;
  dedupeKey: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payloadJson: string;
  payloadSha256: string;
  attemptCount: number;
  workerId: string;
  leaseToken: string;
  leaseTokenSha256: string;
  leaseExpiresAt: number;
};

type StoredOutboxRow = {
  id: string;
  dedupeKey: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payloadJson: string;
  payloadSha256: string | null;
  status: "PENDING" | "PROCESSING" | "PUBLISHED" | "FAILED" | "DEAD_LETTER";
  attemptCount: number;
};

function safeNow(value: number | undefined): number {
  const now = value ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new ProjectionEffectError("INVALID_OUTBOX_TIME", "Outbox time is invalid.");
  }
  return now;
}

function parsePayloadObject(payloadJson: string): JsonObject {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payloadJson);
  } catch {
    throw new ProjectionEffectError("INVALID_OUTBOX_PAYLOAD", "Outbox payload is not valid JSON.");
  }
  if (parsed === null || Array.isArray(parsed) || typeof parsed !== "object") {
    throw new ProjectionEffectError("INVALID_OUTBOX_PAYLOAD", "Outbox payload must be a JSON object.");
  }
  return parsed as JsonObject;
}

export async function backfillOutboxPayloadHashes(input: {
  db: D1Database;
  now?: number;
  batchSize?: number;
}): Promise<{ backfilled: number; invalid: number }> {
  const now = safeNow(input.now);
  const batchSize = input.batchSize ?? 100;
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 500) {
    throw new ProjectionEffectError("INVALID_OUTBOX_BACKFILL_BATCH", "Outbox hash backfill batch size must be 1–500.");
  }
  const response = await input.db.prepare(`
    SELECT id, payload_json AS payloadJson, status, attempt_count AS attemptCount
    FROM integration_outbox
    WHERE payload_sha256 IS NULL
    ORDER BY created_at, id
    LIMIT ?
  `).bind(batchSize).all<{
    id: string;
    payloadJson: string;
    status: StoredOutboxRow["status"];
    attemptCount: number;
  }>();
  let backfilled = 0;
  let invalid = 0;
  for (const row of response.results ?? []) {
    try {
      parsePayloadObject(row.payloadJson);
      const payloadSha256 = await sha256Hex(row.payloadJson);
      const updated = await input.db.prepare(`
        UPDATE integration_outbox
        SET payload_sha256 = ?, state_updated_at = ?
        WHERE id = ? AND payload_sha256 IS NULL
          AND status = ? AND attempt_count = ?
        RETURNING id
      `).bind(payloadSha256, now, row.id, row.status, row.attemptCount).first<{ id: string }>();
      if (updated) backfilled += 1;
    } catch {
      invalid += 1;
    }
  }
  return { backfilled, invalid };
}

export async function claimOutboxEvent(input: {
  db: D1Database;
  workerId: string;
  now?: number;
  leaseSeconds?: number;
}): Promise<OutboxClaim | null> {
  const now = safeNow(input.now);
  const leaseSeconds = input.leaseSeconds ?? 30;
  const workerId = bounded(input.workerId, "workerId", 3, 120);
  if (!Number.isSafeInteger(leaseSeconds) || leaseSeconds < 5 || leaseSeconds > 300) {
    throw new ProjectionEffectError("INVALID_OUTBOX_LEASE", "Outbox lease must be 5–300 seconds.");
  }
  const candidate = await input.db.prepare(`
    SELECT id, dedupe_key AS dedupeKey, aggregate_type AS aggregateType,
      aggregate_id AS aggregateId, event_type AS eventType,
      payload_json AS payloadJson, payload_sha256 AS payloadSha256,
      status, attempt_count AS attemptCount
    FROM integration_outbox
    WHERE attempt_count < 100
      AND json_valid(payload_json) = 1 AND json_type(payload_json) = 'object'
      AND (
      (status IN ('PENDING', 'FAILED') AND available_at <= datetime(?, 'unixepoch'))
      OR (status = 'PROCESSING' AND lease_expires_at <= ?)
    )
    ORDER BY available_at, created_at, id
    LIMIT 1
  `).bind(now, now).first<StoredOutboxRow>();
  if (!candidate) return null;

  parsePayloadObject(candidate.payloadJson);
  const payloadSha256 = await sha256Hex(candidate.payloadJson);
  if (candidate.payloadSha256 && candidate.payloadSha256 !== payloadSha256) {
    throw new ProjectionEffectError("OUTBOX_PAYLOAD_HASH_CONFLICT", "Stored outbox payload hash does not match its immutable payload.");
  }
  if (!candidate.payloadSha256) {
    await input.db.prepare(`
      UPDATE integration_outbox
      SET payload_sha256 = ?, state_updated_at = ?
      WHERE id = ? AND status = ? AND attempt_count = ? AND payload_sha256 IS NULL
    `).bind(payloadSha256, now, candidate.id, candidate.status, candidate.attemptCount).run();
  }

  const leaseToken = crypto.randomUUID();
  const leaseTokenSha256 = await sha256Hex(leaseToken);
  const claimed = await input.db.prepare(`
    UPDATE integration_outbox
    SET status = 'PROCESSING', attempt_count = attempt_count + 1,
      lease_owner = ?, lease_token_sha256 = ?, lease_expires_at = ?,
      state_updated_at = ?, last_error_code = NULL
    WHERE id = ? AND payload_sha256 = ? AND attempt_count = ? AND (
      (status IN ('PENDING', 'FAILED') AND available_at <= datetime(?, 'unixepoch'))
      OR (status = 'PROCESSING' AND lease_expires_at <= ?)
    )
    RETURNING id, dedupe_key AS dedupeKey, aggregate_type AS aggregateType,
      aggregate_id AS aggregateId, event_type AS eventType,
      payload_json AS payloadJson, payload_sha256 AS payloadSha256,
      attempt_count AS attemptCount, lease_expires_at AS leaseExpiresAt
  `).bind(
    workerId,
    leaseTokenSha256,
    now + leaseSeconds,
    now,
    candidate.id,
    payloadSha256,
    candidate.attemptCount,
    now,
    now,
  ).first<Omit<OutboxClaim, "workerId" | "leaseToken" | "leaseTokenSha256">>();
  return claimed ? { ...claimed, workerId, leaseToken, leaseTokenSha256 } : null;
}

export async function completeOutboxPublish(input: {
  db: D1Database;
  claim: OutboxClaim;
  now?: number;
}): Promise<boolean> {
  const now = safeNow(input.now);
  const row = await input.db.prepare(`
    UPDATE integration_outbox
    SET status = 'PUBLISHED', published_at = datetime(?, 'unixepoch'),
      lease_owner = NULL, lease_token_sha256 = NULL, lease_expires_at = NULL,
      state_updated_at = ?, last_error_code = NULL
    WHERE id = ? AND status = 'PROCESSING' AND attempt_count = ?
      AND lease_owner = ? AND lease_token_sha256 = ? AND lease_expires_at > ?
      AND payload_sha256 = ?
    RETURNING id
  `).bind(
    now,
    now,
    input.claim.id,
    input.claim.attemptCount,
    input.claim.workerId,
    input.claim.leaseTokenSha256,
    now,
    input.claim.payloadSha256,
  ).first<{ id: string }>();
  return Boolean(row);
}

export async function failOutboxPublish(input: {
  db: D1Database;
  claim: OutboxClaim;
  errorCode: string;
  retryAt: number;
  now?: number;
}): Promise<"FAILED" | "DEAD_LETTER" | null> {
  const now = safeNow(input.now);
  const retryAt = safeNow(input.retryAt);
  if (retryAt <= now) {
    throw new ProjectionEffectError("INVALID_OUTBOX_RETRY_TIME", "Outbox retry time must be in the future.");
  }
  const errorCode = bounded(input.errorCode, "errorCode", 3, 80);
  const status = input.claim.attemptCount >= 100 ? "DEAD_LETTER" : "FAILED";
  const row = await input.db.prepare(`
    UPDATE integration_outbox
    SET status = ?, available_at = datetime(?, 'unixepoch'),
      lease_owner = NULL, lease_token_sha256 = NULL, lease_expires_at = NULL,
      state_updated_at = ?, last_error_code = ?, published_at = NULL
    WHERE id = ? AND status = 'PROCESSING' AND attempt_count = ?
      AND lease_owner = ? AND lease_token_sha256 = ? AND lease_expires_at > ?
      AND payload_sha256 = ?
    RETURNING id
  `).bind(
    status,
    retryAt,
    now,
    errorCode,
    input.claim.id,
    input.claim.attemptCount,
    input.claim.workerId,
    input.claim.leaseTokenSha256,
    now,
    input.claim.payloadSha256,
  ).first<{ id: string }>();
  return row ? status : null;
}

export async function dispatchOutboxBatch(input: {
  db: D1Database;
  workerId: string;
  publish: (event: Omit<OutboxClaim, "leaseToken">) => Promise<void>;
  batchSize?: number;
  now?: () => number;
  retryDelaySeconds?: number;
  leaseSeconds?: number;
  publishTimeoutMs?: number;
}): Promise<{ claimed: number; published: number; failed: number; fenceLost: number }> {
  const batchSize = input.batchSize ?? 25;
  const retryDelaySeconds = input.retryDelaySeconds ?? 15;
  const leaseSeconds = input.leaseSeconds ?? 30;
  const publishTimeoutMs = input.publishTimeoutMs ?? 15_000;
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new ProjectionEffectError("INVALID_OUTBOX_BATCH", "Outbox batch size must be 1–100.");
  }
  if (!Number.isSafeInteger(retryDelaySeconds) || retryDelaySeconds < 1 || retryDelaySeconds > 3_600) {
    throw new ProjectionEffectError("INVALID_OUTBOX_RETRY_DELAY", "Outbox retry delay must be 1–3600 seconds.");
  }
  if (!Number.isSafeInteger(leaseSeconds) || leaseSeconds < 5 || leaseSeconds > 300) {
    throw new ProjectionEffectError("INVALID_OUTBOX_LEASE", "Outbox lease must be 5–300 seconds.");
  }
  if (!Number.isSafeInteger(publishTimeoutMs) || publishTimeoutMs < 1 || publishTimeoutMs >= leaseSeconds * 1_000) {
    throw new ProjectionEffectError("INVALID_OUTBOX_TIMEOUT", "Outbox publish timeout must expire before its lease.");
  }
  const clock = input.now ?? (() => Math.floor(Date.now() / 1000));
  let claimed = 0;
  let published = 0;
  let failed = 0;
  let fenceLost = 0;
  for (let index = 0; index < batchSize; index += 1) {
    const claim = await claimOutboxEvent({
      db: input.db,
      workerId: input.workerId,
      leaseSeconds,
      now: clock(),
    });
    if (!claim) break;
    claimed += 1;
    try {
      const { leaseToken, ...publishable } = claim;
      if (!leaseToken) {
        throw new ProjectionEffectError("INVALID_OUTBOX_LEASE_TOKEN", "The claimed outbox lease token is missing.");
      }
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          input.publish(publishable),
          new Promise<never>((_resolve, reject) => {
            timeoutHandle = setTimeout(() => reject(new ProjectionEffectError(
              "OUTBOX_PUBLISH_TIMEOUT",
              "The outbox publisher did not settle before its fenced deadline.",
            )), publishTimeoutMs);
          }),
        ]);
      } finally {
        if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
      }
      if (await completeOutboxPublish({ db: input.db, claim, now: clock() })) published += 1;
      else fenceLost += 1;
    } catch (error) {
      const errorCode = error instanceof ProjectionEffectError
        ? error.code
        : "OUTBOX_PUBLISH_FAILED";
      const now = clock();
      if (await failOutboxPublish({
        db: input.db,
        claim,
        errorCode,
        retryAt: now + retryDelaySeconds,
        now,
      })) failed += 1;
      else fenceLost += 1;
    }
  }
  return { claimed, published, failed, fenceLost };
}

export async function applyProjectionEffectExactlyOnce(input: {
  db: D1Database;
  outboxId: string;
  consumerKey: string;
  effectDedupeKey: string;
  payload: JsonObject;
  now?: number;
  effectStatements: (newEffectId: string) => D1PreparedStatement[];
}): Promise<{ replayed: boolean }> {
  const effect = await prepareProjectionEffect(input);
  await input.db.batch([
    projectionEffectStatement(input.db, effect),
    ...input.effectStatements(effect.id),
  ]);
  return await assertProjectionEffectResult(input.db, effect);
}
