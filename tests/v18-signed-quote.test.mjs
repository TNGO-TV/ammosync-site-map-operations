import assert from "node:assert/strict";
import test from "node:test";

import {
  SignedQuoteError,
  quoteEligibilityEvidenceSha256,
  signQuotePayload,
  verifySignedQuote,
} from "../lib/signed-quote.ts";

const environment = {
  AMMOSYNC_QUOTE_SIGNING_KEY_ID: "quote-key-v18-test",
  AMMOSYNC_QUOTE_SIGNING_SECRET: "test-only-signing-secret-with-more-than-32-characters",
};

function payload(overrides = {}) {
  return {
    quoteId: "quote_signed_v18",
    memberId: "usr_signed_v18",
    productId: "federal-ae9ap",
    merchantId: "mrc_0001",
    quantity: 2,
    fulfillment: "STORAGE",
    unitPriceCents: 1428,
    subtotalCents: 2856,
    marketReferenceCents: 1446,
    runtimeMode: "PILOT",
    eligibilityEvidenceSha256: "e".repeat(64),
    expiresAt: 2000,
    signedAt: 1000,
    version: 1,
    ...overrides,
  };
}

async function storedFor(expectedPayload, overrides = {}) {
  const signed = await signQuotePayload({ payload: expectedPayload, environment });
  return {
    runtimeMode: expectedPayload.runtimeMode,
    ...signed,
    signedAt: expectedPayload.signedAt,
    eligibilityEvidenceSha256: expectedPayload.eligibilityEvidenceSha256,
    legacyUnsignedV17: 0,
    ...overrides,
  };
}

async function rejectsCode(action, code) {
  await assert.rejects(action, (error) => error instanceof SignedQuoteError && error.code === code);
}

test("PILOT quote signatures round-trip and eligibility evidence is order-independent", async () => {
  const expected = payload();
  const stored = await storedFor(expected);
  await verifySignedQuote({ stored, expectedPayload: expected, environment, now: 1500 });
  const left = await quoteEligibilityEvidenceSha256({
    simulation: false,
    grants: [
      { capability: "commerce", inputsSha256: "b".repeat(64) },
      { capability: "commerce", inputsSha256: "a".repeat(64) },
      { capability: "custody", inputsSha256: "c".repeat(64) },
    ],
  });
  const right = await quoteEligibilityEvidenceSha256({
    simulation: false,
    grants: [
      { capability: "custody", inputsSha256: "c".repeat(64) },
      { capability: "commerce", inputsSha256: "a".repeat(64) },
      { capability: "commerce", inputsSha256: "b".repeat(64) },
    ],
  });
  assert.equal(left, right);
});

test("quote verification rejects payload and signature tampering", async () => {
  const expected = payload();
  const stored = await storedFor(expected);
  await rejectsCode(
    () => verifySignedQuote({ stored, expectedPayload: payload({ quantity: 3, subtotalCents: 4284 }), environment, now: 1500 }),
    "QUOTE_PAYLOAD_TAMPERED",
  );
  await rejectsCode(
    () => verifySignedQuote({ stored: { ...stored, signatureSha256: "0".repeat(64) }, expectedPayload: expected, environment, now: 1500 }),
    "QUOTE_SIGNATURE_INVALID",
  );
});

test("quote verification rejects runtime, time, key and partial-evidence mismatches", async () => {
  const expected = payload();
  const stored = await storedFor(expected);
  await rejectsCode(
    () => verifySignedQuote({ stored, expectedPayload: payload({ runtimeMode: "PRODUCTION" }), environment, now: 1500 }),
    "QUOTE_RUNTIME_MISMATCH",
  );
  await rejectsCode(
    () => verifySignedQuote({ stored, expectedPayload: expected, environment, now: 2000 }),
    "QUOTE_SIGNATURE_EXPIRED",
  );
  await rejectsCode(
    () => verifySignedQuote({ stored, expectedPayload: payload({ signedAt: 1600 }), environment, now: 1500 }),
    "QUOTE_SIGNATURE_EXPIRED",
  );
  await rejectsCode(
    () => verifySignedQuote({ stored: { ...stored, signingKeyId: "old-key-v17" }, expectedPayload: expected, environment, now: 1500 }),
    "QUOTE_SIGNING_KEY_MISMATCH",
  );
  await rejectsCode(
    () => verifySignedQuote({ stored: { ...stored, signatureSha256: null }, expectedPayload: expected, environment, now: 1500 }),
    "QUOTE_SIGNATURE_REQUIRED",
  );
});

test("only a marked, unexpired V17 Demo quote may bypass signature presence", async () => {
  const expected = payload({ runtimeMode: "DEMO", signedAt: 0 });
  const unsigned = {
    runtimeMode: "DEMO",
    signedPayloadJson: null,
    signedPayloadSha256: null,
    signatureSha256: null,
    signingKeyId: null,
    signedAt: null,
    eligibilityEvidenceSha256: null,
    legacyUnsignedV17: 1,
  };
  await verifySignedQuote({ stored: unsigned, expectedPayload: expected, environment: {}, now: 1500 });
  await rejectsCode(
    () => verifySignedQuote({ stored: { ...unsigned, legacyUnsignedV17: 0 }, expectedPayload: expected, environment: {}, now: 1500 }),
    "QUOTE_SIGNATURE_REQUIRED",
  );
  await rejectsCode(
    () => verifySignedQuote({ stored: unsigned, expectedPayload: { ...expected, expiresAt: 1500 }, environment: {}, now: 1500 }),
    "QUOTE_SIGNATURE_EXPIRED",
  );
});
