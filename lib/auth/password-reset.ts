import { getD1 } from "../../db/index.ts";
import { isOwnerAllowlistedEmail } from "../owner-allowlist.ts";
import { safeRelativeReturnPath } from "../owner-auth-paths.ts";
import { hashPassword, isValidEmail, normalizeEmail, sha256Hex } from "./crypto.ts";
import { clientIpForRateLimit, consumeRateLimit } from "./rate-limit.ts";
import {
  bumpLocalSessionEpoch,
  ensureAuthTables,
  findMagicTokenByHash,
  markMagicTokenUsed,
  upsertCredential,
} from "./store.ts";

const MIN_PASSWORD_LEN = 10;
const MAX_PASSWORD_LEN = 200;

export type PasswordResetResult =
  | { ok: true; returnTo: string }
  | { ok: false; status: number; code: string; message: string; retryAfterSeconds?: number; expired?: boolean };

/**
 * Consume a password_reset token (purpose-checked, atomic), set PBKDF2 hash, bump local session epoch.
 * Does not issue a session — user signs in with the new password.
 */
export async function completePasswordReset(input: {
  request: Request;
  environment: Record<string, unknown>;
  token: string;
  password: string;
  returnTo: string;
  nowSeconds?: number;
}): Promise<PasswordResetResult> {
  const returnTo = safeRelativeReturnPath(input.returnTo);
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const password = input.password;

  if (!input.token || input.token.length > 200) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_INVALID", message: "This link is invalid.", expired: true };
  }
  if (password.length < MIN_PASSWORD_LEN || password.length > MAX_PASSWORD_LEN) {
    return {
      ok: false,
      status: 400,
      code: "AUTH_INVALID_INPUT",
      message: `Choose a password between ${MIN_PASSWORD_LEN} and ${MAX_PASSWORD_LEN} characters.`,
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
  const ipLimit = await consumeRateLimit(db, `password-reset:ip:${ip}`, 20, 15 * 60);
  if (!ipLimit.ok) {
    return {
      ok: false,
      status: 429,
      code: "AUTH_RATE_LIMITED",
      message: "Too many attempts. Try again later.",
      retryAfterSeconds: ipLimit.retryAfterSeconds,
    };
  }

  const tokenHash = await sha256Hex(input.token);
  const row = await findMagicTokenByHash(db, tokenHash);
  if (!row) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_INVALID", message: "This link is invalid or expired.", expired: true };
  }
  if (row.purpose !== "password_reset") {
    return { ok: false, status: 400, code: "AUTH_TOKEN_INVALID", message: "This link is invalid or expired.", expired: true };
  }
  if (row.used_at != null) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_USED", message: "This link was already used.", expired: true };
  }
  if (row.expires_at < now) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_EXPIRED", message: "This link expired.", expired: true };
  }

  const email = normalizeEmail(row.email);
  if (!isValidEmail(email) || isOwnerAllowlistedEmail(email, input.environment)) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_INVALID", message: "This link is invalid or expired.", expired: true };
  }

  const emailIpLimit = await consumeRateLimit(db, `password-reset:emailip:${email}:${ip}`, 8, 15 * 60);
  if (!emailIpLimit.ok) {
    return {
      ok: false,
      status: 429,
      code: "AUTH_RATE_LIMITED",
      message: "Too many attempts. Try again later.",
      retryAfterSeconds: emailIpLimit.retryAfterSeconds,
    };
  }

  const claimed = await markMagicTokenUsed(db, row.id, now, "password_reset");
  if (!claimed) {
    return { ok: false, status: 400, code: "AUTH_TOKEN_USED", message: "This link was already used.", expired: true };
  }

  const passwordHash = await hashPassword(password);
  await upsertCredential(db, { email, passwordHash });
  await bumpLocalSessionEpoch(db, email);

  return { ok: true, returnTo };
}

export { MIN_PASSWORD_LEN, MAX_PASSWORD_LEN };
