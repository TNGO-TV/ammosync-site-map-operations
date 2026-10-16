import { verifyCsrfToken, readCsrfFromCookieHeader } from "@/lib/auth/csrf";
import { loginWithPassword } from "@/lib/auth/password-login";
import { getServerEnvironment } from "@/lib/integrations/server-environment";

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

  const result = await loginWithPassword({ request, environment, email, password, returnTo });
  if (!result.ok) {
    const headers: Record<string, string> = { "cache-control": "private, no-store" };
    if (result.retryAfterSeconds) headers["retry-after"] = String(result.retryAfterSeconds);
    const wantsHtml = (request.headers.get("accept") || "").includes("text/html");
    if (wantsHtml && result.code === "AUTH_BAD_CREDENTIALS") {
      const params = new URLSearchParams({ view: "password", error: "password", return_to: returnTo });
      return new Response(null, {
        status: 303,
        headers: { ...headers, location: `/auth/sign-in?${params}` },
      });
    }
    return Response.json(
      { code: result.code, message: result.message },
      { status: result.status, headers },
    );
  }

  const wantsHtml = (request.headers.get("accept") || "").includes("text/html");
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
