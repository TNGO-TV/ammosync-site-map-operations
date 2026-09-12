import assert from "node:assert/strict";
import test from "node:test";

import {
  OWNER_CAPTURE_ENVELOPE_SCHEMA,
  OWNER_CAPTURE_PLAINTEXT_SCHEMA,
  ownerCaptureAad,
  ownerCapturePublicKeyIdentity,
} from "../lib/owner-research-capture-contract.ts";
import { encryptOwnerCapture } from "../lib/owner-research-capture-crypto.ts";

function fromBase64Url(value) {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

async function sha256Hex(value) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const digest = await crypto.subtle.digest("SHA-256", Uint8Array.from(bytes).buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function keyFixture() {
  const pair = await crypto.subtle.generateKey(
    { name: "RSA-OAEP", modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["encrypt", "decrypt"],
  );
  const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return {
    pair,
    configuration: {
      enabled: true,
      envelopeSchema: OWNER_CAPTURE_ENVELOPE_SCHEMA,
      plaintextSchema: OWNER_CAPTURE_PLAINTEXT_SCHEMA,
      encryptionKeyId: await sha256Hex(ownerCapturePublicKeyIdentity(publicJwk)),
      publicJwk,
      maxPayloadBytes: 16 * 1024 * 1024,
    },
  };
}

async function decryptCapture(sealed, privateKey) {
  const rawKey = await crypto.subtle.decrypt(
    { name: "RSA-OAEP" },
    privateKey,
    fromBase64Url(sealed.manifest.wrappedKey),
  );
  const contentKey = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["decrypt"]);
  const aad = new TextEncoder().encode(ownerCaptureAad(sealed.manifest));
  const plaintext = new Uint8Array(await crypto.subtle.decrypt({
    name: "AES-GCM",
    iv: fromBase64Url(sealed.manifest.iv),
    additionalData: aad,
    tagLength: 128,
  }, contentKey, sealed.ciphertext));
  const headerLength = new DataView(plaintext.buffer, plaintext.byteOffset, 4).getUint32(0, false);
  const headerEnd = 4 + headerLength;
  return {
    header: JSON.parse(new TextDecoder().decode(plaintext.subarray(4, headerEnd))),
    payload: plaintext.subarray(headerEnd),
  };
}

test("browser capture encrypts all research details and round-trips only with the local private key", async () => {
  const { pair, configuration } = await keyFixture();
  const url = new TextEncoder().encode("https://example.test/private-report?q=sku");
  const sealed = await encryptOwnerCapture({
    kind: "URL",
    category: "NEWS_REPORTS",
    title: "Private manufacturer report",
    payload: url,
    originalName: null,
    mediaType: "text/uri-list;charset=utf-8",
  }, configuration);

  assert.equal(sealed.manifest.wrappedKey.length, 512);
  assert.equal(sealed.manifest.iv.length, 16);
  assert.equal(sealed.manifest.clientRequestId, sealed.manifest.submissionId);
  assert.equal(sealed.manifest.ciphertextByteSize, sealed.ciphertext.byteLength);
  assert.equal(await sha256Hex(sealed.ciphertext), sealed.manifest.ciphertextSha256);
  assert.doesNotMatch(new TextDecoder().decode(sealed.ciphertext), /example\.test|manufacturer|sku/i);

  const opened = await decryptCapture(sealed, pair.privateKey);
  assert.equal(opened.header.schema, OWNER_CAPTURE_PLAINTEXT_SCHEMA);
  assert.equal(opened.header.submissionId, sealed.manifest.submissionId);
  assert.equal(opened.header.analysisLane, "CONTEXTUAL_NEWS");
  assert.deepEqual(opened.header.requestedOperations, ["RETAIN_RAW", "DETERMINISTIC_EXTRACT"]);
  assert.deepEqual(opened.header.authority, {
    grantsRights: false,
    authorizesModelUse: false,
    authorizesCustomerPublication: false,
    authorizesCommerceWrites: false,
    authorizesProcurement: false,
  });
  assert.equal(new TextDecoder().decode(opened.payload), "https://example.test/private-report?q=sku");
  assert.equal(opened.header.payload.sha256, await sha256Hex(opened.payload));
});

test("AAD, ciphertext and private-key substitution fail closed", async () => {
  const left = await keyFixture();
  const right = await keyFixture();
  const sealed = await encryptOwnerCapture({
    kind: "NOTE",
    category: "AUTO",
    title: "",
    payload: new TextEncoder().encode("Backtest this hypothesis; do not assume it is true."),
    originalName: "owner-note.txt",
    mediaType: "text/plain;charset=utf-8",
  }, left.configuration);
  const opened = await decryptCapture(sealed, left.pair.privateKey);
  assert.equal(opened.header.analysisLane, "OWNER_REVIEW");
  assert.deepEqual(opened.header.requestedOperations, ["RETAIN_RAW"]);

  await assert.rejects(decryptCapture(sealed, right.pair.privateKey));
  const tamperedCiphertext = { ...sealed, ciphertext: Uint8Array.from(sealed.ciphertext) };
  tamperedCiphertext.ciphertext[0] ^= 1;
  await assert.rejects(decryptCapture(tamperedCiphertext, left.pair.privateKey));
  const relabelled = { ...sealed, manifest: { ...sealed.manifest, clientRequestId: crypto.randomUUID() } };
  await assert.rejects(decryptCapture(relabelled, left.pair.privateKey));
});

test("the same private material is sealed differently every time", async () => {
  const fixture = await keyFixture();
  const draft = {
    kind: "FILE",
    category: "PRICE_LISTS",
    title: "Q4 price list",
    payload: new TextEncoder().encode("sku,price\nABC,10\n"),
    originalName: "prices.csv",
    mediaType: "text/csv",
  };
  const left = await encryptOwnerCapture(draft, fixture.configuration);
  const right = await encryptOwnerCapture(draft, fixture.configuration);
  assert.notEqual(left.manifest.submissionId, right.manifest.submissionId);
  assert.notEqual(left.manifest.iv, right.manifest.iv);
  assert.notEqual(left.manifest.wrappedKey, right.manifest.wrappedKey);
  assert.notEqual(left.manifest.ciphertextSha256, right.manifest.ciphertextSha256);
});
