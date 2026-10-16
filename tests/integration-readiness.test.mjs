import assert from "node:assert/strict";
import test from "node:test";

import {
  assertSimulatedMoneyMovementAllowed,
  evaluateIntegrationReadiness,
  IntegrationConfigurationError,
  resolveRuntimeMode,
} from "../lib/integrations/readiness.ts";
import {
  businessDateForTimeZone,
  consecutiveCleanCloseCount,
  evidenceSha256,
  isIsoBusinessDate,
  PROVIDER_CLOSE_ATTESTATION_IMPLEMENTED,
  providerAttestedConsecutiveCleanCloseCount,
  reconciliationStatus,
} from "../lib/reconciliation.ts";

test("a missing runtime mode never defaults to DEMO; it fails closed", () => {
  const readiness = evaluateIntegrationReadiness({});
  assert.throws(() => resolveRuntimeMode({}), { code: "RUNTIME_MODE_NOT_EXPLICIT" });
  assert.equal(readiness.externalWritesEnabled, false);
  assert.ok(readiness.blockers.includes("RUNTIME_MODE_NOT_EXPLICIT"));
  assert.ok(!readiness.blockers.includes("RUNTIME_MODE_DEMO"));
  assert.ok(readiness.providers.every((provider) => provider.status !== "SIMULATION"));
  assert.throws(() => assertSimulatedMoneyMovementAllowed({}), { code: "RUNTIME_MODE_NOT_EXPLICIT" });
});

test("explicit DEMO off production stays the simulated, non-ready mode", () => {
  const environment = { AMMOSYNC_RUNTIME_MODE: "DEMO" };
  const readiness = evaluateIntegrationReadiness(environment);
  assert.equal(resolveRuntimeMode(environment), "DEMO");
  assert.equal(readiness.externalWritesEnabled, false);
  assert.ok(readiness.blockers.includes("RUNTIME_MODE_DEMO"));
  assert.ok(readiness.providers.every((provider) => provider.status === "SIMULATION"));
  assert.doesNotThrow(() => assertSimulatedMoneyMovementAllowed(environment));
});

test("pilot mode fails closed while any required integration is absent", () => {
  const environment = {
    AMMOSYNC_RUNTIME_MODE: "PILOT",
    AMMOSYNC_ARIZONA_PILOT_ENABLED: "true",
    COMPLIANCE_POLICY_VERSION: "az-pilot-v1",
    CUSTOMER_TERMS_SHA256: "a".repeat(64),
  };
  const readiness = evaluateIntegrationReadiness(environment);
  assert.equal(readiness.externalWritesEnabled, false);
  assert.ok(readiness.blockers.includes("PAYMENTS_NOT_CONFIGURED"));
  assert.throws(
    () => assertSimulatedMoneyMovementAllowed(environment),
    (error) => error instanceof IntegrationConfigurationError && error.code === "PAYMENT_ADAPTER_REQUIRED",
  );
});

test("readiness output exposes counts but never secret values", () => {
  const certification = "a".repeat(64);
  const environment = {
    AMMOSYNC_RUNTIME_MODE: "PILOT",
    AMMOSYNC_ARIZONA_PILOT_ENABLED: "true",
    COMPLIANCE_POLICY_VERSION: "az-pilot-v1",
    CUSTOMER_TERMS_SHA256: certification,
    CUSTOMER_AUTH_PROVIDER: "approved-auth",
    CUSTOMER_AUTH_ISSUER: "https://auth.example.test",
    CUSTOMER_AUTH_AUDIENCE: "ammosync-arizona",
    CUSTOMER_AUTH_CERTIFICATION_SHA256: certification,
    IDENTITY_PROVIDER: "approved-idv",
    IDENTITY_API_BASE_URL: "https://identity.example.test",
    IDENTITY_API_KEY: "secret-identity-key",
    IDENTITY_WEBHOOK_SECRET: "secret-identity-webhook",
    IDENTITY_CERTIFICATION_SHA256: certification,
    PAYMENT_PROVIDER: "paymentco",
    PAYMENT_API_BASE_URL: "https://payments.example.test",
    PAYMENT_API_KEY: "secret-payment-key",
    PAYMENT_WEBHOOK_SECRET: "secret-payment-webhook",
    PAYMENT_CERTIFICATION_SHA256: certification,
    WAREHOUSE_PROVIDER: "warehouse",
    WAREHOUSE_API_BASE_URL: "https://warehouse.example.test",
    WAREHOUSE_API_KEY: "secret-warehouse-key",
    WAREHOUSE_WEBHOOK_SECRET: "secret-warehouse-webhook",
    WAREHOUSE_CERTIFICATION_SHA256: certification,
    CARRIER_PROVIDER: "carrier",
    CARRIER_API_BASE_URL: "https://carrier.example.test",
    CARRIER_API_KEY: "secret-carrier-key",
    CARRIER_WEBHOOK_SECRET: "secret-carrier-webhook",
    CARRIER_CERTIFICATION_SHA256: certification,
    NOTIFICATIONS_PROVIDER: "notify",
    NOTIFICATIONS_API_BASE_URL: "https://notify.example.test",
    NOTIFICATIONS_API_KEY: "secret-notifications-key",
    NOTIFICATIONS_WEBHOOK_SECRET: "secret-notifications-webhook",
    NOTIFICATIONS_CERTIFICATION_SHA256: certification,
  };
  const readiness = evaluateIntegrationReadiness(environment, { launchApprovalActive: true });
  assert.equal(readiness.externalWritesEnabled, false);
  assert.equal(readiness.executionPlaneImplemented, false);
  assert.equal(readiness.outboxPublisherRegistered, false);
  assert.ok(readiness.blockers.includes("PAYMENTS_ADAPTER_NOT_IMPLEMENTED"));
  assert.ok(readiness.blockers.includes("OUTBOX_PUBLISHER_NOT_IMPLEMENTED"));
  assert.ok(readiness.blockers.includes("INTEGRATION_EXECUTION_PLANE_NOT_IMPLEMENTED"));
  const serialized = JSON.stringify(readiness);
  assert.doesNotMatch(serialized, /secret-/);
  assert.equal(readiness.providers.find((provider) => provider.key === "PAYMENTS")?.configuredVariableCount, 5);
  assert.equal(readiness.providers.find((provider) => provider.key === "PAYMENTS")?.status, "NOT_IMPLEMENTED");
});

test("placeholder and malformed configuration can never satisfy readiness", () => {
  const readiness = evaluateIntegrationReadiness({
    AMMOSYNC_RUNTIME_MODE: "PILOT",
    AMMOSYNC_ARIZONA_PILOT_ENABLED: "true",
    COMPLIANCE_POLICY_VERSION: "az-pilot-v1",
    PAYMENT_PROVIDER: "placeholder",
    PAYMENT_API_BASE_URL: "http://payments.invalid",
    PAYMENT_API_KEY: "short",
    PAYMENT_WEBHOOK_SECRET: "change-me",
    PAYMENT_CERTIFICATION_SHA256: "not-a-hash",
  }, { launchApprovalActive: true });
  const payments = readiness.providers.find((provider) => provider.key === "PAYMENTS");
  assert.equal(payments?.configured, false);
  assert.equal(readiness.externalWritesEnabled, false);
});

test("Arizona daily-close helpers are deterministic and require consecutive evidence", async () => {
  assert.equal(businessDateForTimeZone(new Date("2026-08-28T05:30:00Z")), "2026-08-27");
  assert.equal(isIsoBusinessDate("2026-02-29"), false);
  assert.equal(isIsoBusinessDate("2028-02-29"), true);
  const cleanSnapshot = {
    businessDate: "2026-08-27",
    stockImbalanceCount: 0,
    custodyImbalanceCount: 0,
    moneyImbalanceCents: 0,
    unresolvedCommandCount: 0,
    workflowIntegrityExceptionCount: 0,
    providerEvidenceMismatchCount: 0,
  };
  assert.equal(reconciliationStatus(cleanSnapshot), "CLEAN");
  assert.equal(reconciliationStatus({ ...cleanSnapshot, custodyImbalanceCount: 1 }), "EXCEPTION");
  assert.equal(reconciliationStatus({
    businessDate: "2026-08-27",
    stockImbalanceCount: 0,
    custodyImbalanceCount: 0,
    moneyImbalanceCents: 0,
  }), "EXCEPTION");
  for (const field of [
    "unresolvedCommandCount",
    "workflowIntegrityExceptionCount",
    "providerEvidenceMismatchCount",
  ]) {
    const missing = { ...cleanSnapshot };
    delete missing[field];
    assert.equal(reconciliationStatus(missing), "EXCEPTION");
    assert.equal(reconciliationStatus({ ...cleanSnapshot, [field]: 1 }), "EXCEPTION");
  }
  assert.equal(
    consecutiveCleanCloseCount(["2026-08-26", "2026-08-25", "2026-08-24"], new Date("2026-08-27T12:00:00Z")),
    3,
  );
  assert.equal(
    consecutiveCleanCloseCount(["2026-08-26", "2026-08-24"], new Date("2026-08-27T12:00:00Z")),
    1,
  );
  assert.equal(
    consecutiveCleanCloseCount(["2026-08-27"], new Date("2026-08-28T05:30:00Z")),
    0,
  );
  const hash = await evidenceSha256(cleanSnapshot);
  assert.match(hash, /^[a-f0-9]{64}$/);
});

test("14 forged provider-matched close labels cannot satisfy launch without code-owned attestation", () => {
  const now = new Date("2026-08-28T12:00:00Z");
  const storedProviderMatchedCleanRows = Array.from({ length: 14 }, (_, index) => {
    const date = new Date("2026-08-27T00:00:00Z");
    date.setUTCDate(date.getUTCDate() - index);
    return date.toISOString().slice(0, 10);
  });

  assert.equal(consecutiveCleanCloseCount(storedProviderMatchedCleanRows, now), 14);
  assert.equal(PROVIDER_CLOSE_ATTESTATION_IMPLEMENTED, false);
  assert.equal(providerAttestedConsecutiveCleanCloseCount(storedProviderMatchedCleanRows, now), 0);
});
