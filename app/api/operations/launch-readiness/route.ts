import { getD1 } from "@/db";
import { evaluateIntegrationReadiness } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import {
  PROVIDER_CLOSE_ATTESTATION_IMPLEMENTED,
  providerAttestedConsecutiveCleanCloseCount,
} from "@/lib/reconciliation";
import { getCustodyHealth, isVerifiedCustodyReady } from "@/lib/custody-health";
import { getWorkflowHealth } from "@/lib/workflow-health";
import { errorResponse, jsonResponse, requireOperationsMember } from "@/lib/review";

type CleanClose = { businessDate: string };
type LaunchApproval = { decision: "APPROVED" | "REVOKED"; policyVersion: string; expiresAt: number | null };

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireOperationsMember();
    const db = getD1();
    const environment = getServerEnvironment();
    const runtimeMode = typeof environment.AMMOSYNC_RUNTIME_MODE === "string" ? environment.AMMOSYNC_RUNTIME_MODE : "DEMO";
    const policyVersion = typeof environment.COMPLIANCE_POLICY_VERSION === "string" ? environment.COMPLIANCE_POLICY_VERSION.trim() : "";
    const approvalScope = runtimeMode === "PRODUCTION" ? "ARIZONA_PRODUCTION" : "ARIZONA_PILOT";
    const now = Math.floor(Date.now() / 1000);
    const [commerceSkuRow, approvedSkuRow, warehouseRow, cleanCloseRows, custodyHealth, workflowHealth, launchApproval] = await Promise.all([
      db.prepare("SELECT COUNT(*) AS count FROM products WHERE status = 'ACTIVE'").first<{ count: number }>(),
      db.prepare(`
        SELECT COUNT(DISTINCT product_id) AS count
        FROM eligibility_policy_rules
        WHERE policy_version = ? AND state_code = 'AZ' AND capability = 'PURCHASE'
          AND effective_at <= ? AND (expires_at IS NULL OR expires_at > ?)
      `).bind(policyVersion, now, now).first<{ count: number }>(),
      db.prepare("SELECT COUNT(*) AS count FROM warehouses WHERE status = 'ACTIVE' AND state_code = 'AZ'").first<{ count: number }>(),
      db.prepare(`
        SELECT business_date AS businessDate
        FROM daily_reconciliations
        WHERE status = 'CLEAN' AND evidence_scope = 'PROVIDER_MATCHED'
        ORDER BY business_date DESC
        LIMIT 31
      `).all<CleanClose>(),
      getCustodyHealth(db, now),
      getWorkflowHealth(db, { now }),
      db.prepare(`
        SELECT decision, policy_version AS policyVersion, expires_at AS expiresAt
        FROM pilot_launch_approvals
        WHERE scope = ? AND effective_at <= ?
        ORDER BY effective_at DESC, created_at DESC, id DESC
        LIMIT 1
      `).bind(approvalScope, now).first<LaunchApproval>(),
    ]);
    const launchApprovalActive = Boolean(
      launchApproval
      && launchApproval.decision === "APPROVED"
      && launchApproval.policyVersion === policyVersion
      && (launchApproval.expiresAt === null || Number(launchApproval.expiresAt) > now),
    );
    const integration = evaluateIntegrationReadiness(environment, { launchApprovalActive });
    const activeCommerceSkus = Number(commerceSkuRow?.count ?? 0);
    const approvedCommerceSkus = Number(approvedSkuRow?.count ?? 0);
    const activeArizonaWarehouses = Number(warehouseRow?.count ?? 0);
    const timeZone = typeof environment.AMMOSYNC_BUSINESS_TIME_ZONE === "string"
      ? environment.AMMOSYNC_BUSINESS_TIME_ZONE
      : "America/Phoenix";
    const providerMatchedCloseCandidates = cleanCloseRows.results ?? [];
    const cleanCloseStreak = providerAttestedConsecutiveCleanCloseCount(
      providerMatchedCloseCandidates.map((row) => row.businessDate),
      new Date(now * 1000),
      timeZone,
    );
    const failedWebhookEvents = workflowHealth.unresolvedWebhookCount;
    const verifiedCustodyReady = isVerifiedCustodyReady(custodyHealth);
    const warehouseProviderReady = integration.providers.some((provider) => provider.key === "WAREHOUSE" && provider.status === "READY");
    const operationalGates = [
      { key: "COMMERCE_SKU_CATALOGUE", label: "30–50 counsel-approved exact SKUs", status: approvedCommerceSkus >= 30 && approvedCommerceSkus <= 50 ? "READY" : "BLOCKED", evidence: `${approvedCommerceSkus} policy-approved of ${activeCommerceSkus} active commerce SKUs` },
      { key: "ARIZONA_WAREHOUSE", label: "Approved Arizona warehouse and adapter", status: activeArizonaWarehouses > 0 && warehouseProviderReady ? "READY" : "BLOCKED", evidence: `${activeArizonaWarehouses} Arizona warehouse record(s); provider ${warehouseProviderReady ? "ready" : "not ready"}` },
      { key: "HUMAN_LAUNCH_APPROVAL", label: "Explicit Arizona launch approval", status: launchApprovalActive ? "READY" : "BLOCKED", evidence: launchApprovalActive ? "Current scoped approval recorded" : "No current scoped approval" },
      { key: "DEMO_DATA_ISOLATION", label: "No Demo or legacy lot fixtures in launch database", status: custodyHealth.demoResidueRows === 0 ? "READY" : "BLOCKED", evidence: `${custodyHealth.demoResidueRows} Demo or legacy custody record(s) present` },
      {
        key: "VERIFIED_LOT_CUSTODY",
        label: "Verified lot-level custody coverage",
        status: verifiedCustodyReady ? "READY" : "BLOCKED",
        evidence: `${custodyHealth.verifiedMerchantBoxes} verified merchant box(es); ${custodyHealth.unverifiedInternalRows} unverified row(s); ${custodyHealth.ledgerAnomalyRows} ledger anomaly row(s); ${custodyHealth.merchantMismatchRows + custodyHealth.memberMismatchRows} projection mismatch row(s); ${custodyHealth.workflowMismatchRows} workflow mismatch row(s)`,
      },
      {
        key: "PROVIDER_CLOSE_ATTESTATION",
        label: "Immutable provider close attestation importer and finalizer",
        status: PROVIDER_CLOSE_ATTESTATION_IMPLEMENTED ? "READY" : "BLOCKED",
        evidence: PROVIDER_CLOSE_ATTESTATION_IMPLEMENTED
          ? "Code-owned provider close attestation is implemented"
          : `Not implemented; ${providerMatchedCloseCandidates.length} stored provider-matched CLEAN candidate row(s) ignored`,
      },
      { key: "CLEAN_DAILY_CLOSES", label: "14 consecutive clean daily closes · provider-matched", status: cleanCloseStreak >= 14 ? "READY" : "BLOCKED", evidence: `${cleanCloseStreak} consecutive attested provider-matched clean close(s)` },
      { key: "INTEGRATION_EXECUTION_PLANE", label: "Claim, retry and dead-letter execution plane", status: integration.executionPlaneImplemented ? "READY" : "BLOCKED", evidence: integration.executionPlaneImplemented ? "Execution plane registered" : "No executable provider-command worker registered" },
      {
        key: "OUTBOX_PUBLISHER",
        label: "Certified transactional outbox publisher",
        status: integration.outboxPublisherRegistered ? "READY" : "BLOCKED",
        evidence: integration.outboxPublisherRegistered
          ? "Code-owned publisher registered"
          : "No certified code-owned publisher registered",
      },
      {
        key: "INTEGRATION_BACKLOG",
        label: "No unresolved integration backlog",
        status: workflowHealth.unresolvedOutboxCount === 0 && failedWebhookEvents === 0 ? "READY" : "BLOCKED",
        evidence: `${workflowHealth.pendingOutboxCount} queued, ${workflowHealth.liveProcessingOutboxCount} live processing, ${workflowHealth.staleProcessingOutboxCount} stale processing, ${workflowHealth.failedOutboxCount} retryable failure, ${workflowHealth.deadLetterOutboxCount} dead-letter outbox event(s); ${failedWebhookEvents} unresolved webhook event(s)`,
      },
      {
        key: "OUTBOX_LEDGER_INTEGRITY",
        label: "Transactional outbox payloads and leases reconcile",
        status: workflowHealth.outboxIntegrityExceptionCount === 0 ? "READY" : "BLOCKED",
        evidence: `${workflowHealth.malformedOutboxPayloadCount} malformed payload(s), ${workflowHealth.unhashedOutboxPayloadCount} unhashed payload(s), ${workflowHealth.outboxPayloadHashMismatchCount} payload hash mismatch(es), ${workflowHealth.outboxStateAnomalyCount} state or lease anomaly row(s), ${workflowHealth.outboxAttemptChainAnomalyCount} attempt-chain anomaly row(s), ${workflowHealth.outboxProjectionEffectMismatchCount} projection hash mismatch row(s)`,
      },
      {
        key: "WORKFLOW_COMMAND_BACKLOG",
        label: "No unresolved provider commands",
        status: workflowHealth.unresolvedCommandCount === 0 ? "READY" : "BLOCKED",
        evidence: `${workflowHealth.pendingCommandCount} queued, ${workflowHealth.retryWaitCommandCount} retry-wait, ${workflowHealth.liveInFlightCommandCount} live in-flight, ${workflowHealth.staleInFlightCommandCount} stale in-flight, ${workflowHealth.waitingProviderCommandCount} provider-wait, ${workflowHealth.unknownOutcomeCommandCount} unknown, ${workflowHealth.deadLetterCommandCount} dead-letter`,
      },
      {
        key: "WORKFLOW_LEDGER_INTEGRITY",
        label: "Command and state journals reconcile",
        status: workflowHealth.workflowIntegrityExceptionCount === 0 ? "READY" : "BLOCKED",
        evidence: `${workflowHealth.unsafePayloadRowCount} unsafe payload/hash row(s), ${workflowHealth.workflowEventChainAnomalyCount} state-chain anomaly row(s), ${workflowHealth.attemptChainAnomalyCount} attempt-chain anomaly row(s), ${workflowHealth.workflowProjectionMismatchCount} projection mismatch row(s), ${workflowHealth.duplicateEffectAnomalyCount} duplicate effect row(s)`,
      },
      {
        key: "PROVIDER_RECONCILIATION",
        label: "Provider effects match local evidence",
        status: workflowHealth.providerEvidenceMismatchCount === 0 ? "READY" : "BLOCKED",
        evidence: `${workflowHealth.providerEvidenceMismatchCount} provider evidence mismatch row(s), including ${workflowHealth.providerOutcomeEvidenceMismatchCount} immutable provider outcome hash mismatch(es)`,
      },
      {
        key: "SIGNED_WEBHOOK_EVIDENCE",
        label: "Every stored webhook has verified end-to-end evidence",
        status: workflowHealth.unverifiedWebhookCount === 0
          && workflowHealth.webhookIntegrityExceptionCount === 0
          ? "READY" : "BLOCKED",
        evidence: `${workflowHealth.unverifiedWebhookCount} unverified webhook row(s), ${workflowHealth.webhookPayloadHashMismatchCount} normalized payload hash mismatch(es), ${workflowHealth.webhookEvidenceChainAnomalyCount} raw/delivery/resolution chain anomaly row(s)`,
      },
    ];
    const readyForPilot = PROVIDER_CLOSE_ATTESTATION_IMPLEMENTED
      && integration.externalWritesEnabled
      && integration.outboxPublisherRegistered
      && operationalGates.every((gate) => gate.status === "READY");

    return jsonResponse({
      generatedAt: new Date().toISOString(),
      readyForPilot,
      providerCloseAttestationImplemented: PROVIDER_CLOSE_ATTESTATION_IMPLEMENTED,
      integration,
      custodyHealth,
      workflowHealth,
      operationalGates,
      policy: { launchRequiresHumanApproval: true, externalWritesFailClosed: true },
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
