import { resolveShadowComparableApproval } from "./market-comparability.ts";

export const SHADOW_MARKET_SCOPE = "US_AZ_DELIVERED_BEFORE_TAX_V1" as const;
export const SHADOW_MARKET_FEATURE_SCHEMA_VERSION = "shadow-features-v1" as const;
export const SHADOW_MARKET_METHOD_VERSION = "az-market-standard-v0.1-draft" as const;
export const SHADOW_MARKET_MODEL_EXECUTION_ENABLED = false as const;
export const REGISTERED_SHADOW_MARKET_MODELS = Object.freeze([]) as readonly ShadowMarketModelRegistration[];

export type ShadowMarketIndicator =
  | "LIMITED_MARKET_DATA"
  | "ABOVE_CURRENT_RANGE"
  | "GREAT_OPPORTUNITY"
  | "BETTER_OFFERS_AVAILABLE"
  | "WITHIN_MARKET_PRICE";

export type ShadowMarketTruthLabel = "OBSERVED" | "CALCULATED" | "ASSESSED" | "FORECAST";

export type ShadowMarketModelRegistration = {
  id: string;
  role: "BASELINE" | "CHALLENGER";
  version: string;
  artifactSha256: string;
};

export type ShadowReferenceBand = {
  featureSnapshotId: string;
  methodologyId: string;
  productId: string;
  scope: typeof SHADOW_MARKET_SCOPE;
  destinationCountryCode: "US";
  destinationStateCode: "AZ";
  destinationPostalCode: "85004";
  priceBasis: "DELIVERED_BEFORE_TAX";
  medianPricePerRoundMicros: number;
  p20PricePerRoundMicros: number;
  p80PricePerRoundMicros: number;
  observationCount: number;
  independentSourceGroupCount: number;
  deliveredCostCompletenessBps: number;
  maxSourceGroupShareBps: number;
  asOfAt: number;
};

export type ShadowBasketOffer = {
  id: string;
  productId: string;
  basketQuantity: number;
  availableQuantity: number;
  basketPriceCents: number;
  totalRounds: number;
  destinationCountryCode: "US";
  destinationStateCode: "AZ";
  destinationPostalCode: "85004";
  priceBasis: "DELIVERED_BEFORE_TAX";
  mandatoryCostsConfirmed: boolean;
  availability: "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";
  verifiedAt: number;
};

type ShadowExecutableAlternativeChannel = {
  channel: "AMMOSYNC_EXECUTABLE" | "EXTERNAL_MARKET_OBSERVATION";
};

export type ShadowComparableApproval = {
  classId: string;
  selectedProductDecisionId: string;
  alternativeProductDecisionId: string;
};

export type ShadowExecutableAlternative = ShadowBasketOffer
  & ShadowExecutableAlternativeChannel
  & (
    | {
      comparisonBasis: "EXACT";
      comparableApproval?: null;
    }
    | {
      comparisonBasis: "APPROVED_COMPARABLE";
      comparableApproval: ShadowComparableApproval;
    }
  );

export type ShadowAssessmentAlternative = ShadowBasketOffer
  & ShadowExecutableAlternativeChannel
  & (
    | {
      comparisonBasis: "EXACT";
      comparableClassKey?: null;
    }
    | {
      comparisonBasis: "APPROVED_COMPARABLE";
      comparableClassKey: string;
    }
  );

export type ShadowIndicatorPolicy = {
  minimumObservationCount: number;
  minimumIndependentSourceGroups: number;
  minimumDeliveredCostCompletenessBps: number;
  maximumSourceGroupShareBps: number;
  maximumReferenceAgeSeconds: number;
  maximumExecutableOfferAgeSeconds: number;
  minimumBetterOfferSavingsBps: number;
  opportunityDiscountBps: number;
  aboveRangePremiumBps: number;
};

export const DRAFT_SHADOW_INDICATOR_POLICY: Readonly<ShadowIndicatorPolicy> = Object.freeze({
  minimumObservationCount: 5,
  minimumIndependentSourceGroups: 3,
  minimumDeliveredCostCompletenessBps: 8_000,
  maximumSourceGroupShareBps: 6_000,
  maximumReferenceAgeSeconds: 86_400,
  maximumExecutableOfferAgeSeconds: 900,
  minimumBetterOfferSavingsBps: 500,
  opportunityDiscountBps: 800,
  aboveRangePremiumBps: 800,
});

export type ShadowIndicatorResult = {
  indicator: ShadowMarketIndicator;
  truthLabel: "CALCULATED";
  reasonCodes: string[];
  comparisonBasis: "EXACT" | "APPROVED_COMPARABLE" | null;
  bestAlternativeId: string | null;
  savingsBps: number | null;
  methodVersion: typeof SHADOW_MARKET_METHOD_VERSION;
  scope: typeof SHADOW_MARKET_SCOPE;
  referenceFeatureSnapshotId: string | null;
  referenceMethodologyId: string | null;
};

const COMMERCIAL_RANKING_KEYS = [
  "advertising",
  "affiliate",
  "commission",
  "paidplacement",
  "sponsored",
  "sponsorship",
];

export class ShadowMarketPolicyError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ShadowMarketPolicyError";
    this.code = code;
  }
}

function requireSafeInteger(value: number, label: string, minimum: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new ShadowMarketPolicyError("INVALID_MARKET_INPUT", `${label} is outside the supported range.`);
  }
  return value;
}

function validateBasketOfferNumbers(offer: ShadowBasketOffer, label: string): void {
  requireSafeInteger(offer.basketQuantity, `${label} basket quantity`, 1, 1_000_000);
  requireSafeInteger(offer.availableQuantity, `${label} available quantity`, 0, 100_000_000);
  requireSafeInteger(offer.basketPriceCents, `${label} basket price`, 1, 1_000_000_000);
  requireSafeInteger(offer.totalRounds, `${label} total rounds`, 1, 1_000_000);
  requireSafeInteger(offer.verifiedAt, `${label} verification time`, 0, Number.MAX_SAFE_INTEGER);
}

function validateFixedMarketScope(offer: ShadowBasketOffer, label: string): void {
  if (offer.destinationCountryCode !== "US"
    || offer.destinationStateCode !== "AZ"
    || offer.destinationPostalCode !== "85004"
    || offer.priceBasis !== "DELIVERED_BEFORE_TAX") {
    throw new ShadowMarketPolicyError(
      "UNSUPPORTED_MARKET_SCOPE",
      `${label} is outside the fixed US/AZ/85004 delivered-before-tax scope.`,
    );
  }
}

function validateReferenceNumbers(reference: ShadowReferenceBand, selected: ShadowBasketOffer): void {
  if (!isCanonicalIdentifier(reference.featureSnapshotId, 255)
    || !isCanonicalIdentifier(reference.methodologyId, 255)
    || reference.productId !== selected.productId
    || reference.scope !== SHADOW_MARKET_SCOPE
    || reference.destinationCountryCode !== "US"
    || reference.destinationStateCode !== "AZ"
    || reference.destinationPostalCode !== "85004"
    || reference.priceBasis !== "DELIVERED_BEFORE_TAX") {
    throw new ShadowMarketPolicyError(
      "UNSUPPORTED_REFERENCE_SCOPE",
      "The reference feature is not bound to the selected product and fixed V1 market scope.",
    );
  }
  requireSafeInteger(reference.medianPricePerRoundMicros, "reference median price", 1, 1_000_000_000_000);
  requireSafeInteger(reference.p20PricePerRoundMicros, "reference p20 price", 1, 1_000_000_000_000);
  requireSafeInteger(reference.p80PricePerRoundMicros, "reference p80 price", 1, 1_000_000_000_000);
  requireSafeInteger(reference.observationCount, "reference observation count", 0, 100_000_000);
  requireSafeInteger(reference.independentSourceGroupCount, "reference independent source group count", 0, 100_000_000);
  requireSafeInteger(reference.deliveredCostCompletenessBps, "reference delivered-cost completeness", 0, 10_000);
  requireSafeInteger(reference.maxSourceGroupShareBps, "reference maximum source-group share", 0, 10_000);
  requireSafeInteger(reference.asOfAt, "reference as-of time", 0, Number.MAX_SAFE_INTEGER);
  if (reference.independentSourceGroupCount > reference.observationCount) {
    throw new ShadowMarketPolicyError(
      "INVALID_MARKET_INPUT",
      "Reference independent source groups cannot exceed the observation count.",
    );
  }
}

function isCanonicalIdentifier(value: unknown, maximumLength: number, minimumLength = 1): value is string {
  return typeof value === "string"
    && value === value.trim()
    && value.length >= minimumLength
    && value.length <= maximumLength;
}

function assertNoCommercialRankingFields(value: unknown): void {
  if (!value || typeof value !== "object") return;
  for (const [key, nested] of Object.entries(value)) {
    const normalized = key.toLowerCase().replaceAll("_", "").replaceAll("-", "");
    if (COMMERCIAL_RANKING_KEYS.some((blocked) => normalized.includes(blocked))) {
      throw new ShadowMarketPolicyError(
        "COMMERCIAL_RANKING_INPUT_FORBIDDEN",
        "Advertising, sponsorship, affiliate and commission inputs cannot enter a market assessment.",
      );
    }
    assertNoCommercialRankingFields(nested);
  }
}

function limited(reasonCodes: string[], reference: ShadowReferenceBand | null = null): ShadowIndicatorResult {
  return {
    indicator: "LIMITED_MARKET_DATA",
    truthLabel: "CALCULATED",
    reasonCodes,
    comparisonBasis: null,
    bestAlternativeId: null,
    savingsBps: null,
    methodVersion: SHADOW_MARKET_METHOD_VERSION,
    scope: SHADOW_MARKET_SCOPE,
    referenceFeatureSnapshotId: reference?.featureSnapshotId ?? null,
    referenceMethodologyId: reference?.methodologyId ?? null,
  };
}

function pricePerRoundMicros(offer: ShadowBasketOffer): number {
  requireSafeInteger(offer.basketPriceCents, "basket price", 1, Number.MAX_SAFE_INTEGER);
  requireSafeInteger(offer.totalRounds, "total rounds", 1, 1_000_000);
  return Math.round(offer.basketPriceCents * 1_000_000 / offer.totalRounds);
}

function savingsBps(selectedPriceCents: number, alternativePriceCents: number): number {
  return Math.floor((selectedPriceCents - alternativePriceCents) * 10_000 / selectedPriceCents);
}

function hasSameComparisonBasis(selected: ShadowBasketOffer, alternative: ShadowExecutableAlternative): boolean {
  return selected.basketQuantity === alternative.basketQuantity
    && selected.totalRounds === alternative.totalRounds
    && selected.destinationCountryCode === alternative.destinationCountryCode
    && selected.destinationStateCode === alternative.destinationStateCode
    && selected.destinationPostalCode === alternative.destinationPostalCode
    && selected.priceBasis === alternative.priceBasis;
}

function hasRequiredComparisonAuthorization(
  selected: ShadowBasketOffer,
  alternative: ShadowExecutableAlternative,
): boolean {
  if (alternative.comparisonBasis === "EXACT") {
    return alternative.productId === selected.productId
      && alternative.comparableApproval == null;
  }
  const approval = alternative.comparableApproval;
  return alternative.productId !== selected.productId
    && typeof approval === "object"
    && approval !== null
    && typeof approval.classId === "string"
    && approval.classId === approval.classId.trim()
    && approval.classId.length > 0
    && typeof approval.selectedProductDecisionId === "string"
    && approval.selectedProductDecisionId === approval.selectedProductDecisionId.trim()
    && approval.selectedProductDecisionId.length > 0
    && typeof approval.alternativeProductDecisionId === "string"
    && approval.alternativeProductDecisionId === approval.alternativeProductDecisionId.trim()
    && approval.alternativeProductDecisionId.length > 0
    && approval.selectedProductDecisionId !== approval.alternativeProductDecisionId;
}

function adequatelySupported(reference: ShadowReferenceBand, now: number): string[] {
  const policy = DRAFT_SHADOW_INDICATOR_POLICY;
  const reasons: string[] = [];
  if (reference.observationCount < policy.minimumObservationCount) reasons.push("OBSERVATION_COUNT_BELOW_GATE");
  if (reference.independentSourceGroupCount < policy.minimumIndependentSourceGroups) reasons.push("INDEPENDENT_SOURCE_GROUPS_BELOW_GATE");
  if (reference.deliveredCostCompletenessBps < policy.minimumDeliveredCostCompletenessBps) reasons.push("DELIVERED_COST_COMPLETENESS_BELOW_GATE");
  if (reference.maxSourceGroupShareBps > policy.maximumSourceGroupShareBps) reasons.push("SOURCE_CONCENTRATION_ABOVE_GATE");
  if (reference.asOfAt > now || now - reference.asOfAt > policy.maximumReferenceAgeSeconds) reasons.push("REFERENCE_STALE_OR_FUTURE_DATED");
  if (reference.p20PricePerRoundMicros <= 0
    || reference.medianPricePerRoundMicros < reference.p20PricePerRoundMicros
    || reference.p80PricePerRoundMicros < reference.medianPricePerRoundMicros) {
    reasons.push("REFERENCE_RANGE_INVALID");
  }
  return reasons;
}

function evaluateResolvedShadowMarketOffer(input: {
  selected: ShadowBasketOffer;
  alternatives: readonly ShadowExecutableAlternative[];
  reference: ShadowReferenceBand;
  now: number;
}): ShadowIndicatorResult {
  assertNoCommercialRankingFields(input);
  requireSafeInteger(input.now, "assessment time", 0, Number.MAX_SAFE_INTEGER);
  const selected = input.selected;
  const reference = input.reference;
  validateBasketOfferNumbers(selected, "selected offer");
  validateFixedMarketScope(selected, "selected offer");
  validateReferenceNumbers(reference, selected);
  input.alternatives.forEach((alternative) => {
    validateBasketOfferNumbers(alternative, "alternative offer");
    validateFixedMarketScope(alternative, "alternative offer");
  });

  const supportReasons = adequatelySupported(reference, input.now);
  if (selected.verifiedAt > input.now
    || input.now - selected.verifiedAt > DRAFT_SHADOW_INDICATOR_POLICY.maximumExecutableOfferAgeSeconds) {
    supportReasons.push("SELECTED_OFFER_STALE_OR_FUTURE_DATED");
  }
  if (!selected.mandatoryCostsConfirmed || selected.priceBasis !== "DELIVERED_BEFORE_TAX") {
    supportReasons.push("PRICE_BASIS_INCOMPLETE");
  }
  if (selected.availability !== "IN_STOCK" || selected.availableQuantity < selected.basketQuantity) {
    supportReasons.push("SELECTED_OFFER_NOT_EXECUTABLE");
  }
  if (supportReasons.length > 0) return limited(supportReasons, reference);

  const eligibleAlternatives = input.alternatives
    .filter((alternative) => alternative.channel === "AMMOSYNC_EXECUTABLE")
    .filter((alternative) => alternative.availability === "IN_STOCK")
    .filter((alternative) => alternative.availableQuantity >= selected.basketQuantity)
    .filter((alternative) => alternative.mandatoryCostsConfirmed)
    .filter((alternative) => alternative.verifiedAt <= input.now
      && input.now - alternative.verifiedAt <= DRAFT_SHADOW_INDICATOR_POLICY.maximumExecutableOfferAgeSeconds)
    .filter((alternative) => hasRequiredComparisonAuthorization(selected, alternative))
    .filter((alternative) => hasSameComparisonBasis(selected, alternative))
    .map((alternative) => ({
      alternative,
      savingsBps: savingsBps(selected.basketPriceCents, alternative.basketPriceCents),
    }))
    .filter((candidate) => candidate.savingsBps >= DRAFT_SHADOW_INDICATOR_POLICY.minimumBetterOfferSavingsBps)
    .sort((left, right) => left.alternative.basketPriceCents - right.alternative.basketPriceCents
      || right.savingsBps - left.savingsBps
      || left.alternative.id.localeCompare(right.alternative.id));

  const bestAlternative = eligibleAlternatives[0];
  if (bestAlternative) {
    return {
      indicator: "BETTER_OFFERS_AVAILABLE",
      truthLabel: "CALCULATED",
      reasonCodes: ["FRESH_EXECUTABLE_AMMOSYNC_ALTERNATIVE"],
      comparisonBasis: bestAlternative.alternative.comparisonBasis,
      bestAlternativeId: bestAlternative.alternative.id,
      savingsBps: bestAlternative.savingsBps,
      methodVersion: SHADOW_MARKET_METHOD_VERSION,
      scope: SHADOW_MARKET_SCOPE,
      referenceFeatureSnapshotId: reference.featureSnapshotId,
      referenceMethodologyId: reference.methodologyId,
    };
  }

  const selectedPpr = pricePerRoundMicros(selected);
  const opportunityThreshold = Math.floor(reference.medianPricePerRoundMicros
    * (10_000 - DRAFT_SHADOW_INDICATOR_POLICY.opportunityDiscountBps) / 10_000);
  if (selectedPpr <= reference.p20PricePerRoundMicros && selectedPpr <= opportunityThreshold) {
    return {
      indicator: "GREAT_OPPORTUNITY",
      truthLabel: "CALCULATED",
      reasonCodes: ["AT_OR_BELOW_SUPPORTED_P20", "MATERIAL_DISCOUNT_TO_MEDIAN"],
      comparisonBasis: null,
      bestAlternativeId: null,
      savingsBps: null,
      methodVersion: SHADOW_MARKET_METHOD_VERSION,
      scope: SHADOW_MARKET_SCOPE,
      referenceFeatureSnapshotId: reference.featureSnapshotId,
      referenceMethodologyId: reference.methodologyId,
    };
  }

  const aboveThreshold = Math.ceil(reference.medianPricePerRoundMicros
    * (10_000 + DRAFT_SHADOW_INDICATOR_POLICY.aboveRangePremiumBps) / 10_000);
  if (selectedPpr > reference.p80PricePerRoundMicros && selectedPpr >= aboveThreshold) {
    return {
      indicator: "ABOVE_CURRENT_RANGE",
      truthLabel: "CALCULATED",
      reasonCodes: ["ABOVE_SUPPORTED_P80", "MATERIAL_PREMIUM_TO_MEDIAN"],
      comparisonBasis: null,
      bestAlternativeId: null,
      savingsBps: null,
      methodVersion: SHADOW_MARKET_METHOD_VERSION,
      scope: SHADOW_MARKET_SCOPE,
      referenceFeatureSnapshotId: reference.featureSnapshotId,
      referenceMethodologyId: reference.methodologyId,
    };
  }

  return {
    indicator: "WITHIN_MARKET_PRICE",
    truthLabel: "CALCULATED",
    reasonCodes: ["WITHIN_SUPPORTED_REFERENCE_RANGE"],
    comparisonBasis: null,
    bestAlternativeId: null,
    savingsBps: null,
    methodVersion: SHADOW_MARKET_METHOD_VERSION,
    scope: SHADOW_MARKET_SCOPE,
    referenceFeatureSnapshotId: reference.featureSnapshotId,
    referenceMethodologyId: reference.methodologyId,
  };
}

type ShadowReferenceFeatureRow = {
  featureSnapshotId: unknown;
  methodologyId: unknown;
  productId: unknown;
  scope: unknown;
  asOfAt: unknown;
  featuresJson: unknown;
};

/**
 * The only live assessment boundary. Reference values come from one sealed
 * benchmark feature bound to the selected product and V1 scope. Cross-product
 * comparison proof is derived from the durable Operations ledger; caller-
 * supplied approval ids are never accepted.
 */
export async function assessShadowMarketOffer(input: {
  db: D1Database;
  selected: ShadowBasketOffer;
  alternatives: readonly ShadowAssessmentAlternative[];
  referenceFeatureSnapshotId: string;
  now: number;
}): Promise<ShadowIndicatorResult> {
  assertNoCommercialRankingFields({ selected: input.selected, alternatives: input.alternatives });
  requireSafeInteger(input.now, "assessment time", 0, Number.MAX_SAFE_INTEGER);
  validateBasketOfferNumbers(input.selected, "selected offer");
  validateFixedMarketScope(input.selected, "selected offer");
  input.alternatives.forEach((alternative) => {
    validateBasketOfferNumbers(alternative, "alternative offer");
    validateFixedMarketScope(alternative, "alternative offer");
  });
  if (!isCanonicalIdentifier(input.referenceFeatureSnapshotId, 255)) {
    return limited(["REFERENCE_FEATURE_INVALID_OR_UNAVAILABLE"]);
  }

  const row = await input.db.prepare(`
    SELECT feature.id AS featureSnapshotId,
      feature.methodology_id AS methodologyId,
      feature.product_id AS productId,
      feature.scope AS scope,
      feature.data_cutoff_at AS asOfAt,
      feature.features_json AS featuresJson
    FROM market_feature_snapshots feature
    WHERE feature.id = ?
      AND feature.product_id = ?
      AND feature.purpose = 'BENCHMARK'
      AND feature.scope = ?
      AND feature.data_mode = 'SHADOW'
      AND feature.status = 'SEALED'
      AND feature.completed_at IS NOT NULL
      AND feature.completed_at <= ?
      AND feature.created_at <= ?
    LIMIT 1
  `).bind(
    input.referenceFeatureSnapshotId,
    input.selected.productId,
    SHADOW_MARKET_SCOPE,
    input.now,
    input.now,
  ).first<ShadowReferenceFeatureRow>();

  const reference = parseShadowReferenceFeature(row, input.selected);
  if (!reference) return limited(["REFERENCE_FEATURE_INVALID_OR_UNAVAILABLE"]);

  const alternatives: ShadowExecutableAlternative[] = [];
  for (const candidate of input.alternatives) {
    if (candidate.comparisonBasis === "EXACT") {
      alternatives.push({ ...candidate, comparableApproval: null });
      continue;
    }
    if (candidate.comparisonBasis !== "APPROVED_COMPARABLE"
      || !isCanonicalIdentifier(candidate.comparableClassKey, 120, 3)) continue;
    const comparableApproval = await resolveShadowComparableApproval({
      db: input.db,
      selectedProductId: input.selected.productId,
      alternativeProductId: candidate.productId,
      comparableClassKey: candidate.comparableClassKey,
      asOfAt: input.now,
    });
    if (!comparableApproval) continue;
    alternatives.push({ ...candidate, comparableApproval });
  }

  return evaluateResolvedShadowMarketOffer({
    selected: input.selected,
    alternatives,
    reference,
    now: input.now,
  });
}

function parseShadowReferenceFeature(
  row: ShadowReferenceFeatureRow | null,
  selected: ShadowBasketOffer,
): ShadowReferenceBand | null {
  if (!row
    || !isCanonicalIdentifier(row.featureSnapshotId, 255)
    || !isCanonicalIdentifier(row.methodologyId, 255)
    || row.productId !== selected.productId
    || row.scope !== SHADOW_MARKET_SCOPE
    || !Number.isSafeInteger(row.asOfAt)
    || typeof row.featuresJson !== "string") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.featuresJson);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const raw = (parsed as Record<string, unknown>).referenceBand;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const values = raw as Record<string, unknown>;
  const numericKeys = [
    "medianPricePerRoundMicros",
    "p20PricePerRoundMicros",
    "p80PricePerRoundMicros",
    "observationCount",
    "independentSourceGroupCount",
    "deliveredCostCompletenessBps",
    "maxSourceGroupShareBps",
  ] as const;
  if (numericKeys.some((key) => typeof values[key] !== "number")) return null;
  const reference: ShadowReferenceBand = {
    featureSnapshotId: row.featureSnapshotId,
    methodologyId: row.methodologyId,
    productId: selected.productId,
    scope: SHADOW_MARKET_SCOPE,
    destinationCountryCode: "US",
    destinationStateCode: "AZ",
    destinationPostalCode: "85004",
    priceBasis: "DELIVERED_BEFORE_TAX",
    medianPricePerRoundMicros: values.medianPricePerRoundMicros as number,
    p20PricePerRoundMicros: values.p20PricePerRoundMicros as number,
    p80PricePerRoundMicros: values.p80PricePerRoundMicros as number,
    observationCount: values.observationCount as number,
    independentSourceGroupCount: values.independentSourceGroupCount as number,
    deliveredCostCompletenessBps: values.deliveredCostCompletenessBps as number,
    maxSourceGroupShareBps: values.maxSourceGroupShareBps as number,
    asOfAt: row.asOfAt as number,
  };
  try {
    validateReferenceNumbers(reference, selected);
  } catch (error) {
    if (error instanceof ShadowMarketPolicyError) return null;
    throw error;
  }
  return reference;
}

export type ShadowPrediction = {
  targetType: "PRICE_PER_ROUND" | "SHORTAGE_PROBABILITY" | "AVAILABILITY_RATE" | "SUPPLY_PRESSURE";
  horizonDays: 7 | 30 | 90;
  unit: "MICROCENTS_PER_ROUND" | "BASIS_POINTS";
  pointValue: number;
  lowerValue: number;
  upperValue: number;
  intervalLevelBps: number;
  dataCutoffAt: number;
  targetAt: number;
};

export function validateShadowPrediction(prediction: ShadowPrediction): ShadowPrediction {
  if (![7, 30, 90].includes(prediction.horizonDays)) {
    throw new ShadowMarketPolicyError("INVALID_PREDICTION_HORIZON", "Shadow predictions support only 7, 30 and 90-day horizons.");
  }
  requireSafeInteger(prediction.dataCutoffAt, "data cutoff", 0, Number.MAX_SAFE_INTEGER);
  requireSafeInteger(prediction.targetAt, "prediction target", 0, Number.MAX_SAFE_INTEGER);
  requireSafeInteger(prediction.lowerValue, "lower prediction", 0, Number.MAX_SAFE_INTEGER);
  requireSafeInteger(prediction.pointValue, "point prediction", 0, Number.MAX_SAFE_INTEGER);
  requireSafeInteger(prediction.upperValue, "upper prediction", 0, Number.MAX_SAFE_INTEGER);
  requireSafeInteger(prediction.intervalLevelBps, "interval level", 1, 10_000);
  if (prediction.lowerValue > prediction.pointValue || prediction.pointValue > prediction.upperValue) {
    throw new ShadowMarketPolicyError("INVALID_PREDICTION_INTERVAL", "Prediction intervals must satisfy lower <= point <= upper.");
  }
  if (prediction.targetAt !== prediction.dataCutoffAt + prediction.horizonDays * 86_400) {
    throw new ShadowMarketPolicyError("PREDICTION_TARGET_MISMATCH", "The target time must exactly match the declared horizon from the data cutoff.");
  }
  if (prediction.unit === "BASIS_POINTS" && prediction.upperValue > 10_000) {
    throw new ShadowMarketPolicyError("INVALID_PROBABILITY_RANGE", "Basis-point predictions must stay between zero and 10,000.");
  }
  return prediction;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, nested]) => [key, canonicalize(nested)]));
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function shadowFeatureManifestSha256(inputs: readonly {
  offerId: string;
  rightsRecordId: string;
  sourceUseGrantId: string | null;
  identityDecisionId: string;
  independenceAssignmentId: string;
  observedAt: number;
  availableAt: number;
  included: boolean;
}[]): Promise<string> {
  const ordered = [...inputs]
    .map((entry) => canonicalize(entry))
    .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
  const bytes = new TextEncoder().encode(JSON.stringify(canonicalize({
    featureSchemaVersion: SHADOW_MARKET_FEATURE_SCHEMA_VERSION,
    inputs: ordered,
    methodVersion: SHADOW_MARKET_METHOD_VERSION,
    scope: SHADOW_MARKET_SCOPE,
  })));
  return bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
}
