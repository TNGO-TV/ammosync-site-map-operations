import { authErrorResponse, wantsStyledAuthError } from "./error-pages.ts";
import { base64Url, constantTimeEqual } from "./crypto.ts";

export const CSRF_COOKIE = "ammosync_csrf";
const CSRF_TTL_SECONDS = 60 * 60 * 2;

function authSecret(environment: Record<string, unknown>): Uint8Array | null {
  const secret = environment.AUTH_SECRET;
  if (typeof secret !== "string") return null;
  const trimmed = secret.trim();
  if (trimmed.length < 32 || trimmed.length > 256) return null;
  return new TextEncoder().encode(trimmed);
}

async function hmac(secret: Uint8Array, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(secret).buffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return base64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}

export async function mintCsrfToken(
  environment: Record<string, unknown>,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<string | null> {
  const secret = authSecret(environment);
  if (!secret) return null;
  const nonce = base64Url(crypto.getRandomValues(new Uint8Array(16)));
  const body = `${nowSeconds}.${nonce}`;
  const sig = await hmac(secret, `ammosync-csrf-v1\n${body}`);
  return `${body}.${sig}`;
}

export async function verifyCsrfToken(
  token: string | null | undefined,
  environment: Record<string, unknown>,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!token || token.length > 512) return false;
  const secret = authSecret(environment);
  if (!secret) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [iatRaw, nonce, sig] = parts;
  const iat = Number(iatRaw);
  if (!Number.isSafeInteger(iat) || !nonce || !sig) return false;
  if (nowSeconds - iat > CSRF_TTL_SECONDS || iat > nowSeconds + 60) return false;
  if (!/^[A-Za-z0-9_-]+$/.test(nonce)) return false;
  const expected = await hmac(secret, `ammosync-csrf-v1\n${iatRaw}.${nonce}`);
  return constantTimeEqual(expected, sig);
}

export function buildCsrfSetCookie(token: string): string {
  return [
    `${CSRF_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    `Max-Age=${CSRF_TTL_SECONDS}`,
  ].join("; ");
}

export function readCsrfFromCookieHeader(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq).trim() === CSRF_COOKIE) return trimmed.slice(eq + 1).trim();
  }
  return null;
}

/**
 * Accept same-origin mutations only: Sec-Fetch-Site=same-origin, or Origin
 * exactly matching the request URL origin. Missing both → reject (cross-site
 * POSTs must not slip through when browsers omit cookies under SameSite=Lax).
 */
export function isSameOriginMutation(request: Request): boolean {
  const site = (request.headers.get("sec-fetch-site") || "").trim().toLowerCase();
  if (site === "same-origin") return true;
  const origin = (request.headers.get("origin") || "").trim();
  if (!origin) return false;
  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export type CsrfGateResult = { ok: true } | { ok: false; reason: "token" | "cookie" | "origin" };

/**
 * Double-submit CSRF: form token must verify, cookie must be present and
 * constant-time equal to the form token, and the request must be same-origin.
 * A missing cookie (typical cross-site POST with SameSite=Lax) is a hard 403.
 */
export async function assertLoginCsrf(
  request: Request,
  formToken: string,
  environment: Record<string, unknown>,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<CsrfGateResult> {
  if (!(await verifyCsrfToken(formToken, environment, nowSeconds))) {
    return { ok: false, reason: "token" };
  }
  const cookieCsrf = readCsrfFromCookieHeader(request.headers.get("cookie"));
  if (!cookieCsrf || !constantTimeEqual(cookieCsrf, formToken)) {
    return { ok: false, reason: "cookie" };
  }
  if (!isSameOriginMutation(request)) {
    return { ok: false, reason: "origin" };
  }
  return { ok: true };
}

export const CSRF_FAIL_BODY = {
  code: "AUTH_CSRF",
  message: "Sign-in form expired. Refresh and try again.",
} as const;

/** JSON for API callers. Browsers and form posts get the 500-style form-expired page. */
export function csrfFailResponse(request?: Request, signInHref = "/auth/sign-in"): Response {
  if (request && wantsStyledAuthError(request)) {
    return authErrorResponse(request, {
      status: 403,
      code: CSRF_FAIL_BODY.code,
      message: CSRF_FAIL_BODY.message,
      signInHref,
    });
  }
  return Response.json(CSRF_FAIL_BODY, {
    status: 403,
    headers: { "cache-control": "private, no-store" },
  });
}
