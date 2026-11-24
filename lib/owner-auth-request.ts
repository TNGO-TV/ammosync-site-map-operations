import { isOwnerAllowlistedEmail } from "./owner-allowlist.ts";
import { readOwnerSessionFromCookieHeader } from "./owner-google-session.ts";

/**
 * Authenticated email for Worker / Request gates (no next/headers).
 * Prefer any verified Google session cookie. Owner allowlist is for owner
 * surfaces only — signed-in consumers must still clear the public-preview API wall.
 * OAI header dual-read is retired by default — only honored when
 * AMMOSYNC_OWNER_AUTH_OAI_FALLBACK is exactly the string "ENABLED".
 * Default is DISABLED (unset). Never treated as enabled by case variants.
 * Production still requires that exact explicit value (no implicit enable).
 */
export function isOwnerAuthOaiFallbackEnabled(
  environment: Record<string, unknown>,
): boolean {
  // Fail closed: exact string match only — no trim/case folding.
  // Do not read AMMOSYNC_RUNTIME_MODE here (owned solely by readiness.ts).
  return environment.AMMOSYNC_OWNER_AUTH_OAI_FALLBACK === "ENABLED";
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
