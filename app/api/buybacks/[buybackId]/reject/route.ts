import { getD1 } from "@/db";
import {
  assertCompatibleAction,
  findActionByClientRequest,
  findActionForBuyback,
  getBuybackForOperations,
} from "@/lib/buyback-store";
import { isUuid, WAREHOUSE_CODE } from "@/lib/commerce";
import { custodyAccountId, custodyAccountStatement, prepareLotTransferStatements } from "@/lib/custody-ledger";
import { requireAudienceAccount } from "@/lib/commerce-audience";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireOperationsMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export async function POST(request: Request, context: { params: Promise<{ buybackId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const operator = await requireOperationsMember();
    const { buybackId } = await context.params;
    if (!isUuid(buybackId)) throw new ReviewHttpError(400, "INVALID_BUYBACK", "Select a valid buyback request.");

    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "reason"]);
    await requireAudienceAccount(operator, payload.accountId, "CONSUMER");
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    const reason = normalizeReason(payload.reason);
    const fingerprint = JSON.stringify({ action: "REJECT", buybackId, reason });
    const expected = { buybackId, actionType: "REJECT" as const, payloadFingerprint: fingerprint };
    const db = getD1();

    const byRequest = await findActionByClientRequest(db, operator.id, payload.clientRequestId);
    if (byRequest) {
      assertCompatibleAction(byRequest, expected);
      return replay(db, buybackId, requestId);
    }
    const previousReject = await findActionForBuyback(db, buybackId, "REJECT");
    if (previousReject) {
      assertCompatibleAction(previousReject, expected);
      return replay(db, buybackId, requestId);
    }

    const buyback = await getBuybackForOperations(db, buybackId);
    if (!buyback) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");
    if (buyback.status !== "REVIEW_PENDING") {
      throw new ReviewHttpError(409, "BUYBACK_NOT_REJECTABLE", "Only a buyback awaiting internal review can be rejected.");
    }

    const actionId = crypto.randomUUID();
    const memberAccount = {
      id: custodyAccountId.memberAvailable(buyback.memberId),
      accountType: "MEMBER_AVAILABLE" as const,
      warehouseCode: WAREHOUSE_CODE,
      memberId: buyback.memberId,
    };
    const rejectionGuard = { table: "buyback_action_requests" as const, id: actionId };
    const lotTransfer = await prepareLotTransferStatements({
      db,
      fromAccountId: custodyAccountId.buybackReserved(buybackId),
      toAccountId: memberAccount.id,
      productId: buyback.productId,
      quantity: Number(buyback.quantity),
      receivedCost: "PRESERVE",
      correlationType: "BUYBACK_RELEASE",
      correlationId: buybackId,
      dedupePrefix: `buyback:${buybackId}:reject-release`,
      requestId,
      actorMemberId: operator.id,
      guard: rejectionGuard,
    });
    try {
      await db.batch([
        db.prepare(`
          INSERT INTO buyback_action_requests (
            id, buyback_id, actor_member_id, client_request_id, action_type, payload_fingerprint
          )
          SELECT ?, id, ?, ?, 'REJECT', ?
          FROM buyback_requests
          WHERE id = ? AND status = 'REVIEW_PENDING'
        `).bind(actionId, operator.id, payload.clientRequestId, fingerprint, buybackId),
        db.prepare(`
          UPDATE buyback_requests
          SET review_note = ?, reviewed_by_member_id = ?, reviewed_at = CURRENT_TIMESTAMP,
            status = 'DECLINED', updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'REVIEW_PENDING'
            AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(reason, operator.id, buybackId, actionId),
        custodyAccountStatement(db, memberAccount, rejectionGuard),
        ...lotTransfer.statements,
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, member_id, ?, 'BUYBACK', ?, 'Review declined · quantity released', 'buyback', id
          FROM buyback_requests
          WHERE id = ? AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(
          crypto.randomUUID(),
          `buyback-reject:${buybackId}`,
          `${buyback.quantity} sealed boxes · ${buyback.manufacturer} ${buyback.mpn}`,
          buybackId,
          actionId,
        ),
      ]);
    } catch (error) {
      const raced = await findActionByClientRequest(db, operator.id, payload.clientRequestId)
        ?? await findActionForBuyback(db, buybackId, "REJECT");
      if (raced) {
        assertCompatibleAction(raced, expected);
        return replay(db, buybackId, requestId);
      }
      throw error;
    }

    const recordedAction = await findActionByClientRequest(db, operator.id, payload.clientRequestId);
    if (!recordedAction) {
      const winner = await findActionForBuyback(db, buybackId, "REJECT");
      if (winner) {
        assertCompatibleAction(winner, expected);
        return replay(db, buybackId, requestId);
      }
      throw new ReviewHttpError(409, "BUYBACK_REVIEW_CHANGED", "Another action changed this buyback before the rejection could be recorded.");
    }
    assertCompatibleAction(recordedAction, expected);

    const rejected = await getBuybackForOperations(db, buybackId);
    if (!rejected || rejected.status !== "DECLINED") {
      throw new ReviewHttpError(409, "BUYBACK_REVIEW_CHANGED", "The review state changed before the rejection was saved.");
    }
    return jsonResponse({
      buyback: rejected,
      simulation: true,
      reservation: { quantity: rejected.quantity, active: false, custodyMoved: true },
      operator: { displayName: operator.displayName, role: operator.role },
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

function normalizeReason(value: unknown): string {
  if (typeof value !== "string") throw new ReviewHttpError(400, "INVALID_REASON", "A rejection reason is required.");
  const reason = value.trim();
  if (reason.length < 3 || reason.length > 500) {
    throw new ReviewHttpError(400, "INVALID_REASON", "The rejection reason must be 3–500 characters.");
  }
  return reason;
}

async function replay(db: D1Database, buybackId: string, requestId: string): Promise<Response> {
  const buyback = await getBuybackForOperations(db, buybackId);
  return jsonResponse({
    buyback,
    simulation: true,
    reservation: { quantity: buyback?.quantity ?? 0, active: false, custodyMoved: true },
  }, { headers: { "idempotent-replayed": "true", "x-request-id": requestId } });
}
