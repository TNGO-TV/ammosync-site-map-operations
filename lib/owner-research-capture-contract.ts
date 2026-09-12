export const OWNER_CAPTURE_ENVELOPE_SCHEMA = "ammosync-owner-capture-envelope-v1" as const;
export const OWNER_CAPTURE_PLAINTEXT_SCHEMA = "ammosync-owner-capture-plaintext-v1" as const;
export const OWNER_CAPTURE_RECEIPT_SCHEMA = "ammosync-owner-capture-receipt-v1" as const;

export const OWNER_CAPTURE_MAX_PAYLOAD_BYTES = 16 * 1024 * 1024;
export const OWNER_CAPTURE_MAX_HEADER_BYTES = 8 * 1024;
export const OWNER_CAPTURE_MIN_CIPHERTEXT_BYTES = 21;
export const OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES =
  OWNER_CAPTURE_MAX_PAYLOAD_BYTES + OWNER_CAPTURE_MAX_HEADER_BYTES + 4 + 16;
export const OWNER_CAPTURE_MAX_REQUEST_BYTES = 18 * 1024 * 1024;

export type OwnerCaptureKind = "URL" | "FILE" | "NOTE";
export type OwnerCaptureCategory =
  | "AUTO"
  | "PRICE_LISTS"
  | "SKU_CATALOGS"
  | "DISTRIBUTOR_NOTICES"
  | "NEWS_REPORTS"
  | "RIGHTS_NOTES";
export type OwnerCaptureAnalysisLane =
  | "OWNER_REVIEW"
  | "STRUCTURED_PRICE"
  | "CONTEXTUAL_NEWS"
  | "RETAIN_ONLY";

export type OwnerCapturePublicConfiguration = {
  enabled: true;
  envelopeSchema: typeof OWNER_CAPTURE_ENVELOPE_SCHEMA;
  plaintextSchema: typeof OWNER_CAPTURE_PLAINTEXT_SCHEMA;
  encryptionKeyId: string;
  publicJwk: JsonWebKey;
  maxPayloadBytes: number;
};

export type OwnerCaptureCiphertextManifest = {
  envelopeSchema: typeof OWNER_CAPTURE_ENVELOPE_SCHEMA;
  submissionId: string;
  clientRequestId: string;
  encryptionKeyId: string;
  wrappedKey: string;
  iv: string;
  ciphertextByteSize: number;
  ciphertextSha256: string;
};

export type OwnerCaptureReceipt = {
  schema: typeof OWNER_CAPTURE_RECEIPT_SCHEMA;
  submissionId: string;
  disposition: "QUEUED" | "ALREADY_SAVED";
  status: "QUEUED";
  receivedAt: string;
  receiptId: string;
};

const OWNER_CAPTURE_UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const OWNER_CAPTURE_HEX_64 = /^[0-9a-f]{64}$/u;

export function parseOwnerCaptureReceipt(value: unknown, expectedSubmissionId: string): OwnerCaptureReceipt {
  if (!value || Array.isArray(value) || typeof value !== "object") {
    throw new Error("The private inbox returned an invalid receipt.");
  }
  const receipt = value as Record<string, unknown>;
  const expectedKeys = ["schema", "submissionId", "disposition", "status", "receivedAt", "receiptId"];
  if (Object.keys(receipt).length !== expectedKeys.length
    || expectedKeys.some((key) => !(key in receipt))
    || receipt.schema !== OWNER_CAPTURE_RECEIPT_SCHEMA
    || typeof receipt.submissionId !== "string"
    || !OWNER_CAPTURE_UUID_V4.test(receipt.submissionId)
    || receipt.submissionId !== expectedSubmissionId
    || !(receipt.disposition === "QUEUED" || receipt.disposition === "ALREADY_SAVED")
    || receipt.status !== "QUEUED"
    || typeof receipt.receivedAt !== "string"
    || typeof receipt.receiptId !== "string"
    || !OWNER_CAPTURE_HEX_64.test(receipt.receiptId)) {
    throw new Error("The private inbox returned an invalid receipt.");
  }
  const receivedAt = new Date(receipt.receivedAt);
  if (!Number.isFinite(receivedAt.valueOf()) || receivedAt.toISOString() !== receipt.receivedAt) {
    throw new Error("The private inbox returned an invalid receipt.");
  }
  return receipt as OwnerCaptureReceipt;
}

export type OwnerCaptureQueueStatus =
  | "QUEUED"
  | "READING"
  | "READY"
  | "NEEDS_YOU"
  | "ISSUE";

export type OwnerCaptureRecentItem = {
  submissionId: string;
  receivedAt: string;
  status: OwnerCaptureQueueStatus;
  safeCode: string | null;
};

export type OwnerCaptureQueueSnapshot = {
  counts: {
    queued: number;
    reading: number;
    needsYou: number;
    ready: number;
    issue: number;
  };
  snapshotAt: string;
  oldestQueuedAt: string | null;
  lastActivityAt: string | null;
  recent: OwnerCaptureRecentItem[];
};

export function ownerCaptureAnalysisLane(category: OwnerCaptureCategory): OwnerCaptureAnalysisLane {
  if (category === "PRICE_LISTS" || category === "SKU_CATALOGS") return "STRUCTURED_PRICE";
  if (category === "DISTRIBUTOR_NOTICES" || category === "NEWS_REPORTS") return "CONTEXTUAL_NEWS";
  if (category === "RIGHTS_NOTES") return "RETAIN_ONLY";
  return "OWNER_REVIEW";
}

// This exact byte string is authenticated as AES-GCM additional data. The
// local engine reconstructs it from the host-visible immutable manifest.
export function ownerCaptureAad(input: {
  submissionId: string;
  clientRequestId: string;
  encryptionKeyId: string;
  wrappedKey: string;
  iv: string;
  ciphertextByteSize: number;
}): string {
  return JSON.stringify({
    envelopeSchema: OWNER_CAPTURE_ENVELOPE_SCHEMA,
    plaintextSchema: OWNER_CAPTURE_PLAINTEXT_SCHEMA,
    submissionId: input.submissionId,
    clientRequestId: input.clientRequestId,
    encryptionKeyId: input.encryptionKeyId,
    wrappedKey: input.wrappedKey,
    iv: input.iv,
    ciphertextByteSize: input.ciphertextByteSize,
    contentCipher: "AES-256-GCM",
    keyWrap: "RSA-OAEP-256",
  });
}

export function ownerCapturePublicKeyIdentity(publicJwk: Pick<JsonWebKey, "kty" | "n" | "e">): string {
  // RFC 7638 RSA JWK thumbprint input (lexicographic member order).
  return JSON.stringify({
    e: publicJwk.e,
    kty: publicJwk.kty,
    n: publicJwk.n,
  });
}
