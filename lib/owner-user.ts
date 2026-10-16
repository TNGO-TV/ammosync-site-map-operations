import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getD1 } from "@/db";
import { ensureAuthTables, getLocalSessionEpoch } from "@/lib/auth/store";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { sessionGrantsOwnerPrivilege } from "@/lib/auth/owner-session-gate";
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
  type AuthSessionMethod,
  type OwnerGoogleSessionClaims,
} from "@/lib/owner-google-session";

export type OwnerAuthProvider = "google" | "oai-headers";

/**
 * Verified identity session (cookie). Holding this does NOT imply owner
 * privilege or audience membership. Owner requires sessionMethod==="google"
 * plus allowlist.
 */
export type GoogleIdentity = {
  userId: string;
  displayName: string;
  email: string;
  fullName: string | null;
  authProvider: OwnerAuthProvider;
  sessionMethod: AuthSessionMethod;
};

/** Allowlisted owner via Google session method only (OAI only if explicitly ENABLED). */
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
    sessionMethod: claims.method,
  };
}

async function localSessionEpochStillValid(
  claims: OwnerGoogleSessionClaims,
): Promise<boolean> {
  if (claims.method === "google") return true;
  try {
    const db = getD1();
    await ensureAuthTables(db);
    const epoch = await getLocalSessionEpoch(db, claims.email);
    const sv = typeof claims.sv === "number" ? claims.sv : 0;
    return sv === epoch;
  } catch {
    // Fail closed for local sessions when the store is unavailable.
    return false;
  }
}

async function readGoogleSessionClaims(
  environment: Record<string, unknown>,
): Promise<OwnerGoogleSessionClaims | null> {
  let token: string | undefined;
  let claims: OwnerGoogleSessionClaims | null;
  try {
    const jar = await cookies();
    token = jar.get(OWNER_SESSION_COOKIE)?.value;
    claims = await verifyOwnerSessionToken(token, environment);
  } catch {
    const requestHeaders = await headers();
    claims = await readOwnerSessionFromCookieHeader(
      requestHeaders.get("cookie"),
      environment,
    );
  }
  if (!claims) return null;
  if (!(await localSessionEpochStillValid(claims))) return null;
  return claims;
}

/**
 * Any verified identity session (cookie), without owner allowlist.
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
 * Owner privilege: Google session method + allowlist only.
 * Magic-link / password sessions never grant owner even for allowlisted emails.
 * ChatGPT / OAI dual-read is retired: only when AMMOSYNC_OWNER_AUTH_OAI_FALLBACK
 * is explicitly ENABLED, accept oai-authenticated-user-* request headers.
 */
export async function getOwnerUserFromGoogleSession(
  environment: Record<string, unknown> = getServerEnvironment(),
): Promise<OwnerUser | null> {
  const identity = await getGoogleIdentity(environment);
  if (!identity) return null;
  if (!sessionGrantsOwnerPrivilege(
    { method: identity.sessionMethod, email: identity.email },
    environment,
  )) {
    return null;
  }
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
    // OAI soak path is not a Google session; keep it off the google-method gate.
    sessionMethod: "google",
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
