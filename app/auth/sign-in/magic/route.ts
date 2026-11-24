import { assertLoginCsrf, csrfFailResponse } from "@/lib/auth/csrf";
import { authErrorResponse, authSignInHref, wantsStyledAuthError } from "@/lib/auth/error-pages";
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

  const safeReturn = safeRelativeReturnPath(returnTo);
  const wantsHtml = wantsStyledAuthError(request);
  const csrfGate = await assertLoginCsrf(request, csrf, environment);
  if (!csrfGate.ok) {
    return csrfFailResponse(request, authSignInHref(safeReturn));
  }

  const result = await requestMagicOrResetLink({
    request,
    environment,
    email,
    purpose: "magic_link",
    returnTo,
  });

  if (!result.ok) {
    const headers = new Headers({ "cache-control": "private, no-store" });
    if (result.retryAfterSeconds) headers.set("retry-after", String(result.retryAfterSeconds));
    if (wantsHtml && result.code === "AUTH_EMAIL_NOT_CONFIGURED") {
      const params = new URLSearchParams({
        view: "magic",
        error: "email_config",
        return_to: safeReturn,
      });
      headers.set("location", `/auth/sign-in?${params}`);
      return new Response(null, { status: 303, headers });
    }
    return authErrorResponse(request, {
      status: result.status,
      code: result.code,
      message: result.message,
      retryAfterSeconds: result.retryAfterSeconds,
      headers,
      signInHref: authSignInHref(safeReturn),
    });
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
