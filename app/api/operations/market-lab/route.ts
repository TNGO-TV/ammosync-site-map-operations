import { getD1 } from "@/db";
import { marketConnectorRegistryStatus } from "@/lib/market-connectors";
import {
  DRAFT_SHADOW_INDICATOR_POLICY,
  REGISTERED_SHADOW_MARKET_MODELS,
  SHADOW_MARKET_FEATURE_SCHEMA_VERSION,
  SHADOW_MARKET_METHOD_VERSION,
  SHADOW_MARKET_MODEL_EXECUTION_ENABLED,
  SHADOW_MARKET_SCOPE,
} from "@/lib/shadow-market";
import { errorResponse, jsonResponse, requireOwnerResearchMember } from "@/lib/review";

type CountRow = { count: number };

async function count(db: D1Database, sql: string): Promise<number> {
  const row = await db.prepare(sql).first<CountRow>();
  return Number(row?.count ?? 0);
}

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireOwnerResearchMember();
    const db = getD1();
    const [
      approvedMethodologies,
      approvedSources,
      approvedUseGrants,
      rawEvidence,
      normalizedOffers,
      approvedIdentityDecisions,
      sealedFeatureSnapshots,
      predictions,
      recordedOutcomes,
      completedEvaluations,
      promotionEvents,
    ] = await Promise.all([
      count(db, "SELECT COUNT(*) AS count FROM market_methodology_versions"),
      count(db, "SELECT COUNT(*) AS count FROM market_sources WHERE approval_status = 'APPROVED'"),
      count(db, "SELECT COUNT(*) AS count FROM market_source_use_grants WHERE decision = 'APPROVED'"),
      count(db, "SELECT COUNT(*) AS count FROM market_raw_evidence WHERE data_mode = 'SHADOW'"),
      count(db, "SELECT COUNT(*) AS count FROM market_normalized_offers WHERE data_mode = 'SHADOW'"),
      count(db, "SELECT COUNT(*) AS count FROM market_sku_identity_decisions WHERE decision = 'APPROVED' AND recorded_at IS NOT NULL"),
      count(db, "SELECT COUNT(*) AS count FROM market_feature_snapshots WHERE data_mode = 'SHADOW' AND status = 'SEALED'"),
      count(db, "SELECT COUNT(*) AS count FROM market_predictions"),
      count(db, "SELECT COUNT(*) AS count FROM market_prediction_outcomes WHERE event_type IN ('RECORDED', 'CORRECTED')"),
      count(db, "SELECT COUNT(*) AS count FROM market_model_evaluations WHERE status = 'COMPLETED'"),
      count(db, "SELECT COUNT(*) AS count FROM market_model_promotion_events"),
    ]);

    const connectorRegistry = marketConnectorRegistryStatus();
    return jsonResponse({
      generatedAt: new Date().toISOString(),
      scope: SHADOW_MARKET_SCOPE,
      featureSchemaVersion: SHADOW_MARKET_FEATURE_SCHEMA_VERSION,
      draftMethodVersion: SHADOW_MARKET_METHOD_VERSION,
      policy: {
        status: "DRAFT_PRIVATE_SHADOW",
        priceBasis: "Delivered to the Arizona reference destination before tax",
        thresholds: DRAFT_SHADOW_INDICATOR_POLICY,
        truthLabels: ["OBSERVED", "CALCULATED", "ASSESSED", "FORECAST"],
        indicators: [
          "LIMITED_MARKET_DATA",
          "BETTER_OFFERS_AVAILABLE",
          "GREAT_OPPORTUNITY",
          "ABOVE_CURRENT_RANGE",
          "WITHIN_MARKET_PRICE",
        ],
      },
      boundaries: {
        ownerOnly: true,
        shadowOnly: true,
        modelExecutionEnabled: SHADOW_MARKET_MODEL_EXECUTION_ENABLED,
        customerPublicationEnabled: false,
        quoteInfluenceEnabled: false,
        inventoryInfluenceEnabled: false,
        procurementExecutionEnabled: false,
        commercialRankingInputsAllowed: false,
      },
      connectorRegistry,
      modelRegistry: {
        registeredModelCount: REGISTERED_SHADOW_MARKET_MODELS.length,
        executionEnabled: SHADOW_MARKET_MODEL_EXECUTION_ENABLED,
      },
      metrics: {
        approvedMethodologies,
        approvedSources,
        approvedUseGrants,
        rawEvidence,
        normalizedOffers,
        approvedIdentityDecisions,
        sealedFeatureSnapshots,
        predictions,
        recordedOutcomes,
        completedEvaluations,
        promotionEvents,
      },
      pipeline: [
        { key: "RIGHTS", label: "Source rights", count: approvedSources, status: approvedSources > 0 ? "EVIDENCE_PRESENT" : "AWAITING_INPUT" },
        { key: "RAW", label: "Raw evidence", count: rawEvidence, status: rawEvidence > 0 ? "EVIDENCE_PRESENT" : "AWAITING_INPUT" },
        { key: "IDENTITY", label: "Exact identity", count: approvedIdentityDecisions, status: approvedIdentityDecisions > 0 ? "EVIDENCE_PRESENT" : "AWAITING_INPUT" },
        { key: "FEATURES", label: "Frozen features", count: sealedFeatureSnapshots, status: sealedFeatureSnapshots > 0 ? "EVIDENCE_PRESENT" : "AWAITING_INPUT" },
        { key: "PREDICTIONS", label: "Shadow forecasts", count: predictions, status: predictions > 0 ? "EVIDENCE_PRESENT" : "AWAITING_INPUT" },
        { key: "OUTCOMES", label: "Realised outcomes", count: recordedOutcomes, status: recordedOutcomes > 0 ? "EVIDENCE_PRESENT" : "AWAITING_INPUT" },
        { key: "EVALUATIONS", label: "Out-of-time scoring", count: completedEvaluations, status: completedEvaluations > 0 ? "EVIDENCE_PRESENT" : "AWAITING_INPUT" },
        { key: "PUBLICATION", label: "Customer release", count: 0, status: "LOCKED" },
      ],
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
