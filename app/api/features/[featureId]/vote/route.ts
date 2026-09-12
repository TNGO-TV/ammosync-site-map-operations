import { getD1 } from "@/db";
import { assertOnlyKeys, errorResponse, jsonResponse, readJsonObject, requireActiveMember, requireSameOriginJson, ReviewHttpError } from "@/lib/review";

const FEATURE = /^[a-z0-9][a-z0-9-]{1,63}$/;

export async function PUT(request: Request, context: { params: Promise<{ featureId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const { featureId } = await context.params;
    if (!FEATURE.test(featureId)) throw new ReviewHttpError(400, "INVALID_FEATURE", "Select a valid feature.");
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["active"]);
    if (typeof payload.active !== "boolean") throw new ReviewHttpError(400, "INVALID_VOTE", "active must be a boolean.");

    const db = getD1();
    const feature = await db.prepare("SELECT id, voting_open AS votingOpen FROM review_features WHERE id = ? LIMIT 1").bind(featureId).first<{ id: string; votingOpen: number }>();
    if (!feature) throw new ReviewHttpError(404, "FEATURE_NOT_FOUND", "The selected feature no longer exists.");
    if (!feature.votingOpen) throw new ReviewHttpError(409, "VOTING_CLOSED", "Voting is closed for this feature.");

    await db.prepare(`
      INSERT INTO feature_votes (feature_id, member_id, active, created_at, updated_at)
      VALUES (?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      ON CONFLICT(feature_id, member_id) DO UPDATE SET
        active = excluded.active,
        updated_at = CURRENT_TIMESTAMP
    `).bind(featureId, member.id, payload.active ? 1 : 0).run();

    const count = await db.prepare("SELECT COUNT(*) AS total FROM feature_votes WHERE feature_id = ? AND active = 1").bind(featureId).first<{ total: number }>();
    return jsonResponse({ featureId, active: payload.active, voteCount: Number(count?.total ?? 0) }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
