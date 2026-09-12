import assert from "node:assert/strict";
import test from "node:test";

import {
  createLockedR2OwnerCaptureEvidenceStore,
  OWNER_CAPTURE_EVIDENCE_PREFIX,
  resolveOwnerCaptureEvidenceStore,
} from "../lib/owner-research-capture-evidence-store.ts";
import { OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES } from "../lib/owner-research-capture-contract.ts";
import { OwnerCaptureHttpError } from "../lib/owner-research-capture-error.ts";

const ENCRYPTION_KEY_ID = "c".repeat(64);
const ETAG = "fixture-etag";

async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes).buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function objectKey(digest) {
  return `${OWNER_CAPTURE_EVIDENCE_PREFIX}${digest.slice(0, 2)}/${digest}`;
}

function evidenceMetadata(digest, encryptionKeyId = ENCRYPTION_KEY_ID) {
  return {
    ciphertextSha256: digest,
    envelopeSchema: "ammosync-owner-capture-envelope-v1",
    encryptionKeyId,
    evidenceClass: "OWNER_RESEARCH_CAPTURE_CIPHERTEXT",
  };
}

function bytesFrom(value) {
  if (value instanceof ArrayBuffer) return new Uint8Array(value.slice(0));
  if (ArrayBuffer.isView(value)) {
    return Uint8Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  }
  throw new TypeError("the fake R2 bucket accepts only bounded byte sources");
}

function hexBytes(value) {
  return Uint8Array.from(value.match(/../gu) ?? [], (pair) => Number.parseInt(pair, 16)).buffer;
}

function headFor(key, stored) {
  return {
    key,
    version: stored.version,
    size: stored.bytes.byteLength,
    etag: stored.etag,
    httpEtag: `"${stored.etag}"`,
    uploaded: stored.uploaded,
    httpMetadata: { ...stored.httpMetadata },
    customMetadata: { ...stored.customMetadata },
    checksums: { sha256: stored.sha256 },
    storageClass: "Standard",
    writeHttpMetadata(headers) {
      if (stored.httpMetadata.contentType) headers.set("content-type", stored.httpMetadata.contentType);
    },
  };
}

function streamBody(chunks, onCancel = () => {}) {
  let offset = 0;
  return new ReadableStream({
    pull(controller) {
      if (offset >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(Uint8Array.from(chunks[offset]));
      offset += 1;
    },
    cancel(reason) {
      onCancel(reason);
    },
  }, { highWaterMark: 0 });
}

function bodyFor(key, stored, chunks = [stored.bytes], onCancel) {
  return {
    ...headFor(key, stored),
    body: streamBody(chunks, onCancel),
    bodyUsed: false,
    async arrayBuffer() {
      throw new Error("the adapter must bound the R2 stream instead of buffering through arrayBuffer()");
    },
    async text() {
      throw new Error("text() is not valid for ciphertext");
    },
    async json() {
      throw new Error("json() is not valid for ciphertext");
    },
    async blob() {
      throw new Error("blob() is not valid for ciphertext");
    },
  };
}

class FakeR2Bucket {
  constructor() {
    this.objects = new Map();
    this.calls = [];
    this.headImplementation = null;
    this.putImplementation = null;
    this.getImplementation = null;
  }

  seed(key, bytes, customMetadata, {
    etag = ETAG,
    httpMetadata = { contentType: "application/octet-stream" },
    sha256 = hexBytes(key.slice(-64)),
  } = {}) {
    this.objects.set(key, {
      bytes: Uint8Array.from(bytes),
      etag,
      version: `version-${this.objects.size + 1}`,
      uploaded: new Date("2026-09-05T00:00:00.000Z"),
      httpMetadata: { ...httpMetadata },
      customMetadata: { ...customMetadata },
      sha256,
    });
  }

  async head(key) {
    this.calls.push({ operation: "head", key });
    if (this.headImplementation) return await this.headImplementation(key);
    const stored = this.objects.get(key);
    return stored ? headFor(key, stored) : null;
  }

  async put(key, value, options = {}) {
    this.calls.push({ operation: "put", key, value, options });
    if (this.putImplementation) return await this.putImplementation(key, value, options);
    if (options.onlyIf?.etagDoesNotMatch === "*" && this.objects.has(key)) return null;
    const bytes = bytesFrom(value);
    this.seed(key, bytes, options.customMetadata ?? {}, {
      etag: ETAG,
      httpMetadata: options.httpMetadata ?? {},
      sha256: hexBytes(options.sha256),
    });
    return headFor(key, this.objects.get(key));
  }

  async get(key, options = {}) {
    this.calls.push({ operation: "get", key, options });
    if (this.getImplementation) return await this.getImplementation(key, options);
    const stored = this.objects.get(key);
    if (!stored) return null;
    if (options.onlyIf?.etagMatches !== undefined && options.onlyIf.etagMatches !== stored.etag) {
      return headFor(key, stored);
    }
    return bodyFor(key, stored);
  }
}

function assertStorageUnavailable(error) {
  return error instanceof OwnerCaptureHttpError
    && error.code === "CAPTURE_EVIDENCE_STORAGE_UNAVAILABLE"
    && error.status === 503;
}

test("native R2 binding resolution fails closed before any bucket operation", () => {
  assert.throws(
    () => resolveOwnerCaptureEvidenceStore({}),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "OWNER_CAPTURE_DISABLED",
  );
  for (const binding of [null, {}, { head() {} }, { head() {}, put() {}, get: true }]) {
    assert.throws(
      () => resolveOwnerCaptureEvidenceStore({ RESEARCH_EVIDENCE: binding }),
      (error) => error instanceof OwnerCaptureHttpError && error.code === "OWNER_CAPTURE_CONFIGURATION_INVALID",
    );
  }
  assert.throws(
    () => createLockedR2OwnerCaptureEvidenceStore({ head() {}, put() {}, get: null }),
    (error) => error instanceof OwnerCaptureHttpError && error.code === "OWNER_CAPTURE_CONFIGURATION_INVALID",
  );

  const bucket = new FakeR2Bucket();
  const store = resolveOwnerCaptureEvidenceStore({ RESEARCH_EVIDENCE: bucket });
  assert.equal(typeof store.head, "function");
  assert.deepEqual(bucket.calls, []);
});

test("create-only PUT uses the native checksum, condition and immutable evidence metadata", async () => {
  const bytes = new Uint8Array(80).fill(11);
  const digest = await sha256Hex(bytes);
  const key = objectKey(digest);
  const metadata = evidenceMetadata(digest);
  const bucket = new FakeR2Bucket();
  const store = createLockedR2OwnerCaptureEvidenceStore(bucket);

  const durable = await store.putCreateOnly(key, bytes, metadata);
  assert.deepEqual(bucket.calls.map((call) => call.operation), ["put", "head"]);
  const put = bucket.calls[0];
  assert.equal(put.key, key);
  assert.deepEqual(bytesFrom(put.value), bytes);
  assert.deepEqual(put.options.onlyIf, { etagDoesNotMatch: "*" });
  assert.equal(put.options.sha256, digest);
  assert.deepEqual(put.options.httpMetadata, { contentType: "application/octet-stream" });
  assert.deepEqual(put.options.customMetadata, metadata);
  assert.equal(durable.key, key);
  assert.equal(durable.etag, ETAG);
  assert.equal(durable.size, bytes.byteLength);
  assert.deepEqual(durable.customMetadata, metadata);
});

test("a conditional create race is accepted only after an exact durable re-HEAD", async () => {
  const bytes = new Uint8Array(80).fill(12);
  const digest = await sha256Hex(bytes);
  const key = objectKey(digest);
  const metadata = evidenceMetadata(digest);
  const bucket = new FakeR2Bucket();
  bucket.seed(key, bytes, metadata);
  const store = createLockedR2OwnerCaptureEvidenceStore(bucket);

  const durable = await store.putCreateOnly(key, bytes, metadata);
  assert.equal(durable.etag, ETAG);
  assert.deepEqual(bucket.calls.map((call) => call.operation), ["put", "head"]);
  assert.deepEqual(bucket.calls[0].options.onlyIf, { etagDoesNotMatch: "*" });

  const mismatched = new FakeR2Bucket();
  mismatched.seed(key, bytes, evidenceMetadata(digest, "f".repeat(64)));
  await assert.rejects(
    createLockedR2OwnerCaptureEvidenceStore(mismatched).putCreateOnly(key, bytes, metadata),
    assertStorageUnavailable,
  );
  assert.deepEqual(mismatched.calls.map((call) => call.operation), ["put", "head"]);
});

test("bounded GET is etag-bound and reads only the declared ciphertext stream", async () => {
  const bytes = new Uint8Array(96).fill(13);
  const digest = await sha256Hex(bytes);
  const key = objectKey(digest);
  const bucket = new FakeR2Bucket();
  bucket.seed(key, bytes, evidenceMetadata(digest));
  bucket.getImplementation = async (_key, options) => {
    assert.deepEqual(options.onlyIf, { etagMatches: ETAG });
    const stored = bucket.objects.get(key);
    return bodyFor(key, stored, [bytes.subarray(0, 17), bytes.subarray(17, 71), bytes.subarray(71)]);
  };
  const store = createLockedR2OwnerCaptureEvidenceStore(bucket);

  const object = await store.getBounded(key, { size: bytes.byteLength, etag: ETAG });
  assert.deepEqual(bucket.calls.map((call) => call.operation), ["get"]);
  assert.deepEqual(object.bytes, bytes);
  assert.equal(object.etag, ETAG);
  assert.equal(object.size, bytes.byteLength);
  assert.deepEqual(object.customMetadata, evidenceMetadata(digest));
});

test("bounded GET rejects overflowing, truncated and metadata-inconsistent bodies", async () => {
  const bytes = new Uint8Array(64).fill(17);
  const digest = await sha256Hex(bytes);
  const key = objectKey(digest);

  let overflowCanceled = false;
  const overflow = new FakeR2Bucket();
  overflow.seed(key, bytes, evidenceMetadata(digest));
  overflow.getImplementation = async () => bodyFor(
    key,
    overflow.objects.get(key),
    [bytes, Uint8Array.of(99)],
    () => { overflowCanceled = true; },
  );
  await assert.rejects(
    createLockedR2OwnerCaptureEvidenceStore(overflow).getBounded(key, { size: bytes.byteLength, etag: ETAG }),
    assertStorageUnavailable,
  );
  assert.equal(overflowCanceled, true);

  const truncated = new FakeR2Bucket();
  truncated.seed(key, bytes, evidenceMetadata(digest));
  truncated.getImplementation = async () => bodyFor(key, truncated.objects.get(key), [bytes.subarray(0, 63)]);
  await assert.rejects(
    createLockedR2OwnerCaptureEvidenceStore(truncated).getBounded(key, { size: bytes.byteLength, etag: ETAG }),
    assertStorageUnavailable,
  );

  const dishonest = new FakeR2Bucket();
  dishonest.seed(key, bytes.subarray(0, 63), evidenceMetadata(digest));
  dishonest.getImplementation = async () => bodyFor(key, dishonest.objects.get(key));
  await assert.rejects(
    createLockedR2OwnerCaptureEvidenceStore(dishonest).getBounded(key, { size: bytes.byteLength, etag: ETAG }),
    assertStorageUnavailable,
  );

  const wrongChecksum = new FakeR2Bucket();
  wrongChecksum.seed(key, bytes, evidenceMetadata(digest), { sha256: new ArrayBuffer(32) });
  await assert.rejects(
    createLockedR2OwnerCaptureEvidenceStore(wrongChecksum).getBounded(
      key,
      { size: bytes.byteLength, etag: ETAG },
    ),
    assertStorageUnavailable,
  );
});

test("missing objects stay distinct from bodyless conditional failures", async () => {
  const bytes = new Uint8Array(48).fill(19);
  const digest = await sha256Hex(bytes);
  const key = objectKey(digest);
  const missing = createLockedR2OwnerCaptureEvidenceStore(new FakeR2Bucket());
  assert.equal(await missing.head(key), null);
  assert.equal(await missing.getBounded(key, { size: bytes.byteLength, etag: ETAG }), null);

  const conditional = new FakeR2Bucket();
  conditional.seed(key, bytes, evidenceMetadata(digest));
  await assert.rejects(
    createLockedR2OwnerCaptureEvidenceStore(conditional).getBounded(
      key,
      { size: bytes.byteLength, etag: "different-etag" },
    ),
    assertStorageUnavailable,
  );
  assert.deepEqual(conditional.calls[0].options.onlyIf, { etagMatches: "different-etag" });
});

test("invalid keys, inputs and provider exceptions fail closed without leaking provider details", async () => {
  const bytes = new Uint8Array(64).fill(23);
  const digest = await sha256Hex(bytes);
  const key = objectKey(digest);
  const metadata = evidenceMetadata(digest);
  const noProvider = new FakeR2Bucket();
  const store = createLockedR2OwnerCaptureEvidenceStore(noProvider);

  await assert.rejects(store.head(`${OWNER_CAPTURE_EVIDENCE_PREFIX}ff/${digest}`), assertStorageUnavailable);
  await assert.rejects(store.head(`other/${digest}`), assertStorageUnavailable);
  await assert.rejects(
    store.putCreateOnly(key, new Uint8Array(20), metadata),
    assertStorageUnavailable,
  );
  await assert.rejects(
    store.putCreateOnly(key, bytes, { ...metadata, ciphertextSha256: "f".repeat(64) }),
    assertStorageUnavailable,
  );
  await assert.rejects(
    store.getBounded(key, { size: OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES + 1, etag: ETAG }),
    assertStorageUnavailable,
  );
  await assert.rejects(
    store.getBounded(key, { size: bytes.byteLength, etag: 'bad"etag' }),
    assertStorageUnavailable,
  );
  assert.deepEqual(noProvider.calls, []);

  const sensitive = "provider-internal-secret-do-not-leak";
  for (const operation of ["head", "put", "get"]) {
    const bucket = new FakeR2Bucket();
    bucket[`${operation}Implementation`] = async () => {
      throw new Error(`R2 failure: ${sensitive}`);
    };
    const failing = createLockedR2OwnerCaptureEvidenceStore(bucket);
    let failure;
    try {
      if (operation === "head") await failing.head(key);
      else if (operation === "put") await failing.putCreateOnly(key, bytes, metadata);
      else await failing.getBounded(key, { size: bytes.byteLength, etag: ETAG });
    } catch (error) {
      failure = error;
    }
    assert.ok(assertStorageUnavailable(failure));
    assert.doesNotMatch(`${failure.message}\n${failure.stack}`, new RegExp(sensitive));
  }
});
