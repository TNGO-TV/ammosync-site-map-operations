import {
  OWNER_CAPTURE_ENVELOPE_SCHEMA,
  OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES,
  OWNER_CAPTURE_MIN_CIPHERTEXT_BYTES,
} from "./owner-research-capture-contract.ts";
import { OwnerCaptureHttpError } from "./owner-research-capture-error.ts";

export const OWNER_CAPTURE_EVIDENCE_BINDING = "RESEARCH_EVIDENCE" as const;
export const OWNER_CAPTURE_EVIDENCE_PREFIX = "research/console/ciphertext/sha256/" as const;

const OWNER_CAPTURE_EVIDENCE_CLASS = "OWNER_RESEARCH_CAPTURE_CIPHERTEXT" as const;
const OBJECT_KEY = /^research\/console\/ciphertext\/sha256\/([0-9a-f]{2})\/([0-9a-f]{64})$/u;
const HEX_64 = /^[0-9a-f]{64}$/u;

export type OwnerCaptureEvidenceMetadata = {
  ciphertextSha256?: string;
  envelopeSchema?: string;
  encryptionKeyId?: string;
  evidenceClass?: string;
};

export type OwnerCaptureEvidenceHead = {
  key: string;
  size: number;
  etag: string;
  customMetadata: OwnerCaptureEvidenceMetadata;
};

export type OwnerCaptureEvidenceBody = OwnerCaptureEvidenceHead & {
  bytes: Uint8Array;
};

export type OwnerCaptureEvidencePutMetadata = {
  ciphertextSha256: string;
  envelopeSchema: typeof OWNER_CAPTURE_ENVELOPE_SCHEMA;
  encryptionKeyId: string;
  evidenceClass: typeof OWNER_CAPTURE_EVIDENCE_CLASS;
};

export interface OwnerCaptureEvidenceStore {
  head(key: string): Promise<OwnerCaptureEvidenceHead | null>;
  putCreateOnly(
    key: string,
    bytes: Uint8Array,
    metadata: OwnerCaptureEvidencePutMetadata,
  ): Promise<OwnerCaptureEvidenceHead>;
  getBounded(
    key: string,
    expected: { size: number; etag: string },
  ): Promise<OwnerCaptureEvidenceBody | null>;
}

function storageUnavailable(): OwnerCaptureHttpError {
  return new OwnerCaptureHttpError(
    503,
    "CAPTURE_EVIDENCE_STORAGE_UNAVAILABLE",
    "The locked private evidence store is unavailable.",
  );
}

function configurationInvalid(): OwnerCaptureHttpError {
  return new OwnerCaptureHttpError(
    503,
    "OWNER_CAPTURE_CONFIGURATION_INVALID",
    "The private research inbox configuration failed validation.",
  );
}

function assertObjectKey(key: string): string {
  const match = OBJECT_KEY.exec(key);
  if (!match || match[1] !== match[2].slice(0, 2)) throw storageUnavailable();
  return match[2];
}

function sha256Hex(value: ArrayBuffer | undefined): string {
  if (!(value instanceof ArrayBuffer) || value.byteLength !== 32) throw storageUnavailable();
  return Array.from(
    new Uint8Array(value),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
}

function normalizedEtag(value: unknown): string {
  if (typeof value !== "string" || value.length < 1 || value.length > 256) {
    throw storageUnavailable();
  }
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 0x21 || code > 0x7e || character === '"' || character === "\\") {
      throw storageUnavailable();
    }
  }
  return value;
}

function isR2Bucket(value: unknown): value is R2Bucket {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<Record<"head" | "put" | "get", unknown>>;
  return typeof candidate.head === "function"
    && typeof candidate.put === "function"
    && typeof candidate.get === "function";
}

function objectHead(key: string, object: R2Object): OwnerCaptureEvidenceHead {
  const digest = assertObjectKey(key);
  if (object.key !== key
    || !Number.isSafeInteger(object.size)
    || object.size < OWNER_CAPTURE_MIN_CIPHERTEXT_BYTES
    || object.size > OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES
    || object.httpMetadata?.contentType !== "application/octet-stream"
    || sha256Hex(object.checksums?.sha256) !== digest) {
    throw storageUnavailable();
  }
  const customMetadata = object.customMetadata ?? {};
  return {
    key,
    size: object.size,
    etag: normalizedEtag(object.etag),
    customMetadata: {
      ciphertextSha256: customMetadata.ciphertextSha256,
      envelopeSchema: customMetadata.envelopeSchema,
      encryptionKeyId: customMetadata.encryptionKeyId,
      evidenceClass: customMetadata.evidenceClass,
    },
  };
}

function metadataMatches(
  head: OwnerCaptureEvidenceHead,
  size: number,
  metadata: OwnerCaptureEvidencePutMetadata,
): boolean {
  return head.size === size
    && head.customMetadata.ciphertextSha256 === metadata.ciphertextSha256
    && head.customMetadata.envelopeSchema === metadata.envelopeSchema
    && head.customMetadata.encryptionKeyId === metadata.encryptionKeyId
    && head.customMetadata.evidenceClass === metadata.evidenceClass;
}

async function boundedBody(body: ReadableStream<Uint8Array>, expectedSize: number): Promise<Uint8Array> {
  const bytes = new Uint8Array(expectedSize);
  const reader = body.getReader();
  let offset = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (!chunk.value || offset + chunk.value.byteLength > expectedSize) {
        bytes.fill(0);
        await reader.cancel();
        throw storageUnavailable();
      }
      bytes.set(chunk.value, offset);
      offset += chunk.value.byteLength;
    }
  } catch (error) {
    bytes.fill(0);
    if (error instanceof OwnerCaptureHttpError) throw error;
    throw storageUnavailable();
  } finally {
    reader.releaseLock();
  }
  if (offset !== expectedSize) {
    bytes.fill(0);
    throw storageUnavailable();
  }
  return bytes;
}

class NativeR2OwnerCaptureEvidenceStore implements OwnerCaptureEvidenceStore {
  readonly #bucket: R2Bucket;

  constructor(bucket: R2Bucket) {
    this.#bucket = bucket;
  }

  async head(key: string): Promise<OwnerCaptureEvidenceHead | null> {
    assertObjectKey(key);
    try {
      const object = await this.#bucket.head(key);
      return object ? objectHead(key, object) : null;
    } catch (error) {
      if (error instanceof OwnerCaptureHttpError) throw error;
      throw storageUnavailable();
    }
  }

  async putCreateOnly(
    key: string,
    bytes: Uint8Array,
    metadata: OwnerCaptureEvidencePutMetadata,
  ): Promise<OwnerCaptureEvidenceHead> {
    const digest = assertObjectKey(key);
    if (bytes.byteLength < OWNER_CAPTURE_MIN_CIPHERTEXT_BYTES
      || bytes.byteLength > OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES
      || metadata.ciphertextSha256 !== digest
      || metadata.envelopeSchema !== OWNER_CAPTURE_ENVELOPE_SCHEMA
      || !HEX_64.test(metadata.encryptionKeyId)
      || metadata.evidenceClass !== OWNER_CAPTURE_EVIDENCE_CLASS) {
      throw storageUnavailable();
    }
    try {
      await this.#bucket.put(key, bytes, {
        onlyIf: { etagDoesNotMatch: "*" },
        sha256: digest,
        httpMetadata: { contentType: "application/octet-stream" },
        customMetadata: {
          ciphertextSha256: metadata.ciphertextSha256,
          envelopeSchema: metadata.envelopeSchema,
          encryptionKeyId: metadata.encryptionKeyId,
          evidenceClass: metadata.evidenceClass,
        },
      });
      const durable = await this.#bucket.head(key);
      if (!durable) throw storageUnavailable();
      const head = objectHead(key, durable);
      if (!metadataMatches(head, bytes.byteLength, metadata)) throw storageUnavailable();
      return head;
    } catch (error) {
      if (error instanceof OwnerCaptureHttpError) throw error;
      throw storageUnavailable();
    }
  }

  async getBounded(
    key: string,
    expected: { size: number; etag: string },
  ): Promise<OwnerCaptureEvidenceBody | null> {
    assertObjectKey(key);
    if (!Number.isSafeInteger(expected.size)
      || expected.size < OWNER_CAPTURE_MIN_CIPHERTEXT_BYTES
      || expected.size > OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES) {
      throw storageUnavailable();
    }
    const etag = normalizedEtag(expected.etag);
    try {
      const object = await this.#bucket.get(key, { onlyIf: { etagMatches: etag } });
      if (!object) return null;
      if (!("body" in object) || !(object.body instanceof ReadableStream)) {
        throw storageUnavailable();
      }
      const head = objectHead(key, object);
      if (head.size !== expected.size || head.etag !== etag) throw storageUnavailable();
      return { ...head, bytes: await boundedBody(object.body, expected.size) };
    } catch (error) {
      if (error instanceof OwnerCaptureHttpError) throw error;
      throw storageUnavailable();
    }
  }
}

export function createLockedR2OwnerCaptureEvidenceStore(
  bucket: R2Bucket,
): OwnerCaptureEvidenceStore {
  if (!isR2Bucket(bucket)) throw configurationInvalid();
  return new NativeR2OwnerCaptureEvidenceStore(bucket);
}

export function resolveOwnerCaptureEvidenceStore(
  environment: Record<string, unknown>,
): OwnerCaptureEvidenceStore {
  const bucket = environment[OWNER_CAPTURE_EVIDENCE_BINDING];
  if (bucket === undefined) {
    throw new OwnerCaptureHttpError(
      503,
      "OWNER_CAPTURE_DISABLED",
      "The private research inbox is not activated yet.",
    );
  }
  if (!isR2Bucket(bucket)) throw configurationInvalid();
  return new NativeR2OwnerCaptureEvidenceStore(bucket);
}
