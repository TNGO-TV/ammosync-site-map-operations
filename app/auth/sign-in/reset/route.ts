import {
  assertLoginCsrf,
  buildCsrfSetCookie,
  csrfFailResponse,
  mintCsrfToken,
} from "@/lib/auth/csrf";
import { authErrorResponse, authSignInHref } from "@/lib/auth/error-pages";
import { completePasswordReset, MIN_PASSWORD_LEN } from "@/lib/auth/password-reset";
import { applyAuthPageSecurityHeaders } from "@/lib/auth/security-headers";
import { LOGO_PLACEHOLDER_HTML, signInDocument } from "@/lib/auth/sign-in-theme";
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

function redirectSignIn(view: string, returnTo: string, error?: string): Response {
  const params = new URLSearchParams({ view, return_to: returnTo });
  if (error) params.set("error", error);
  const headers = new Headers({
    location: `/auth/sign-in?${params}`,
    "cache-control": "private, no-store",
  });
  applyAuthPageSecurityHeaders(headers);
  return new Response(null, { status: 303, headers });
}

function copperPage(bodyInner: string, csrf: string | null): Response {
  const body = signInDocument({ title: "Reset password · Client Portal", inner: bodyInner });
  const headers = new Headers({
    "content-type": "text/html; charset=utf-8",
    "cache-control": "private, no-store",
  });
  applyAuthPageSecurityHeaders(headers);
  if (csrf) headers.append("set-cookie", buildCsrfSetCookie(csrf));
  return new Response(body, { status: 200, headers });
}

/** GET: confirm form only — never consumes the token or bumps sessions. */
export async function GET(request: Request): Promise<Response> {
  const environment = getServerEnvironment();
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  const returnTo = safeRelativeReturnPath(url.searchParams.get("return_to") ?? "/");
  const error = (url.searchParams.get("error") ?? "").toLowerCase();

  if (!token || token.length > 200) {
    return redirectSignIn("forgot", returnTo, "expired");
  }

  const csrf = await mintCsrfToken(environment);
  const csrfField = csrf
    ? `<input type="hidden" name="csrf" value="${escapeHtmlAttr(csrf)}"/>`
    : "";
  const err =
    error === "password"
      ? `<div class="alert" role="alert">That password could not be saved. Choose another and try again.</div><div style="height:20px"></div>`
      : error === "expired"
        ? `<div class="alert" role="alert">This reset link is invalid or expired.</div><div style="height:20px"></div>`
        : "";

  const inner = `
    ${LOGO_PLACEHOLDER_HTML}
    <h1>Choose a new password</h1>
    <p class="sub">For your Client Portal account. Minimum ${MIN_PASSWORD_LEN} characters.</p>
    <div class="body">
      ${err}
      <form method="post" action="/auth/sign-in/reset">
        ${csrfField}
        <input type="hidden" name="token" value="${escapeHtmlAttr(token)}"/>
        <input type="hidden" name="return_to" value="${escapeHtmlAttr(returnTo)}"/>
        <div class="field">
          <label for="password">New password</label>
          <div class="input"><input id="password" name="password" type="password" autocomplete="new-password" required minlength="${MIN_PASSWORD_LEN}" maxlength="200"/></div>
        </div>
        <div style="height:16px"></div>
        <button type="submit" class="btn btn-primary" data-testid="reset-confirm">Save new password</button>
      </form>
      <p class="foot"><a class="link link-muted" href="/auth/sign-in?return_to=${encodeURIComponent(returnTo)}">Cancel</a></p>
    </div>
  `;
  return copperPage(inner, csrf);
}

/** POST: CSRF + purpose-checked consume + set hash + bump epoch. */
export async function POST(request: Request): Promise<Response> {
  const environment = getServerEnvironment();
  const contentType = request.headers.get("content-type") || "";
  let token = "";
  let password = "";
  let returnTo = "/";
  let csrf = "";

  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    token = typeof body?.token === "string" ? body.token : "";
    password = typeof body?.password === "string" ? body.password : "";
    returnTo = typeof body?.return_to === "string" ? body.return_to : "/";
    csrf = typeof body?.csrf === "string" ? body.csrf : "";
  } else {
    const form = await request.formData().catch(() => null);
    token = String(form?.get("token") ?? "");
    password = String(form?.get("password") ?? "");
    returnTo = String(form?.get("return_to") ?? "/");
    csrf = String(form?.get("csrf") ?? "");
  }

  const safeReturn = safeRelativeReturnPath(returnTo);
  const csrfGate = await assertLoginCsrf(request, csrf, environment);
  if (!csrfGate.ok) return csrfFailResponse(request, authSignInHref(safeReturn));

  const result = await completePasswordReset({
    request,
    environment,
    token,
    password,
    returnTo: safeReturn,
  });

  if (!result.ok) {
    if (result.code === "AUTH_RATE_LIMITED") {
      const headers = new Headers({ "cache-control": "private, no-store" });
      if (result.retryAfterSeconds) headers.set("retry-after", String(result.retryAfterSeconds));
      applyAuthPageSecurityHeaders(headers);
      return authErrorResponse(request, {
        status: 429,
        code: result.code,
        message: result.message,
        retryAfterSeconds: result.retryAfterSeconds,
        headers,
        signInHref: authSignInHref(safeReturn),
      });
    }
    const params = new URLSearchParams({
      token,
      return_to: safeReturn,
      error: result.expired ? "expired" : "password",
    });
    const headers = new Headers({
      location: `/auth/sign-in/reset?${params}`,
      "cache-control": "private, no-store",
    });
    applyAuthPageSecurityHeaders(headers);
    return new Response(null, { status: 303, headers });
  }

  const params = new URLSearchParams({
    view: "password",
    return_to: result.returnTo,
  });
  const headers = new Headers({
    location: `/auth/sign-in?${params}`,
    "cache-control": "private, no-store",
  });
  applyAuthPageSecurityHeaders(headers);
  return new Response(null, { status: 303, headers });
}
