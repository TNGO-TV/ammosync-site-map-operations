import {
  canonicalJsonWithSha256,
  type DispatchFence,
  type WorkflowOutcome,
} from "./workflow-commands.ts";

export class ProviderOutcomeEvidenceError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ProviderOutcomeEvidenceError";
    this.code = code;
  }
}

export async function recordProviderOutcomeEvidence(input: {
  db: D1Database;
  fence: DispatchFence;
  outcome: WorkflowOutcome;
  receivedAt: number;
}): Promise<{ id: string; replayed: boolean; resultSha256: string }> {
  if (input.fence.command.providerKey === "INTERNAL") {
    throw new ProviderOutcomeEvidenceError(
      "INTERNAL_OUTCOME_NOT_PROVIDER_EVIDENCE",
      "Internal command outcomes do not belong in the provider evidence journal.",
    );
  }
  if (!Number.isSafeInteger(input.receivedAt) || input.receivedAt < 0) {
    throw new ProviderOutcomeEvidenceError("INVALID_PROVIDER_OUTCOME_TIME", "Provider outcome time is invalid.");
  }
  const result = await canonicalJsonWithSha256(input.outcome.result);
  const providerReference = "providerReference" in input.outcome
    ? input.outcome.providerReference ?? null
    : null;
  const errorCode = "errorCode" in input.outcome ? input.outcome.errorCode : null;
  const reasonCode = "reasonCode" in input.outcome ? input.outcome.reasonCode ?? null : null;
  const outcomeEvidence = await canonicalJsonWithSha256({
    commandId: input.fence.command.id,
    errorCode,
    outcomeKind: input.outcome.kind,
    providerKey: input.fence.command.providerKey,
    providerReference,
    reasonCode,
    resultSha256: result.sha256,
    sourceType: "DISPATCH",
  });
  const id = `provider-outcome:${input.fence.command.id}:c${input.fence.claimCount}:a${input.fence.attemptCount}`;
  await input.db.prepare(`
    INSERT INTO workflow_provider_outcomes (
      id, command_id, source_type, webhook_delivery_id,
      claim_count, attempt_count, provider_key,
      provider_reference, outcome_kind, result_json, result_sha256,
      error_code, reason_code, lease_token_sha256, outcome_evidence_sha256,
      received_at
    ) VALUES (?, ?, 'DISPATCH', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(command_id, claim_count, attempt_count) WHERE source_type = 'DISPATCH' DO NOTHING
  `).bind(
    id,
    input.fence.command.id,
    input.fence.claimCount,
    input.fence.attemptCount,
    input.fence.command.providerKey,
    providerReference,
    input.outcome.kind,
    result.json,
    result.sha256,
    errorCode,
    reasonCode,
    input.fence.leaseTokenSha256,
    outcomeEvidence.sha256,
    input.receivedAt,
  ).run();
  const stored = await input.db.prepare(`
    SELECT id, provider_key AS providerKey,
      provider_reference AS providerReference, outcome_kind AS outcomeKind,
      result_json AS resultJson, result_sha256 AS resultSha256,
      error_code AS errorCode, reason_code AS reasonCode,
      lease_token_sha256 AS leaseTokenSha256,
      outcome_evidence_sha256 AS outcomeEvidenceSha256
    FROM workflow_provider_outcomes
    WHERE command_id = ? AND claim_count = ? AND attempt_count = ?
    LIMIT 1
  `).bind(
    input.fence.command.id,
    input.fence.claimCount,
    input.fence.attemptCount,
  ).first<{
    id: string;
    providerKey: string;
    providerReference: string | null;
    outcomeKind: string;
    resultJson: string;
    resultSha256: string;
    errorCode: string | null;
    reasonCode: string | null;
    leaseTokenSha256: string;
    outcomeEvidenceSha256: string;
  }>();
  if (!stored) {
    throw new ProviderOutcomeEvidenceError("PROVIDER_OUTCOME_NOT_PERSISTED", "Provider outcome evidence was not persisted.");
  }
  if (
    stored.providerKey !== input.fence.command.providerKey
    || stored.providerReference !== providerReference
    || stored.outcomeKind !== input.outcome.kind
    || stored.resultJson !== result.json
    || stored.resultSha256 !== result.sha256
    || stored.errorCode !== errorCode
    || stored.reasonCode !== reasonCode
    || stored.leaseTokenSha256 !== input.fence.leaseTokenSha256
    || stored.outcomeEvidenceSha256 !== outcomeEvidence.sha256
  ) {
    throw new ProviderOutcomeEvidenceError(
      "PROVIDER_OUTCOME_CONFLICT",
      "This dispatch attempt already has different provider outcome evidence.",
    );
  }
  return { id: stored.id, replayed: stored.id !== id, resultSha256: result.sha256 };
}
