"use client";

import {
  OWNER_CAPTURE_ENVELOPE_SCHEMA,
  OWNER_CAPTURE_MAX_HEADER_BYTES,
  OWNER_CAPTURE_MAX_PAYLOAD_BYTES,
  OWNER_CAPTURE_PLAINTEXT_SCHEMA,
  ownerCaptureAad,
  ownerCaptureAnalysisLane,
  ownerCapturePublicKeyIdentity,
  type OwnerCaptureCategory,
  type OwnerCaptureCiphertextManifest,
  type OwnerCaptureKind,
  type OwnerCapturePublicConfiguration,
} from "./owner-research-capture-contract.ts";

export type OwnerCaptureDraft = {
  kind: OwnerCaptureKind;
  category: OwnerCaptureCategory;
  title: string;
  payload: Uint8Array;
  originalName: string | null;
  mediaType: string;
};

export type EncryptedOwnerCapture = {
  manifest: OwnerCaptureCiphertextManifest;
  ciphertext: Uint8Array;
};

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer;
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function ownerCaptureDraftIdentity(draft: OwnerCaptureDraft): Promise<string> {
  assertDraft(draft);
  const payloadSha256 = await sha256Hex(draft.payload);
  const identity = new TextEncoder().encode(JSON.stringify({
    schema: "ammosync-owner-capture-draft-identity-v1",
    kind: draft.kind,
    category: draft.category,
    title: draft.title,
    originalName: draft.originalName,
    mediaType: draft.mediaType,
    payloadByteSize: draft.payload.byteLength,
    payloadSha256,
  }));
  try {
    return await sha256Hex(identity);
  } finally {
    identity.fill(0);
  }
}

function assertDraft(draft: OwnerCaptureDraft): void {
  if (draft.payload.byteLength < 1) throw new Error("There is nothing to save yet.");
  if (draft.payload.byteLength > OWNER_CAPTURE_MAX_PAYLOAD_BYTES) {
    throw new Error("This item is larger than the private 16 MB capture limit. Add larger files to the Drive research folder.");
  }
  if (draft.title.length > 160) throw new Error("The optional title is too long.");
  if (draft.originalName && draft.originalName.length > 240) throw new Error("The filename is too long.");
  if (draft.mediaType.length < 1 || draft.mediaType.length > 120) throw new Error("The file type is invalid.");
}

function buildPlaintext(header: Record<string, unknown>, payload: Uint8Array): Uint8Array {
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  if (headerBytes.byteLength > OWNER_CAPTURE_MAX_HEADER_BYTES) throw new Error("The capture details are too large.");
  const plaintext = new Uint8Array(4 + headerBytes.byteLength + payload.byteLength);
  new DataView(plaintext.buffer).setUint32(0, headerBytes.byteLength, false);
  plaintext.set(headerBytes, 4);
  plaintext.set(payload, 4 + headerBytes.byteLength);
  headerBytes.fill(0);
  return plaintext;
}

export async function encryptOwnerCapture(
  draft: OwnerCaptureDraft,
  configuration: OwnerCapturePublicConfiguration,
): Promise<EncryptedOwnerCapture> {
  assertDraft(draft);
  if (!configuration.enabled || configuration.envelopeSchema !== OWNER_CAPTURE_ENVELOPE_SCHEMA
    || configuration.plaintextSchema !== OWNER_CAPTURE_PLAINTEXT_SCHEMA) {
    throw new Error("The private capture configuration is unavailable.");
  }
  if (!/^[0-9a-f]{64}$/u.test(configuration.encryptionKeyId)) {
    throw new Error("The private capture key identity is invalid.");
  }
  if (configuration.publicJwk.kty !== "RSA" || configuration.publicJwk.e !== "AQAB"
    || typeof configuration.publicJwk.n !== "string") {
    throw new Error("The private capture public key is invalid.");
  }
  const keyIdentity = new TextEncoder().encode(ownerCapturePublicKeyIdentity(configuration.publicJwk));
  if (await sha256Hex(keyIdentity) !== configuration.encryptionKeyId) {
    throw new Error("The private capture public key does not match its identity.");
  }

  const submissionId = crypto.randomUUID();
  const payloadSha256 = await sha256Hex(draft.payload);
  const analysisLane = ownerCaptureAnalysisLane(draft.category);
  const header = {
    schema: OWNER_CAPTURE_PLAINTEXT_SCHEMA,
    submissionId,
    logicalItemId: crypto.randomUUID(),
    kind: draft.kind,
    sourceHandle: "OWNER_UNRESOLVED_V1",
    captureCategory: draft.category,
    analysisLane,
    title: draft.title.trim() || null,
    createdAt: new Date().toISOString(),
    requestedOperations: analysisLane === "STRUCTURED_PRICE" || analysisLane === "CONTEXTUAL_NEWS"
      ? ["RETAIN_RAW", "DETERMINISTIC_EXTRACT"]
      : ["RETAIN_RAW"],
    authority: {
      grantsRights: false,
      authorizesModelUse: false,
      authorizesCustomerPublication: false,
      authorizesCommerceWrites: false,
      authorizesProcurement: false,
    },
    payload: {
      byteSize: draft.payload.byteLength,
      sha256: payloadSha256,
      mediaType: draft.mediaType,
      originalName: draft.originalName,
    },
  };

  const plaintext = buildPlaintext(header, draft.payload);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const publicKey = await crypto.subtle.importKey(
    "jwk",
    configuration.publicJwk,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );
  const contentKey = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt"],
  );
  const rawKey = new Uint8Array(await crypto.subtle.exportKey("raw", contentKey));

  try {
    const wrappedKeyBuffer = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, publicKey, toArrayBuffer(rawKey));
    const wrappedKey = base64Url(new Uint8Array(wrappedKeyBuffer));
    const encodedIv = base64Url(iv);
    const expectedCiphertextByteSize = plaintext.byteLength + 16;
    const aad = new TextEncoder().encode(ownerCaptureAad({
      submissionId,
      clientRequestId: submissionId,
      encryptionKeyId: configuration.encryptionKeyId,
      wrappedKey,
      iv: encodedIv,
      ciphertextByteSize: expectedCiphertextByteSize,
    }));
    const ciphertextBuffer = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: toArrayBuffer(iv), additionalData: toArrayBuffer(aad), tagLength: 128 },
      contentKey,
      toArrayBuffer(plaintext),
    );
    const ciphertext = new Uint8Array(ciphertextBuffer);
    aad.fill(0);
    if (ciphertext.byteLength !== expectedCiphertextByteSize) throw new Error("The encrypted capture size is invalid.");
    return {
      manifest: {
        envelopeSchema: OWNER_CAPTURE_ENVELOPE_SCHEMA,
        submissionId,
        clientRequestId: submissionId,
        encryptionKeyId: configuration.encryptionKeyId,
        wrappedKey,
        iv: encodedIv,
        ciphertextByteSize: ciphertext.byteLength,
        ciphertextSha256: await sha256Hex(ciphertext),
      },
      ciphertext,
    };
  } finally {
    rawKey.fill(0);
    plaintext.fill(0);
  }
}
