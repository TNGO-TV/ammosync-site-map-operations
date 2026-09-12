import { getD1 } from "@/db";
import { assertOnlyKeys, errorResponse, jsonResponse, readJsonObject, requireActiveMember, requireSameOriginJson, ReviewHttpError } from "@/lib/review";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTEXT = /^[a-z0-9][a-z0-9-]{0,63}$/;
const FEATURE = /^[a-z0-9][a-z0-9-]{1,63}$/;
const KINDS = new Set(["COMMENT", "IDEA", "QUESTION", "ISSUE"]);

type StoredFeedback = { id: string; clientRequestId: string; featureId: string | null; contextKey: string; kind: string; body: string; status: string; createdAt: string };

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["clientRequestId", "contextKey", "featureId", "kind", "body"]);

    const clientRequestId = typeof payload.clientRequestId === "string" ? payload.clientRequestId.trim() : "";
    const contextKey = typeof payload.contextKey === "string" ? payload.contextKey.trim() : "";
    const featureId = typeof payload.featureId === "string" && payload.featureId.trim() ? payload.featureId.trim() : null;
    const kind = typeof payload.kind === "string" ? payload.kind.trim().toUpperCase() : "";
    const body = typeof payload.body === "string" ? payload.body.trim() : "";

    if (!UUID.test(clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    if (!CONTEXT.test(contextKey)) throw new ReviewHttpError(400, "INVALID_CONTEXT", "Select a valid review context.");
    if (featureId && !FEATURE.test(featureId)) throw new ReviewHttpError(400, "INVALID_FEATURE", "Select a valid feature.");
    if (!KINDS.has(kind)) throw new ReviewHttpError(400, "INVALID_KIND", "Select a valid feedback type.");
    if (body.length < 3 || body.length > 2000) throw new ReviewHttpError(400, "INVALID_BODY", "Feedback must contain 3–2000 characters.");

    const db = getD1();
    if (featureId) {
      const feature = await db.prepare("SELECT id FROM review_features WHERE id = ? LIMIT 1").bind(featureId).first();
      if (!feature) throw new ReviewHttpError(404, "FEATURE_NOT_FOUND", "The selected feature no longer exists.");
    }

    const existing = await findExisting(db, member.id, clientRequestId);
    if (existing) return replayOrConflict(existing, { featureId, contextKey, kind, body }, requestId);

    const id = crypto.randomUUID();
    try {
      await db.prepare(`
        INSERT INTO team_feedback (id, client_request_id, author_member_id, feature_id, context_key, kind, body, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN')
      `).bind(id, clientRequestId, member.id, featureId, contextKey, kind, body).run();
    } catch (error) {
      const raced = await findExisting(db, member.id, clientRequestId);
      if (raced) return replayOrConflict(raced, { featureId, contextKey, kind, body }, requestId);
      throw error;
    }

    const created = await db.prepare(`
      SELECT id, client_request_id AS clientRequestId, feature_id AS featureId,
        context_key AS contextKey, kind, body, status, created_at AS createdAt
      FROM team_feedback WHERE id = ?
    `).bind(id).first<StoredFeedback>();
    return jsonResponse({ feedback: { ...created, displayName: member.displayName } }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function findExisting(db: D1Database, memberId: string, clientRequestId: string): Promise<StoredFeedback | null> {
  return await db.prepare(`
    SELECT id, client_request_id AS clientRequestId, feature_id AS featureId,
      context_key AS contextKey, kind, body, status, created_at AS createdAt
    FROM team_feedback WHERE author_member_id = ? AND client_request_id = ? LIMIT 1
  `).bind(memberId, clientRequestId).first<StoredFeedback>();
}

function replayOrConflict(existing: StoredFeedback, input: { featureId: string | null; contextKey: string; kind: string; body: string }, requestId: string): Response {
  const matches = existing.featureId === input.featureId && existing.contextKey === input.contextKey && existing.kind === input.kind && existing.body === input.body;
  if (!matches) throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for different feedback.");
  return jsonResponse({ feedback: existing }, { status: 200, headers: { "idempotent-replayed": "true", "x-request-id": requestId } });
}
