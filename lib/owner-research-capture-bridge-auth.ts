import { OwnerCaptureHttpError } from "./owner-research-capture-error.ts";
import type { OwnerCaptureServerConfiguration } from "./owner-research-capture-config.ts";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const HEX_64 = /^[0-9a-f]{64}$/u;
const BASE64URL_43 = /^[A-Za-z0-9_-]{43}$/u;
const MAX_BRIDGE_JSON_BYTES = 8_192;
const BRIDGE_CLOCK_SKEW_SECONDS = 90;

export type VerifiedBridgeRequest = {
  requestNonce: string;
  requestTimestamp: number;
  body: Uint8Array;
  bodySha256: string;
};

function arrayBufferBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  if (bytes.buffer instanceof ArrayBuffer) return bytes as Uint8Array<ArrayBuffer>;
  return Uint8Array.from(bytes);
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

export async function captureBridgeSha256Hex(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const digest = await crypto.subtle.digest("SHA-256", arrayBufferBytes(bytes));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmacBase64Url(secret: Uint8Array, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    arrayBufferBytes(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return base64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return mismatch === 0;
}

export function captureBridgeRequestSignaturePayload(input: {
  method: string;
  pathname: string;
  timestamp: number;
  nonce: string;
  bodySha256: string;
}): string {
  return [
    "ammosync-owner-capture-bridge-request-v1",
    input.method,
    input.pathname,
    String(input.timestamp),
    input.nonce,
    input.bodySha256,
  ].join("\n");
}

export function captureBridgeResponseSignaturePayload(input: {
  requestNonce: string;
  status: number;
  timestamp: number;
  bodySha256: string;
}): string {
  return [
    "ammosync-owner-capture-bridge-response-v1",
    input.requestNonce,
    String(input.status),
    String(input.timestamp),
    input.bodySha256,
  ].join("\n");
}

async function readBoundedBody(request: Request, maximumBytes: number): Promise<Uint8Array> {
  const advertised = request.headers.get("content-length");
  let advertisedSize: number | null = null;
  if (advertised !== null) {
    if (!/^(0|[1-9][0-9]{0,8})$/u.test(advertised)) {
      throw new OwnerCaptureHttpError(400, "BRIDGE_CONTENT_LENGTH_INVALID", "The bridge request length is invalid.");
    }
    advertisedSize = Number(advertised);
    if (!Number.isSafeInteger(advertisedSize) || advertisedSize > maximumBytes) {
      throw new OwnerCaptureHttpError(413, "BRIDGE_REQUEST_TOO_LARGE", "The bridge request is too large.");
    }
  }
  const reader = request.body?.getReader();
  if (!reader) {
    if (advertisedSize !== null && advertisedSize !== 0) {
      throw new OwnerCaptureHttpError(400, "BRIDGE_CONTENT_LENGTH_MISMATCH", "The bridge request length does not match its body.");
    }
    return new Uint8Array(0);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maximumBytes) {
        throw new OwnerCaptureHttpError(413, "BRIDGE_REQUEST_TOO_LARGE", "The bridge request is too large.");
      }
      chunks.push(value);
    }
    if (advertisedSize !== null && advertisedSize !== total) {
      throw new OwnerCaptureHttpError(400, "BRIDGE_CONTENT_LENGTH_MISMATCH", "The bridge request length does not match its body.");
    }
    const body = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
      chunk.fill(0);
    }
    return body;
  } catch (error) {
    for (const chunk of chunks) chunk.fill(0);
    try {
      await reader.cancel();
    } catch {
      // The body is already unusable; preserve the original fail-closed error.
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export async function verifyCaptureBridgeRequest(input: {
  request: Request;
  expectedMethod: "GET" | "POST";
  expectedPathname: string;
  db: D1Database;
  configuration: OwnerCaptureServerConfiguration;
}): Promise<VerifiedBridgeRequest> {
  const url = new URL(input.request.url);
  if (input.request.method !== input.expectedMethod || url.pathname !== input.expectedPathname || url.search) {
    throw new OwnerCaptureHttpError(404, "BRIDGE_ROUTE_INVALID", "The capture bridge route is invalid.");
  }
  if (input.expectedMethod === "POST") {
    const contentType = input.request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "application/json") {
      throw new OwnerCaptureHttpError(415, "BRIDGE_MEDIA_TYPE_INVALID", "Use application/json for bridge requests.");
    }
  }
  const keyId = input.request.headers.get("x-ammosync-bridge-key-id") ?? "";
  const timestampSource = input.request.headers.get("x-ammosync-bridge-timestamp") ?? "";
  const nonce = input.request.headers.get("x-ammosync-bridge-nonce") ?? "";
  const claimedBodySha256 = input.request.headers.get("x-ammosync-bridge-body-sha256") ?? "";
  const claimedSignature = input.request.headers.get("x-ammosync-bridge-signature") ?? "";
  if (keyId !== input.configuration.bridgeKeyId || !/^(0|[1-9][0-9]{0,11})$/u.test(timestampSource)
    || !UUID_V4.test(nonce) || !HEX_64.test(claimedBodySha256) || !BASE64URL_43.test(claimedSignature)) {
    throw new OwnerCaptureHttpError(401, "BRIDGE_AUTHENTICATION_REQUIRED", "The capture bridge authentication is invalid.");
  }
  const timestamp = Number(timestampSource);
  const clock = await input.db.prepare("SELECT CAST(strftime('%s', 'now') AS INTEGER) AS trustedAt")
    .first<{ trustedAt: number }>();
  const trustedAt = Number(clock?.trustedAt);
  if (!Number.isSafeInteger(trustedAt) || Math.abs(trustedAt - timestamp) > BRIDGE_CLOCK_SKEW_SECONDS) {
    throw new OwnerCaptureHttpError(401, "BRIDGE_REQUEST_EXPIRED", "The capture bridge request is outside its allowed time window.");
  }
  const body = await readBoundedBody(input.request, input.expectedMethod === "POST" ? MAX_BRIDGE_JSON_BYTES : 0);
  const bodySha256 = await captureBridgeSha256Hex(body);
  const expectedSignature = await hmacBase64Url(input.configuration.bridgeHmacSecret, captureBridgeRequestSignaturePayload({
    method: input.expectedMethod,
    pathname: input.expectedPathname,
    timestamp,
    nonce,
    bodySha256,
  }));
  if (bodySha256 !== claimedBodySha256 || !constantTimeEqual(expectedSignature, claimedSignature)) {
    body.fill(0);
    throw new OwnerCaptureHttpError(401, "BRIDGE_SIGNATURE_INVALID", "The capture bridge signature is invalid.");
  }
  try {
    await input.db.prepare(`
      INSERT INTO market_research_capture_bridge_nonces (
        id, bridge_key_id, request_method, request_path, request_body_sha256,
        request_signature_sha256, received_at, expires_at, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      nonce,
      keyId,
      input.expectedMethod,
      input.expectedPathname,
      bodySha256,
      await captureBridgeSha256Hex(claimedSignature),
      trustedAt,
      timestamp + BRIDGE_CLOCK_SKEW_SECONDS,
      trustedAt,
    ).run();
  } catch {
    const replay = await input.db.prepare(`
      SELECT id FROM market_research_capture_bridge_nonces
      WHERE id = ? AND bridge_key_id = ?
      LIMIT 1
    `).bind(nonce, keyId).first<{ id: string }>();
    body.fill(0);
    if (replay) {
      throw new OwnerCaptureHttpError(409, "BRIDGE_REQUEST_REPLAYED", "That capture bridge request was already used.");
    }
    throw new OwnerCaptureHttpError(503, "BRIDGE_NONCE_LEDGER_UNAVAILABLE", "The capture bridge replay ledger is unavailable.");
  }
  return { requestNonce: nonce, requestTimestamp: timestamp, body, bodySha256 };
}

export async function signedCaptureBridgeResponse(input: {
  requestNonce: string;
  status: number;
  body: Uint8Array;
  contentType: string;
  configuration: OwnerCaptureServerConfiguration;
  additionalHeaders?: HeadersInit;
}): Promise<Response> {
  const timestamp = Math.floor(Date.now() / 1000);
  const bodySha256 = await captureBridgeSha256Hex(input.body);
  const signature = await hmacBase64Url(input.configuration.bridgeHmacSecret, captureBridgeResponseSignaturePayload({
    requestNonce: input.requestNonce,
    status: input.status,
    timestamp,
    bodySha256,
  }));
  const headers = new Headers(input.additionalHeaders);
  headers.set("cache-control", "private, no-store");
  headers.set("content-type", input.contentType);
  headers.set("content-length", String(input.body.byteLength));
  headers.set("x-ammosync-bridge-key-id", input.configuration.bridgeKeyId);
  headers.set("x-ammosync-bridge-request-nonce", input.requestNonce);
  headers.set("x-ammosync-bridge-timestamp", String(timestamp));
  headers.set("x-ammosync-bridge-body-sha256", bodySha256);
  headers.set("x-ammosync-bridge-signature", signature);
  return new Response(Uint8Array.from(input.body).buffer, { status: input.status, headers });
}

export async function signedCaptureBridgeJson(input: {
  requestNonce: string;
  status?: number;
  value: unknown;
  configuration: OwnerCaptureServerConfiguration;
}): Promise<Response> {
  return await signedCaptureBridgeResponse({
    requestNonce: input.requestNonce,
    status: input.status ?? 200,
    body: new TextEncoder().encode(JSON.stringify(input.value)),
    contentType: "application/json; charset=utf-8",
    configuration: input.configuration,
  });
}

export async function signedCaptureBridgeError(input: {
  requestNonce: string;
  requestId: string;
  error: unknown;
  configuration: OwnerCaptureServerConfiguration;
}): Promise<Response> {
  if (input.error instanceof OwnerCaptureHttpError) {
    return await signedCaptureBridgeJson({
      requestNonce: input.requestNonce,
      status: input.error.status,
      value: {
        schema: "ammosync-owner-capture-bridge-error-v1",
        code: input.error.code,
        message: input.error.message,
        requestId: input.requestId,
      },
      configuration: input.configuration,
    });
  }
  return await signedCaptureBridgeJson({
    requestNonce: input.requestNonce,
    status: 503,
    value: {
      schema: "ammosync-owner-capture-bridge-error-v1",
      code: "BRIDGE_SERVICE_UNAVAILABLE",
      message: "The private capture bridge is temporarily unavailable.",
      requestId: input.requestId,
    },
    configuration: input.configuration,
  });
}
