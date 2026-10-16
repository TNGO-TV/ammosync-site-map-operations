import { getD1 } from "../../db/index.ts";
import {
  isValidEmail,
  normalizeEmail,
  verifyPassword,
} from "./crypto.ts";
import { consumeRateLimit } from "./rate-limit.ts";
import { ensureAuthTables, getCredential } from "./store.ts";
import { issueLocalAuthSession } from "./session-issue.ts";
import { safeRelativeReturnPath } from "../owner-auth-paths.ts";

const GENERIC_FAIL = "That email or password did not match.";

export type PasswordLoginResult =
  | { ok: true; returnTo: string; setCookie: string }
  | { ok: false; status: number; code: string; message: string; retryAfterSeconds?: number };

function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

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

  const ipLimit = await consumeRateLimit(db, `password:ip:${clientIp(input.request)}`, 20, 15 * 60);
  if (!ipLimit.ok) {
    return {
      ok: false,
      status: 429,
      code: "AUTH_RATE_LIMITED",
      message: "Too many attempts. Try again later.",
      retryAfterSeconds: ipLimit.retryAfterSeconds,
    };
  }
  const emailLimit = await consumeRateLimit(db, `password:email:${email}`, 10, 15 * 60);
  if (!emailLimit.ok) {
    return {
      ok: false,
      status: 429,
      code: "AUTH_RATE_LIMITED",
      message: "Too many attempts. Try again later.",
      retryAfterSeconds: emailLimit.retryAfterSeconds,
    };
  }

  const credential = await getCredential(db, email);
  // Constant-ish work even when missing: verify against a dummy hash shape when absent
  const hash =
    credential?.password_hash ??
    "pbkdf2-sha256$310000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
  const match = await verifyPassword(password, hash);
  if (!credential || !match) {
    return { ok: false, status: 401, code: "AUTH_BAD_CREDENTIALS", message: GENERIC_FAIL };
  }

  const session = await issueLocalAuthSession({
    environment: input.environment,
    email,
    displayName: credential.display_name,
    method: "password",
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
