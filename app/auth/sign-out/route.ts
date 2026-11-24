import { getD1 } from "@/db";
import {
  assertLoginCsrf,
  buildCsrfSetCookie,
  csrfFailResponse,
  mintCsrfToken,
} from "@/lib/auth/csrf";
import { authSignInHref } from "@/lib/auth/error-pages";
import { bumpLocalSessionEpoch, ensureAuthTables } from "@/lib/auth/store";
import { applyAuthPageSecurityHeaders } from "@/lib/auth/security-headers";
import { LOGO_PLACEHOLDER_HTML, signInDocument } from "@/lib/auth/sign-in-theme";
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

  const body = signInDocument({
    title: "Sign out · Client Portal",
    inner: `
      ${LOGO_PLACEHOLDER_HTML}
      <h1>Sign out</h1>
      <p class="sub">Confirm to sign out of the Client Portal on this device.</p>
      <div class="body">
        <form method="post" action="/auth/sign-out" data-testid="sign-out-form">
          ${csrfField}
          <input type="hidden" name="return_to" value="${escapeHtmlAttr(returnTo)}"/>
          <button type="submit" class="btn btn-primary" data-testid="sign-out-confirm">Sign out</button>
        </form>
        <p class="foot"><a class="link link-muted" href="${escapeHtmlAttr(returnTo)}">Cancel</a></p>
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
    return csrfFailResponse(request, authSignInHref(safeReturn));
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
