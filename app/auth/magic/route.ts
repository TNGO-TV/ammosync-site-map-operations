import { assertLoginCsrf, csrfFailResponse, mintCsrfToken, buildCsrfSetCookie } from "@/lib/auth/csrf";
import { consumeMagicLink } from "@/lib/auth/magic-link";
import { clientIpForRateLimit, consumeRateLimit } from "@/lib/auth/rate-limit";
import { applyAuthPageSecurityHeaders } from "@/lib/auth/security-headers";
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

  const body = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="robots" content="noindex,nofollow"/>
  <title>Confirm sign-in · Client Portal</title>
  <link rel="stylesheet" href="/fonts/sign-in.css"/>
  <style>
    :root {
      --ink: #100e0c;
      --card: #1c1713;
      --line: #302822;
      --bone: #f3ebe3;
      --muted: #b5a394;
      --copper: #c4845a;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0; min-height: 100%;
      background: var(--ink);
      color: var(--bone);
      font-family: Inter, "Avenir Next", "Segoe UI", Arial, sans-serif;
    }
    .shell {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 48px 24px;
    }
    .card {
      width: 420px; max-width: 100%;
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 16px;
      box-shadow: 0 16px 40px rgba(0,0,0,0.35);
      padding: 36px 32px;
      display: flex; flex-direction: column; gap: 16px;
    }
    .logo-slot {
      width: 168px; height: 40px;
      border: 1.5px dashed var(--copper);
      border-radius: 6px;
    }
    h1 {
      margin: 0;
      font-size: 24px; font-weight: 700;
      color: var(--bone);
    }
    .sub {
      margin: 0;
      font-size: 14px; color: var(--muted); line-height: 1.45;
    }
    .btn {
      display: inline-flex; align-items: center; justify-content: center;
      width: 100%; min-height: 48px;
      border-radius: 10px; border: none;
      background: var(--copper); color: #100e0c;
      font-size: 14px; font-weight: 600;
      cursor: pointer; font-family: inherit;
    }
    .ghost {
      background: transparent; border: none; color: var(--muted);
      font-size: 13px; cursor: pointer; font-family: inherit;
      text-align: center; text-decoration: none;
    }
  </style>
</head>
<body>
  <div class="shell">
    <div class="card">
      <div class="logo-slot" aria-hidden="true" data-logo-slot="true"></div>
      <h1>Client Portal</h1>
      <p class="sub">Confirm to finish signing in with your magic link. This step protects your account.</p>
      <form method="post" action="/auth/magic">
        ${csrfField}
        <input type="hidden" name="token" value="${escapeHtmlAttr(token)}"/>
        <input type="hidden" name="return_to" value="${escapeHtmlAttr(returnTo)}"/>
        <button type="submit" class="btn" data-testid="magic-confirm">Confirm sign-in</button>
      </form>
      <a class="ghost" href="/auth/sign-in?return_to=${encodeURIComponent(returnTo)}">Cancel</a>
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
    return csrfFailResponse();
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
      return Response.json(
        { code: "AUTH_RATE_LIMITED", message: "Too many attempts. Try again later." },
        { status: 429, headers },
      );
    }
  } catch {
    return Response.json(
      { code: "AUTH_STORE_UNAVAILABLE", message: "Sign-in is temporarily unavailable." },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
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
