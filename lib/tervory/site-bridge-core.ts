export type TervoryBridgeOwner = { id: string; email: string; displayName: string };
import { TervoryHttpError } from "./error.ts";
import { allowedApiRoute, apiError, readBoundedBody, TERVORY_JSON_LIMIT } from "./site-bridge-http.ts";
import { TERVORY_MAX_MULTIPART_BYTES, TERVORY_MAX_SOURCE_BYTES } from "./contracts.ts";

function endpointOrigin(value: string, allowLoopbackForTests = false): string {
  const url = new URL(value);
  const loopback = ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(allowLoopbackForTests && url.protocol === "http:" && loopback))
    || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Tervory endpoint must be an HTTPS origin (HTTP is allowed only in explicit loopback tests)");
  }
  return url.origin;
}
/** SERVER-ONLY adapter. Never import into a client component or expose the shared key. */
export function createTervorySiteBridge(options: {
  engineOrigin: string;
  siteOrigin: string;
  apiToken: string;
  expectedOwnerId: string;
  requireOwner: (request: Request) => Promise<TervoryBridgeOwner | null>;
  fetcher?: typeof fetch;
  timeoutMilliseconds?: number;
  allowLoopbackForTests?: boolean;
}) {
  const engineOrigin = endpointOrigin(options.engineOrigin, options.allowLoopbackForTests), siteOrigin = endpointOrigin(options.siteOrigin, options.allowLoopbackForTests);
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(options.apiToken) || !options.expectedOwnerId) throw new Error("Tervory server credentials and owner identity are required");
  const timeout = options.timeoutMilliseconds ?? 120000;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120000) throw new Error("Invalid bridge timeout");
  const fetcher = options.fetcher ?? fetch;
  return async (request: Request): Promise<Response> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      let owner: TervoryBridgeOwner | null;
      try { owner = await options.requireOwner(request); }
      catch (error) {
        const status = error && typeof error === "object" && "status" in error ? error.status : null;
        if (status === 401 || status === 403) throw new TervoryHttpError(status, "TERVORY_OWNER_REQUIRED", "Authenticated owner access is required.");
        throw error;
      }
      if (!owner) throw new TervoryHttpError(401, "TERVORY_AUTHENTICATION_REQUIRED", "Authenticated owner access is required.");
      if (owner.id !== options.expectedOwnerId) throw new TervoryHttpError(403, "TERVORY_OWNER_REQUIRED", "Tervory is restricted to its owner.");
      if (request.method !== "GET" && request.headers.get("origin") !== siteOrigin) {
        throw new TervoryHttpError(403, "TERVORY_CROSS_ORIGIN_WRITE_BLOCKED", "Cross-origin writes are not allowed.");
      }
      const url = new URL(request.url);
      const prefix = "/api/tervory/";
      const path = url.pathname.startsWith(prefix) ? "/v1/" + url.pathname.slice(prefix.length) : "";
      if (!allowedApiRoute(path, request.method)) throw new TervoryHttpError(404, "TERVORY_ROUTE_NOT_FOUND", "Endpoint not found.");
      const controller = new AbortController();
      const abort = () => controller.abort();
      if (request.signal.aborted) controller.abort();
      request.signal.addEventListener("abort", abort, { once: true });
      timer = setTimeout(abort, timeout);
      try {
        const headers = new Headers({ authorization: "Bearer " + options.apiToken });
        const type = request.headers.get("content-type");
        if (type) headers.set("content-type", type);
        const body = request.method === "GET" ? undefined :
          await readBoundedBody({ headers: request.headers, body: request.body, signal: controller.signal }, path === "/v1/source-files" ? TERVORY_MAX_MULTIPART_BYTES : TERVORY_JSON_LIMIT);
        const response = await fetcher(engineOrigin + path + url.search, {
          method: request.method, headers, body: body as BodyInit | undefined,
          redirect: "manual", signal: controller.signal,
        });
        // workerd supports manual/follow, but rejects the Fetch "error" mode.
        // Never follow or pass through a redirect carrying the shared credential.
        if (response.status >= 300 && response.status < 400) {
          await response.body?.cancel();
          throw new TervoryHttpError(502, "TERVORY_BACKEND_REDIRECT_BLOCKED", "The engine returned an unexpected redirect.");
        }
        // Keep timeout and byte limits active while consuming the response, not just its headers.
        // fetch may decompress a proxy response, so count decoded bytes rather than compressed Content-Length.
        let bytes = await readBoundedBody({ headers: new Headers(), body: response.body, signal: controller.signal }, TERVORY_MAX_SOURCE_BYTES + 128 * 1024);
        if (path === "/v1/overview" && response.ok) {
          const overview: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
          if (!overview || typeof overview !== "object" || Array.isArray(overview)) throw new Error("TERVORY_OVERVIEW_INVALID");
          const result = { ...overview } as Record<string, unknown>;
          delete result.cloudWorker;
          result.owner = { displayName: owner.displayName };
          result.processingRuntime = { writeAuthority: "VPS", heartbeatVerified: false };
          bytes = new TextEncoder().encode(JSON.stringify(result));
        }
        const returnedHeaders = new Headers({
          "cache-control": "private, no-store", "x-content-type-options": "nosniff",
        });
        for (const name of ["content-type", "content-disposition", "etag", "x-request-id", "retry-after"]) {
          const value = response.headers.get(name);
          if (value) returnedHeaders.set(name, value);
        }
        returnedHeaders.set("content-length", String(bytes.byteLength));
        return new Response(bytes as BodyInit, { status: response.status, headers: returnedHeaders });
      } finally { request.signal.removeEventListener("abort", abort); }
    } catch (error) { return apiError(error); }
    finally { if (timer !== undefined) clearTimeout(timer); }
  };
}
