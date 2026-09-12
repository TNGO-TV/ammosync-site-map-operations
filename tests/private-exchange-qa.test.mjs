import assert from "node:assert/strict";
import test from "node:test";

import {
  isPrivateExchangeQaScenario,
  matchesPrivateExchangeQaTarget,
  PRIVATE_EXCHANGE_QA_ENVIRONMENT_KEYS,
  PRIVATE_EXCHANGE_QA_SCENARIOS,
  parsePrivateExchangeQaAuditEvidence,
  PrivateExchangeQaAuditEvidenceError,
  PrivateExchangeQaConfigurationError,
  resolvePrivateExchangeQaConfiguration,
} from "../lib/private-exchange-qa.ts";

const NOW = Date.parse("2026-09-01T12:00:00.000Z");
const REQUEST_URL = "https://private-qa.example.test/api/exchange/trades";
const TARGET = Object.freeze({
  buyerMemberId: "11111111-1111-4111-8111-111111111111",
  listingId: "22222222-2222-4222-8222-222222222222",
  tradeRequestId: "33333333-3333-4333-8333-333333333333",
  quantity: 2,
});
const TARGET_SHA256 = "a".repeat(64);
const VALID_AUDIT_DETAIL = Object.freeze({
  directiveId: "44444444-4444-4444-8444-444444444444",
  expiresAt: Math.floor(NOW / 1_000) + 300,
  externalProviderWrites: false,
  realFundsMoved: false,
  runtimeMode: "DEMO",
  scenario: "PAUSE_BEFORE_AUTOMATED_VERIFICATION",
  targetSha256: TARGET_SHA256,
  version: 1,
});

function validEnvironment(overrides = {}) {
  return {
    AMMOSYNC_INTERNAL_QA_HARNESS: "ENABLED",
    AMMOSYNC_INTERNAL_QA_ORIGIN: "https://private-qa.example.test",
    AMMOSYNC_INTERNAL_QA_SCENARIO: "PAUSE_BEFORE_AUTOMATED_VERIFICATION",
    AMMOSYNC_INTERNAL_QA_DIRECTIVE_ID: "44444444-4444-4444-8444-444444444444",
    AMMOSYNC_INTERNAL_QA_BUYER_MEMBER_ID: TARGET.buyerMemberId,
    AMMOSYNC_INTERNAL_QA_LISTING_ID: TARGET.listingId,
    AMMOSYNC_INTERNAL_QA_TRADE_REQUEST_ID: TARGET.tradeRequestId,
    AMMOSYNC_INTERNAL_QA_QUANTITY: String(TARGET.quantity),
    AMMOSYNC_INTERNAL_QA_EXPIRES_AT: String(Math.floor(NOW / 1_000) + 300),
    AMMOSYNC_RUNTIME_MODE: "DEMO",
    AMMOSYNC_PRIVATE_TRANSACTION_SANDBOX: "ENABLED",
    AMMOSYNC_ARIZONA_PILOT_ENABLED: "false",
    ...overrides,
  };
}

function assertInvalid(environment, requestUrl = REQUEST_URL, now = NOW) {
  assert.throws(
    () => resolvePrivateExchangeQaConfiguration(environment, requestUrl, now),
    (error) => error instanceof PrivateExchangeQaConfigurationError
      && error.status === 503
      && error.code === "PRIVATE_EXCHANGE_QA_CONFIGURATION_INVALID"
      && error.message === "The internal private-exchange QA harness is not safely configured.",
  );
}

test("zero QA keys leaves the normal path inactive", () => {
  assert.equal(resolvePrivateExchangeQaConfiguration({}, "not even parsed", NOW), null);
  assert.equal(resolvePrivateExchangeQaConfiguration({
    AMMOSYNC_RUNTIME_MODE: "PRODUCTION",
    AMMOSYNC_PUBLIC_PREVIEW_MODE: "ISOLATED_DEMO",
  }, "http://ammosync.co.za/api/exchange/trades", NOW), null);
});

test("a fully explicit, short-lived private Demo directive resolves", () => {
  const configuration = resolvePrivateExchangeQaConfiguration(validEnvironment(), REQUEST_URL, NOW);

  assert.deepEqual(configuration, {
    scenario: "PAUSE_BEFORE_AUTOMATED_VERIFICATION",
    directiveId: "44444444-4444-4444-8444-444444444444",
    origin: "https://private-qa.example.test",
    expiresAt: Math.floor(NOW / 1_000) + 300,
    target: TARGET,
  });
  assert.equal(matchesPrivateExchangeQaTarget(configuration, TARGET), true);
});

test("every fixed scenario is accepted, and arbitrary commands are rejected", () => {
  assert.deepEqual(PRIVATE_EXCHANGE_QA_SCENARIOS, [
    "PAUSE_BEFORE_AUTOMATED_VERIFICATION",
    "FORCE_VERIFICATION_EXCEPTION",
    "FORCE_VERIFICATION_EXCEPTION_WITH_QUARANTINE",
  ]);

  for (const scenario of PRIVATE_EXCHANGE_QA_SCENARIOS) {
    assert.equal(isPrivateExchangeQaScenario(scenario), true);
    assert.equal(
      resolvePrivateExchangeQaConfiguration(
        validEnvironment({ AMMOSYNC_INTERNAL_QA_SCENARIO: scenario }),
        REQUEST_URL,
        NOW,
      )?.scenario,
      scenario,
    );
  }
  for (const scenario of ["SETTLE", "CANCEL", "QUARANTINE", "force_verification_exception", " FORCE_VERIFICATION_EXCEPTION"] ) {
    assert.equal(isPrivateExchangeQaScenario(scenario), false);
    assertInvalid(validEnvironment({ AMMOSYNC_INTERNAL_QA_SCENARIO: scenario }));
  }
});

test("any partial QA directive fails closed with the same generic error", () => {
  assertInvalid({ AMMOSYNC_INTERNAL_QA_HARNESS: "ENABLED" });

  for (const missingKey of PRIVATE_EXCHANGE_QA_ENVIRONMENT_KEYS) {
    const environment = validEnvironment();
    delete environment[missingKey];
    assertInvalid(environment);
  }
});

test("deployment guards require exact raw Demo-only values", () => {
  for (const [key, unsafeValues] of Object.entries({
    AMMOSYNC_INTERNAL_QA_HARNESS: [undefined, "enabled", " ENABLED", "ENABLED "],
    AMMOSYNC_RUNTIME_MODE: [undefined, "demo", "PILOT", "PRODUCTION"],
    AMMOSYNC_PRIVATE_TRANSACTION_SANDBOX: [undefined, "enabled", "DISABLED"],
    AMMOSYNC_ARIZONA_PILOT_ENABLED: [undefined, "False", "true"],
  })) {
    for (const value of unsafeValues) assertInvalid(validEnvironment({ [key]: value }));
  }

  for (const value of ["", "ISOLATED_DEMO", "DISABLED", null]) {
    assertInvalid(validEnvironment({ AMMOSYNC_PUBLIC_PREVIEW_MODE: value }));
  }
});

test("the configured origin must be an exact noncanonical HTTPS request origin", () => {
  for (const origin of [
    "http://private-qa.example.test",
    "https://private-qa.example.test/",
    "https://private-qa.example.test/path",
    "https://user:pass@private-qa.example.test",
    "https://ammosync.co.za",
    "https://www.ammosync.co.za",
    "https://AMMOSYNC.CO.ZA.",
    " private-qa.example.test",
    "not-a-url",
  ]) {
    assertInvalid(validEnvironment({ AMMOSYNC_INTERNAL_QA_ORIGIN: origin }));
  }

  assertInvalid(validEnvironment(), "https://different-private.example.test/api/exchange/trades");
  assertInvalid(validEnvironment(), "http://private-qa.example.test/api/exchange/trades");
  assertInvalid(validEnvironment(), "not-a-url");
});

test("expiry is a future epoch second no farther than ten minutes", () => {
  const nowEpoch = Math.floor(NOW / 1_000);
  assert.equal(
    resolvePrivateExchangeQaConfiguration(
      validEnvironment({ AMMOSYNC_INTERNAL_QA_EXPIRES_AT: String(nowEpoch + 600) }),
      REQUEST_URL,
      NOW,
    )?.expiresAt,
    nowEpoch + 600,
  );

  for (const expiry of [
    String(nowEpoch),
    String(nowEpoch - 1),
    String(nowEpoch + 601),
    `${nowEpoch + 1}.5`,
    ` ${nowEpoch + 1}`,
    "tomorrow",
    "",
  ]) {
    assertInvalid(validEnvironment({ AMMOSYNC_INTERNAL_QA_EXPIRES_AT: expiry }));
  }
  assertInvalid(validEnvironment(), REQUEST_URL, Number.NaN);
  assertInvalid(validEnvironment(), REQUEST_URL, new Date("invalid"));
});

test("directive and target identifiers must be UUIDs", () => {
  for (const key of [
    "AMMOSYNC_INTERNAL_QA_DIRECTIVE_ID",
    "AMMOSYNC_INTERNAL_QA_BUYER_MEMBER_ID",
    "AMMOSYNC_INTERNAL_QA_LISTING_ID",
    "AMMOSYNC_INTERNAL_QA_TRADE_REQUEST_ID",
  ]) {
    for (const value of ["not-a-uuid", "", "00000000-0000-0000-0000-000000000000", " 11111111-1111-4111-8111-111111111111"]) {
      assertInvalid(validEnvironment({ [key]: value }));
    }
  }
});

test("quantity is an exact decimal integer from 1 through 25", () => {
  for (const quantity of ["1", "25"]) {
    assert.equal(
      resolvePrivateExchangeQaConfiguration(
        validEnvironment({ AMMOSYNC_INTERNAL_QA_QUANTITY: quantity }),
        REQUEST_URL,
        NOW,
      )?.target.quantity,
      Number(quantity),
    );
  }
  for (const quantity of ["0", "26", "01", "1.0", "-1", " 2", "2 ", "two", 2]) {
    assertInvalid(validEnvironment({ AMMOSYNC_INTERNAL_QA_QUANTITY: quantity }));
  }
});

test("target matching is exact across identity, listing, request, and quantity", () => {
  const configuration = resolvePrivateExchangeQaConfiguration(validEnvironment(), REQUEST_URL, NOW);
  assert.ok(configuration);

  for (const changed of [
    { buyerMemberId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
    { listingId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" },
    { tradeRequestId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" },
    { quantity: 3 },
    { quantity: 2.5 },
  ]) {
    assert.equal(matchesPrivateExchangeQaTarget(configuration, { ...TARGET, ...changed }), false);
  }
});

test("durable audit evidence has one exact system marker and a fixed safe shape", () => {
  assert.equal(parsePrivateExchangeQaAuditEvidence({
    detailJson: null,
    markerCount: 0,
    validMarkerCount: 0,
  }), null);
  assert.deepEqual(parsePrivateExchangeQaAuditEvidence({
    detailJson: JSON.stringify(VALID_AUDIT_DETAIL),
    expectedTargetSha256: TARGET_SHA256,
    markerCount: 1,
    validMarkerCount: 1,
  }), {
    directiveId: VALID_AUDIT_DETAIL.directiveId,
    scenario: VALID_AUDIT_DETAIL.scenario,
    targetSha256: TARGET_SHA256,
  });
});

test("malformed, duplicate, stale, or target-mismatched QA evidence fails closed", () => {
  const invalidInputs = [
    { detailJson: null, markerCount: 1, validMarkerCount: 1 },
    { detailJson: "not-json", markerCount: 1, validMarkerCount: 1 },
    { detailJson: JSON.stringify(VALID_AUDIT_DETAIL), markerCount: 2, validMarkerCount: 1 },
    { detailJson: JSON.stringify(VALID_AUDIT_DETAIL), markerCount: 1, validMarkerCount: 0 },
    { detailJson: JSON.stringify({ ...VALID_AUDIT_DETAIL, extra: "blocked" }), markerCount: 1, validMarkerCount: 1 },
    { detailJson: JSON.stringify({ ...VALID_AUDIT_DETAIL, directiveId: "not-a-uuid" }), markerCount: 1, validMarkerCount: 1 },
    { detailJson: JSON.stringify({ ...VALID_AUDIT_DETAIL, scenario: "SETTLE_NOW" }), markerCount: 1, validMarkerCount: 1 },
    { detailJson: JSON.stringify({ ...VALID_AUDIT_DETAIL, targetSha256: "A".repeat(64) }), markerCount: 1, validMarkerCount: 1 },
    { detailJson: JSON.stringify({ ...VALID_AUDIT_DETAIL, expiresAt: 0 }), markerCount: 1, validMarkerCount: 1 },
    { detailJson: JSON.stringify({ ...VALID_AUDIT_DETAIL, realFundsMoved: true }), markerCount: 1, validMarkerCount: 1 },
    { detailJson: JSON.stringify({ ...VALID_AUDIT_DETAIL, externalProviderWrites: true }), markerCount: 1, validMarkerCount: 1 },
    { detailJson: JSON.stringify({ ...VALID_AUDIT_DETAIL, runtimeMode: "PILOT" }), markerCount: 1, validMarkerCount: 1 },
    { detailJson: JSON.stringify({ ...VALID_AUDIT_DETAIL, version: 2 }), markerCount: 1, validMarkerCount: 1 },
    {
      detailJson: JSON.stringify(VALID_AUDIT_DETAIL),
      expectedTargetSha256: "b".repeat(64),
      markerCount: 1,
      validMarkerCount: 1,
    },
  ];

  for (const input of invalidInputs) {
    assert.throws(
      () => parsePrivateExchangeQaAuditEvidence(input),
      (error) => error instanceof PrivateExchangeQaAuditEvidenceError,
    );
  }
});
