import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { isOwnerAllowlistedEmail } from "@/lib/owner-allowlist";
import {
  isOwnerAuthOaiFallbackEnabled,
  resolveAuthenticatedEmailFromRequest,
} from "@/lib/owner-auth-request";
import {
  ownerSignInPath,
  ownerSignOutPath,
  safeRelativeReturnPath,
} from "@/lib/owner-auth-paths";
import {
  OWNER_SESSION_COOKIE,
  readOwnerSessionFromCookieHeader,
  verifyOwnerSessionToken,
  type OwnerGoogleSessionClaims,
} from "@/lib/owner-google-session";

export type OwnerAuthProvider = "google" | "oai-headers";

/**
 * Verified Google identity (or retired OAI-shaped identity when explicitly enabled).
 * Holding this does NOT imply owner privilege or audience membership.
 */
export type GoogleIdentity = {
  userId: string;
  displayName: string;
  email: string;
  fullName: string | null;
  authProvider: OwnerAuthProvider;
};

/** Allowlisted owner (Google session; OAI only if explicitly ENABLED). */
export type OwnerUser = GoogleIdentity;

export {
  isOwnerAuthOaiFallbackEnabled,
  resolveAuthenticatedEmailFromRequest,
  ownerSignInPath,
  ownerSignOutPath,
  safeRelativeReturnPath,
};

function identityFromGoogleClaims(claims: OwnerGoogleSessionClaims): GoogleIdentity {
  return {
    userId: `google:${claims.sub}`,
    displayName: claims.name || claims.email,
    email: claims.email,
    fullName: claims.name || null,
    authProvider: "google",
  };
}

async function readGoogleSessionClaims(
  environment: Record<string, unknown>,
): Promise<OwnerGoogleSessionClaims | null> {
  let token: string | undefined;
  try {
    const jar = await cookies();
    token = jar.get(OWNER_SESSION_COOKIE)?.value;
  } catch {
    const requestHeaders = await headers();
    return readOwnerSessionFromCookieHeader(
      requestHeaders.get("cookie"),
      environment,
    );
  }
  return verifyOwnerSessionToken(token, environment);
}

/**
 * Any verified Google identity session (cookie), without owner allowlist.
 * Does not include OAI header fallback — that remains owner-soak only when
 * AMMOSYNC_OWNER_AUTH_OAI_FALLBACK is explicitly ENABLED.
 */
export async function getGoogleIdentity(
  environment: Record<string, unknown> = getServerEnvironment(),
): Promise<GoogleIdentity | null> {
  const claims = await readGoogleSessionClaims(environment);
  if (!claims) return null;
  return identityFromGoogleClaims(claims);
}

/**
 * Prefer Google session cookie **and** owner allowlist. ChatGPT / OAI
 * dual-read is retired: only when AMMOSYNC_OWNER_AUTH_OAI_FALLBACK is
 * explicitly ENABLED, accept oai-authenticated-user-* request headers.
 */
export async function getOwnerUserFromGoogleSession(
  environment: Record<string, unknown> = getServerEnvironment(),
): Promise<OwnerUser | null> {
  const identity = await getGoogleIdentity(environment);
  if (!identity) return null;
  if (!isOwnerAllowlistedEmail(identity.email, environment)) return null;
  return identity;
}

/** Retired OAI header reader (no chatgpt-auth). Used only when explicitly ENABLED. */
async function readOaiOwnerIdentityFromHeaders(): Promise<OwnerUser | null> {
  const requestHeaders = await headers();
  const userId = requestHeaders.get("oai-authenticated-user-id");
  const email = requestHeaders.get("oai-authenticated-user-email");
  if (!userId || !email) return null;
  const encodedFullName = requestHeaders.get("oai-authenticated-user-full-name");
  const encoding = requestHeaders.get("oai-authenticated-user-full-name-encoding");
  let fullName: string | null = null;
  if (encodedFullName && encoding === "percent-encoded-utf-8") {
    try {
      fullName = decodeURIComponent(encodedFullName);
    } catch {
      fullName = null;
    }
  }
  return {
    userId,
    displayName: fullName ?? email,
    email: email.trim().toLowerCase(),
    fullName,
    authProvider: "oai-headers",
  };
}

export async function getOwnerUser(): Promise<OwnerUser | null> {
  const environment = getServerEnvironment();
  const googleUser = await getOwnerUserFromGoogleSession(environment);
  if (googleUser) return googleUser;

  if (!isOwnerAuthOaiFallbackEnabled(environment)) return null;
  return readOaiOwnerIdentityFromHeaders();
}

export async function requireOwnerUser(returnTo: string): Promise<OwnerUser> {
  const user = await getOwnerUser();
  if (user) return user;
  redirect(ownerSignInPath(returnTo));
}
