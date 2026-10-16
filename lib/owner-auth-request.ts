import { isOwnerAllowlistedEmail } from "./owner-allowlist.ts";
import { readOwnerSessionFromCookieHeader } from "./owner-google-session.ts";

/**
 * Authenticated email for Worker / Request gates (no next/headers).
 * Prefer any verified Google session cookie. Owner allowlist is for owner
 * surfaces only — signed-in consumers must still clear the public-preview API wall.
 * OAI header dual-read is retired by default — only honored when
 * AMMOSYNC_OWNER_AUTH_OAI_FALLBACK is exactly the string "ENABLED".
 * Default is DISABLED (unset). Never treated as enabled by case variants.
 * In PRODUCTION runtime (or NODE_ENV=production) it stays off unless that
 * exact explicit value is set.
 */
export function isOwnerAuthOaiFallbackEnabled(
  environment: Record<string, unknown>,
): boolean {
  const configured = environment.AMMOSYNC_OWNER_AUTH_OAI_FALLBACK;
  // Fail closed: exact string match only — no trim/case folding.
  if (configured !== "ENABLED") return false;

  const runtime = String(environment.AMMOSYNC_RUNTIME_MODE ?? "").trim().toUpperCase();
  const nodeEnv = String(environment.NODE_ENV ?? "").trim().toLowerCase();
  const isProduction = runtime === "PRODUCTION" || nodeEnv === "production";
  // Explicit ENABLED is required in every mode, including production.
  // (configured === "ENABLED" already enforced above.)
  void isProduction;
  return true;
}

export async function resolveAuthenticatedEmailFromRequest(
  request: Request,
  environment: Record<string, unknown>,
): Promise<string | null> {
  const claims = await readOwnerSessionFromCookieHeader(
    request.headers.get("cookie"),
    environment,
  );
  if (claims?.email) {
    return claims.email;
  }
  if (!isOwnerAuthOaiFallbackEnabled(environment)) return null;
  const fallback = request.headers.get("oai-authenticated-user-email");
  if (fallback && isOwnerAllowlistedEmail(fallback, environment)) {
    return fallback;
  }
  return fallback;
}
