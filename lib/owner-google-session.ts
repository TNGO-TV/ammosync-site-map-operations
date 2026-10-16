/**
 * Minimal HMAC-signed httpOnly **Google identity** session cookie.
 *
 * Cookie name `ammosync_owner_session` is historical: the token is a verified
 * Google identity (sub/email/name), not an owner-privilege grant. Owner
 * Owner privilege requires method==="google" AND allowlist (getOwnerUser);
 * audience membership by requireAudienceAccess.
 *
 * Chosen instead of Auth.js v5 because vinext/Workers lacks a clean Auth.js
 * adapter surface in this repo (no next-auth; Cloudflare Workers env via
 * cloudflare:workers). Web Crypto HMAC matches existing bridge-auth patterns.
 */

export const OWNER_SESSION_COOKIE = "ammosync_owner_session";
export const OWNER_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days
const OWNER_SESSION_VERSION = 1;

/** How the session was minted. Owner/ops privilege requires method === "google". */
export type AuthSessionMethod = "google" | "magic_link" | "password" | "password_reset";

export type OwnerGoogleSessionClaims = {
  v: number;
  sub: string;
  email: string;
  name: string;
  /** Auth method. Legacy tokens without this field are inferred from sub. */
  method: AuthSessionMethod;
  /** Local-session revocation epoch; ignored for Google. */
  sv?: number;
  iat: number;
  exp: number;
};

export function inferAuthSessionMethod(
  claims: { method?: unknown; sub?: unknown },
): AuthSessionMethod {
  const raw = typeof claims.method === "string" ? claims.method : "";
  if (
    raw === "google" ||
    raw === "magic_link" ||
    raw === "password" ||
    raw === "password_reset"
  ) {
    return raw;
  }
  const sub = typeof claims.sub === "string" ? claims.sub : "";
  if (sub.startsWith("local:magic_link:")) return "magic_link";
  if (sub.startsWith("local:password_reset:")) return "password_reset";
  if (sub.startsWith("local:password:")) return "password";
  if (sub.startsWith("local:")) return "password";
  return "google";
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer;
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/u.test(value)) throw new Error("invalid base64url");
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

function authSecretBytes(environment: Record<string, unknown>): Uint8Array | null {
  const secret = environment.AUTH_SECRET;
  if (typeof secret !== "string") return null;
  const trimmed = secret.trim();
  if (trimmed.length < 32 || trimmed.length > 256) return null;
  return new TextEncoder().encode(trimmed);
}

async function hmacBase64Url(secret: Uint8Array, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return base64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}

export async function signOwnerSessionToken(
  claims: Omit<OwnerGoogleSessionClaims, "v" | "iat" | "exp" | "method"> & {
    now?: number;
    method?: AuthSessionMethod;
    sv?: number;
  },
  environment: Record<string, unknown>,
): Promise<string | null> {
  const secret = authSecretBytes(environment);
  if (!secret) return null;
  const now = claims.now ?? Math.floor(Date.now() / 1000);
  const method: AuthSessionMethod = claims.method ?? "google";
  const payload: OwnerGoogleSessionClaims = {
    v: OWNER_SESSION_VERSION,
    sub: claims.sub,
    email: claims.email.trim().toLowerCase(),
    name: claims.name.trim().slice(0, 120),
    method,
    iat: now,
    exp: now + OWNER_SESSION_MAX_AGE_SECONDS,
  };
  if (typeof claims.sv === "number" && Number.isSafeInteger(claims.sv)) {
    payload.sv = claims.sv;
  }
  const body = base64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = await hmacBase64Url(secret, `ammosync-owner-session-v1\n${body}`);
  return `${body}.${signature}`;
}

export async function verifyOwnerSessionToken(
  token: string | null | undefined,
  environment: Record<string, unknown>,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<OwnerGoogleSessionClaims | null> {
  if (!token || token.length > 4_096) return null;
  const secret = authSecretBytes(environment);
  if (!secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, signature] = parts;
  if (!body || !signature) return null;
  const expected = await hmacBase64Url(secret, `ammosync-owner-session-v1\n${body}`);
  if (!constantTimeEqual(expected, signature)) return null;
  try {
    const json = new TextDecoder().decode(decodeBase64Url(body));
    const claims = JSON.parse(json) as OwnerGoogleSessionClaims;
    if (claims.v !== OWNER_SESSION_VERSION) return null;
    if (typeof claims.sub !== "string" || claims.sub.length < 1 || claims.sub.length > 255) return null;
    if (typeof claims.email !== "string" || !claims.email.includes("@")) return null;
    if (typeof claims.name !== "string") return null;
    if (!Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp)) return null;
    if (claims.exp < nowSeconds || claims.iat > nowSeconds + 60) return null;
    const method = inferAuthSessionMethod(claims);
    const result: OwnerGoogleSessionClaims = {
      v: claims.v,
      sub: claims.sub,
      email: claims.email.trim().toLowerCase(),
      name: claims.name.trim().slice(0, 120),
      method,
      iat: claims.iat,
      exp: claims.exp,
    };
    if (typeof claims.sv === "number" && Number.isSafeInteger(claims.sv)) {
      result.sv = claims.sv;
    }
    return result;
  } catch {
    return null;
  }
}

export function readCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (key !== name) continue;
    return trimmed.slice(eq + 1).trim();
  }
  return null;
}

export async function readOwnerSessionFromCookieHeader(
  cookieHeader: string | null,
  environment: Record<string, unknown>,
): Promise<OwnerGoogleSessionClaims | null> {
  return verifyOwnerSessionToken(readCookieValue(cookieHeader, OWNER_SESSION_COOKIE), environment);
}

export function buildOwnerSessionSetCookie(token: string): string {
  return [
    `${OWNER_SESSION_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    `Max-Age=${OWNER_SESSION_MAX_AGE_SECONDS}`,
  ].join("; ");
}

export function buildOwnerSessionClearCookie(): string {
  return [
    `${OWNER_SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
    "Max-Age=0",
  ].join("; ");
}

export async function signOAuthState(
  payload: { returnTo: string; nonce: string; iat: number },
  environment: Record<string, unknown>,
): Promise<string | null> {
  const secret = authSecretBytes(environment);
  if (!secret) return null;
  const body = base64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = await hmacBase64Url(secret, `ammosync-owner-oauth-state-v1\n${body}`);
  return `${body}.${signature}`;
}

export async function verifyOAuthState(
  state: string | null | undefined,
  environment: Record<string, unknown>,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<{ returnTo: string; nonce: string; iat: number } | null> {
  if (!state || state.length > 2_048) return null;
  const secret = authSecretBytes(environment);
  if (!secret) return null;
  const parts = state.split(".");
  if (parts.length !== 2) return null;
  const [body, signature] = parts;
  const expected = await hmacBase64Url(secret, `ammosync-owner-oauth-state-v1\n${body}`);
  if (!constantTimeEqual(expected, signature)) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(decodeBase64Url(body))) as {
      returnTo?: unknown;
      nonce?: unknown;
      iat?: unknown;
    };
    if (typeof parsed.returnTo !== "string" || typeof parsed.nonce !== "string") return null;
    if (typeof parsed.iat !== "number" || !Number.isSafeInteger(parsed.iat)) return null;
    if (Math.abs(nowSeconds - parsed.iat) > 600) return null;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(parsed.nonce)) {
      return null;
    }
    return { returnTo: parsed.returnTo, nonce: parsed.nonce, iat: parsed.iat };
  } catch {
    return null;
  }
}
