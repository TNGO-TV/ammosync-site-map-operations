import { ensureAuthTables } from "./store.ts";

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

/**
 * Fixed-window counter in D1. Fail-closed on DB errors for auth paths.
 */
export async function consumeRateLimit(
  db: D1Database,
  bucketKey: string,
  limit: number,
  windowSeconds: number,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<RateLimitResult> {
  await ensureAuthTables(db);
  const row = await db
    .prepare(
      `SELECT window_started_at, hit_count FROM auth_rate_limits WHERE bucket_key = ? LIMIT 1`,
    )
    .bind(bucketKey)
    .first<{ window_started_at: number; hit_count: number }>();

  if (!row || nowSeconds - row.window_started_at >= windowSeconds) {
    await db
      .prepare(
        `INSERT INTO auth_rate_limits (bucket_key, window_started_at, hit_count)
         VALUES (?, ?, 1)
         ON CONFLICT(bucket_key) DO UPDATE SET window_started_at = excluded.window_started_at, hit_count = 1`,
      )
      .bind(bucketKey, nowSeconds)
      .run();
    return { ok: true };
  }

  if (row.hit_count >= limit) {
    const retryAfterSeconds = Math.max(1, windowSeconds - (nowSeconds - row.window_started_at));
    return { ok: false, retryAfterSeconds };
  }

  await db
    .prepare(`UPDATE auth_rate_limits SET hit_count = hit_count + 1 WHERE bucket_key = ?`)
    .bind(bucketKey)
    .run();
  return { ok: true };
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
