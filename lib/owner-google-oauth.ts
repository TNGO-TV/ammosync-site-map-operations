import { safeRelativeReturnPath } from "@/lib/owner-auth-paths";
import {
  buildOwnerSessionClearCookie,
  buildOwnerSessionSetCookie,
  signOAuthState,
  signOwnerSessionToken,
  verifyOAuthState,
} from "@/lib/owner-google-session";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export type GoogleOAuthConfig = {
  clientId: string;
  clientSecret: string;
};

export function readGoogleOAuthConfig(
  environment: Record<string, unknown>,
): GoogleOAuthConfig | null {
  const clientId = environment.GOOGLE_CLIENT_ID;
  const clientSecret = environment.GOOGLE_CLIENT_SECRET;
  if (typeof clientId !== "string" || typeof clientSecret !== "string") return null;
  const id = clientId.trim();
  const secret = clientSecret.trim();
  if (id.length < 8 || id.length > 256) return null;
  if (secret.length < 8 || secret.length > 256) return null;
  return { clientId: id, clientSecret: secret };
}

export function oauthCallbackUrl(requestUrl: string): string {
  const url = new URL(requestUrl);
  return `${url.origin}/auth/callback`;
}

export async function beginGoogleOwnerSignIn(input: {
  request: Request;
  environment: Record<string, unknown>;
  returnTo: string;
}): Promise<Response> {
  const config = readGoogleOAuthConfig(input.environment);
  if (!config || typeof input.environment.AUTH_SECRET !== "string") {
    return Response.json(
      {
        code: "OWNER_AUTH_NOT_CONFIGURED",
        message: "Owner Google OAuth is not configured yet (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, AUTH_SECRET).",
      },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }

  const returnTo = safeRelativeReturnPath(input.returnTo);
  const nonce = crypto.randomUUID();
  const state = await signOAuthState(
    { returnTo, nonce, iat: Math.floor(Date.now() / 1000) },
    input.environment,
  );
  if (!state) {
    return Response.json(
      { code: "OWNER_AUTH_NOT_CONFIGURED", message: "AUTH_SECRET is missing or invalid." },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }

  const authUrl = new URL(GOOGLE_AUTH_URL);
  authUrl.searchParams.set("client_id", config.clientId);
  authUrl.searchParams.set("redirect_uri", oauthCallbackUrl(input.request.url));
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("access_type", "online");
  authUrl.searchParams.set("prompt", "select_account");

  return new Response(null, {
    status: 302,
    headers: {
      location: authUrl.toString(),
      "cache-control": "private, no-store",
    },
  });
}

export async function completeGoogleOwnerSignIn(input: {
  request: Request;
  environment: Record<string, unknown>;
}): Promise<Response> {
  const url = new URL(input.request.url);
  const error = url.searchParams.get("error");
  if (error) {
    const deniedState = await verifyOAuthState(url.searchParams.get("state"), input.environment);
    return redirectGoogleSignInFailed(deniedState?.returnTo);
  }

  const config = readGoogleOAuthConfig(input.environment);
  if (!config || typeof input.environment.AUTH_SECRET !== "string") {
    return htmlStatus(
      503,
      "Owner Google OAuth is not configured yet.",
      "OWNER_AUTH_NOT_CONFIGURED",
    );
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const verifiedState = await verifyOAuthState(state, input.environment);
  if (!code || !verifiedState) {
    return redirectGoogleSignInFailed(verifiedState?.returnTo);
  }

  const tokenResponse = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: oauthCallbackUrl(input.request.url),
      grant_type: "authorization_code",
    }),
  });
  if (!tokenResponse.ok) {
    let googleError = "unknown";
    let googleDescription = "";
    try {
      const body = await tokenResponse.json() as { error?: unknown; error_description?: unknown };
      if (typeof body.error === "string") googleError = body.error.slice(0, 64);
      if (typeof body.error_description === "string") googleDescription = body.error_description.slice(0, 200);
    } catch { /* non-JSON body */ }
    // No secrets, codes or tokens are logged; only Google's error fields and the redirect_uri we sent.
    console.error(JSON.stringify({
      event: "owner_auth_token_exchange_failed",
      status: tokenResponse.status,
      google_error: googleError,
      google_error_description: googleDescription,
      redirect_uri: oauthCallbackUrl(input.request.url),
    }));
    // Keep Client Portal UX from sign-in-v2 Review: send user to the Google-failed frame.
    return redirectGoogleSignInFailed(verifiedState.returnTo);
  }
  const tokenJson = await tokenResponse.json() as { access_token?: unknown };
  if (typeof tokenJson.access_token !== "string" || !tokenJson.access_token) {
    return redirectGoogleSignInFailed(verifiedState.returnTo);
  }

  const userinfoResponse = await fetch(GOOGLE_USERINFO_URL, {
    headers: { authorization: `Bearer ${tokenJson.access_token}` },
    cache: "no-store",
  });
  if (!userinfoResponse.ok) {
    return redirectGoogleSignInFailed(verifiedState.returnTo);
  }
  const profile = await userinfoResponse.json() as {
    sub?: unknown;
    email?: unknown;
    email_verified?: unknown;
    name?: unknown;
  };

  const sub = typeof profile.sub === "string" ? profile.sub.trim() : "";
  const email = typeof profile.email === "string" ? profile.email.trim().toLowerCase() : "";
  const emailVerified = profile.email_verified === true || profile.email_verified === "true";
  const name = typeof profile.name === "string" ? profile.name.trim() : email;

  if (!sub || !email || !emailVerified) {
    return redirectGoogleSignInFailed(verifiedState.returnTo);
  }
  // Issue a Google identity session for every verified account.
  // Owner privilege (allowlist) and audience membership are checked later by
  // getOwnerUser / requireAudienceAccess — not at OAuth complete.

  const sessionToken = await signOwnerSessionToken(
    { sub, email, name: name || email, method: "google" },
    input.environment,
  );
  if (!sessionToken) {
    return htmlStatus(503, "AUTH_SECRET is missing or invalid.", "OWNER_AUTH_NOT_CONFIGURED");
  }

  const returnTo = safeRelativeReturnPath(verifiedState.returnTo);
  return new Response(null, {
    status: 302,
    headers: {
      location: returnTo,
      "set-cookie": buildOwnerSessionSetCookie(sessionToken),
      "cache-control": "private, no-store",
    },
  });
}

export function ownerSignOutResponse(returnTo: string): Response {
  return new Response(null, {
    status: 302,
    headers: {
      location: safeRelativeReturnPath(returnTo),
      "set-cookie": buildOwnerSessionClearCookie(),
      "cache-control": "private, no-store",
    },
  });
}


function redirectGoogleSignInFailed(returnTo?: string): Response {
  const params = new URLSearchParams({ error: "google" });
  const safe = safeRelativeReturnPath(returnTo ?? "/");
  if (safe && safe !== "/") params.set("return_to", safe);
  return new Response(null, {
    status: 302,
    headers: {
      location: `/auth/sign-in?${params.toString()}`,
      "cache-control": "private, no-store",
    },
  });
}

function htmlStatus(status: number, message: string, code: string): Response {
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>${escapeHtml(code)}</title></head><body><h1>${status}</h1><p>${escapeHtml(message)}</p><p><code>${escapeHtml(code)}</code></p><p><a href="/auth/sign-in">Try again</a></p></body></html>`;
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
    },
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
