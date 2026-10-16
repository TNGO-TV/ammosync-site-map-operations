import { getD1 } from "@/db";
import { bumpLocalSessionEpoch, ensureAuthTables } from "@/lib/auth/store";
import { applyAuthPageSecurityHeaders } from "@/lib/auth/security-headers";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { ownerSignOutResponse } from "@/lib/owner-google-oauth";
import {
  OWNER_SESSION_COOKIE,
  readCookieValue,
  verifyOwnerSessionToken,
} from "@/lib/owner-google-session";
import { safeRelativeReturnPath } from "@/lib/owner-auth-paths";

export const dynamic = "force-dynamic";

async function signOut(request: Request): Promise<Response> {
  const returnTo = safeRelativeReturnPath(
    new URL(request.url).searchParams.get("return_to") ?? "/",
  );
  const environment = getServerEnvironment();
  const raw = readCookieValue(request.headers.get("cookie"), OWNER_SESSION_COOKIE);
  const claims = await verifyOwnerSessionToken(raw, environment);
  if (claims && claims.method !== "google") {
    try {
      const db = getD1();
      await ensureAuthTables(db);
      await bumpLocalSessionEpoch(db, claims.email);
    } catch {
      // Still clear the cookie even if revoke persistence fails.
    }
  }
  const response = ownerSignOutResponse(returnTo);
  const headers = new Headers(response.headers);
  applyAuthPageSecurityHeaders(headers);
  return new Response(response.body, { status: response.status, headers });
}

export async function GET(request: Request): Promise<Response> {
  return signOut(request);
}

export async function POST(request: Request): Promise<Response> {
  return signOut(request);
}
