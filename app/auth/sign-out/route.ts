import { getD1 } from "@/db";
import {
  assertLoginCsrf,
  buildCsrfSetCookie,
  csrfFailResponse,
  mintCsrfToken,
} from "@/lib/auth/csrf";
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

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** GET never signs out — confirm page with CSRF form POST only. */
export async function GET(request: Request): Promise<Response> {
  const environment = getServerEnvironment();
  const returnTo = safeRelativeReturnPath(
    new URL(request.url).searchParams.get("return_to") ?? "/",
  );
  const csrf = await mintCsrfToken(environment);
  const csrfField = csrf
    ? `<input type="hidden" name="csrf" value="${escapeHtmlAttr(csrf)}"/>`
    : "";

  const body = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="robots" content="noindex,nofollow"/>
  <title>Sign out · Client Portal</title>
  <link rel="stylesheet" href="/fonts/sign-in.css"/>
  <style>
    :root {
      --ink: #100e0c; --card: #1c1713; --line: #302822;
      --bone: #f3ebe3; --muted: #b5a394; --copper: #c4845a;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0; min-height: 100%; background: var(--ink); color: var(--bone);
      font-family: Inter, "Avenir Next", "Segoe UI", Arial, sans-serif;
    }
    .shell { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 48px 24px; }
    .card {
      width: 420px; max-width: 100%; background: var(--card); border: 1px solid var(--line);
      border-radius: 16px; padding: 36px 32px; display: flex; flex-direction: column; gap: 16px;
    }
    .logo-slot { width: 168px; height: 40px; border: 1.5px dashed var(--copper); border-radius: 6px; }
    h1 { margin: 0; font-size: 24px; font-weight: 700; }
    .sub { margin: 0; font-size: 14px; color: var(--muted); line-height: 1.45; }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; width: 100%; min-height: 48px;
      border-radius: 10px; border: none; background: var(--copper); color: #100e0c;
      font-size: 14px; font-weight: 600; cursor: pointer; font-family: inherit;
    }
    .ghost { color: var(--muted); font-size: 13px; text-align: center; text-decoration: none; }
  </style>
</head>
<body>
  <div class="shell">
    <div class="card">
      <div class="logo-slot" aria-hidden="true" data-logo-slot="true"></div>
      <h1>Client Portal</h1>
      <p class="sub">Confirm to sign out of Client Portal on this device.</p>
      <form method="post" action="/auth/sign-out" data-testid="sign-out-form">
        ${csrfField}
        <input type="hidden" name="return_to" value="${escapeHtmlAttr(returnTo)}"/>
        <button type="submit" class="btn" data-testid="sign-out-confirm">Sign out</button>
      </form>
      <a class="ghost" href="${escapeHtmlAttr(returnTo)}">Cancel</a>
    </div>
  </div>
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

/** POST signs out only after CSRF + same-origin checks. */
export async function POST(request: Request): Promise<Response> {
  const environment = getServerEnvironment();
  const contentType = request.headers.get("content-type") || "";
  let returnTo = "/";
  let csrf = "";

  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    returnTo = typeof body?.return_to === "string" ? body.return_to : "/";
    csrf = typeof body?.csrf === "string" ? body.csrf : "";
  } else {
    const form = await request.formData().catch(() => null);
    returnTo = String(form?.get("return_to") ?? new URL(request.url).searchParams.get("return_to") ?? "/");
    csrf = String(form?.get("csrf") ?? "");
  }

  const safeReturn = safeRelativeReturnPath(returnTo);
  const csrfGate = await assertLoginCsrf(request, csrf, environment);
  if (!csrfGate.ok) {
    // Browser forms without a prior CSRF mint land on the confirm page (POST→GET confirm).
    const wantsHtml = (request.headers.get("accept") || "").includes("text/html")
      || !(request.headers.get("content-type") || "").includes("application/json");
    if (wantsHtml) {
      const params = new URLSearchParams({ return_to: safeReturn });
      const headers = new Headers({
        location: `/auth/sign-out?${params}`,
        "cache-control": "private, no-store",
      });
      applyAuthPageSecurityHeaders(headers);
      return new Response(null, { status: 303, headers });
    }
    return csrfFailResponse();
  }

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

  const response = ownerSignOutResponse(safeReturn);
  const headers = new Headers(response.headers);
  applyAuthPageSecurityHeaders(headers);
  return new Response(response.body, { status: response.status, headers });
}
