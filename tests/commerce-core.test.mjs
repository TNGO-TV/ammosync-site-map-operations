import assert from "node:assert/strict";
import test from "node:test";

import {
  accountCreditReference,
  calculateAverageCostCents,
  calculateBuybackUnitCents,
  calculateExchangeCommissionCents,
  calculateReleasedCostCents,
  exchangePaymentReference,
  isExchangeStateEnabled,
  isPaymentVaultReference,
  normalizePaymentMethod,
  normalizeFulfillment,
  normalizeSettlementMethod,
  paymentReference,
  percentChange,
  shortageRiskLabel,
} from "../lib/commerce.ts";

test("TC-E2E-001 uses integer cents for quote, custody and buyback math", () => {
  const openingBoxes = 24;
  const openingCostCents = 33_672;
  const purchasedBoxes = 4;
  const purchasedCostCents = 5_712;
  const finalBoxes = openingBoxes + purchasedBoxes;
  const finalCostCents = openingCostCents + purchasedCostCents;

  assert.equal(finalBoxes, 28);
  assert.equal(finalCostCents, 39_384);
  assert.equal(calculateAverageCostCents(finalCostCents, finalBoxes), 1_407);
  assert.equal(1_446 * finalBoxes, 40_488);
  assert.equal(calculateBuybackUnitCents(1_446), 1_374);
  assert.equal(calculateBuybackUnitCents(1_446) * 2, 2_748);
  assert.equal(calculateReleasedCostCents(finalCostCents, finalBoxes, 2), 2_813);
});

test("forecast helpers preserve transparent risk and reference calculations", () => {
  assert.equal(percentChange(1_446, 1_421), 1.8);
  assert.equal(shortageRiskLabel(8), "LOW");
  assert.equal(shortageRiskLabel(29), "WATCH");
  assert.equal(shortageRiskLabel(46), "ELEVATED");
  assert.equal(shortageRiskLabel(60), "HIGH");
});

test("commerce boundaries accept only known fulfilment values and test references", () => {
  assert.equal(normalizeFulfillment("STORAGE"), "STORAGE");
  assert.equal(normalizeFulfillment("PICKUP"), "PICKUP");
  assert.equal(normalizeFulfillment("SHIP"), "SHIP");
  assert.equal(normalizeFulfillment("DELIVERY"), null);
  assert.equal(normalizeSettlementMethod("AMMOSYNC_CREDIT"), "AMMOSYNC_CREDIT");
  assert.equal(normalizeSettlementMethod("CASH_PAYOUT"), "CASH_PAYOUT");
  assert.equal(normalizeSettlementMethod("BANK_TRANSFER"), null);
  assert.equal(normalizePaymentMethod(undefined), "PAYMENTCO");
  assert.equal(normalizePaymentMethod("AMMOSYNC_CREDIT"), "AMMOSYNC_CREDIT");
  assert.equal(normalizePaymentMethod("ACH"), "ACH");
  assert.equal(normalizePaymentMethod("BANK_TRANSFER"), "BANK_TRANSFER");
  assert.equal(normalizePaymentMethod("2A_CARD"), "2A_CARD");
  assert.equal(normalizePaymentMethod("CARD_NUMBER"), null);
  assert.equal(isPaymentVaultReference("vaultref:paymentco:pm_opaque_reference_001"), true);
  assert.equal(isPaymentVaultReference("4242424242424242"), false);
  assert.equal(isPaymentVaultReference("vaultref:paymentco:123"), false);
  assert.equal(isPaymentVaultReference("vaultref:123:opaque_reference_001"), false);
  assert.match(paymentReference("auth", "12345678-1234-4234-8234-123456789abc"), /^pc_test_auth_[a-z0-9]+$/);
  assert.match(accountCreditReference("auth", "12345678-1234-4234-8234-123456789abc"), /^credit_test_auth_[a-z0-9]+$/);
});

test("TC-E2E-002 calculates exactly 3% on merchandise and keeps other costs separate", () => {
  const merchandiseSubtotalCents = 40_000;
  assert.equal(calculateExchangeCommissionCents(merchandiseSubtotalCents), 1_200);
  assert.equal(merchandiseSubtotalCents - calculateExchangeCommissionCents(merchandiseSubtotalCents), 38_800);
  assert.throws(() => calculateExchangeCommissionCents(400.25), /positive integer/);
  assert.equal(isExchangeStateEnabled("AZ"), true);
  assert.equal(isExchangeStateEnabled("az"), true);
  assert.equal(isExchangeStateEnabled("CA"), true);
  assert.equal(isExchangeStateEnabled("TX"), true);
  assert.equal(isExchangeStateEnabled("XX"), false);
  assert.match(exchangePaymentReference("12345678-1234-4234-8234-123456789abc"), /^pc_test_exchange_[a-z0-9]+$/);
});
