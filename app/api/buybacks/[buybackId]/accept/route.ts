import { getD1 } from "@/db";
import {
  assertCompatibleAction,
  findActionByClientRequest,
  findActionForBuyback,
  getBuybackForMember,
} from "@/lib/buyback-store";
import { expireBuybackOffer } from "@/lib/buyback-expiry";
import { isUuid, normalizeSettlementMethod } from "@/lib/commerce";
import { acceptDeskBuyback } from "@/lib/demo-desk-writes";
import { eligibilityAuthorizationStatements, requireCommerceAuthorization } from "@/lib/eligibility";
import { requireAudienceAccount } from "@/lib/commerce-audience";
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

export async function POST(request: Request, context: { params: Promise<{ buybackId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const { buybackId } = await context.params;
    if (!isUuid(buybackId)) throw new ReviewHttpError(400, "INVALID_BUYBACK", "Select a valid buyback request.");

    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "settlementMethod"]);
    await requireAudienceAccount(member, payload.accountId, "CONSUMER");
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    const settlementMethod = normalizeSettlementMethod(payload.settlementMethod);
    if (!settlementMethod) throw new ReviewHttpError(400, "INVALID_SETTLEMENT_METHOD", "Choose AmmoSync credit or simulated cash payout.");

    const db = getD1();
    const buyback = await getBuybackForMember(db, buybackId, member.id);
    if (!buyback) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");

    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      if (buyback.status === "INSPECTION_PENDING") {
        return jsonResponse({
          buyback,
          simulation: true,
          reservation: { quantity: buyback.quantity, active: true, custodyMoved: true },
          nextAction: "Operations inspection approval",
        }, { headers: { "idempotent-replayed": "true", "x-request-id": requestId } });
      }
      if (buyback.status !== "OFFERED") {
        throw new ReviewHttpError(409, "BUYBACK_NOT_ACCEPTABLE", "This buyback does not have an active firm offer.");
      }
      await acceptDeskBuyback({ memberId: member.id, buybackId });
      const accepted = await getBuybackForMember(db, buybackId, member.id);
      return jsonResponse({
        buyback: accepted ?? { ...buyback, status: "INSPECTION_PENDING" },
        simulation: true,
        reservation: { quantity: buyback.quantity, active: true, custodyMoved: true },
        nextAction: "Operations inspection approval",
      }, { headers: { "x-request-id": requestId } });
    }

    const fingerprint = JSON.stringify({ action: "ACCEPT", buybackId, settlementMethod });
    const expected = { buybackId, actionType: "ACCEPT" as const, payloadFingerprint: fingerprint };

    const byRequest = await findActionByClientRequest(db, member.id, payload.clientRequestId);
    if (byRequest) {
      assertCompatibleAction(byRequest, expected);
      return replay(db, buybackId, member.id, requestId);
    }
    const previousAccept = await findActionForBuyback(db, buybackId, "ACCEPT");
    if (previousAccept) {
      assertCompatibleAction(previousAccept, expected);
      return replay(db, buybackId, member.id, requestId);
    }

    const now = Math.floor(Date.now() / 1000);
    if (buyback.status === "OFFERED" && Number(buyback.offerExpiresAt) <= now) {
      await expireBuybackOffer(db, buybackId, { requestId, now });
      throw new ReviewHttpError(410, "BUYBACK_OFFER_EXPIRED", "This firm test offer has expired. Create a new buyback request for a fresh review.");
    }
    if (buyback.status !== "OFFERED") {
      throw new ReviewHttpError(409, "BUYBACK_NOT_ACCEPTABLE", "This buyback does not have an active firm offer.");
    }

    const authorization = await requireCommerceAuthorization({
      member,
      capabilities: ["BUYBACK_SELL"],
      productId: buyback.productId,
      entityType: "buyback",
      entityId: buybackId,
      requestId,
      actionKeyPrefix: `buyback:${buybackId}:accept`,
    });
    const actionId = crypto.randomUUID();
    try {
      await db.batch([
        ...eligibilityAuthorizationStatements(db, authorization),
        db.prepare(`
          INSERT INTO buyback_action_requests (
            id, buyback_id, actor_member_id, client_request_id, action_type, payload_fingerprint
          )
          SELECT ?, b.id, ?, ?, 'ACCEPT', ?
          FROM buyback_requests b
          WHERE b.id = ? AND b.member_id = ? AND b.status = 'OFFERED' AND b.offer_expires_at > ?
        `).bind(actionId, member.id, payload.clientRequestId, fingerprint, buybackId, member.id, now),
        db.prepare(`
          UPDATE buyback_requests
          SET settlement_method = ?, accepted_at = CURRENT_TIMESTAMP,
            status = 'INSPECTION_PENDING', updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND member_id = ? AND status = 'OFFERED'
            AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(settlementMethod, buybackId, member.id, actionId),
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, b.member_id, ?, 'BUYBACK', ?, ?, 'buyback', b.id
          FROM buyback_requests b
          WHERE b.id = ? AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(
          crypto.randomUUID(),
          `buyback-accept:${buybackId}`,
          `${buyback.quantity} sealed boxes · ${buyback.manufacturer} ${buyback.mpn}`,
          settlementMethod === "AMMOSYNC_CREDIT" ? "Accepted · credit selected · inspection pending" : "Accepted · cash selected · inspection pending",
          buybackId,
          actionId,
        ),
      ]);
    } catch (error) {
      const raced = await findActionByClientRequest(db, member.id, payload.clientRequestId) ?? await findActionForBuyback(db, buybackId, "ACCEPT");
      if (raced) {
        assertCompatibleAction(raced, expected);
        return replay(db, buybackId, member.id, requestId);
      }
      throw error;
    }

    const recordedAction = await findActionByClientRequest(db, member.id, payload.clientRequestId);
    if (!recordedAction) {
      const winner = await findActionForBuyback(db, buybackId, "ACCEPT");
      if (winner) {
        assertCompatibleAction(winner, expected);
        return replay(db, buybackId, member.id, requestId);
      }
      throw new ReviewHttpError(409, "BUYBACK_OFFER_CHANGED", "Another action changed this offer before acceptance could be recorded.");
    }
    assertCompatibleAction(recordedAction, expected);

    const accepted = await getBuybackForMember(db, buybackId, member.id);
    if (!accepted || accepted.status !== "INSPECTION_PENDING") {
      if (accepted?.status === "EXPIRED") throw new ReviewHttpError(410, "BUYBACK_OFFER_EXPIRED", "This firm test offer has expired.");
      throw new ReviewHttpError(409, "BUYBACK_OFFER_CHANGED", "The firm offer changed before it could be accepted.");
    }
    return jsonResponse({
      buyback: accepted,
      simulation: true,
      reservation: { quantity: accepted.quantity, active: true, custodyMoved: true },
      nextAction: "Operations inspection approval",
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function replay(db: D1Database, buybackId: string, memberId: string, requestId: string): Promise<Response> {
  const buyback = await getBuybackForMember(db, buybackId, memberId);
  return jsonResponse({ buyback, simulation: true }, {
    headers: { "idempotent-replayed": "true", "x-request-id": requestId },
  });
}
