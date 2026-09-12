import {
  applyWorkflowOutcome,
  canonicalJson,
  claimWorkflowCommand,
  loadStoredProviderOutcomeFence,
  markWorkflowCommandDispatched,
  quarantineDispatchedWorkflow,
  releaseUndispatchedClaim,
  sha256Hex,
  type DispatchFence,
  type JsonObject,
  type WorkflowCommand,
  type WorkflowOutcome,
  type WorkflowOutcomeSource,
  type WorkflowProviderKey,
} from "./workflow-commands.ts";
import type { RuntimeMode } from "./integrations/readiness.ts";
import { finalizeWorkflowTerminalOutcome } from "./workflow-domain-outcomes.ts";
import { recordProviderOutcomeEvidence } from "./provider-outcome-evidence.ts";
import { evaluateWorkflowDispatchPrecondition } from "./workflow-orchestration.ts";
import { expireUndispatchedOrderHolds } from "./order-workflow-expiry.ts";

export const WORKFLOW_EXECUTION_PLANE_VERSION = "ammosync-workflow-processor-v18";

export type ProviderNeutralCommand = {
  commandId: string;
  commandType: WorkflowCommand["commandType"];
  workflowType: WorkflowCommand["workflowType"];
  aggregateId: string;
  requestId: string;
  idempotencyKey: string;
  payloadVersion: number;
  payloadSha256: string;
  payload: JsonObject;
  sensitiveInputRef: string | null;
  runtimeMode: RuntimeMode;
};

export type WorkflowCommandAdapter = {
  providerKey: WorkflowProviderKey;
  implementationVersion: string;
  certifiedContractSha256: string;
  dispatch(command: ProviderNeutralCommand): Promise<WorkflowOutcome>;
};

export type WorkflowTerminalHandler = (input: {
  db: D1Database;
  fence: DispatchFence;
  outcome: Extract<WorkflowOutcome, { kind: "SUCCEEDED" | "REJECTED" }>;
  source: WorkflowOutcomeSource;
  now: number;
}) => Promise<{ applied: boolean }>;

export type ProcessWorkflowResult = {
  claimed: boolean;
  dispatched: boolean;
  applied: boolean;
  commandId: string | null;
  status: "IDLE" | "FENCE_LOST" | "APPLIED" | "RECONCILIATION_REQUIRED";
};

export class WorkflowProcessorError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "WorkflowProcessorError";
    this.code = code;
  }
}

/**
 * Production registrations remain intentionally empty. Provider-specific code
 * may only be added here after certification, signature verification and
 * failure-contract tests are committed together.
 */
export const REGISTERED_WORKFLOW_ADAPTERS: Readonly<Partial<Record<WorkflowProviderKey, WorkflowCommandAdapter>>> = Object.freeze({});

function assertAdapter(adapter: WorkflowCommandAdapter): void {
  if (adapter.providerKey === "INTERNAL") {
    throw new WorkflowProcessorError("INVALID_PROVIDER_ADAPTER", "Internal commands require a separate code-owned handler.");
  }
  if (!/^[A-Za-z0-9._:-]{1,120}$/.test(adapter.implementationVersion)) {
    throw new WorkflowProcessorError("INVALID_PROVIDER_ADAPTER", "Adapter implementation version is invalid.");
  }
  if (!/^[a-f0-9]{64}$/.test(adapter.certifiedContractSha256)) {
    throw new WorkflowProcessorError("UNCERTIFIED_PROVIDER_ADAPTER", "Adapter certification evidence is required.");
  }
}

function parseCommandPayload(command: WorkflowCommand): JsonObject {
  let parsed: unknown;
  try {
    parsed = JSON.parse(command.payloadJson);
  } catch {
    throw new WorkflowProcessorError("COMMAND_PAYLOAD_INVALID", "Durable command payload is not valid JSON.");
  }
  if (parsed === null || Array.isArray(parsed) || typeof parsed !== "object") {
    throw new WorkflowProcessorError("COMMAND_PAYLOAD_INVALID", "Durable command payload is not a JSON object.");
  }
  return parsed as JsonObject;
}

async function dispatchWithDeadline(
  adapter: WorkflowCommandAdapter,
  command: ProviderNeutralCommand,
  timeoutMs: number,
): Promise<WorkflowOutcome> {
  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      adapter.dispatch(command),
      new Promise<never>((_resolve, reject) => {
        timeoutHandle = setTimeout(() => reject(new WorkflowProcessorError(
          "PROVIDER_TIMEOUT",
          "The provider outcome was not known before the dispatch deadline.",
        )), timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
  }
}

async function defaultTerminalHandler(input: Parameters<WorkflowTerminalHandler>[0]) {
  return await finalizeWorkflowTerminalOutcome(input);
}

export async function processOneWorkflowCommand(input: {
  db: D1Database;
  adapter: WorkflowCommandAdapter;
  runtimeMode: RuntimeMode;
  workerId: string;
  now?: number;
  leaseSeconds?: number;
  timeoutMs?: number;
  clock?: () => number;
  allowDemoAdapterForTests?: boolean;
  terminalHandler?: WorkflowTerminalHandler;
}): Promise<ProcessWorkflowResult> {
  assertAdapter(input.adapter);
  if (input.runtimeMode === "DEMO" && input.allowDemoAdapterForTests !== true) {
    throw new WorkflowProcessorError("DEMO_PROVIDER_DISPATCH_FORBIDDEN", "Scheduled provider dispatch cannot execute Demo commands.");
  }
  const clock = input.clock ?? (() => Math.floor(Date.now() / 1000));
  const now = input.now ?? clock();
  const leaseSeconds = input.leaseSeconds ?? 30;
  const timeoutMs = input.timeoutMs ?? 15_000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) {
    throw new WorkflowProcessorError("INVALID_PROVIDER_TIMEOUT", "Provider timeout must be 1–120000 milliseconds.");
  }
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 5 || leaseSeconds > 300) {
    throw new WorkflowProcessorError("INVALID_LEASE_DURATION", "Lease duration must be 5–300 seconds.");
  }
  if (timeoutMs >= leaseSeconds * 1_000) {
    throw new WorkflowProcessorError("TIMEOUT_EXCEEDS_LEASE", "Provider timeout must expire before the command lease.");
  }
  if (input.adapter.providerKey === "WAREHOUSE") {
    await expireUndispatchedOrderHolds({
      db: input.db,
      runtimeMode: input.runtimeMode,
      now,
    });
  }
  const lease = await claimWorkflowCommand(input.db, {
    providerKey: input.adapter.providerKey,
    runtimeMode: input.runtimeMode,
    workerId: input.workerId,
    leaseSeconds,
    now,
  });
  if (!lease) {
    return { claimed: false, dispatched: false, applied: false, commandId: null, status: "IDLE" };
  }
  const payload = parseCommandPayload(lease.command);
  const preflightNow = clock();
  const preflightRejection = await evaluateWorkflowDispatchPrecondition(input.db, lease.command, preflightNow);
  if (preflightRejection?.outcome.errorCode === "ORDER_AUTHORIZATION_EXPIRED") {
    const released = await releaseUndispatchedClaim(input.db, lease, {
      reasonCode: "AUTHORIZATION_EXPIRED_BEFORE_HOLD_DISPATCH",
      retryAt: preflightNow + 1,
      now: preflightNow,
    });
    if (!released) {
      return { claimed: true, dispatched: false, applied: false, commandId: lease.command.id, status: "FENCE_LOST" };
    }
    const expired = await expireUndispatchedOrderHolds({
      db: input.db,
      runtimeMode: input.runtimeMode,
      now: preflightNow,
    });
    const applied = expired.commandIds.includes(lease.command.id);
    return {
      claimed: true,
      dispatched: false,
      applied,
      commandId: lease.command.id,
      status: applied ? "APPLIED" : "FENCE_LOST",
    };
  }
  const fence = await markWorkflowCommandDispatched(input.db, lease, { now: preflightNow });
  if (!fence) {
    return { claimed: true, dispatched: false, applied: false, commandId: lease.command.id, status: "FENCE_LOST" };
  }
  if (preflightRejection) {
    try {
      const result = await (input.terminalHandler ?? defaultTerminalHandler)({
        db: input.db,
        fence,
        outcome: preflightRejection.outcome,
        source: { sourceType: "SYSTEM", detail: preflightRejection.detail },
        now: preflightNow,
      });
      return {
        claimed: true,
        dispatched: false,
        applied: result.applied,
        commandId: fence.command.id,
        status: result.applied ? "APPLIED" : "FENCE_LOST",
      };
    } catch (error) {
      const quarantined = await quarantineDispatchedWorkflow(input.db, fence, {
        errorCode: "PRE_DISPATCH_PROJECTION_FAILED",
        providerReference: preflightRejection.outcome.providerReference,
        detail: {
          ...preflightRejection.detail,
          projectionErrorName: error instanceof Error ? error.name : "UnknownError",
        },
        now: preflightNow,
      });
      return {
        claimed: true,
        dispatched: false,
        applied: quarantined,
        commandId: fence.command.id,
        status: quarantined ? "RECONCILIATION_REQUIRED" : "FENCE_LOST",
      };
    }
  }
  const providerCommand: ProviderNeutralCommand = {
    commandId: fence.command.id,
    commandType: fence.command.commandType,
    workflowType: fence.command.workflowType,
    aggregateId: fence.command.aggregateId,
    requestId: fence.command.requestId,
    idempotencyKey: fence.command.providerIdempotencyKey,
    payloadVersion: fence.command.payloadVersion,
    payloadSha256: fence.command.payloadSha256,
    payload,
    sensitiveInputRef: fence.command.sensitiveInputRef,
    runtimeMode: fence.command.runtimeMode,
  };

  let outcome: WorkflowOutcome;
  try {
    outcome = await dispatchWithDeadline(input.adapter, providerCommand, timeoutMs);
  } catch (error) {
    const outcomeNow = clock();
    const code = error instanceof WorkflowProcessorError && error.code === "PROVIDER_TIMEOUT"
      ? "PROVIDER_TIMEOUT"
      : "PROVIDER_DISPATCH_EXCEPTION";
    const applied = await quarantineDispatchedWorkflow(input.db, fence, {
      errorCode: code,
      detail: {
        adapterVersion: input.adapter.implementationVersion,
        timeoutMs,
      },
      now: outcomeNow,
    });
    return {
      claimed: true,
      dispatched: true,
      applied,
      commandId: fence.command.id,
      status: applied ? "RECONCILIATION_REQUIRED" : "FENCE_LOST",
    };
  }

  const outcomeNow = clock();
  let providerEvidence: Awaited<ReturnType<typeof recordProviderOutcomeEvidence>>;
  try {
    providerEvidence = await recordProviderOutcomeEvidence({
      db: input.db,
      fence,
      outcome,
      receivedAt: outcomeNow,
    });
  } catch (error) {
    const providerReference = "providerReference" in outcome ? outcome.providerReference ?? null : null;
    const providerOutcomeSha256 = await sha256Hex(JSON.stringify(outcome));
    const quarantined = await quarantineDispatchedWorkflow(input.db, fence, {
      errorCode: "PROVIDER_EVIDENCE_PERSIST_FAILED",
      providerReference,
      detail: {
        adapterVersion: input.adapter.implementationVersion,
        providerOutcomeSha256,
        evidenceErrorName: error instanceof Error ? error.name : "UnknownError",
      },
      now: outcomeNow,
    });
    return {
      claimed: true,
      dispatched: true,
      applied: quarantined,
      commandId: fence.command.id,
      status: quarantined ? "RECONCILIATION_REQUIRED" : "FENCE_LOST",
    };
  }
  if (outcome.kind === "UNKNOWN") {
    const applied = await quarantineDispatchedWorkflow(input.db, fence, {
      errorCode: outcome.errorCode,
      providerReference: outcome.providerReference,
      detail: {
        adapterVersion: input.adapter.implementationVersion,
        outcomeKind: outcome.kind,
        providerOutcomeEvidenceId: providerEvidence.id,
        providerResultSha256: providerEvidence.resultSha256,
      },
      now: outcomeNow,
    });
    return {
      claimed: true,
      dispatched: true,
      applied,
      commandId: fence.command.id,
      status: applied ? "RECONCILIATION_REQUIRED" : "FENCE_LOST",
    };
  }

  const providerReference = "providerReference" in outcome ? outcome.providerReference ?? null : null;
  const source: WorkflowOutcomeSource = {
    sourceType: providerReference ? "PROVIDER" : "SYSTEM",
    detail: { adapterVersion: input.adapter.implementationVersion },
  };
  let result: { applied: boolean };
  try {
    result = outcome.kind === "SUCCEEDED" || outcome.kind === "REJECTED"
      ? await (input.terminalHandler ?? defaultTerminalHandler)({
          db: input.db,
          fence,
          outcome,
          source,
          now: outcomeNow,
        })
      : await applyWorkflowOutcome(input.db, fence, outcome, source, { now: outcomeNow });
  } catch (error) {
    const providerOutcomeSha256 = await sha256Hex(JSON.stringify(outcome));
    const quarantined = await quarantineDispatchedWorkflow(input.db, fence, {
      errorCode: "DOMAIN_PROJECTION_FAILED",
      providerReference,
      detail: {
        adapterVersion: input.adapter.implementationVersion,
        knownProviderOutcome: true,
        outcomeKind: outcome.kind,
        providerOutcomeSha256,
        providerOutcomeEvidenceId: providerEvidence.id,
        providerResultSha256: providerEvidence.resultSha256,
        projectionErrorName: error instanceof Error ? error.name : "UnknownError",
      },
      now: outcomeNow,
    });
    return {
      claimed: true,
      dispatched: true,
      applied: quarantined,
      commandId: fence.command.id,
      status: quarantined ? "RECONCILIATION_REQUIRED" : "FENCE_LOST",
    };
  }
  return {
    claimed: true,
    dispatched: true,
    applied: result.applied,
    commandId: fence.command.id,
    status: result.applied ? "APPLIED" : "FENCE_LOST",
  };
}

type StoredTerminalOutcomeRow = {
  id: string;
  commandId: string;
  outcomeKind: "SUCCEEDED" | "REJECTED";
  providerReference: string;
  providerKey: WorkflowProviderKey;
  resultJson: string;
  resultSha256: string;
  errorCode: string | null;
  reasonCode: string;
  outcomeEvidenceSha256: string;
};

/**
 * Reprojects terminal outcomes already sealed in the provider evidence journal.
 * This closes the crash window between evidence persistence and the atomic
 * domain projection without calling the provider a second time.
 */
export async function redriveStoredProviderOutcomes(input: {
  db: D1Database;
  now?: number;
  batchSize?: number;
  terminalHandler?: WorkflowTerminalHandler;
}): Promise<{ candidateCount: number; appliedCount: number; failedCount: number; fenceLostCount: number }> {
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const batchSize = input.batchSize ?? 25;
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new WorkflowProcessorError("INVALID_REDRIVE_TIME", "Stored provider outcome redrive time is invalid.");
  }
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new WorkflowProcessorError("INVALID_REDRIVE_BATCH", "Stored provider outcome redrive batch size must be 1–100.");
  }
  const response = await input.db.prepare(`
    SELECT outcome.id, outcome.command_id AS commandId,
      outcome.outcome_kind AS outcomeKind,
      outcome.provider_reference AS providerReference,
      outcome.provider_key AS providerKey,
      outcome.result_json AS resultJson,
      outcome.result_sha256 AS resultSha256,
      outcome.error_code AS errorCode,
      outcome.reason_code AS reasonCode,
      outcome.outcome_evidence_sha256 AS outcomeEvidenceSha256
    FROM workflow_provider_outcomes outcome
    JOIN workflow_commands command ON command.id = outcome.command_id
    WHERE outcome.source_type = 'DISPATCH'
      AND outcome.outcome_kind IN ('SUCCEEDED', 'REJECTED')
      AND outcome.provider_reference IS NOT NULL
      AND outcome.reason_code IS NOT NULL
      AND command.status IN ('WAITING_PROVIDER', 'RECONCILIATION_REQUIRED')
      AND command.claim_count = outcome.claim_count
      AND command.attempt_count = outcome.attempt_count
      AND NOT EXISTS (
        SELECT 1 FROM workflow_provider_outcomes conflict
        WHERE conflict.command_id = outcome.command_id
          AND conflict.outcome_kind IN ('SUCCEEDED', 'REJECTED')
          AND (conflict.outcome_kind <> outcome.outcome_kind
            OR conflict.provider_reference IS NOT outcome.provider_reference
            OR conflict.result_sha256 <> outcome.result_sha256
            OR conflict.error_code IS NOT outcome.error_code
            OR conflict.reason_code IS NOT outcome.reason_code)
      )
    ORDER BY outcome.received_at, outcome.id
    LIMIT ?
  `).bind(batchSize).all<StoredTerminalOutcomeRow>();
  const rows = response.results ?? [];
  let appliedCount = 0;
  let failedCount = 0;
  let fenceLostCount = 0;
  for (const row of rows) {
    try {
      if (await sha256Hex(row.resultJson) !== row.resultSha256) {
        failedCount += 1;
        continue;
      }
      const outcomeEvidenceJson = canonicalJson({
        commandId: row.commandId,
        errorCode: row.errorCode,
        outcomeKind: row.outcomeKind,
        providerKey: row.providerKey,
        providerReference: row.providerReference,
        reasonCode: row.reasonCode,
        resultSha256: row.resultSha256,
        sourceType: "DISPATCH",
      });
      if (await sha256Hex(outcomeEvidenceJson) !== row.outcomeEvidenceSha256) {
        failedCount += 1;
        continue;
      }
      const parsed: unknown = JSON.parse(row.resultJson);
      if (parsed === null || Array.isArray(parsed) || typeof parsed !== "object") {
        failedCount += 1;
        continue;
      }
      const fence = await loadStoredProviderOutcomeFence({
        db: input.db,
        commandId: row.commandId,
        providerOutcomeId: row.id,
      });
      if (!fence) {
        fenceLostCount += 1;
        continue;
      }
      const outcome: Extract<WorkflowOutcome, { kind: "SUCCEEDED" | "REJECTED" }> = row.outcomeKind === "SUCCEEDED"
        ? {
            kind: "SUCCEEDED",
            providerReference: row.providerReference,
            result: parsed as JsonObject,
            reasonCode: row.reasonCode,
          }
        : {
            kind: "REJECTED",
            providerReference: row.providerReference,
            result: parsed as JsonObject,
            errorCode: row.errorCode ?? "PROVIDER_REJECTED",
            reasonCode: row.reasonCode,
          };
      const result = await (input.terminalHandler ?? defaultTerminalHandler)({
        db: input.db,
        fence,
        outcome,
        source: {
          sourceType: "PROVIDER",
          providerOutcomeId: row.id,
          detail: { recoveredFromStoredOutcome: true },
        },
        now,
      });
      if (result.applied) appliedCount += 1;
      else fenceLostCount += 1;
    } catch {
      failedCount += 1;
    }
  }
  return { candidateCount: rows.length, appliedCount, failedCount, fenceLostCount };
}

export async function processRegisteredWorkflowBatch(input: {
  db: D1Database;
  workerId: string;
  runtimeMode: "PILOT" | "PRODUCTION";
  batchSize?: number;
  now?: number;
}): Promise<{ claimedCommandCount: number; providerDispatchCount: number }> {
  const batchSize = input.batchSize ?? 25;
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new WorkflowProcessorError("INVALID_PROCESSOR_BATCH", "Processor batch size must be 1–100.");
  }
  let claimedCommandCount = 0;
  let providerDispatchCount = 0;
  const adapters = Object.values(REGISTERED_WORKFLOW_ADAPTERS).filter(
    (adapter): adapter is WorkflowCommandAdapter => Boolean(adapter),
  );
  for (const adapter of adapters) {
    while (claimedCommandCount < batchSize) {
      const result = await processOneWorkflowCommand({
        db: input.db,
        adapter,
        runtimeMode: input.runtimeMode,
        workerId: input.workerId,
        now: input.now,
      });
      if (!result.claimed) break;
      claimedCommandCount += 1;
      if (result.dispatched) providerDispatchCount += 1;
    }
  }
  return { claimedCommandCount, providerDispatchCount };
}
