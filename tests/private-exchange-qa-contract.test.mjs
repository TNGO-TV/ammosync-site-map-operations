import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { exchangeTradeForResponse } from "../lib/exchange-trade-response.ts";

const root = new URL("../", import.meta.url);

test("the QA deployment gate runs before identity and request-body database work", () => {
  const route = readFileSync(new URL("app/api/exchange/trades/route.ts", root), "utf8");
  const sameOriginIndex = route.indexOf("requireSameOriginJson(request)");
  const qaGateIndex = route.indexOf("resolvePrivateExchangeQaConfiguration(");
  const identityIndex = route.indexOf("requireActiveMember()");
  const bodyIndex = route.indexOf("readJsonObject(request)");

  assert.ok(sameOriginIndex >= 0);
  assert.ok(qaGateIndex > sameOriginIndex);
  assert.ok(identityIndex > qaGateIndex);
  assert.ok(bodyIndex > identityIndex);
  assert.match(route, /PrivateExchangeQaConfigurationError[\s\S]*404, "NOT_FOUND"/);
});

test("the QA scenario is server-armed, durable, and used by both creation and replay", () => {
  const route = readFileSync(new URL("app/api/exchange/trades/route.ts", root), "utf8");
  const qa = readFileSync(new URL("lib/private-exchange-qa.ts", root), "utf8");
  const allowedPayload = route.match(/assertOnlyKeys\(payload, \[([^\]]+)\]\)/)?.[1] ?? "";
  const applications = route.match(/applyPrivateVerificationOrQaScenario\(\{/g) ?? [];

  assert.doesNotMatch(allowedPayload, /qa|scenario|directive/i);
  assert.match(route, /PRIVATE_EXCHANGE_QA_SCENARIO_ARMED/);
  assert.match(route, /CAST\(strftime\('%s', 'now'\) AS INTEGER\) < \?/);
  assert.match(route, /audit\.detail_json[\s\S]*AS internalQaDetailJson/);
  assert.match(route, /COUNT\(\*\)[\s\S]*AS internalQaMarkerCount/);
  assert.match(route, /AS internalQaValidMarkerCount/);
  assert.match(qa, /markerCount !== 1/);
  assert.match(qa, /validMarkerCount !== 1/);
  assert.match(route, /evidence\.targetSha256 !== expectedTargetSha256/);
  assert.equal(applications.length, 2);
  assert.match(route, /PAUSE_BEFORE_AUTOMATED_VERIFICATION/);
  assert.match(route, /QA_CONTROLLED_AUTOMATED_EXCEPTION/);
  assert.match(route, /quarantinePrivateExchangeQaEscrow\(\{/);
});

test("participant trade projection never exposes internal QA recovery evidence", () => {
  const response = exchangeTradeForResponse({
    clientRequestId: "client-request-sentinel",
    id: "trade-safe",
    internalQaDetailJson: "INTERNAL_QA_EVIDENCE_SENTINEL",
    internalQaMarkerCount: 1,
    internalQaValidMarkerCount: 1,
    paymentInputRef: "payment-input-sentinel",
    paymentReference: "payment-reference-sentinel",
    sellerProceedsCents: 9_999,
    status: "PROCESSING",
  });

  const serialized = JSON.stringify(response);
  assert.deepEqual(response, { id: "trade-safe", status: "PROCESSING" });
  assert.doesNotMatch(serialized, /client-request|directive|AUTOMATED|payment|9999/i);
});

test("the internal QA helpers cannot call providers or mutate arbitrary workflow state", () => {
  const gate = readFileSync(new URL("lib/private-exchange-qa.ts", root), "utf8");
  const quarantine = readFileSync(new URL("lib/private-exchange-qa-store.ts", root), "utf8");
  const combined = `${gate}\n${quarantine}`;

  assert.doesNotMatch(combined, /\bfetch\s*\(/);
  assert.doesNotMatch(combined, /workflow_commands|integration_outbox|provider_outcome_events/i);
  assert.doesNotMatch(quarantine, /\bUPDATE\b|\bDELETE\b/i);
  assert.doesNotMatch(quarantine, /custody_lot_transfers|exchange_trade_sandbox_actions/i);
  assert.match(quarantine, /QA_CONTROLLED_QUARANTINE/);
});
