import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getChatGPTUser } from "@/app/chatgpt-auth";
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
} from "@/lib/owner-google-session";

export type OwnerAuthProvider = "google" | "oai-headers";

export type OwnerUser = {
  userId: string;
  displayName: string;
  email: string;
  fullName: string | null;
  authProvider: OwnerAuthProvider;
};

export {
  isOwnerAuthOaiFallbackEnabled,
  resolveAuthenticatedEmailFromRequest,
  ownerSignInPath,
  ownerSignOutPath,
  safeRelativeReturnPath,
};

/**
 * Dual-read soak: prefer app Google session cookie; when
 * AMMOSYNC_OWNER_AUTH_OAI_FALLBACK is not DISABLED (default ENABLED), also
 * accept existing oai-authenticated-user-* headers from chatgpt-auth.
 */
export async function getOwnerUserFromGoogleSession(
  environment: Record<string, unknown> = getServerEnvironment(),
): Promise<OwnerUser | null> {
  let token: string | undefined;
  try {
    const jar = await cookies();
    token = jar.get(OWNER_SESSION_COOKIE)?.value;
  } catch {
    const requestHeaders = await headers();
    const claims = await readOwnerSessionFromCookieHeader(
      requestHeaders.get("cookie"),
      environment,
    );
    if (!claims) return null;
    if (!isOwnerAllowlistedEmail(claims.email, environment)) return null;
    return {
      userId: `google:${claims.sub}`,
      displayName: claims.name || claims.email,
      email: claims.email,
      fullName: claims.name || null,
      authProvider: "google",
    };
  }

  const claims = await verifyOwnerSessionToken(token, environment);
  if (!claims) return null;
  if (!isOwnerAllowlistedEmail(claims.email, environment)) return null;
  return {
    userId: `google:${claims.sub}`,
    displayName: claims.name || claims.email,
    email: claims.email,
    fullName: claims.name || null,
    authProvider: "google",
  };
}

export async function getOwnerUser(): Promise<OwnerUser | null> {
  const environment = getServerEnvironment();
  const googleUser = await getOwnerUserFromGoogleSession(environment);
  if (googleUser) return googleUser;

  if (!isOwnerAuthOaiFallbackEnabled(environment)) return null;

  const oaiUser = await getChatGPTUser();
  if (!oaiUser) return null;
  return {
    userId: oaiUser.userId,
    displayName: oaiUser.displayName,
    email: oaiUser.email.trim().toLowerCase(),
    fullName: oaiUser.fullName,
    authProvider: "oai-headers",
  };
}

export async function requireOwnerUser(returnTo: string): Promise<OwnerUser> {
  const user = await getOwnerUser();
  if (user) return user;
  redirect(ownerSignInPath(returnTo));
}
