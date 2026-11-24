import { assertLoginCsrf, csrfFailResponse } from "@/lib/auth/csrf";
import { authErrorResponse, authSignInHref, wantsStyledAuthError } from "@/lib/auth/error-pages";
import { loginWithPassword } from "@/lib/auth/password-login";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { safeRelativeReturnPath } from "@/lib/owner-auth-paths";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const environment = getServerEnvironment();
  const contentType = request.headers.get("content-type") || "";
  let email = "";
  let password = "";
  let returnTo = "/";
  let csrf = "";

  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    email = typeof body?.email === "string" ? body.email : "";
    password = typeof body?.password === "string" ? body.password : "";
    returnTo = typeof body?.return_to === "string" ? body.return_to : "/";
    csrf = typeof body?.csrf === "string" ? body.csrf : "";
  } else {
    const form = await request.formData().catch(() => null);
    email = String(form?.get("email") ?? "");
    password = String(form?.get("password") ?? "");
    returnTo = String(form?.get("return_to") ?? "/");
    csrf = String(form?.get("csrf") ?? "");
  }

  const safeReturn = safeRelativeReturnPath(returnTo);
  const wantsHtml = wantsStyledAuthError(request);
  const csrfGate = await assertLoginCsrf(request, csrf, environment);
  if (!csrfGate.ok) {
    return csrfFailResponse(request, authSignInHref(safeReturn));
  }

  const result = await loginWithPassword({ request, environment, email, password, returnTo });
  if (!result.ok) {
    const headers = new Headers({ "cache-control": "private, no-store" });
    if (result.retryAfterSeconds) headers.set("retry-after", String(result.retryAfterSeconds));
    if (wantsHtml && result.code === "AUTH_BAD_CREDENTIALS") {
      const params = new URLSearchParams({ view: "password", error: "password", return_to: safeReturn });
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
    return new Response(null, {
      status: 303,
      headers: {
        location: result.returnTo,
        "set-cookie": result.setCookie,
        "cache-control": "private, no-store",
      },
    });
  }
  return Response.json(
    { ok: true, return_to: result.returnTo },
    {
      status: 200,
      headers: {
        "set-cookie": result.setCookie,
        "cache-control": "private, no-store",
      },
    },
  );
}
