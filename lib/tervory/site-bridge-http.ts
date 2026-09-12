import { TervoryHttpError } from "./error.ts";

export const TERVORY_JSON_LIMIT = 32768;
export function apiJson(value: unknown, status = 200, requestId = crypto.randomUUID()): Response {
  return Response.json(value, { status, headers: {
    "cache-control": "private, no-store", "x-content-type-options": "nosniff", "x-request-id": requestId,
  } });
}
export function apiError(error: unknown, requestId = crypto.randomUUID()): Response {
  const known = error instanceof TervoryHttpError;
  return apiJson({
    code: known ? error.code : "TERVORY_UNAVAILABLE",
    message: known ? error.message : "Tervory is temporarily unavailable.",
    requestId,
  }, known ? error.status : 503, requestId);
}
export async function readBoundedBody(request: Pick<Request, "headers" | "body"> & { signal?: AbortSignal }, maximum: number): Promise<Uint8Array> {
  const advertised = request.headers.get("content-length");
  if (advertised !== null && (!/^[0-9]+$/.test(advertised) || !Number.isSafeInteger(Number(advertised)))) {
    throw new TervoryHttpError(400, "TERVORY_LENGTH_INVALID", "Invalid content length.");
  }
  if (advertised !== null && Number(advertised) > maximum) {
    throw new TervoryHttpError(413, "TERVORY_BODY_TOO_LARGE", "The request exceeds its upload limit.");
  }
  if (request.headers.get("content-encoding") && request.headers.get("content-encoding") !== "identity") {
    throw new TervoryHttpError(415, "TERVORY_CONTENT_ENCODING_UNSUPPORTED", "Send the original uncompressed request.");
  }
  if (request.signal?.aborted) throw new Error("TERVORY_REQUEST_ABORTED");
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const abort = () => { void reader.cancel().catch(() => {}); };
  request.signal?.addEventListener("abort", abort, { once: true });
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const result = await reader.read();
      if (request.signal?.aborted) throw new Error("TERVORY_REQUEST_ABORTED");
      if (result.done) break;
      length += result.value.byteLength;
      if (length > maximum) {
        void reader.cancel().catch(() => {});
        throw new TervoryHttpError(413, "TERVORY_BODY_TOO_LARGE", "The request exceeds its upload limit.");
      }
      chunks.push(result.value);
    }
  } finally { request.signal?.removeEventListener("abort", abort); reader.releaseLock(); }
  if (advertised !== null && Number(advertised) !== length) {
    throw new TervoryHttpError(400, "TERVORY_LENGTH_MISMATCH", "The body does not match its content length.");
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}
const identifier = "[a-zA-Z0-9:_-]{8,180}";
// Exact existing Site surface; this does not expose the engine's newer research APIs.
export function allowedApiRoute(path: string, method: string): boolean {
  return (method === "GET" && (["/v1/overview", "/v1/registry"].includes(path)
    || new RegExp("^/v1/source-files/" + identifier + "/original$").test(path)))
    || (method === "POST" && (["/v1/source-files", "/v1/reconciliations"].includes(path)
      || new RegExp("^/v1/licenses/" + identifier + "/enrichment$").test(path)
      || new RegExp("^/v1/enrichment/" + identifier + "$").test(path)
      // Forward legacy requests to the real engine's explicit 410 refusal.
      || new RegExp("^/v1/jobs/" + identifier + "/process$").test(path)));
}
