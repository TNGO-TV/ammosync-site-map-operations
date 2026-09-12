import type { ShadowComparableApproval } from "./shadow-market.ts";

const COMPARABLE_CLASS_SCOPE = "US_AZ_DELIVERED_BEFORE_TAX_V1" as const;

type ComparableApprovalRow = {
  classId: unknown;
  selectedProductDecisionId: unknown;
  alternativeProductDecisionId: unknown;
};

/**
 * Resolve the evidence needed for a cross-product comparison from the durable
 * Operations decision ledger. Callers supply product identities and a stable
 * class key only; decision ids are deliberately derived inside one query.
 */
export async function resolveShadowComparableApproval(input: {
  db: D1Database;
  selectedProductId: string;
  alternativeProductId: string;
  comparableClassKey: string;
  asOfAt: number;
}): Promise<ShadowComparableApproval | null> {
  const selectedProductId = input.selectedProductId;
  const alternativeProductId = input.alternativeProductId;
  const comparableClassKey = input.comparableClassKey;
  if (!isCanonicalKey(selectedProductId, 255)
    || !isCanonicalKey(alternativeProductId, 255)
    || selectedProductId === alternativeProductId
    || !isCanonicalKey(comparableClassKey, 120, 3)
    || !Number.isSafeInteger(input.asOfAt)
    || input.asOfAt < 0) {
    return null;
  }

  const row = await input.db.prepare(`
    WITH latest_applicable_class AS (
      SELECT comparable.id
      FROM market_comparable_classes comparable
      WHERE comparable.scope = ?
        AND comparable.class_key = ?
        AND comparable.approved_at <= ?
        AND comparable.created_at <= ?
      ORDER BY comparable.version DESC
      LIMIT 1
    ),
    latest_selected_decision AS (
      SELECT decision.id, decision.decision
      FROM market_comparable_class_decisions decision
      JOIN latest_applicable_class comparable
        ON comparable.id = decision.comparable_class_id
      WHERE decision.product_id = ?
        AND decision.occurred_at <= ?
        AND decision.created_at <= ?
      ORDER BY decision.decision_sequence DESC
      LIMIT 1
    ),
    latest_alternative_decision AS (
      SELECT decision.id, decision.decision
      FROM market_comparable_class_decisions decision
      JOIN latest_applicable_class comparable
        ON comparable.id = decision.comparable_class_id
      WHERE decision.product_id = ?
        AND decision.occurred_at <= ?
        AND decision.created_at <= ?
      ORDER BY decision.decision_sequence DESC
      LIMIT 1
    )
    SELECT comparable.id AS classId,
      selected.id AS selectedProductDecisionId,
      alternative.id AS alternativeProductDecisionId
    FROM latest_applicable_class comparable
    CROSS JOIN latest_selected_decision selected
    CROSS JOIN latest_alternative_decision alternative
    WHERE selected.decision = 'APPROVED'
      AND alternative.decision = 'APPROVED'
    LIMIT 1
  `).bind(
    COMPARABLE_CLASS_SCOPE,
    comparableClassKey,
    input.asOfAt,
    input.asOfAt,
    selectedProductId,
    input.asOfAt,
    input.asOfAt,
    alternativeProductId,
    input.asOfAt,
    input.asOfAt,
  ).first<ComparableApprovalRow>();

  if (!row
    || !isNonEmptyString(row.classId)
    || !isNonEmptyString(row.selectedProductDecisionId)
    || !isNonEmptyString(row.alternativeProductDecisionId)
    || row.selectedProductDecisionId === row.alternativeProductDecisionId) {
    return null;
  }

  return {
    classId: row.classId,
    selectedProductDecisionId: row.selectedProductDecisionId,
    alternativeProductDecisionId: row.alternativeProductDecisionId,
  };
}

function isCanonicalKey(value: unknown, maximumLength: number, minimumLength = 1): value is string {
  return typeof value === "string"
    && value === value.trim()
    && value.length >= minimumLength
    && value.length <= maximumLength;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
