import { getD1 } from "@/db";
import { isUuid } from "@/lib/commerce";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

type AcceptanceRow = {
  id: string;
  policyVersion: string;
  clientRequestId: string;
  documentSha256: string;
  acceptedAt: number;
};

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["clientRequestId", "acknowledged"]);
    if (!isUuid(payload.clientRequestId) || payload.acknowledged !== true) {
      throw new ReviewHttpError(400, "INVALID_POLICY_ACCEPTANCE", "Acknowledge the current policy with a valid request ID.");
    }

    const environment = getServerEnvironment();
    if (resolveRuntimeMode(environment) === "DEMO") {
      return jsonResponse({
        accepted: true,
        simulation: true,
        productionEvidenceStored: false,
      }, { headers: { "x-request-id": requestId } });
    }
    const policyVersion = typeof environment.COMPLIANCE_POLICY_VERSION === "string"
      ? environment.COMPLIANCE_POLICY_VERSION.trim()
      : "";
    const documentSha256 = typeof environment.CUSTOMER_TERMS_SHA256 === "string"
      ? environment.CUSTOMER_TERMS_SHA256.trim()
      : "";
    if (!policyVersion || !/^[a-f0-9]{64}$/.test(documentSha256)) {
      throw new ReviewHttpError(503, "POLICY_DOCUMENT_UNAVAILABLE", "The current customer policy document is not configured.");
    }

    const db = getD1();
    const existing = await findAcceptance(db, member.id, String(payload.clientRequestId), policyVersion);
    if (existing) {
      if (existing.policyVersion !== policyVersion || existing.documentSha256 !== documentSha256) {
        throw new ReviewHttpError(409, "POLICY_ACCEPTANCE_CONFLICT", "This request ID belongs to a different policy acceptance.");
      }
      return jsonResponse({ acceptance: sanitized(existing), simulation: false }, {
        headers: { "idempotent-replayed": "true", "x-request-id": requestId },
      });
    }

    const id = crypto.randomUUID();
    const acceptedAt = Math.floor(Date.now() / 1000);
    try {
      await db.batch([
        db.prepare(`
        INSERT INTO policy_acceptances (
          id, member_id, policy_version, client_request_id, document_sha256, accepted_at
        )
        SELECT ?, ?, version, ?, ?, ?
        FROM jurisdiction_policy_versions
        WHERE version = ? AND state_code = 'AZ' AND effective_at <= ?
          AND (expires_at IS NULL OR expires_at > ?)
      `).bind(
        id,
        member.id,
        payload.clientRequestId,
        documentSha256,
        acceptedAt,
        policyVersion,
        acceptedAt,
        acceptedAt,
      ),
        db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        )
        SELECT ?, ?, ?, 'MEMBER', 'POLICY_ACCEPTED',
          'policy_version', policy_version, 'SUCCEEDED', ?
        FROM policy_acceptances WHERE id = ?
      `).bind(
        crypto.randomUUID(),
        requestId,
        member.id,
        JSON.stringify({ policyVersion }),
        id,
        ),
      ]);
    } catch (error) {
      const raced = await findAcceptance(db, member.id, String(payload.clientRequestId), policyVersion);
      if (raced && raced.policyVersion === policyVersion && raced.documentSha256 === documentSha256) {
        return jsonResponse({ acceptance: sanitized(raced), simulation: false }, {
          headers: { "idempotent-replayed": "true", "x-request-id": requestId },
        });
      }
      throw error;
    }
    const created = await findAcceptance(db, member.id, String(payload.clientRequestId), policyVersion);
    if (!created) {
      throw new ReviewHttpError(503, "POLICY_DOCUMENT_UNAVAILABLE", "The current Arizona policy is missing, inactive or expired.");
    }
    return jsonResponse({ acceptance: sanitized(created), simulation: false }, {
      status: 201,
      headers: { "x-request-id": requestId },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function findAcceptance(
  db: D1Database,
  memberId: string,
  clientRequestId: string,
  policyVersion: string,
): Promise<AcceptanceRow | null> {
  return await db.prepare(`
    SELECT id, policy_version AS policyVersion, client_request_id AS clientRequestId,
      document_sha256 AS documentSha256, accepted_at AS acceptedAt
    FROM policy_acceptances
    WHERE member_id = ? AND (client_request_id = ? OR policy_version = ?)
    ORDER BY accepted_at DESC
    LIMIT 1
  `).bind(memberId, clientRequestId, policyVersion).first<AcceptanceRow>();
}

function sanitized(row: AcceptanceRow) {
  return {
    policyVersion: row.policyVersion,
    acceptedAt: row.acceptedAt,
    productionEvidenceStored: true,
  };
}
