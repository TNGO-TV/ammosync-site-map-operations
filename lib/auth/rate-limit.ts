import { ensureAuthTables } from "./store.ts";

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

/** Shared bucket when Cloudflare's connecting IP header is absent — never trust x-forwarded-for. */
export const SHARED_RATE_LIMIT_IP = "shared";

/**
 * Prefer cf-connecting-ip only. Spoofable x-forwarded-for is ignored.
 * Missing CF header → one shared bucket so attackers cannot fan out by forging XFF.
 */
export function clientIpForRateLimit(request: Request): string {
  const cf = (request.headers.get("cf-connecting-ip") || "").trim();
  if (cf && cf.length <= 128) return cf;
  return SHARED_RATE_LIMIT_IP;
}

/**
 * Fixed-window counter in D1. Fail-closed on DB errors for auth paths.
 *
 * Atomic consume:
 * 1) Upsert that refreshes an expired window to hit_count=0 (no increment yet).
 * 2) UPDATE ... SET hit_count = hit_count + 1 WHERE hit_count < ? RETURNING
 *    — concurrent callers cannot both pass the same final slot.
 */
export async function consumeRateLimit(
  db: D1Database,
  bucketKey: string,
  limit: number,
  windowSeconds: number,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<RateLimitResult> {
  await ensureAuthTables(db);

  await db
    .prepare(
      `INSERT INTO auth_rate_limits (bucket_key, window_started_at, hit_count)
       VALUES (?, ?, 0)
       ON CONFLICT(bucket_key) DO UPDATE SET
         window_started_at = CASE
           WHEN ? - auth_rate_limits.window_started_at >= ? THEN ?
           ELSE auth_rate_limits.window_started_at
         END,
         hit_count = CASE
           WHEN ? - auth_rate_limits.window_started_at >= ? THEN 0
           ELSE auth_rate_limits.hit_count
         END`,
    )
    .bind(
      bucketKey,
      nowSeconds,
      nowSeconds,
      windowSeconds,
      nowSeconds,
      nowSeconds,
      windowSeconds,
    )
    .run();

  const updated = await db
    .prepare(
      `UPDATE auth_rate_limits
       SET hit_count = hit_count + 1
       WHERE bucket_key = ?
         AND hit_count < ?
         AND ? - window_started_at < ?
       RETURNING window_started_at, hit_count`,
    )
    .bind(bucketKey, limit, nowSeconds, windowSeconds)
    .first<{ window_started_at: number; hit_count: number }>();

  if (updated) {
    return { ok: true };
  }

  const current = await db
    .prepare(`SELECT window_started_at, hit_count FROM auth_rate_limits WHERE bucket_key = ? LIMIT 1`)
    .bind(bucketKey)
    .first<{ window_started_at: number; hit_count: number }>();

  if (!current) {
    return { ok: false, retryAfterSeconds: Math.max(1, windowSeconds) };
  }
  const retryAfterSeconds = Math.max(1, windowSeconds - (nowSeconds - current.window_started_at));
  return { ok: false, retryAfterSeconds };
}

/** Pure helper for unit tests (no D1). */
export function evaluateFixedWindow(input: {
  windowStartedAt: number | null;
  hitCount: number;
  nowSeconds: number;
  limit: number;
  windowSeconds: number;
}): RateLimitResult & { nextWindowStartedAt: number; nextHitCount: number } {
  const { nowSeconds, limit, windowSeconds } = input;
  if (input.windowStartedAt == null || nowSeconds - input.windowStartedAt >= windowSeconds) {
    return { ok: true, nextWindowStartedAt: nowSeconds, nextHitCount: 1 };
  }
  if (input.hitCount >= limit) {
    return {
      ok: false,
      retryAfterSeconds: Math.max(1, windowSeconds - (nowSeconds - input.windowStartedAt)),
      nextWindowStartedAt: input.windowStartedAt,
      nextHitCount: input.hitCount,
    };
  }
  return {
    ok: true,
    nextWindowStartedAt: input.windowStartedAt,
    nextHitCount: input.hitCount + 1,
  };
}
