import { verifyCsrfToken, readCsrfFromCookieHeader } from "@/lib/auth/csrf";
import { requestMagicOrResetLink } from "@/lib/auth/magic-link";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { safeRelativeReturnPath } from "@/lib/owner-auth-paths";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const environment = getServerEnvironment();
  const contentType = request.headers.get("content-type") || "";
  let email = "";
  let returnTo = "/";
  let csrf = "";

  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    email = typeof body?.email === "string" ? body.email : "";
    returnTo = typeof body?.return_to === "string" ? body.return_to : "/";
    csrf = typeof body?.csrf === "string" ? body.csrf : "";
  } else {
    const form = await request.formData().catch(() => null);
    email = String(form?.get("email") ?? "");
    returnTo = String(form?.get("return_to") ?? "/");
    csrf = String(form?.get("csrf") ?? "");
  }

  if (!(await verifyCsrfToken(csrf, environment))) {
    return Response.json(
      { code: "AUTH_CSRF", message: "Sign-in form expired. Refresh and try again." },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }
  const cookieCsrf = readCsrfFromCookieHeader(request.headers.get("cookie"));
  if (cookieCsrf && cookieCsrf !== csrf) {
    return Response.json(
      { code: "AUTH_CSRF", message: "Sign-in form expired. Refresh and try again." },
      { status: 403, headers: { "cache-control": "private, no-store" } },
    );
  }

  const result = await requestMagicOrResetLink({
    request,
    environment,
    email,
    purpose: "magic_link",
    returnTo,
  });

  const safeReturn = safeRelativeReturnPath(returnTo);
  const wantsHtml = (request.headers.get("accept") || "").includes("text/html");

  if (!result.ok) {
    const headers: Record<string, string> = { "cache-control": "private, no-store" };
    if (result.retryAfterSeconds) headers["retry-after"] = String(result.retryAfterSeconds);
    if (wantsHtml && result.code === "AUTH_EMAIL_NOT_CONFIGURED") {
      const params = new URLSearchParams({
        view: "magic",
        error: "email_config",
        return_to: safeReturn,
      });
      return new Response(null, { status: 303, headers: { ...headers, location: `/auth/sign-in?${params}` } });
    }
    return Response.json(
      { code: result.code, message: result.message },
      { status: result.status, headers },
    );
  }

  if (wantsHtml) {
    const params = new URLSearchParams({ view: "sent", return_to: safeReturn });
    return new Response(null, {
      status: 303,
      headers: { location: `/auth/sign-in?${params}`, "cache-control": "private, no-store" },
    });
  }
  return Response.json(
    { ok: true, message: result.message },
    { status: 200, headers: { "cache-control": "private, no-store" } },
  );
}
