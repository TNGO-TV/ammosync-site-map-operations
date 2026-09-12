import { OwnerCaptureHttpError } from "./owner-research-capture-error.ts";
import {
  OWNER_CAPTURE_ENVELOPE_SCHEMA,
  OWNER_CAPTURE_MAX_PAYLOAD_BYTES,
  OWNER_CAPTURE_PLAINTEXT_SCHEMA,
  ownerCapturePublicKeyIdentity,
  type OwnerCapturePublicConfiguration,
} from "./owner-research-capture-contract.ts";

export type OwnerCaptureServerConfiguration = OwnerCapturePublicConfiguration & {
  bridgeHmacSecret: Uint8Array;
  bridgeKeyId: string;
  bridgeReceiptHmacSecrets: ReadonlyMap<string, Uint8Array>;
};

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer;
}

async function sha256Hex(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/u.test(value)) throw new Error("invalid base64url");
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function publicJwk(value: unknown): JsonWebKey {
  if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("invalid JWK");
  const candidate = value as Record<string, unknown>;
  if (candidate.kty !== "RSA" || typeof candidate.n !== "string" || typeof candidate.e !== "string") {
    throw new Error("invalid RSA JWK");
  }
  for (const privateField of ["d", "p", "q", "dp", "dq", "qi", "oth"]) {
    if (privateField in candidate) throw new Error("private JWK material is forbidden");
  }
  if (!/^[A-Za-z0-9_-]{512}$/u.test(candidate.n) || candidate.e !== "AQAB") {
    throw new Error("invalid RSA JWK encoding");
  }
  if (decodeBase64Url(candidate.n).byteLength !== 384) throw new Error("RSA-3072 is required");
  return {
    kty: "RSA",
    n: candidate.n,
    e: candidate.e,
    alg: "RSA-OAEP-256",
    ext: true,
    key_ops: ["encrypt"],
  };
}

export async function resolveOwnerCaptureConfiguration(
  environment: Record<string, unknown>,
): Promise<OwnerCaptureServerConfiguration> {
  const configuredKeyId = environment.OWNER_RESEARCH_CAPTURE_ENCRYPTION_KEY_ID;
  const configuredJwk = environment.OWNER_RESEARCH_CAPTURE_ENCRYPTION_PUBLIC_JWK;
  const configuredSecret = environment.OWNER_RESEARCH_CAPTURE_BRIDGE_HMAC_SECRET;
  const configuredPreviousSecrets = environment.OWNER_RESEARCH_CAPTURE_BRIDGE_HMAC_PREVIOUS_SECRETS_JSON;
  if (typeof configuredKeyId !== "string" || typeof configuredJwk !== "string" || typeof configuredSecret !== "string") {
    throw new OwnerCaptureHttpError(503, "OWNER_CAPTURE_DISABLED", "The private research inbox is not activated yet.");
  }
  try {
    if (!/^[0-9a-f]{64}$/u.test(configuredKeyId)) throw new Error("invalid key ID");
    const jwk = publicJwk(JSON.parse(configuredJwk) as unknown);
    const computedKeyId = await sha256Hex(ownerCapturePublicKeyIdentity(jwk));
    if (computedKeyId !== configuredKeyId) throw new Error("public key identity mismatch");
    const bridgeHmacSecret = decodeBase64Url(configuredSecret);
    if (bridgeHmacSecret.byteLength < 32 || bridgeHmacSecret.byteLength > 96) throw new Error("invalid bridge secret length");
    let previousSecrets: unknown = [];
    if (configuredPreviousSecrets !== undefined && configuredPreviousSecrets !== "") {
      if (typeof configuredPreviousSecrets !== "string" || configuredPreviousSecrets.length > 2_048) {
        throw new Error("invalid previous bridge secrets");
      }
      previousSecrets = JSON.parse(configuredPreviousSecrets) as unknown;
    }
    if (!Array.isArray(previousSecrets) || previousSecrets.length > 4
      || previousSecrets.some((value) => typeof value !== "string")) {
      throw new Error("invalid previous bridge secrets");
    }
    const bridgeKeyId = await sha256Hex(bridgeHmacSecret);
    const bridgeReceiptHmacSecrets = new Map<string, Uint8Array>([[bridgeKeyId, bridgeHmacSecret]]);
    for (const value of previousSecrets as string[]) {
      const secret = decodeBase64Url(value);
      if (secret.byteLength < 32 || secret.byteLength > 96) throw new Error("invalid previous bridge secret length");
      const keyId = await sha256Hex(secret);
      if (bridgeReceiptHmacSecrets.has(keyId)) throw new Error("duplicate bridge secret");
      bridgeReceiptHmacSecrets.set(keyId, secret);
    }
    return {
      enabled: true,
      envelopeSchema: OWNER_CAPTURE_ENVELOPE_SCHEMA,
      plaintextSchema: OWNER_CAPTURE_PLAINTEXT_SCHEMA,
      encryptionKeyId: configuredKeyId,
      publicJwk: jwk,
      maxPayloadBytes: OWNER_CAPTURE_MAX_PAYLOAD_BYTES,
      bridgeHmacSecret,
      bridgeKeyId,
      bridgeReceiptHmacSecrets,
    };
  } catch {
    throw new OwnerCaptureHttpError(503, "OWNER_CAPTURE_CONFIGURATION_INVALID", "The private research inbox configuration failed validation.");
  }
}

export function publicOwnerCaptureConfiguration(
  configuration: OwnerCaptureServerConfiguration,
): OwnerCapturePublicConfiguration {
  return {
    enabled: true,
    envelopeSchema: configuration.envelopeSchema,
    plaintextSchema: configuration.plaintextSchema,
    encryptionKeyId: configuration.encryptionKeyId,
    publicJwk: configuration.publicJwk,
    maxPayloadBytes: configuration.maxPayloadBytes,
  };
}
