import {
  assertLoginCsrf,
  buildCsrfSetCookie,
  csrfFailResponse,
  mintCsrfToken,
} from "@/lib/auth/csrf";
import { completePasswordReset, MIN_PASSWORD_LEN } from "@/lib/auth/password-reset";
import { applyAuthPageSecurityHeaders } from "@/lib/auth/security-headers";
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
  const body = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="robots" content="noindex,nofollow"/>
  <title>Reset password · Client Portal</title>
  <link rel="stylesheet" href="/fonts/sign-in.css"/>
  <style>
    :root {
      --ink: #100e0c; --card: #1c1713; --line: #302822;
      --bone: #f3ebe3; --muted: #b5a394; --copper: #c4845a; --white: #ffffff;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0; min-height: 100%; background: var(--ink); color: var(--bone);
      font-family: Inter, "Avenir Next", "Segoe UI", Arial, sans-serif;
    }
    .shell { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 48px 24px; }
    .card {
      width: 420px; max-width: 100%; background: var(--card); border: 1px solid var(--line);
      border-radius: 16px; box-shadow: 0 16px 40px rgba(0,0,0,0.35); padding: 36px 32px;
      display: flex; flex-direction: column; gap: 16px;
    }
    .logo-slot { width: 168px; height: 40px; border: 1.5px dashed var(--copper); border-radius: 6px; }
    h1 { margin: 0; font-size: 24px; font-weight: 700; color: var(--bone); }
    .sub { margin: 0; font-size: 14px; color: var(--muted); line-height: 1.45; }
    label { display: block; font-size: 13px; color: var(--bone); margin-bottom: 6px; }
    input[type=password] {
      width: 100%; min-height: 44px; border-radius: 10px; border: 1px solid var(--line);
      padding: 0 12px; background: var(--white); color: #100e0c; font-size: 14px;
    }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; width: 100%; min-height: 48px;
      border-radius: 10px; border: none; background: var(--copper); color: #100e0c;
      font-size: 14px; font-weight: 600; cursor: pointer; font-family: inherit;
    }
    .ghost { background: transparent; border: none; color: var(--muted); font-size: 13px; text-align: center; text-decoration: none; }
    .alert { background: #fff5f3; color: #b42318; border-radius: 10px; padding: 12px; font-size: 13px; }
  </style>
</head>
<body>
  <div class="shell"><div class="card">${bodyInner}</div></div>
</body>
</html>`;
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
      ? `<div class="alert" role="alert">That password could not be saved. Choose another and try again.</div>`
      : error === "expired"
        ? `<div class="alert" role="alert">This reset link is invalid or expired.</div>`
        : "";

  const inner = `
    <div class="logo-slot" aria-hidden="true" data-logo-slot="true"></div>
    <h1>Client Portal</h1>
    <p class="sub">Choose a new password for your Client Portal account. Minimum ${MIN_PASSWORD_LEN} characters.</p>
    ${err}
    <form method="post" action="/auth/sign-in/reset">
      ${csrfField}
      <input type="hidden" name="token" value="${escapeHtmlAttr(token)}"/>
      <input type="hidden" name="return_to" value="${escapeHtmlAttr(returnTo)}"/>
      <div>
        <label for="password">New password</label>
        <input id="password" name="password" type="password" autocomplete="new-password" required minlength="${MIN_PASSWORD_LEN}" maxlength="200"/>
      </div>
      <button type="submit" class="btn" data-testid="reset-confirm">Save new password</button>
    </form>
    <a class="ghost" href="/auth/sign-in?return_to=${encodeURIComponent(returnTo)}">Cancel</a>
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
  if (!csrfGate.ok) return csrfFailResponse();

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
      return Response.json(
        { code: result.code, message: result.message },
        { status: 429, headers },
      );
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
