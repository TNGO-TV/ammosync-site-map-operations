import { getD1 } from "@/db";
import {
  evaluateIntegrationReadiness,
  IntegrationConfigurationError,
  resolveRuntimeMode,
} from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { ReviewHttpError, type ActiveMember } from "@/lib/review";

export const ELIGIBILITY_CAPABILITIES = [
  "PURCHASE",
  "TAKE_POSSESSION",
  "EXCHANGE_BUY",
  "EXCHANGE_SELL",
  "BUYBACK_SELL",
  "DEALER_CONSIGNMENT",
] as const;

export type EligibilityCapability = typeof ELIGIBILITY_CAPABILITIES[number];

type PolicyRow = {
  version: string;
  stateCode: string;
};

type RuleRow = {
  capability: EligibilityCapability;
  minimumAgeYears: number;
  decisionTtlSeconds: number;
  requirementsSha256: string;
};

type DecisionRow = {
  sequence: number;
  status: string;
  requestedMinimumAgeYears: number;
  identityVerified: number | boolean | null;
  ageRequirementMet: number | boolean | null;
  verifiedStateCode: string | null;
  validUntil: number | null;
};

type LaunchApprovalRow = {
  id: string;
  decision: "APPROVED" | "REVOKED";
  policyVersion: string;
  expiresAt: number | null;
};

export type EligibilityAuthorizationGrant = {
  id: string;
  actionKey: string;
  memberId: string;
  decisionSequence: number;
  launchApprovalId: string;
  policyVersion: string;
  stateCode: "AZ";
  capability: EligibilityCapability;
  productId: string;
  entityType: string;
  entityId: string;
  requestId: string;
  inputsSha256: string;
};

export type CommerceAuthorization = {
  simulation: boolean;
  grants: EligibilityAuthorizationGrant[];
};

export async function requireCommerceAuthorization(input: {
  member: ActiveMember;
  capabilities: readonly EligibilityCapability[];
  productId: string;
  entityType: string;
  entityId: string;
  requestId: string;
  actionKeyPrefix: string;
}): Promise<CommerceAuthorization> {
  const environment = getServerEnvironment();
  const runtimeMode = resolveRuntimeMode(environment);
  if (runtimeMode === "DEMO") return { simulation: true, grants: [] };

  if (environment.AMMOSYNC_ARIZONA_PILOT_ENABLED !== "true") {
    throw new IntegrationConfigurationError(
      "ARIZONA_PILOT_DISABLED",
      "Regulated commerce is locked until the Arizona pilot is explicitly enabled.",
    );
  }
  const policyVersion = typeof environment.COMPLIANCE_POLICY_VERSION === "string"
    ? environment.COMPLIANCE_POLICY_VERSION.trim()
    : "";
  if (!policyVersion) {
    throw new IntegrationConfigurationError(
      "ELIGIBILITY_POLICY_UNAVAILABLE",
      "Regulated commerce is locked until a versioned Arizona eligibility policy is configured.",
    );
  }

  const uniqueCapabilities = [...new Set(input.capabilities)];
  if (uniqueCapabilities.length === 0 || uniqueCapabilities.some((capability) => !ELIGIBILITY_CAPABILITIES.includes(capability))) {
    throw new IntegrationConfigurationError("INVALID_ELIGIBILITY_CAPABILITY", "The requested commerce capability is invalid.");
  }

  const db = getD1();
  const now = Math.floor(Date.now() / 1000);
  const approvalScope = runtimeMode === "PRODUCTION" ? "ARIZONA_PRODUCTION" : "ARIZONA_PILOT";
  const [policy, acceptance, decision, launchApproval, rules, roleGrant] = await Promise.all([
    db.prepare(`
      SELECT version, state_code AS stateCode
      FROM jurisdiction_policy_versions
      WHERE version = ? AND state_code = 'AZ' AND effective_at <= ?
        AND (expires_at IS NULL OR expires_at > ?)
      LIMIT 1
    `).bind(policyVersion, now, now).first<PolicyRow>(),
    db.prepare(`
      SELECT id FROM policy_acceptances
      WHERE member_id = ? AND policy_version = ? AND accepted_at <= ?
      LIMIT 1
    `).bind(input.member.id, policyVersion, now).first<{ id: string }>(),
    db.prepare(`
      SELECT e.sequence, e.status,
        c.requested_minimum_age_years AS requestedMinimumAgeYears,
        e.identity_verified AS identityVerified,
        e.age_requirement_met AS ageRequirementMet,
        e.verified_state_code AS verifiedStateCode,
        e.valid_until AS validUntil
      FROM eligibility_case_events e
      JOIN eligibility_cases c ON c.id = e.case_id
      WHERE c.member_id = ? AND c.policy_version = ?
        AND c.requested_state_code = 'AZ'
        AND e.status IN ('ELIGIBLE', 'INELIGIBLE', 'REVIEW_REQUIRED', 'REVOKED', 'EXPIRED')
      ORDER BY e.sequence DESC
      LIMIT 1
    `).bind(input.member.id, policyVersion).first<DecisionRow>(),
    db.prepare(`
      SELECT id, decision, policy_version AS policyVersion, expires_at AS expiresAt
      FROM pilot_launch_approvals
      WHERE scope = ? AND effective_at <= ?
      ORDER BY effective_at DESC, created_at DESC, id DESC
      LIMIT 1
    `).bind(approvalScope, now).first<LaunchApprovalRow>(),
    Promise.all(uniqueCapabilities.map((capability) => db.prepare(`
      SELECT capability, minimum_age_years AS minimumAgeYears,
        decision_ttl_seconds AS decisionTtlSeconds,
        requirements_sha256 AS requirementsSha256
      FROM eligibility_policy_rules
      WHERE policy_version = ? AND state_code = 'AZ' AND capability = ? AND product_id = ?
        AND effective_at <= ? AND (expires_at IS NULL OR expires_at > ?)
      LIMIT 1
    `).bind(policyVersion, capability, input.productId, now, now).first<RuleRow>())),
    uniqueCapabilities.includes("DEALER_CONSIGNMENT")
      ? db.prepare(`
          SELECT decision, expires_at AS expiresAt
          FROM regulated_role_grants
          WHERE member_id = ? AND role_type = 'DEALER_CONSIGNOR'
            AND state_code = 'AZ' AND effective_at <= ?
          ORDER BY effective_at DESC, created_at DESC, id DESC
          LIMIT 1
        `).bind(input.member.id, now).first<{ decision: "GRANTED" | "REVOKED"; expiresAt: number | null }>()
      : Promise.resolve(null),
  ]);

  if (!policy) {
    throw new IntegrationConfigurationError(
      "ELIGIBILITY_POLICY_UNAVAILABLE",
      "The configured Arizona eligibility policy is missing, inactive or expired.",
    );
  }
  if (!launchApproval || launchApproval.decision !== "APPROVED"
    || launchApproval.policyVersion !== policyVersion
    || (launchApproval.expiresAt !== null && Number(launchApproval.expiresAt) <= now)) {
    throw new IntegrationConfigurationError(
      "HUMAN_LAUNCH_APPROVAL_REQUIRED",
      "Regulated commerce is locked until an explicit, current Arizona launch approval is recorded.",
    );
  }

  const integration = evaluateIntegrationReadiness(environment, { launchApprovalActive: true });
  if (!integration.externalWritesEnabled) {
    throw new IntegrationConfigurationError(
      "PROVIDER_LAYER_NOT_READY",
      "Regulated commerce is locked until the provider adapters, verification and execution plane pass readiness.",
    );
  }
  if (!acceptance) {
    throw new ReviewHttpError(428, "POLICY_ACCEPTANCE_REQUIRED", "Accept the current Arizona policy before continuing.");
  }
  if (!decision) {
    throw new ReviewHttpError(428, "ELIGIBILITY_REQUIRED", "Complete identity, age and Arizona eligibility verification before continuing.");
  }
  if (decision.status !== "ELIGIBLE"
    || !decision.identityVerified
    || !decision.ageRequirementMet
    || decision.verifiedStateCode !== "AZ") {
    throw new ReviewHttpError(403, "ELIGIBILITY_DENIED", "The current verification decision does not authorize this action.");
  }
  if (decision.validUntil === null || Number(decision.validUntil) <= now) {
    throw new ReviewHttpError(403, "ELIGIBILITY_EXPIRED", "The current eligibility decision has expired.");
  }
  if (rules.some((rule) => !rule)) {
    throw new IntegrationConfigurationError(
      "ELIGIBILITY_POLICY_RULE_UNAVAILABLE",
      "This exact SKU and capability are not covered by the active Arizona policy.",
    );
  }
  if (rules.some((rule) => Number(decision.requestedMinimumAgeYears) < Number(rule?.minimumAgeYears))) {
    throw new ReviewHttpError(403, "ELIGIBILITY_AGE_SCOPE_INSUFFICIENT", "The verification decision does not meet this exact SKU policy.");
  }
  if (uniqueCapabilities.includes("DEALER_CONSIGNMENT")
    && (!roleGrant || roleGrant.decision !== "GRANTED"
      || (roleGrant.expiresAt !== null && Number(roleGrant.expiresAt) <= now))) {
    throw new ReviewHttpError(403, "DEALER_AUTHORIZATION_REQUIRED", "A current Arizona dealer consignor grant is required.");
  }

  const grants = await Promise.all(uniqueCapabilities.map(async (capability, index) => {
    const rule = rules[index] as RuleRow;
    const inputsSha256 = await sha256(JSON.stringify({
      capability,
      decisionSequence: Number(decision.sequence),
      entityId: input.entityId,
      entityType: input.entityType,
      launchApprovalId: launchApproval.id,
      memberId: input.member.id,
      policyVersion,
      productId: input.productId,
      requirementsSha256: rule.requirementsSha256,
      stateCode: "AZ",
    }));
    return {
      id: crypto.randomUUID(),
      actionKey: `${input.actionKeyPrefix}:${capability.toLowerCase()}`,
      memberId: input.member.id,
      decisionSequence: Number(decision.sequence),
      launchApprovalId: launchApproval.id,
      policyVersion,
      stateCode: "AZ" as const,
      capability,
      productId: input.productId,
      entityType: input.entityType,
      entityId: input.entityId,
      requestId: input.requestId,
      inputsSha256,
    };
  }));
  return { simulation: false, grants };
}

export async function requireAuthorizedEntityOperation(input: {
  entityType: string;
  entityId: string;
  capability: EligibilityCapability;
}): Promise<void> {
  const environment = getServerEnvironment();
  const runtimeMode = resolveRuntimeMode(environment);
  if (runtimeMode === "DEMO") return;

  const policyVersion = typeof environment.COMPLIANCE_POLICY_VERSION === "string"
    ? environment.COMPLIANCE_POLICY_VERSION.trim()
    : "";
  const now = Math.floor(Date.now() / 1000);
  const scope = runtimeMode === "PRODUCTION" ? "ARIZONA_PRODUCTION" : "ARIZONA_PILOT";
  const db = getD1();
  const [authorization, launchApproval] = await Promise.all([
    db.prepare(`
      SELECT id, launch_approval_id AS launchApprovalId
      FROM eligibility_authorizations
      WHERE entity_type = ? AND entity_id = ? AND capability = ?
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    `).bind(input.entityType, input.entityId, input.capability).first<{ id: string; launchApprovalId: string }>(),
    db.prepare(`
      SELECT id, decision, policy_version AS policyVersion, expires_at AS expiresAt
      FROM pilot_launch_approvals
      WHERE scope = ? AND effective_at <= ?
      ORDER BY effective_at DESC, created_at DESC, id DESC
      LIMIT 1
    `).bind(scope, now).first<LaunchApprovalRow>(),
  ]);
  if (!authorization) {
    throw new ReviewHttpError(
      409,
      "ELIGIBILITY_EVIDENCE_REQUIRED",
      "This record predates the required eligibility authorization evidence and cannot be advanced automatically.",
    );
  }
  if (!launchApproval || launchApproval.decision !== "APPROVED"
    || launchApproval.id !== authorization.launchApprovalId
    || launchApproval.policyVersion !== policyVersion
    || (launchApproval.expiresAt !== null && Number(launchApproval.expiresAt) <= now)) {
    throw new IntegrationConfigurationError(
      "HUMAN_LAUNCH_APPROVAL_REQUIRED",
      "This operation is locked until the originating Arizona launch approval remains current.",
    );
  }
  const integration = evaluateIntegrationReadiness(environment, { launchApprovalActive: true });
  if (!integration.externalWritesEnabled) {
    throw new IntegrationConfigurationError(
      "PROVIDER_LAYER_NOT_READY",
      "This operation is locked until the provider adapters, verification and execution plane pass readiness.",
    );
  }
}

export async function getMemberEligibilitySummary(memberId: string) {
  const environment = getServerEnvironment();
  const runtimeMode = resolveRuntimeMode(environment);
  if (runtimeMode === "DEMO") {
    return {
      runtimeMode,
      status: "SIMULATION",
      eligible: true,
      policyVersion: null,
      policyAccepted: false,
      verifiedStateCode: "AZ",
      validUntil: null,
      productionEvidenceStored: false,
    };
  }
  const policyVersion = typeof environment.COMPLIANCE_POLICY_VERSION === "string"
    ? environment.COMPLIANCE_POLICY_VERSION.trim()
    : "";
  if (!policyVersion) {
    return {
      runtimeMode,
      status: "POLICY_UNAVAILABLE",
      eligible: false,
      policyVersion: null,
      policyAccepted: false,
      verifiedStateCode: null,
      validUntil: null,
      productionEvidenceStored: false,
    };
  }
  const db = getD1();
  const [acceptance, decision] = await Promise.all([
    db.prepare(`
      SELECT id FROM policy_acceptances
      WHERE member_id = ? AND policy_version = ?
      LIMIT 1
    `).bind(memberId, policyVersion).first<{ id: string }>(),
    db.prepare(`
      SELECT e.status, e.verified_state_code AS verifiedStateCode,
        e.valid_until AS validUntil
      FROM eligibility_case_events e
      JOIN eligibility_cases c ON c.id = e.case_id
      WHERE c.member_id = ? AND c.policy_version = ?
        AND e.status IN ('ELIGIBLE', 'INELIGIBLE', 'REVIEW_REQUIRED', 'REVOKED', 'EXPIRED')
      ORDER BY e.sequence DESC
      LIMIT 1
    `).bind(memberId, policyVersion).first<{ status: string; verifiedStateCode: string | null; validUntil: number | null }>(),
  ]);
  const now = Math.floor(Date.now() / 1000);
  const eligible = Boolean(
    acceptance
    && decision?.status === "ELIGIBLE"
    && decision.verifiedStateCode === "AZ"
    && decision.validUntil !== null
    && Number(decision.validUntil) > now,
  );
  return {
    runtimeMode,
    status: decision?.status ?? "NOT_STARTED",
    eligible,
    policyVersion,
    policyAccepted: Boolean(acceptance),
    verifiedStateCode: decision?.verifiedStateCode ?? null,
    validUntil: decision?.validUntil ?? null,
    productionEvidenceStored: Boolean(decision),
  };
}

export function eligibilityAuthorizationStatements(db: D1Database, authorization: CommerceAuthorization) {
  return authorization.grants.map((grant) => db.prepare(`
    INSERT INTO eligibility_authorizations (
      id, action_key, member_id, decision_sequence, launch_approval_id,
      policy_version, state_code, capability, product_id,
      entity_type, entity_id, request_id, inputs_sha256
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    grant.id,
    grant.actionKey,
    grant.memberId,
    grant.decisionSequence,
    grant.launchApprovalId,
    grant.policyVersion,
    grant.stateCode,
    grant.capability,
    grant.productId,
    grant.entityType,
    grant.entityId,
    grant.requestId,
    grant.inputsSha256,
  ));
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
