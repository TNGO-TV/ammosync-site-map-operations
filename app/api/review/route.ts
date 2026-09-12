import { getD1 } from "@/db";
import { errorResponse, jsonResponse, requireActiveMember } from "@/lib/review";

export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    const member = await requireActiveMember();
    const url = new URL(request.url);
    const contextKey = url.searchParams.get("contextKey")?.trim();
    const featureId = url.searchParams.get("featureId")?.trim();
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") ?? 30) || 30));
    const db = getD1();

    const features = await db.prepare(`
      SELECT
        f.id,
        f.area,
        f.title,
        f.summary,
        f.status,
        f.voting_open AS votingOpen,
        COALESCE(SUM(CASE WHEN v.active = 1 THEN 1 ELSE 0 END), 0) AS voteCount,
        MAX(CASE WHEN v.member_id = ? AND v.active = 1 THEN 1 ELSE 0 END) AS votedByMe
      FROM review_features f
      LEFT JOIN feature_votes v ON v.feature_id = f.id
      GROUP BY f.id
      ORDER BY f.sort_order ASC, f.id ASC
    `).bind(member.id).all();

    const clauses: string[] = [];
    const bindings: unknown[] = [];
    if (member.role !== "OPERATIONS") {
      clauses.push("tf.author_member_id = ?");
      bindings.push(member.id);
    }
    if (contextKey) { clauses.push("tf.context_key = ?"); bindings.push(contextKey); }
    if (featureId) { clauses.push("tf.feature_id = ?"); bindings.push(featureId); }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const feedback = await db.prepare(`
      SELECT
        tf.id,
        tf.feature_id AS featureId,
        tf.context_key AS contextKey,
        tf.kind,
        tf.body,
        tf.status,
        tf.created_at AS createdAt,
        tm.display_name AS displayName
      FROM team_feedback tf
      JOIN team_members tm ON tm.id = tf.author_member_id
      ${where}
      ORDER BY tf.created_at DESC, tf.id DESC
      LIMIT ?
    `).bind(...bindings, limit).all();

    return jsonResponse({
      reviewer: { displayName: member.displayName },
      features: features.results.map((feature) => ({ ...feature, votingOpen: Boolean(feature.votingOpen), votedByMe: Boolean(feature.votedByMe) })),
      feedback: feedback.results,
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
