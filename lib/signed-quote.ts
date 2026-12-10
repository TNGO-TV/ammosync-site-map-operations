import { canonicalJsonWithSha256, sha256Hex, type JsonObject } from "./workflow-commands.ts";
import { IntegrationConfigurationError, type RuntimeMode } from "./integrations/readiness.ts";

const DEMO_KEY_ID = "ammosync-demo-quote-v18";
const DEMO_SIGNING_KEY = "AmmoSync V18 demo-only quote signing key; never valid outside DEMO mode.";

type SignedQuotePayloadBase = {
  quoteId: string;
  memberId: string;
  productId: string;
  merchantId: string;
  quantity: number;
  fulfillment: "STORAGE" | "PICKUP" | "SHIP";
  unitPriceCents: number;
  subtotalCents: number;
  marketReferenceCents: number;
  runtimeMode: RuntimeMode;
  eligibilityEvidenceSha256: string;
  expiresAt: number;
  signedAt: number;
};

export type SignedQuotePayloadV1 = SignedQuotePayloadBase & {
  version: 1;
};

export type SignedQuotePayloadV2 = SignedQuotePayloadBase & {
  purchasingAccountId: string;
  audience: "CONSUMER" | "DEALER";
  offerId: string;
  version: 2;
};

export type SignedQuotePayloadV3 = SignedQuotePayloadBase & {
  purchasingAccountId: string;
  audience: "CONSUMER" | "DEALER";
  offerId: string;
  groupBuySnapshotId: string;
  groupBuyCampaignId: string;
  groupBuyCommitmentId: string;
  groupBuyAcceptanceId: string;
  groupBuyConversionItemId: string;
  groupBuyTermsSha256: string;
  paymentMethod: "PAYMENTCO";
  version: 3;
};

export type SignedQuotePayload = SignedQuotePayloadV1 | SignedQuotePayloadV2 | SignedQuotePayloadV3;

export type StoredSignedQuote = {
  runtimeMode: RuntimeMode;
  signedPayloadJson: string | null;
  signedPayloadSha256: string | null;
  signatureSha256: string | null;
  signingKeyId: string | null;
  signedAt: number | null;
  eligibilityEvidenceSha256: string | null;
  legacyUnsignedV17: number;
};

export class SignedQuoteError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "SignedQuoteError";
    this.code = code;
  }
}

function resolveSigningMaterial(
  runtimeMode: RuntimeMode,
  environment: Record<string, unknown>,
): { keyId: string; secret: string } {
  if (runtimeMode === "DEMO") {
    return { keyId: DEMO_KEY_ID, secret: DEMO_SIGNING_KEY };
  }
  const keyId = typeof environment.AMMOSYNC_QUOTE_SIGNING_KEY_ID === "string"
    ? environment.AMMOSYNC_QUOTE_SIGNING_KEY_ID.trim()
    : "";
  const secret = typeof environment.AMMOSYNC_QUOTE_SIGNING_SECRET === "string"
    ? environment.AMMOSYNC_QUOTE_SIGNING_SECRET
    : "";
  if (!/^[A-Za-z0-9._:-]{3,80}$/.test(keyId) || secret.length < 32) {
    throw new IntegrationConfigurationError(
      "QUOTE_SIGNING_NOT_CONFIGURED",
      "Executable commerce is locked until a versioned quote-signing key is configured.",
    );
  }
  return { keyId, secret };
}

function asJsonObject(payload: SignedQuotePayload): JsonObject {
  return payload as unknown as JsonObject;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return [...new Uint8Array(signature)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeHexEqual(left: string, right: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(left) || !/^[a-f0-9]{64}$/.test(right)) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export async function quoteEligibilityEvidenceSha256(input: {
  simulation: boolean;
  grants: readonly { capability: string; inputsSha256: string }[];
}): Promise<string> {
  const grants = [...input.grants]
    .map((grant) => ({ capability: grant.capability, inputsSha256: grant.inputsSha256 }))
    .sort((left, right) => left.capability.localeCompare(right.capability)
      || left.inputsSha256.localeCompare(right.inputsSha256));
  return await sha256Hex(JSON.stringify({
    grants,
    scope: input.simulation ? "DEMO_SIMULATION" : "ELIGIBILITY_AUTHORIZATIONS",
    version: 1,
  }));
}

export async function signQuotePayload(input: {
  payload: SignedQuotePayload;
  environment: Record<string, unknown>;
}) {
  const { keyId, secret } = resolveSigningMaterial(input.payload.runtimeMode, input.environment);
  const canonical = await canonicalJsonWithSha256(asJsonObject(input.payload));
  const signatureSha256 = await hmacSha256Hex(secret, canonical.json);
  return {
    signedPayloadJson: canonical.json,
    signedPayloadSha256: canonical.sha256,
    signatureSha256,
    signingKeyId: keyId,
  };
}

export async function verifySignedQuote(input: {
  stored: StoredSignedQuote;
  expectedPayload: SignedQuotePayload;
  environment: Record<string, unknown>;
  now: number;
}): Promise<void> {
  const fields = [
    input.stored.signedPayloadJson,
    input.stored.signedPayloadSha256,
    input.stored.signatureSha256,
    input.stored.signingKeyId,
    input.stored.signedAt,
    input.stored.eligibilityEvidenceSha256,
  ];
  const unsigned = fields.every((value) => value === null);
  if (input.stored.runtimeMode !== input.expectedPayload.runtimeMode) {
    throw new SignedQuoteError("QUOTE_RUNTIME_MISMATCH", "The quote was signed for a different runtime mode.");
  }
  if (input.expectedPayload.signedAt > input.now || input.expectedPayload.expiresAt <= input.now) {
    throw new SignedQuoteError("QUOTE_SIGNATURE_EXPIRED", "The signed quote is expired or has an invalid signing time.");
  }
  if (unsigned
    && input.stored.runtimeMode === "DEMO"
    && input.expectedPayload.version === 1
    && Number(input.stored.legacyUnsignedV17) === 1) return;
  if (fields.some((value) => value === null)) {
    throw new SignedQuoteError("QUOTE_SIGNATURE_REQUIRED", "The executable quote is missing complete signature evidence.");
  }
  if (input.stored.signedAt !== input.expectedPayload.signedAt
    || input.stored.eligibilityEvidenceSha256 !== input.expectedPayload.eligibilityEvidenceSha256) {
    throw new SignedQuoteError("QUOTE_SIGNATURE_MISMATCH", "The quote signature evidence does not match the quote.");
  }
  const canonical = await canonicalJsonWithSha256(asJsonObject(input.expectedPayload));
  if (input.stored.signedPayloadJson !== canonical.json
    || !constantTimeHexEqual(String(input.stored.signedPayloadSha256), canonical.sha256)) {
    throw new SignedQuoteError("QUOTE_PAYLOAD_TAMPERED", "The signed quote payload does not match the stored quote.");
  }
  const { keyId, secret } = resolveSigningMaterial(input.expectedPayload.runtimeMode, input.environment);
  if (input.stored.signingKeyId !== keyId) {
    throw new SignedQuoteError("QUOTE_SIGNING_KEY_MISMATCH", "The quote signing key is no longer accepted.");
  }
  const expectedSignature = await hmacSha256Hex(secret, canonical.json);
  if (!constantTimeHexEqual(String(input.stored.signatureSha256), expectedSignature)) {
    throw new SignedQuoteError("QUOTE_SIGNATURE_INVALID", "The executable quote signature is invalid.");
  }
}
