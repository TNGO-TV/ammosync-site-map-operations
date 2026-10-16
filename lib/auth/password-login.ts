import { getD1 } from "../../db/index.ts";
import { isOwnerAllowlistedEmail } from "../owner-allowlist.ts";
import {
  isValidEmail,
  normalizeEmail,
  verifyPassword,
} from "./crypto.ts";
import { clientIpForRateLimit, consumeRateLimit } from "./rate-limit.ts";
import { ensureAuthTables, getCredential, getLocalSessionEpoch } from "./store.ts";
import { issueLocalAuthSession } from "./session-issue.ts";
import { safeRelativeReturnPath } from "../owner-auth-paths.ts";

const GENERIC_FAIL = "That email or password did not match.";
const DUMMY_HASH =
  "pbkdf2-sha256$310000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

export type PasswordLoginResult =
  | { ok: true; returnTo: string; setCookie: string }
  | { ok: false; status: number; code: string; message: string; retryAfterSeconds?: number };

export async function loginWithPassword(input: {
  request: Request;
  environment: Record<string, unknown>;
  email: string;
  password: string;
  returnTo: string;
}): Promise<PasswordLoginResult> {
  const email = normalizeEmail(input.email);
  const password = input.password;
  const returnTo = safeRelativeReturnPath(input.returnTo);

  if (!isValidEmail(email) || password.length < 1 || password.length > 200) {
    return { ok: false, status: 400, code: "AUTH_INVALID_INPUT", message: GENERIC_FAIL };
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
  // Tight per email+IP; looser per-email so one attacker IP cannot lock the mailbox.
  // Google OAuth never uses these buckets.
  const emailIpLimit = await consumeRateLimit(db, `password:emailip:${email}:${ip}`, 12, 15 * 60);
  if (!emailIpLimit.ok) {
    return {
      ok: false,
      status: 429,
      code: "AUTH_RATE_LIMITED",
      message: "Too many attempts. Try again later.",
      retryAfterSeconds: emailIpLimit.retryAfterSeconds,
    };
  }
  const emailLimit = await consumeRateLimit(db, `password:email:${email}`, 40, 15 * 60);
  if (!emailLimit.ok) {
    return {
      ok: false,
      status: 429,
      code: "AUTH_RATE_LIMITED",
      message: "Too many attempts. Try again later.",
      retryAfterSeconds: Math.min(emailLimit.retryAfterSeconds, 60),
    };
  }

  // Owner-allowlisted emails must use Google — reject with the same generic error.
  if (isOwnerAllowlistedEmail(email, input.environment)) {
    await verifyPassword(password, DUMMY_HASH);
    return { ok: false, status: 401, code: "AUTH_BAD_CREDENTIALS", message: GENERIC_FAIL };
  }

  const credential = await getCredential(db, email);
  // Constant-ish work even when missing: verify against a dummy hash shape when absent
  const hash = credential?.password_hash ?? DUMMY_HASH;
  const match = await verifyPassword(password, hash);
  if (!credential || !match) {
    return { ok: false, status: 401, code: "AUTH_BAD_CREDENTIALS", message: GENERIC_FAIL };
  }

  const sessionEpoch = await getLocalSessionEpoch(db, email);
  const session = await issueLocalAuthSession({
    environment: input.environment,
    email,
    displayName: credential.display_name,
    method: "password",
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
