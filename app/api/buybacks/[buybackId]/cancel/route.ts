import { getD1 } from "@/db";
import {
  assertCompatibleAction,
  findActionByClientRequest,
  findActionForBuyback,
  getBuybackForMember,
} from "@/lib/buyback-store";
import { isUuid, WAREHOUSE_CODE } from "@/lib/commerce";
import { custodyAccountId, custodyAccountStatement, prepareLotTransferStatements } from "@/lib/custody-ledger";
import { requireAudienceAccount } from "@/lib/commerce-audience";
import { cancelDeskBuyback } from "@/lib/demo-desk-writes";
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
    assertOnlyKeys(payload, ["accountId", "clientRequestId"]);
    await requireAudienceAccount(member, payload.accountId, "CONSUMER");
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");

    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      const cancelled = await cancelDeskBuyback({ memberId: member.id, buybackId });
      return jsonResponse({
        buyback: cancelled,
        simulation: true,
        reservation: { quantity: cancelled.quantity, active: false, custodyMoved: true },
      }, { headers: { "x-request-id": requestId } });
    }

    const fingerprint = JSON.stringify({ action: "CANCEL", buybackId });
    const expected = { buybackId, actionType: "CANCEL" as const, payloadFingerprint: fingerprint };
    const db = getD1();

    const buyback = await getBuybackForMember(db, buybackId, member.id);
    if (!buyback) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");

    const byRequest = await findActionByClientRequest(db, member.id, payload.clientRequestId);
    if (byRequest) {
      assertCompatibleAction(byRequest, expected);
      return replay(db, buybackId, member.id, requestId);
    }
    const previousCancel = await findActionForBuyback(db, buybackId, "CANCEL");
    if (previousCancel) {
      assertCompatibleAction(previousCancel, expected);
      return replay(db, buybackId, member.id, requestId);
    }
    if (!["REVIEW_PENDING", "OFFERED"].includes(buyback.status)) {
      throw new ReviewHttpError(409, "BUYBACK_NOT_CANCELLABLE", "Only a pending review or unaccepted firm offer can be cancelled.");
    }

    const actionId = crypto.randomUUID();
    const memberAccount = {
      id: custodyAccountId.memberAvailable(member.id),
      accountType: "MEMBER_AVAILABLE" as const,
      warehouseCode: WAREHOUSE_CODE,
      memberId: member.id,
    };
    const cancellationGuard = { table: "buyback_action_requests" as const, id: actionId };
    const lotTransfer = await prepareLotTransferStatements({
      db,
      fromAccountId: custodyAccountId.buybackReserved(buybackId),
      toAccountId: memberAccount.id,
      productId: buyback.productId,
      quantity: Number(buyback.quantity),
      receivedCost: "PRESERVE",
      correlationType: "BUYBACK_CANCEL",
      correlationId: buybackId,
      dedupePrefix: `buyback:${buybackId}:cancel`,
      requestId,
      actorMemberId: member.id,
      guard: cancellationGuard,
    });
    try {
      await db.batch([
        db.prepare(`
          INSERT INTO buyback_action_requests (
            id, buyback_id, actor_member_id, client_request_id, action_type, payload_fingerprint
          )
          SELECT ?, id, ?, ?, 'CANCEL', ?
          FROM buyback_requests
          WHERE id = ? AND member_id = ? AND status IN ('REVIEW_PENDING', 'OFFERED')
        `).bind(actionId, member.id, payload.clientRequestId, fingerprint, buybackId, member.id),
        db.prepare(`
          UPDATE buyback_requests
          SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND member_id = ? AND status IN ('REVIEW_PENDING', 'OFFERED')
            AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(buybackId, member.id, actionId),
        custodyAccountStatement(db, memberAccount, cancellationGuard),
        ...lotTransfer.statements,
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, member_id, ?, 'BUYBACK', ?, 'Customer cancelled · quantity released', 'buyback', id
          FROM buyback_requests
          WHERE id = ? AND member_id = ?
            AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(
          crypto.randomUUID(),
          `buyback-cancel:${buybackId}`,
          `${buyback.quantity} sealed boxes · ${buyback.manufacturer} ${buyback.mpn}`,
          buybackId,
          member.id,
          actionId,
        ),
      ]);
    } catch (error) {
      const raced = await findActionByClientRequest(db, member.id, payload.clientRequestId)
        ?? await findActionForBuyback(db, buybackId, "CANCEL");
      if (raced) {
        assertCompatibleAction(raced, expected);
        return replay(db, buybackId, member.id, requestId);
      }
      throw error;
    }

    const recordedAction = await findActionByClientRequest(db, member.id, payload.clientRequestId);
    if (!recordedAction) {
      const winner = await findActionForBuyback(db, buybackId, "CANCEL");
      if (winner) {
        assertCompatibleAction(winner, expected);
        return replay(db, buybackId, member.id, requestId);
      }
      throw new ReviewHttpError(409, "BUYBACK_CANCEL_CHANGED", "Another action changed this buyback before cancellation could be recorded.");
    }
    assertCompatibleAction(recordedAction, expected);

    const cancelled = await getBuybackForMember(db, buybackId, member.id);
    if (!cancelled || cancelled.status !== "CANCELLED") {
      throw new ReviewHttpError(409, "BUYBACK_CANCEL_CHANGED", "The buyback state changed before cancellation was saved.");
    }
    return jsonResponse({
      buyback: cancelled,
      simulation: true,
      reservation: { quantity: cancelled.quantity, active: false, custodyMoved: true },
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function replay(db: D1Database, buybackId: string, memberId: string, requestId: string): Promise<Response> {
  const buyback = await getBuybackForMember(db, buybackId, memberId);
  return jsonResponse({
    buyback,
    simulation: true,
    reservation: { quantity: buyback?.quantity ?? 0, active: false, custodyMoved: true },
  }, { headers: { "idempotent-replayed": "true", "x-request-id": requestId } });
}
