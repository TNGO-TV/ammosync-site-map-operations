import { readBoundedBody } from "./site-bridge-http.ts";

// Invoked only behind the expiring migration-export credential. This verifies
// the website's actual transport without changing cloud write authority.
export async function probeTervoryBackend(environment: {
  TERVORY_ENGINE_ORIGIN?: string;
  TERVORY_ENGINE_API_TOKEN?: string;
}, fetcher: typeof fetch = fetch): Promise<Response> {
  let stage = "configuration";
  const fail = (code: string) => Response.json({ code }, {
    status: 503, headers: { "cache-control": "private, no-store" },
  });
  try {
    const url = new URL(environment.TERVORY_ENGINE_ORIGIN ?? "");
    const token = environment.TERVORY_ENGINE_API_TOKEN ?? "";
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash
      || !/^[A-Za-z0-9_-]{43,128}$/.test(token)) return fail("BACKEND_CONFIGURATION_REQUIRED");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const endpoint = url.origin + "/v1/health";
      stage = "anonymous-fetch";
      const anonymous = await fetcher(endpoint, { redirect: "manual", signal: controller.signal });
      stage = "anonymous-body";
      await anonymous.body?.cancel();
      if (anonymous.status !== 401) return fail("BACKEND_AUTHENTICATION_GUARD_FAILED");
      stage = "authenticated-fetch";
      const authorized = await fetcher(endpoint, {
        headers: { authorization: "Bearer " + token }, redirect: "manual", signal: controller.signal,
      });
      stage = "authenticated-body";
      const bytes = await readBoundedBody({ headers: new Headers(), body: authorized.body, signal: controller.signal }, 4096);
      if (authorized.status !== 200) return fail("BACKEND_AUTHENTICATED_HEALTH_FAILED");
      const health: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (!health || typeof health !== "object" || !("status" in health)
        || (health.status !== "STANDBY" && health.status !== "READY")) return fail("BACKEND_HEALTH_INVALID");
      return Response.json({ status: "SITE_BACKEND_CONNECTIVITY_VERIFIED", anonymousHttp: 401,
        authenticatedHttp: 200, engineStatus: health.status, cloudWriteAuthorityChanged: false,
        checkedAt: new Date().toISOString() }, { headers: { "cache-control": "private, no-store" } });
    } finally { clearTimeout(timer); }
  } catch (error) {
    // This response is available only behind the expiring migration credential.
    // Keep useful runtime diagnostics bounded and redact the shared API secret.
    const token = environment.TERVORY_ENGINE_API_TOKEN ?? "";
    let message = error instanceof Error ? error.message : "Unknown transport failure";
    if (token) message = message.split(token).join("[REDACTED]");
    return Response.json({ code: "BACKEND_CONNECTIVITY_UNAVAILABLE", stage,
      error: message.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 240) }, {
      status: 503, headers: { "cache-control": "private, no-store" },
    });
  }
}
