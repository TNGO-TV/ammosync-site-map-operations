import { isOwnerAllowlistedEmail } from "./owner-allowlist.ts";
import { readOwnerSessionFromCookieHeader } from "./owner-google-session.ts";

/**
 * Authenticated email for Worker / Request gates (no next/headers).
 * Prefer verified Google owner session cookie. OAI header dual-read is
 * retired by default — only honored when AMMOSYNC_OWNER_AUTH_OAI_FALLBACK
 * is explicitly ENABLED.
 */
export function isOwnerAuthOaiFallbackEnabled(
  environment: Record<string, unknown>,
): boolean {
  const configured = String(environment.AMMOSYNC_OWNER_AUTH_OAI_FALLBACK ?? "DISABLED")
    .trim()
    .toUpperCase();
  return configured === "ENABLED";
}

export async function resolveAuthenticatedEmailFromRequest(
  request: Request,
  environment: Record<string, unknown>,
): Promise<string | null> {
  const claims = await readOwnerSessionFromCookieHeader(
    request.headers.get("cookie"),
    environment,
  );
  if (claims && isOwnerAllowlistedEmail(claims.email, environment)) {
    return claims.email;
  }
  if (!isOwnerAuthOaiFallbackEnabled(environment)) return null;
  return request.headers.get("oai-authenticated-user-email");
}
