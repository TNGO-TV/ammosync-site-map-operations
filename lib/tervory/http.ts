import { getOwnerUser } from "@/lib/owner-user";
import { isTervoryOwnerEmail } from "@/lib/tervory/access";
import { TervoryHttpError } from "@/lib/tervory/error";

export { TervoryHttpError } from "@/lib/tervory/error";

export type TervoryOwner = {
  id: string;
  email: string;
  displayName: string;
};

export async function requireTervoryOwner(): Promise<TervoryOwner> {
  const user = await getOwnerUser();
  if (!user) {
    throw new TervoryHttpError(401, "TERVORY_AUTHENTICATION_REQUIRED", "Tervory requires an authenticated owner identity.");
  }
  if (!isTervoryOwnerEmail(user.email)) {
    throw new TervoryHttpError(403, "TERVORY_OWNER_REQUIRED", "Tervory is restricted to its owner.");
  }
  return { id: user.userId, email: user.email.trim().toLowerCase(), displayName: user.displayName };
}

export function requireTervorySameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    throw new TervoryHttpError(403, "TERVORY_CROSS_ORIGIN_WRITE_BLOCKED", "Cross-origin Tervory writes are not allowed.");
  }
}

export function requireTervoryJson(request: Request): void {
  requireTervorySameOrigin(request);
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    throw new TervoryHttpError(415, "TERVORY_JSON_REQUIRED", "Use application/json.");
  }
}

export function requireTervoryMultipart(request: Request, maximumBytes: number): void {
  requireTervorySameOrigin(request);
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("multipart/form-data;") || !contentType.includes("boundary=")) {
    throw new TervoryHttpError(415, "TERVORY_MULTIPART_REQUIRED", "Use multipart/form-data.");
  }
  const advertisedLength = request.headers.get("content-length");
  if (!advertisedLength || !/^[1-9][0-9]{0,8}$/u.test(advertisedLength)) {
    throw new TervoryHttpError(411, "TERVORY_CONTENT_LENGTH_REQUIRED", "A bounded content length is required.");
  }
  const byteLength = Number(advertisedLength);
  if (!Number.isSafeInteger(byteLength) || byteLength > maximumBytes) {
    throw new TervoryHttpError(413, "TERVORY_SOURCE_TOO_LARGE", "The ATF source file exceeds the upload limit.");
  }
}

export async function readTervoryJson(request: Request): Promise<Record<string, unknown>> {
  const source = await request.text();
  if (source.length > 32_768) {
    throw new TervoryHttpError(413, "TERVORY_JSON_TOO_LARGE", "The request body is too large.");
  }
  try {
    const value = JSON.parse(source) as unknown;
    if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("not an object");
    return value as Record<string, unknown>;
  } catch {
    throw new TervoryHttpError(400, "TERVORY_INVALID_JSON", "The request body must be a JSON object.");
  }
}

export function assertTervoryKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
  const unexpected = Object.keys(value).find((key) => !allowed.includes(key));
  if (unexpected) {
    throw new TervoryHttpError(400, "TERVORY_UNEXPECTED_FIELD", `Unexpected field: ${unexpected}`);
  }
}

export function tervoryJson(value: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("cache-control", "private, no-store");
  headers.set("x-content-type-options", "nosniff");
  return Response.json(value, { ...init, headers });
}

export function tervoryError(error: unknown, requestId: string): Response {
  const known = error instanceof TervoryHttpError;
  const status = known ? error.status : 503;
  return tervoryJson({
    code: known ? error.code : "TERVORY_UNAVAILABLE",
    message: known ? error.message : "Tervory is temporarily unavailable.",
    requestId,
  }, { status, headers: { "x-request-id": requestId } });
}
