import assert from "node:assert/strict";
import test from "node:test";

import {
  DRAFT_SHADOW_INDICATOR_POLICY,
  ShadowMarketPolicyError,
  assessShadowMarketOffer as assessTrustedShadowMarketOffer,
  shadowFeatureManifestSha256,
  validateShadowPrediction,
} from "../lib/shadow-market.ts";
import {
  MARKET_DISTRIBUTOR_CONNECTOR_EXECUTION_ENABLED,
  MarketConnectorError,
  REGISTERED_MARKET_DISTRIBUTOR_CONNECTORS,
  marketConnectorRegistryStatus,
  runMarketDistributorConnector,
} from "../lib/market-connectors.ts";

const now = 2_000_000;

function selected(overrides = {}) {
  return {
    id: "selected-offer",
    productId: "norma-training-9mm",
    basketQuantity: 2,
    availableQuantity: 10,
    basketPriceCents: 3_000,
    totalRounds: 100,
    destinationCountryCode: "US",
    destinationStateCode: "AZ",
    destinationPostalCode: "85004",
    priceBasis: "DELIVERED_BEFORE_TAX",
    mandatoryCostsConfirmed: true,
    availability: "IN_STOCK",
    verifiedAt: now - 60,
    ...overrides,
  };
}

function reference(overrides = {}) {
  return {
    medianPricePerRoundMicros: 32_000_000,
    p20PricePerRoundMicros: 29_000_000,
    p80PricePerRoundMicros: 35_000_000,
    observationCount: 10,
    independentSourceGroupCount: 5,
    deliveredCostCompletenessBps: 9_500,
    maxSourceGroupShareBps: 3_000,
    asOfAt: now - 300,
    ...overrides,
  };
}

function alternative(overrides = {}) {
  return {
    ...selected({ id: "alternative-offer", productId: "federal-training-9mm", basketPriceCents: 2_700 }),
    channel: "AMMOSYNC_EXECUTABLE",
    comparisonBasis: "APPROVED_COMPARABLE",
    comparableClassKey: "training-9mm-115gr-brass-fmj",
    ...overrides,
  };
}

const resolvedApproval = {
  classId: "comparable-class-ledger-001",
  selectedProductDecisionId: "comparability-decision-selected-001",
  alternativeProductDecisionId: "comparability-decision-alternative-001",
};

function assessmentDb(referenceBand, options = {}) {
  return {
    prepare(sql) {
      return {
        bind(...parameters) {
          return {
            async first() {
              if (sql.includes("FROM market_feature_snapshots feature")) {
                return options.missingReference ? null : {
                  featureSnapshotId: "reference-feature-001",
                  methodologyId: "method-shadow-v1",
                  productId: options.referenceProductId ?? parameters[1],
                  scope: options.referenceScope ?? "US_AZ_DELIVERED_BEFORE_TAX_V1",
                  asOfAt: referenceBand.asOfAt,
                  featuresJson: JSON.stringify({
                    referenceBand: Object.fromEntries(
                      Object.entries(referenceBand).filter(([key]) => key !== "asOfAt"),
                    ),
                  }),
                };
              }
              if (sql.includes("WITH latest_applicable_class")) {
                const comparableApproval = Object.prototype.hasOwnProperty.call(options, "comparableApproval")
                  ? options.comparableApproval
                  : resolvedApproval;
                return parameters[1] === "training-9mm-115gr-brass-fmj"
                  ? comparableApproval
                  : null;
              }
              throw new Error("Unexpected assessment query");
            },
          };
        },
      };
    },
  };
}

function assessShadowMarketOffer({ reference: referenceBand, ...input }) {
  return assessTrustedShadowMarketOffer({
    db: assessmentDb(referenceBand, input.dbOptions),
    selected: input.selected,
    alternatives: input.alternatives,
    referenceFeatureSnapshotId: "reference-feature-001",
    now: input.now,
  });
}

test("a single fresh executable AmmoSync comparable wins the neutral better-offer precedence", async () => {
  const result = await assessShadowMarketOffer({
    selected: selected({ basketPriceCents: 2_800 }),
    alternatives: [alternative({ basketPriceCents: 2_500 })],
    reference: reference(),
    now,
  });
  assert.equal(result.indicator, "BETTER_OFFERS_AVAILABLE");
  assert.equal(result.bestAlternativeId, "alternative-offer");
  assert.equal(result.comparisonBasis, "APPROVED_COMPARABLE");
  assert.equal(result.referenceFeatureSnapshotId, "reference-feature-001");
  assert.ok(result.savingsBps >= DRAFT_SHADOW_INDICATOR_POLICY.minimumBetterOfferSavingsBps);
});

test("external, stale, unavailable, insufficient and unapproved offers cannot create a CTA", async () => {
  const ineligible = [
    alternative({ id: "external", channel: "EXTERNAL_MARKET_OBSERVATION" }),
    alternative({ id: "stale", verifiedAt: now - 901 }),
    alternative({ id: "out", availability: "OUT_OF_STOCK" }),
    alternative({ id: "short", availableQuantity: 1 }),
    alternative({ id: "unapproved-comparable", comparableClassKey: "unapproved-class" }),
  ];
  const result = await assessShadowMarketOffer({ selected: selected(), alternatives: ineligible, reference: reference(), now });
  assert.notEqual(result.indicator, "BETTER_OFFERS_AVAILABLE");
  assert.equal(result.bestAlternativeId, null);
});

test("the live boundary derives both reference provenance and comparability proof from durable ledgers", async () => {
  for (const dbOptions of [
    { missingReference: true },
    { referenceProductId: "different-caliber-product" },
    { referenceScope: "US_OTHER_SCOPE" },
  ]) {
    const result = await assessShadowMarketOffer({
      selected: selected(), alternatives: [], reference: reference(), now, dbOptions,
    });
    assert.equal(result.indicator, "LIMITED_MARKET_DATA");
    assert.ok(result.reasonCodes.includes("REFERENCE_FEATURE_INVALID_OR_UNAVAILABLE"));
  }

  const forged = alternative({
    basketPriceCents: 2_500,
    comparableApproval: {
      classId: "forged-class",
      selectedProductDecisionId: "forged-selected",
      alternativeProductDecisionId: "forged-alternative",
    },
  });
  const result = await assessShadowMarketOffer({
    selected: selected({ basketPriceCents: 2_800 }),
    alternatives: [forged],
    reference: reference(),
    now,
    dbOptions: { comparableApproval: null },
  });
  assert.notEqual(result.indicator, "BETTER_OFFERS_AVAILABLE");
});

test("exact alternatives need no approval object, while cross-brand comparables require both products in one approved class", async () => {
  const exact = alternative({
    id: "exact-offer",
    productId: "norma-training-9mm",
    comparisonBasis: "EXACT",
    comparableClassKey: null,
    basketPriceCents: 2_500,
  });
  assert.equal((await assessShadowMarketOffer({
    selected: selected({ basketPriceCents: 2_800 }), alternatives: [exact], reference: reference(), now,
  })).bestAlternativeId, "exact-offer");

  const mislabeledCrossProductExact = alternative({
    id: "cross-product-labeled-exact",
    comparisonBasis: "EXACT",
    comparableClassKey: null,
    basketPriceCents: 2_500,
  });
  assert.notEqual((await assessShadowMarketOffer({
    selected: selected({ basketPriceCents: 2_800 }),
    alternatives: [mislabeledCrossProductExact],
    reference: reference(),
    now,
  })).indicator, "BETTER_OFFERS_AVAILABLE");

  const sameProductLabeledComparable = alternative({
    id: "same-product-labeled-comparable",
    productId: "norma-training-9mm",
    basketPriceCents: 2_500,
  });
  assert.notEqual((await assessShadowMarketOffer({
    selected: selected({ basketPriceCents: 2_800 }),
    alternatives: [sameProductLabeledComparable],
    reference: reference(),
    now,
  })).indicator, "BETTER_OFFERS_AVAILABLE");

  const invalidClassKeys = [
    null,
    " ",
    "unknown-class",
    " training-9mm-115gr-brass-fmj",
  ];
  for (const comparableClassKey of invalidClassKeys) {
    const withoutApprovalProof = alternative({ basketPriceCents: 2_500, comparableClassKey });
    assert.notEqual((await assessShadowMarketOffer({
      selected: selected({ basketPriceCents: 2_800 }), alternatives: [withoutApprovalProof], reference: reference(), now,
    })).indicator, "BETTER_OFFERS_AVAILABLE");
  }
});

test("untyped offers outside the fixed US/AZ/85004 delivered-before-tax scope are rejected", async () => {
  for (const override of [
    { destinationCountryCode: "CA" },
    { destinationStateCode: "NV" },
    { destinationPostalCode: "85281" },
    { priceBasis: "ITEM_ONLY" },
  ]) {
    await assert.rejects(() => assessShadowMarketOffer({
      selected: selected(override), alternatives: [], reference: reference(), now,
    }), (error) => error instanceof ShadowMarketPolicyError
      && error.code === "UNSUPPORTED_MARKET_SCOPE");
  }
  await assert.rejects(() => assessShadowMarketOffer({
    selected: selected(),
    alternatives: [alternative({ destinationPostalCode: "85281" })],
    reference: reference(),
    now,
  }), (error) => error instanceof ShadowMarketPolicyError
    && error.code === "UNSUPPORTED_MARKET_SCOPE");
});

test("selected offers must be fresh and cannot be future-dated", async () => {
  for (const verifiedAt of [now - 901, now + 1]) {
    const result = await assessShadowMarketOffer({
      selected: selected({ verifiedAt }), alternatives: [], reference: reference(), now,
    });
    assert.equal(result.indicator, "LIMITED_MARKET_DATA");
    assert.ok(result.reasonCodes.includes("SELECTED_OFFER_STALE_OR_FUTURE_DATED"));
  }
});

test("assessment numerics must be safe integers within the frozen market contract", async () => {
  const invalidInputs = [
    { selected: selected({ basketQuantity: Number.NaN }), alternatives: [], reference: reference(), now },
    { selected: selected(), alternatives: [alternative({ verifiedAt: now - 0.5 })], reference: reference(), now },
  ];
  for (const input of invalidInputs) {
    await assert.rejects(() => assessShadowMarketOffer(input), (error) => error instanceof ShadowMarketPolicyError
      && error.code === "INVALID_MARKET_INPUT");
  }
  for (const invalidReference of [
    reference({ deliveredCostCompletenessBps: 10_001 }),
    reference({ observationCount: 1, independentSourceGroupCount: 2 }),
  ]) {
    const result = await assessShadowMarketOffer({
      selected: selected(), alternatives: [], reference: invalidReference, now,
    });
    assert.equal(result.indicator, "LIMITED_MARKET_DATA");
    assert.ok(result.reasonCodes.includes("REFERENCE_FEATURE_INVALID_OR_UNAVAILABLE"));
  }
});

test("callers cannot override the frozen v0.1 indicator thresholds", async () => {
  const result = await assessShadowMarketOffer({
    selected: selected(),
    alternatives: [],
    reference: reference({
      observationCount: DRAFT_SHADOW_INDICATOR_POLICY.minimumObservationCount - 1,
      independentSourceGroupCount: DRAFT_SHADOW_INDICATOR_POLICY.minimumIndependentSourceGroups,
    }),
    now,
    policy: { ...DRAFT_SHADOW_INDICATOR_POLICY, minimumObservationCount: 0 },
  });
  assert.equal(result.indicator, "LIMITED_MARKET_DATA");
  assert.ok(result.reasonCodes.includes("OBSERVATION_COUNT_BELOW_GATE"));
});

test("basket comparison requires mandatory costs and equal quantity", async () => {
  const result = await assessShadowMarketOffer({
    selected: selected({ basketPriceCents: 3_000 }),
    alternatives: [
      alternative({ id: "fees-make-higher", basketPriceCents: 3_050 }),
      alternative({ id: "bulk-only", basketQuantity: 10, totalRounds: 500, basketPriceCents: 10_000 }),
    ],
    reference: reference(),
    now,
  });
  assert.notEqual(result.indicator, "BETTER_OFFERS_AVAILABLE");
});

test("unknown mandatory cost, weak evidence and concentrated ownership abstain truthfully", async () => {
  assert.equal((await assessShadowMarketOffer({
    selected: selected({ mandatoryCostsConfirmed: false }), alternatives: [], reference: reference(), now,
  })).indicator, "LIMITED_MARKET_DATA");
  const result = await assessShadowMarketOffer({
    selected: selected(),
    alternatives: [alternative()],
    reference: reference({ independentSourceGroupCount: 1, maxSourceGroupShareBps: 9_000 }),
    now,
  });
  assert.equal(result.indicator, "LIMITED_MARKET_DATA");
  assert.ok(result.reasonCodes.includes("INDEPENDENT_SOURCE_GROUPS_BELOW_GATE"));
  assert.ok(result.reasonCodes.includes("SOURCE_CONCENTRATION_ABOVE_GATE"));
});

test("neutral assessments reject commercial ranking fields even if a caller smuggles them at runtime", async () => {
  await assert.rejects(() => assessShadowMarketOffer({
    selected: selected(),
    alternatives: [alternative({ sponsored: true })],
    reference: reference(),
    now,
  }), (error) => error instanceof ShadowMarketPolicyError
    && error.code === "COMMERCIAL_RANKING_INPUT_FORBIDDEN");
});

test("price ranges apply only after support gates and use the documented opportunity and premium rules", async () => {
  assert.equal((await assessShadowMarketOffer({
    selected: selected({ basketPriceCents: 2_800 }), alternatives: [], reference: reference(), now,
  })).indicator, "GREAT_OPPORTUNITY");
  assert.equal((await assessShadowMarketOffer({
    selected: selected({ basketPriceCents: 3_600 }), alternatives: [], reference: reference(), now,
  })).indicator, "ABOVE_CURRENT_RANGE");
  assert.equal((await assessShadowMarketOffer({
    selected: selected({ basketPriceCents: 3_200 }), alternatives: [], reference: reference(), now,
  })).indicator, "WITHIN_MARKET_PRICE");
});

test("shadow predictions enforce exact independent 7, 30 and 90-day horizons without monotonic shortage assumptions", () => {
  const seven = validateShadowPrediction({
    targetType: "SHORTAGE_PROBABILITY",
    horizonDays: 7,
    unit: "BASIS_POINTS",
    lowerValue: 6_000,
    pointValue: 7_000,
    upperValue: 8_000,
    intervalLevelBps: 9_000,
    dataCutoffAt: 1_000,
    targetAt: 1_000 + 7 * 86_400,
  });
  const thirty = validateShadowPrediction({ ...seven, horizonDays: 30, lowerValue: 3_000, pointValue: 4_000, upperValue: 5_000, targetAt: 1_000 + 30 * 86_400 });
  assert.equal(seven.pointValue, 7_000);
  assert.equal(thirty.pointValue, 4_000);
  assert.throws(() => validateShadowPrediction({ ...seven, horizonDays: 14, targetAt: 1_000 + 14 * 86_400 }), /7, 30 and 90-day/);
  assert.throws(() => validateShadowPrediction({ ...seven, targetAt: seven.targetAt + 1 }), /exactly match/);
  assert.throws(() => validateShadowPrediction({ ...seven, lowerValue: 8_001 }), /lower <= point <= upper/);
});

test("feature manifests are deterministic and preserve known-at timestamps and rights grants", async () => {
  const inputs = [
    { offerId: "offer-b", rightsRecordId: "rights-b", sourceUseGrantId: "grant-b", identityDecisionId: "identity-b", independenceAssignmentId: "group-b", observedAt: 900, availableAt: 950, included: true },
    { offerId: "offer-a", rightsRecordId: "rights-a", sourceUseGrantId: "grant-a", identityDecisionId: "identity-a", independenceAssignmentId: "group-a", observedAt: 800, availableAt: 850, included: false },
  ];
  assert.equal(await shadowFeatureManifestSha256(inputs), await shadowFeatureManifestSha256([...inputs].reverse()));
  assert.notEqual(
    await shadowFeatureManifestSha256(inputs),
    await shadowFeatureManifestSha256(inputs.map((input, index) => index === 0 ? { ...input, availableAt: input.availableAt + 1 } : input)),
  );
});

test("distributor connectors begin with an empty code-owned registry and cannot execute", async () => {
  assert.equal(MARKET_DISTRIBUTOR_CONNECTOR_EXECUTION_ENABLED, false);
  assert.equal(REGISTERED_MARKET_DISTRIBUTOR_CONNECTORS.length, 0);
  assert.deepEqual(marketConnectorRegistryStatus(), {
    certifiedConnectorCount: 0,
    executionEnabled: false,
    credentialsStoredInCode: false,
    ingestionBoundary: "RAW_EVIDENCE_BEFORE_PARSE",
  });
  await assert.rejects(() => runMarketDistributorConnector({
    db: {},
    requestId: "connector-request-001",
    checkpoint: null,
    now,
    connector: {
      connectorKey: "unregistered",
      connectorVersion: "1",
      sourceId: "source",
      accessMethod: "LICENSED_API",
      buildRequest: () => ({ requestUrl: "https://example.test", checkpointAfter: null }),
      fetchApproved: async () => { throw new Error("must not fetch"); },
      parse: () => { throw new Error("must not parse"); },
    },
  }), (error) => error instanceof MarketConnectorError
    && error.code === "MARKET_CONNECTOR_EXECUTION_DISABLED");
});
