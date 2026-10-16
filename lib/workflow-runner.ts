import { reapExpiredWorkflowLeases } from "./workflow-commands.ts";
import {
  evaluateIntegrationReadiness,
  INTEGRATION_EXECUTION_PLANE_IMPLEMENTED,
  resolveRuntimeModeOrBlocked,
} from "./integrations/readiness.ts";
import {
  processRegisteredWorkflowBatch,
  redriveStoredProviderOutcomes,
  REGISTERED_WORKFLOW_ADAPTERS,
} from "./workflow-processor.ts";
import { expireUndispatchedOrderHolds } from "./order-workflow-expiry.ts";
import { drainVerifiedWebhookDeliveries } from "./webhook-inbox.ts";
import {
  OUTBOX_PUBLISHER_REGISTERED,
  REGISTERED_OUTBOX_PUBLISHER,
} from "./integrations/outbox-registry.ts";
import { backfillOutboxPayloadHashes, dispatchOutboxBatch } from "./transactional-outbox.ts";

export const WORKFLOW_MAINTENANCE_BATCH_SIZE = 25;
export const WORKFLOW_MAINTENANCE_RETRY_DELAY_SECONDS = 15;

export type WorkflowMaintenanceInput = {
  now?: number;
  batchSize?: number;
  retryDelaySeconds?: number;
  environment?: Record<string, unknown>;
};

export type WorkflowMaintenanceResult = {
  requeuedBeforeDispatch: number;
  reconciliationRequired: number;
  executionPlaneImplemented: boolean;
  registeredCommandAdapterCount: number;
  providerDispatchEnabled: boolean;
  claimedCommandCount: number;
  providerDispatchCount: number;
  expiredOrderHoldCount: number;
  webhookObservedCount: number;
  webhookAppliedCount: number;
  webhookDuplicateCount: number;
  webhookFailedCount: number;
  storedOutcomeCandidateCount: number;
  storedOutcomeAppliedCount: number;
  storedOutcomeFailedCount: number;
  storedOutcomeFenceLostCount: number;
  outboxPublisherRegistered: boolean;
  outboxDispatchEnabled: boolean;
  outboxClaimedCount: number;
  outboxPublishedCount: number;
  outboxFailedCount: number;
  outboxFenceLostCount: number;
  outboxHashBackfilledCount: number;
  outboxInvalidPayloadCount: number;
};

/**
 * Safe maintenance that can run before provider adapters are connected.
 *
 * This recovers expired leases, then runs only code-owned registered command
 * adapters. The V18 production registry is intentionally empty, so external
 * dispatch remains fail-closed while the tested execution plane is available.
 */
export async function runWorkflowMaintenance(
  db: D1Database,
  input: WorkflowMaintenanceInput = {},
): Promise<WorkflowMaintenanceResult> {
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const batchSize = input.batchSize ?? WORKFLOW_MAINTENANCE_BATCH_SIZE;
  const environment = input.environment ?? {};
  // Maintenance must still recover leases when the mode is not explicit; LIVE_BLOCKED is the strict branch.
  const runtimeMode = resolveRuntimeModeOrBlocked(environment);
  const policyVersion = typeof environment.COMPLIANCE_POLICY_VERSION === "string"
    ? environment.COMPLIANCE_POLICY_VERSION.trim()
    : "";
  const approvalScope = runtimeMode === "PRODUCTION" ? "ARIZONA_PRODUCTION" : "ARIZONA_PILOT";
  const launchApproval = runtimeMode === "DEMO" || !policyVersion
    ? null
    : await db.prepare(`
        SELECT decision, policy_version AS policyVersion, expires_at AS expiresAt
        FROM pilot_launch_approvals
        WHERE scope = ? AND effective_at <= ?
        ORDER BY effective_at DESC, created_at DESC, id DESC
        LIMIT 1
      `).bind(approvalScope, now).first<{
        decision: "APPROVED" | "REVOKED";
        policyVersion: string;
        expiresAt: number | null;
      }>();
  const launchApprovalActive = Boolean(
    launchApproval
      && launchApproval.decision === "APPROVED"
      && launchApproval.policyVersion === policyVersion
      && (launchApproval.expiresAt === null || Number(launchApproval.expiresAt) > now),
  );
  const integrationReadiness = evaluateIntegrationReadiness(environment, { launchApprovalActive });
  const [expiredPilotHolds, expiredProductionHolds] = await Promise.all([
    expireUndispatchedOrderHolds({ db, runtimeMode: "PILOT", now, limit: batchSize }),
    expireUndispatchedOrderHolds({ db, runtimeMode: "PRODUCTION", now, limit: batchSize }),
  ]);
  const recovered = await reapExpiredWorkflowLeases(db, {
    now,
    batchSize,
    retryDelaySeconds:
      input.retryDelaySeconds ?? WORKFLOW_MAINTENANCE_RETRY_DELAY_SECONDS,
  });
  const storedOutcomeRedrive = await redriveStoredProviderOutcomes({ db, batchSize, now });
  const webhookDrain = await drainVerifiedWebhookDeliveries({ db, batchSize, now });
  const registeredCommandAdapterCount = Object.values(REGISTERED_WORKFLOW_ADAPTERS)
    .filter(Boolean).length;
  const providerDispatchEnabled = (runtimeMode === "PILOT" || runtimeMode === "PRODUCTION")
    && integrationReadiness.externalWritesEnabled
    && registeredCommandAdapterCount > 0;
  const processed = providerDispatchEnabled
    ? await processRegisteredWorkflowBatch({
        db,
        workerId: `scheduled-workflow:${crypto.randomUUID()}`,
        runtimeMode,
        batchSize,
      })
    : { claimedCommandCount: 0, providerDispatchCount: 0 };
  const outboxHashBackfill = await backfillOutboxPayloadHashes({ db, batchSize, now });
  const outboxDispatchEnabled = OUTBOX_PUBLISHER_REGISTERED
    && REGISTERED_OUTBOX_PUBLISHER !== null
    && integrationReadiness.externalWritesEnabled;
  const outbox = outboxDispatchEnabled && REGISTERED_OUTBOX_PUBLISHER
    ? await dispatchOutboxBatch({
        db,
        workerId: `scheduled-outbox:${crypto.randomUUID()}`,
        batchSize,
        publish: REGISTERED_OUTBOX_PUBLISHER.publish,
      })
    : { claimed: 0, published: 0, failed: 0, fenceLost: 0 };
  return {
    ...recovered,
    executionPlaneImplemented: INTEGRATION_EXECUTION_PLANE_IMPLEMENTED,
    registeredCommandAdapterCount,
    providerDispatchEnabled,
    expiredOrderHoldCount: expiredPilotHolds.expiredCount + expiredProductionHolds.expiredCount,
    webhookObservedCount: webhookDrain.observed,
    webhookAppliedCount: webhookDrain.applied,
    webhookDuplicateCount: webhookDrain.duplicates,
    webhookFailedCount: webhookDrain.failed,
    storedOutcomeCandidateCount: storedOutcomeRedrive.candidateCount,
    storedOutcomeAppliedCount: storedOutcomeRedrive.appliedCount,
    storedOutcomeFailedCount: storedOutcomeRedrive.failedCount,
    storedOutcomeFenceLostCount: storedOutcomeRedrive.fenceLostCount,
    outboxPublisherRegistered: OUTBOX_PUBLISHER_REGISTERED,
    outboxDispatchEnabled,
    outboxClaimedCount: outbox.claimed,
    outboxPublishedCount: outbox.published,
    outboxFailedCount: outbox.failed,
    outboxFenceLostCount: outbox.fenceLost,
    outboxHashBackfilledCount: outboxHashBackfill.backfilled,
    outboxInvalidPayloadCount: outboxHashBackfill.invalid,
    ...processed,
  };
}
