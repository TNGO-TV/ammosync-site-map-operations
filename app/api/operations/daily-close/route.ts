import { getD1 } from "@/db";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { getCustodyHealth } from "@/lib/custody-health";
import { getWorkflowHealth } from "@/lib/workflow-health";
import { getReconciliationCompleteness } from "@/lib/reconciliation-completeness";
import {
  businessDateForTimeZone,
  evidenceSha256,
  isIsoBusinessDate,
  reconciliationStatus,
  type ReconciliationSnapshot,
} from "@/lib/reconciliation";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireOperationsMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

type CountRow = { count: number };

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const operator = await requireOperationsMember();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["businessDate"]);
    const environment = getServerEnvironment();
    const timeZone = typeof environment.AMMOSYNC_BUSINESS_TIME_ZONE === "string"
      ? environment.AMMOSYNC_BUSINESS_TIME_ZONE
      : "America/Phoenix";
    const currentBusinessDate = businessDateForTimeZone(new Date(), timeZone);
    const previousDate = new Date(`${currentBusinessDate}T00:00:00Z`);
    previousDate.setUTCDate(previousDate.getUTCDate() - 1);
    const previousBusinessDate = previousDate.toISOString().slice(0, 10);
    const businessDate = payload.businessDate ?? previousBusinessDate;
    if (!isIsoBusinessDate(businessDate)) {
      throw new ReviewHttpError(400, "INVALID_BUSINESS_DATE", "businessDate must use YYYY-MM-DD.");
    }
    if (businessDate !== previousBusinessDate) {
      throw new ReviewHttpError(409, "BUSINESS_DATE_NOT_CLOSABLE", "Only the immediately completed Arizona business date can be closed.");
    }

    const db = getD1();
    const existing = await db.prepare(`
      SELECT business_date AS businessDate, status,
        stock_imbalance_count AS stockImbalanceCount,
        custody_imbalance_count AS custodyImbalanceCount,
        money_imbalance_cents AS moneyImbalanceCents,
        unresolved_command_count AS unresolvedCommandCount,
        workflow_integrity_exception_count AS workflowIntegrityExceptionCount,
        provider_evidence_mismatch_count AS providerEvidenceMismatchCount,
        workflow_evidence_json AS workflowEvidenceJson,
        evidence_sha256 AS evidenceSha256, evidence_scope AS evidenceScope,
        closed_at AS closedAt
      FROM daily_reconciliations WHERE business_date = ? LIMIT 1
    `).bind(businessDate).first();
    if (existing && existing.status !== "OPEN") {
      return jsonResponse({ reconciliation: existing }, {
        headers: { "idempotent-replayed": "true", "x-request-id": requestId },
      });
    }

    const [stockRow, exchangeRow, allocationRow, buybackRow, reconciliationCompleteness, custodyHealth, workflowHealth] = await Promise.all([
      db.prepare(`
        SELECT
          (SELECT COUNT(*) FROM inventory_balances WHERE available_boxes < 0)
          + (SELECT COUNT(*) FROM custody_positions WHERE sealed_boxes < 0 OR total_cost_cents < 0)
          + (SELECT COUNT(*) FROM exchange_listings WHERE quantity_available < 0 OR quantity_available > quantity_listed)
          AS count
      `).first<CountRow>(),
      db.prepare(`
        SELECT COUNT(*) AS count FROM (
          SELECT t.id
          FROM exchange_trades t
          LEFT JOIN exchange_custody_movements m ON m.trade_id = t.id
          WHERE t.status = 'ALLOCATED'
          GROUP BY t.id
          HAVING COUNT(m.id) <> 2 OR COALESCE(SUM(m.quantity_delta), 0) <> 0
        )
      `).first<CountRow>(),
      db.prepare(`
        SELECT COUNT(*) AS count
        FROM order_allocations oa
        JOIN commerce_orders o ON o.id = oa.order_id
        WHERE oa.allocation_type = 'STORAGE'
          AND NOT EXISTS (
            SELECT 1 FROM custody_movements cm
            WHERE cm.order_id = oa.order_id AND cm.movement_type = 'PURCHASE_ALLOCATION'
          )
      `).first<CountRow>(),
      db.prepare(`
        SELECT COUNT(*) AS count
        FROM buyback_receipts br
        JOIN buyback_requests b ON b.id = br.buyback_id
        LEFT JOIN custody_movements cm ON cm.buyback_id = br.buyback_id AND cm.movement_type = 'BUYBACK_RELEASE'
        WHERE cm.id IS NULL OR br.quantity <> ABS(cm.quantity_delta)
      `).first<CountRow>(),
      getReconciliationCompleteness(db),
      getCustodyHealth(db),
      getWorkflowHealth(db, { throughBusinessDate: businessDate }),
    ]);

    const snapshot: ReconciliationSnapshot = {
      businessDate,
      stockImbalanceCount: Number(stockRow?.count ?? 0)
        + custodyHealth.ledgerAnomalyRows
        + custodyHealth.merchantMismatchRows,
      custodyImbalanceCount: Number(exchangeRow?.count ?? 0)
        + Number(allocationRow?.count ?? 0)
        + Number(buybackRow?.count ?? 0)
        + custodyHealth.memberMismatchRows
        + custodyHealth.workflowMismatchRows
        + custodyHealth.unverifiedInternalRows,
      moneyImbalanceCents: reconciliationCompleteness.moneyImbalanceCents,
      unresolvedCommandCount: workflowHealth.unresolvedCommandCount,
      workflowIntegrityExceptionCount: workflowHealth.workflowIntegrityExceptionCount
        + workflowHealth.unverifiedWebhookCount
        + workflowHealth.unresolvedWebhookCount
        + workflowHealth.webhookIntegrityExceptionCount
        + workflowHealth.unresolvedOutboxCount
        + workflowHealth.outboxIntegrityExceptionCount
        + reconciliationCompleteness.payoutLiabilityMismatchCount
        + reconciliationCompleteness.sourceLedgerMismatchCount
        + reconciliationCompleteness.domainWorkflowCoverageMismatchCount,
      providerEvidenceMismatchCount: workflowHealth.providerEvidenceMismatchCount,
      workflowEvidence: {
        ...workflowHealth,
        reconciliationCompleteness,
      },
    };
    const status = reconciliationStatus(snapshot);
    const evidenceHash = await evidenceSha256(snapshot);
    const auditId = crypto.randomUUID();
    await db.batch([
      db.prepare(`
        INSERT INTO daily_reconciliations (
          business_date, status, stock_imbalance_count, custody_imbalance_count,
          money_imbalance_cents, unresolved_command_count,
          workflow_integrity_exception_count, provider_evidence_mismatch_count,
          workflow_evidence_json, evidence_sha256, evidence_scope,
          provider_cutoff_at, close_request_id, closed_by_member_id, closed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INTERNAL_ONLY', NULL, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(business_date) DO UPDATE SET
          status = excluded.status,
          stock_imbalance_count = excluded.stock_imbalance_count,
          custody_imbalance_count = excluded.custody_imbalance_count,
          money_imbalance_cents = excluded.money_imbalance_cents,
          unresolved_command_count = excluded.unresolved_command_count,
          workflow_integrity_exception_count = excluded.workflow_integrity_exception_count,
          provider_evidence_mismatch_count = excluded.provider_evidence_mismatch_count,
          workflow_evidence_json = excluded.workflow_evidence_json,
          evidence_sha256 = excluded.evidence_sha256,
          evidence_scope = excluded.evidence_scope,
          provider_cutoff_at = excluded.provider_cutoff_at,
          close_request_id = excluded.close_request_id,
          closed_by_member_id = excluded.closed_by_member_id,
          closed_at = CURRENT_TIMESTAMP
        WHERE daily_reconciliations.status = 'OPEN'
      `).bind(
        businessDate,
        status,
        snapshot.stockImbalanceCount,
        snapshot.custodyImbalanceCount,
        snapshot.moneyImbalanceCents,
        snapshot.unresolvedCommandCount ?? 0,
        snapshot.workflowIntegrityExceptionCount ?? 0,
        snapshot.providerEvidenceMismatchCount ?? 0,
        JSON.stringify(snapshot.workflowEvidence ?? {}),
        evidenceHash,
        requestId,
        operator.id,
      ),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        )
        SELECT ?, ?, ?, 'MEMBER', 'DAILY_RECONCILIATION_CLOSED',
          'daily_reconciliation', business_date, 'SUCCEEDED', ?
        FROM daily_reconciliations
        WHERE business_date = ? AND close_request_id = ?
      `).bind(
        auditId,
        requestId,
        operator.id,
        JSON.stringify({ ...snapshot, status, evidenceHash, evidenceScope: "INTERNAL_ONLY" }),
        businessDate,
        requestId,
      ),
    ]);

    const reconciliation = await db.prepare(`
      SELECT business_date AS businessDate, status,
        stock_imbalance_count AS stockImbalanceCount,
        custody_imbalance_count AS custodyImbalanceCount,
        money_imbalance_cents AS moneyImbalanceCents,
        unresolved_command_count AS unresolvedCommandCount,
        workflow_integrity_exception_count AS workflowIntegrityExceptionCount,
        provider_evidence_mismatch_count AS providerEvidenceMismatchCount,
        workflow_evidence_json AS workflowEvidenceJson,
        evidence_sha256 AS evidenceSha256, evidence_scope AS evidenceScope,
        closed_at AS closedAt
      FROM daily_reconciliations WHERE business_date = ? LIMIT 1
    `).bind(businessDate).first();
    return jsonResponse({ reconciliation }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
