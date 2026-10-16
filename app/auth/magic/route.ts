import { assertLoginCsrf, csrfFailResponse, mintCsrfToken, buildCsrfSetCookie } from "@/lib/auth/csrf";
import { authErrorResponse, authSignInHref } from "@/lib/auth/error-pages";
import { consumeMagicLink } from "@/lib/auth/magic-link";
import { clientIpForRateLimit, consumeRateLimit } from "@/lib/auth/rate-limit";
import { applyAuthPageSecurityHeaders } from "@/lib/auth/security-headers";
import { LOGO_PLACEHOLDER_HTML, signInDocument } from "@/lib/auth/sign-in-theme";
import { ensureAuthTables } from "@/lib/auth/store";
import { getD1 } from "@/db";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { safeRelativeReturnPath } from "@/lib/owner-auth-paths";

export const dynamic = "force-dynamic";

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function expiredRedirect(returnTo: string): Response {
  const params = new URLSearchParams({
    view: "expired",
    error: "expired",
    return_to: returnTo,
  });
  const headers = new Headers({
    location: `/auth/sign-in?${params}`,
    "cache-control": "private, no-store",
  });
  applyAuthPageSecurityHeaders(headers);
  return new Response(null, { status: 303, headers });
}

/** GET only renders a confirm page — never consumes the token (login CSRF defense). */
export async function GET(request: Request): Promise<Response> {
  const environment = getServerEnvironment();
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  const returnTo = safeRelativeReturnPath(url.searchParams.get("return_to") ?? "/");

  if (!token || token.length > 200) {
    return expiredRedirect(returnTo);
  }

  try {
    const db = getD1();
    await ensureAuthTables(db);
    const ipLimit = await consumeRateLimit(
      db,
      `magic:consume:ip:${clientIpForRateLimit(request)}`,
      30,
      15 * 60,
    );
    if (!ipLimit.ok) {
      return expiredRedirect(returnTo);
    }
  } catch {
    // Store optional for confirm render; POST will fail closed if unavailable.
  }

  const csrf = await mintCsrfToken(environment);
  const csrfField = csrf
    ? `<input type="hidden" name="csrf" value="${escapeHtmlAttr(csrf)}"/>`
    : "";

  const body = signInDocument({
    title: "Confirm sign-in · Client Portal",
    inner: `
      ${LOGO_PLACEHOLDER_HTML}
      <h1>Confirm sign-in</h1>
      <p class="sub">Confirm to finish signing in to the Client Portal. This step protects your account.</p>
      <div class="body">
        <form method="post" action="/auth/magic">
          ${csrfField}
          <input type="hidden" name="token" value="${escapeHtmlAttr(token)}"/>
          <input type="hidden" name="return_to" value="${escapeHtmlAttr(returnTo)}"/>
          <button type="submit" class="btn btn-primary" data-testid="magic-confirm">Confirm sign-in</button>
        </form>
        <p class="foot"><a class="link link-muted" href="/auth/sign-in?return_to=${encodeURIComponent(returnTo)}">Cancel</a></p>
      </div>`,
  });

  const headers = new Headers({
    "content-type": "text/html; charset=utf-8",
    "cache-control": "private, no-store",
  });
  applyAuthPageSecurityHeaders(headers);
  if (csrf) headers.append("set-cookie", buildCsrfSetCookie(csrf));
  return new Response(body, { status: 200, headers });
}

/** POST consumes the token only after CSRF + same-origin checks. */
export async function POST(request: Request): Promise<Response> {
  const environment = getServerEnvironment();
  const contentType = request.headers.get("content-type") || "";
  let token = "";
  let returnTo = "/";
  let csrf = "";

  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    token = typeof body?.token === "string" ? body.token : "";
    returnTo = typeof body?.return_to === "string" ? body.return_to : "/";
    csrf = typeof body?.csrf === "string" ? body.csrf : "";
  } else {
    const form = await request.formData().catch(() => null);
    token = String(form?.get("token") ?? "");
    returnTo = String(form?.get("return_to") ?? "/");
    csrf = String(form?.get("csrf") ?? "");
  }

  const safeReturn = safeRelativeReturnPath(returnTo);

  const csrfGate = await assertLoginCsrf(request, csrf, environment);
  if (!csrfGate.ok) {
    return csrfFailResponse(request, authSignInHref(safeReturn));
  }

  try {
    const db = getD1();
    await ensureAuthTables(db);
    const ipLimit = await consumeRateLimit(
      db,
      `magic:consume:ip:${clientIpForRateLimit(request)}`,
      20,
      15 * 60,
    );
    if (!ipLimit.ok) {
      const headers = new Headers({
        "cache-control": "private, no-store",
        "retry-after": String(ipLimit.retryAfterSeconds),
      });
      applyAuthPageSecurityHeaders(headers);
      return authErrorResponse(request, {
        status: 429,
        code: "AUTH_RATE_LIMITED",
        message: "Too many attempts. Try again later.",
        retryAfterSeconds: ipLimit.retryAfterSeconds,
        headers,
        signInHref: authSignInHref(safeReturn),
      });
    }
  } catch {
    return authErrorResponse(request, {
      status: 503,
      code: "AUTH_STORE_UNAVAILABLE",
      message: "Sign-in is temporarily unavailable.",
      signInHref: authSignInHref(safeReturn),
    });
  }

  const result = await consumeMagicLink({
    environment,
    token,
    returnTo: safeReturn,
    purpose: "magic_link",
  });

  if (!result.ok) {
    return expiredRedirect(safeReturn);
  }

  const headers = new Headers({
    location: result.returnTo,
    "set-cookie": result.setCookie,
    "cache-control": "private, no-store",
  });
  applyAuthPageSecurityHeaders(headers);
  return new Response(null, { status: 303, headers });
}
