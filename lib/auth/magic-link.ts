import { getD1 } from "../../db/index.ts";
import { isOwnerAllowlistedEmail } from "../owner-allowlist.ts";
import {
  isValidEmail,
  normalizeEmail,
  randomToken,
  sha256Hex,
  verifyPassword,
} from "./crypto.ts";
import { readAuthEmailConfig, sendAuthEmail } from "./email.ts";
import { clientIpForRateLimit, consumeRateLimit } from "./rate-limit.ts";
import {
  ensureAuthTables,
  findMagicTokenByHash,
  getCredential,
  getLocalSessionEpoch,
  insertMagicToken,
  markMagicTokenUsed,
  type AuthPurpose,
} from "./store.ts";
import { issueLocalAuthSession } from "./session-issue.ts";
import { safeRelativeReturnPath } from "../owner-auth-paths.ts";

const MAGIC_TTL_SECONDS = 15 * 60;
const GENERIC_QUEUED =
  "If that email can receive a link, you will get one shortly.";

/** Dummy PBKDF2 work so missing-account / allowlist-refuse paths match happy-path cost. */
async function equalizeAuthWork(): Promise<void> {
  await verifyPassword(
    "timing-equalize-dummy-password",
    "pbkdf2-sha256$310000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  );
}

export type MagicRequestResult =
  | { ok: true; message: string; emailConfigured: true }
  | { ok: false; status: number; code: string; message: string; retryAfterSeconds?: number };

export async function requestMagicOrResetLink(input: {
  request: Request;
  environment: Record<string, unknown>;
  email: string;
  purpose: AuthPurpose;
  returnTo: string;
}): Promise<MagicRequestResult> {
  const email = normalizeEmail(input.email);
  const returnTo = safeRelativeReturnPath(input.returnTo);
  if (!isValidEmail(email)) {
    // Same response shape — no enumeration
    const emailCfg = readAuthEmailConfig(input.environment);
    if (!emailCfg.enabled) {
      return {
        ok: false,
        status: 503,
        code: "AUTH_EMAIL_NOT_CONFIGURED",
        message: "Email delivery is not configured yet.",
      };
    }
    await equalizeAuthWork();
    return { ok: true, message: GENERIC_QUEUED, emailConfigured: true };
  }

  const emailCfg = readAuthEmailConfig(input.environment);
  if (!emailCfg.enabled) {
    return {
      ok: false,
      status: 503,
      code: "AUTH_EMAIL_NOT_CONFIGURED",
      message: "Email delivery is not configured yet.",
    };
  }

  let db: D1Database;
  try {
    db = getD1();
  } catch {
    return {
      ok: false,
      status: 503,
      code: "AUTH_STORE_UNAVAILABLE",
      message: "Sign-in is temporarily unavailable.",
    };
  }
  await ensureAuthTables(db);

  const ip = clientIpForRateLimit(input.request);
  // Tight email+IP bucket; looser per-email with short window (progressive backoff via retry-after).
  // Google OAuth never uses these buckets.
  const emailIpLimit = await consumeRateLimit(
    db,
    `magic:emailip:${input.purpose}:${email}:${ip}`,
    8,
    15 * 60,
  );
  if (!emailIpLimit.ok) {
    return {
      ok: false,
      status: 429,
      code: "AUTH_RATE_LIMITED",
      message: "Too many attempts. Try again later.",
      retryAfterSeconds: emailIpLimit.retryAfterSeconds,
    };
  }
  const emailLimit = await consumeRateLimit(db, `magic:email:${input.purpose}:${email}`, 40, 15 * 60);
  if (!emailLimit.ok) {
    const retryAfterSeconds = Math.min(emailLimit.retryAfterSeconds, 60);
    return {
      ok: false,
      status: 429,
      code: "AUTH_RATE_LIMITED",
      message: "Too many attempts. Try again later.",
      retryAfterSeconds,
    };
  }

  // Owner-allowlisted emails must use Google — refuse magic/reset without revealing why.
  if (isOwnerAllowlistedEmail(email, input.environment)) {
    await equalizeAuthWork();
    return { ok: true, message: GENERIC_QUEUED, emailConfigured: true };
  }

  // Password reset: only send when a credential exists. Same client message either way.
  if (input.purpose === "password_reset") {
    const existing = await getCredential(db, email);
    if (!existing) {
      await equalizeAuthWork();
      return { ok: true, message: GENERIC_QUEUED, emailConfigured: true };
    }
  }

  const raw = randomToken(32);
  const tokenHash = await sha256Hex(raw);
  const id = crypto.randomUUID();
  const expiresAt = Math.floor(Date.now() / 1000) + MAGIC_TTL_SECONDS;
  await insertMagicToken(db, {
    id,
    email,
    tokenHash,
    purpose: input.purpose,
    expiresAt,
  });

  const origin = new URL(input.request.url).origin;
  const consumePath =
    input.purpose === "password_reset"
      ? `/auth/sign-in/reset?token=${encodeURIComponent(raw)}&return_to=${encodeURIComponent(returnTo)}`
      : `/auth/magic?token=${encodeURIComponent(raw)}&return_to=${encodeURIComponent(returnTo)}`;
  const link = `${origin}${consumePath}`;

  const subject =
    input.purpose === "password_reset"
      ? "Reset your Client Portal password"
      : "Your Client Portal magic link";
  const text =
    input.purpose === "password_reset"
      ? `Use this link to reset your password (expires in 15 minutes):\n\n${link}\n`
      : `Sign in to Client Portal with this magic link (expires in 15 minutes, single use):\n\n${link}\n`;

  const sent = await sendAuthEmail({
    environment: input.environment,
    to: email,
    subject,
    text,
  });
  if (!sent.ok) {
    return {
      ok: false,
      status: 503,
      code: "AUTH_EMAIL_SEND_FAILED",
      message: "Email delivery is temporarily unavailable.",
    };
  }

  return { ok: true, message: GENERIC_QUEUED, emailConfigured: true };
}

export type MagicConsumeResult =
  | { ok: true; returnTo: string; setCookie: string }
  | { ok: false; status: number; code: string; message: string; expired?: boolean };

export async function consumeMagicLink(input: {
  environment: Record<string, unknown>;
  token: string;
  returnTo: string;
  /** Required — wrong purpose must not consume the token. */
  purpose: AuthPurpose;
  nowSeconds?: number;
}): Promise<MagicConsumeResult> {
  const returnTo = safeRelativeReturnPath(input.returnTo);
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!input.token || input.token.length > 200) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_INVALID", message: "This link is invalid.", expired: true };
  }

  let db: D1Database;
  try {
    db = getD1();
  } catch {
    return {
      ok: false,
      status: 503,
      code: "AUTH_STORE_UNAVAILABLE",
      message: "Sign-in is temporarily unavailable.",
    };
  }
  await ensureAuthTables(db);

  const tokenHash = await sha256Hex(input.token);
  const row = await findMagicTokenByHash(db, tokenHash);
  if (!row) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_INVALID", message: "This link is invalid or expired.", expired: true };
  }

  // Purpose must match BEFORE any consume. Wrong purpose leaves the token unused.
  if (row.purpose !== input.purpose) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_INVALID", message: "This link is invalid or expired.", expired: true };
  }
  if (row.purpose === "password_reset") {
    // Reset tokens are consumed by the password-set flow; magic consume is magic_link only.
    return { ok: false, status: 400, code: "AUTH_TOKEN_INVALID", message: "This link is invalid.", expired: true };
  }
  if (row.used_at != null) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_USED", message: "This link was already used.", expired: true };
  }
  if (row.expires_at < now) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_EXPIRED", message: "This link expired.", expired: true };
  }

  // Owner-allowlisted emails cannot mint local sessions via magic consume.
  if (isOwnerAllowlistedEmail(row.email, input.environment)) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_INVALID", message: "This link is invalid or expired.", expired: true };
  }

  const claimed = await markMagicTokenUsed(db, row.id, now, input.purpose);
  if (!claimed) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_USED", message: "This link was already used.", expired: true };
  }

  const sessionEpoch = await getLocalSessionEpoch(db, row.email);
  const session = await issueLocalAuthSession({
    environment: input.environment,
    email: row.email,
    method: "magic_link",
    sessionEpoch,
  });
  if (!session) {
    return {
      ok: false,
      status: 503,
      code: "AUTH_SECRET_INVALID",
      message: "Sign-in is temporarily unavailable.",
    };
  }
  return { ok: true, returnTo, setCookie: session.setCookie };
}

export { MAGIC_TTL_SECONDS, GENERIC_QUEUED, equalizeAuthWork };
