import { getD1 } from "@/db";
import {
  assertCompatibleAction,
  findActionByClientRequest,
  findActionForBuyback,
  getBuybackForOperations,
  getMemberBalances,
} from "@/lib/buyback-store";
import { isUuid } from "@/lib/commerce";
import { requireAuthorizedEntityOperation } from "@/lib/eligibility";
import { assertSimulatedMoneyMovementAllowed, resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { requireAudienceAccount } from "@/lib/commerce-audience";
import { releaseDeskBuybackHold } from "@/lib/demo-desk-writes";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireOperationsMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export async function POST(request: Request, context: { params: Promise<{ buybackId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const { buybackId } = await context.params;
    if (!isUuid(buybackId)) throw new ReviewHttpError(400, "INVALID_BUYBACK", "Select a valid buyback request.");

    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId"]);
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");

    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      const member = await requireActiveMember();
      await requireAudienceAccount(member, payload.accountId, "CONSUMER");
      const released = await releaseDeskBuybackHold({
        memberId: member.id,
        buybackId,
      });
      return jsonResponse({
        buyback: released,
        simulation: true,
        nextAction: "Cash is available to withdraw on Account.",
      }, { headers: { "x-request-id": requestId } });
    }

    const operator = await requireOperationsMember();
    assertSimulatedMoneyMovementAllowed(getServerEnvironment());
    await requireAudienceAccount(operator, payload.accountId, "CONSUMER");
    const fingerprint = JSON.stringify({ action: "CASH_RELEASE", buybackId, simulation: true });
    const expected = { buybackId, actionType: "CASH_RELEASE" as const, payloadFingerprint: fingerprint };

    const db = getD1();
    const byRequest = await findActionByClientRequest(db, operator.id, payload.clientRequestId);
    if (byRequest) {
      assertCompatibleAction(byRequest, expected);
      return replay(db, buybackId, requestId);
    }
    const previousRelease = await findActionForBuyback(db, buybackId, "CASH_RELEASE");
    if (previousRelease) {
      assertCompatibleAction(previousRelease, expected);
      return replay(db, buybackId, requestId);
    }

    const buyback = await getBuybackForOperations(db, buybackId);
    if (!buyback) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");
    if (buyback.status !== "PAYOUT_SCHEDULED" || buyback.settlementMethod !== "CASH_PAYOUT" || buyback.settlementStatus !== "CASH_PENDING") {
      throw new ReviewHttpError(409, "PAYOUT_NOT_RELEASABLE", "This buyback does not have a pending simulated cash payout.");
    }
    if (!buyback.settlementId || !buyback.settlementAmountCents) {
      throw new ReviewHttpError(409, "SETTLEMENT_NOT_FOUND", "The pending settlement record is unavailable.");
    }
    await requireAuthorizedEntityOperation({
      entityType: "buyback",
      entityId: buybackId,
      capability: "BUYBACK_SELL",
    });

    const actionId = crypto.randomUUID();
    const pendingLedgerId = crypto.randomUUID();
    const availableLedgerId = crypto.randomUUID();
    const amountCents = Number(buyback.settlementAmountCents);
    try {
      await db.batch([
        db.prepare(`
          INSERT INTO buyback_action_requests (
            id, buyback_id, actor_member_id, client_request_id, action_type, payload_fingerprint
          )
          SELECT ?, b.id, ?, ?, 'CASH_RELEASE', ?
          FROM buyback_requests b
          JOIN buyback_settlements bs ON bs.buyback_id = b.id
          JOIN member_balances mb ON mb.member_id = b.member_id
          WHERE b.id = ? AND b.status = 'PAYOUT_SCHEDULED'
            AND b.settlement_method = 'CASH_PAYOUT' AND bs.status = 'CASH_PENDING'
            AND mb.cash_pending_cents >= bs.amount_cents
        `).bind(actionId, operator.id, payload.clientRequestId, fingerprint, buybackId),
        db.prepare(`
          INSERT INTO value_ledger_entries (
            id, member_id, buyback_id, settlement_id, dedupe_key,
            entry_type, bucket, amount_delta_cents
          )
          SELECT ?, member_id, buyback_id, id, ?, 'CASH_PENDING_RELEASED', 'CASH_PENDING', -amount_cents
          FROM buyback_settlements
          WHERE buyback_id = ? AND status = 'CASH_PENDING'
            AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(pendingLedgerId, `buyback-cash-pending-release:${buybackId}`, buybackId, actionId),
        db.prepare(`
          INSERT INTO value_ledger_entries (
            id, member_id, buyback_id, settlement_id, dedupe_key,
            entry_type, bucket, amount_delta_cents
          )
          SELECT ?, member_id, buyback_id, id, ?, 'CASH_AVAILABLE', 'CASH_AVAILABLE', amount_cents
          FROM buyback_settlements
          WHERE buyback_id = ? AND status = 'CASH_PENDING'
            AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(availableLedgerId, `buyback-cash-available:${buybackId}`, buybackId, actionId),
        db.prepare(`
          UPDATE member_balances
          SET cash_pending_cents = cash_pending_cents - ?,
            cash_available_cents = cash_available_cents + ?, updated_at = CURRENT_TIMESTAMP
          WHERE member_id = ? AND cash_pending_cents >= ?
            AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(amountCents, amountCents, buyback.memberId, amountCents, actionId),
        db.prepare(`
          UPDATE buyback_settlements
          SET status = 'CASH_AVAILABLE', released_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'CASH_PENDING'
            AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(buyback.settlementId, actionId),
        db.prepare(`
          UPDATE buyback_requests SET status = 'SETTLED', updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'PAYOUT_SCHEDULED'
            AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(buybackId, actionId),
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, member_id, ?, 'BUYBACK', ?, 'Cash available · simulated release', 'buyback', id
          FROM buyback_requests
          WHERE id = ? AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(
          crypto.randomUUID(),
          `buyback-cash-release:${buybackId}`,
          `${buyback.quantity} sealed boxes · ${buyback.manufacturer} ${buyback.mpn}`,
          buybackId,
          actionId,
        ),
        db.prepare(`
          INSERT INTO integration_outbox (
            id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
          )
          SELECT ?, ?, 'buyback', id, 'BUYBACK_CASH_RELEASED', ?
          FROM buyback_requests
          WHERE id = ? AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(
          crypto.randomUUID(),
          `buyback:${buybackId}:cash-released`,
          JSON.stringify({ buybackId, amountCents, settlementId: buyback.settlementId }),
          buybackId,
          actionId,
        ),
        db.prepare(`
          INSERT INTO audit_events (
            id, request_id, actor_member_id, actor_type, action,
            entity_type, entity_id, outcome, detail_json
          )
          SELECT ?, ?, ?, 'MEMBER', 'BUYBACK_CASH_RELEASED',
            'buyback', id, 'SUCCEEDED', ?
          FROM buyback_requests
          WHERE id = ? AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(
          crypto.randomUUID(),
          requestId,
          operator.id,
          JSON.stringify({ amountCents, simulation: true }),
          buybackId,
          actionId,
        ),
      ]);
    } catch (error) {
      const raced = await findActionByClientRequest(db, operator.id, payload.clientRequestId) ?? await findActionForBuyback(db, buybackId, "CASH_RELEASE");
      if (raced) {
        assertCompatibleAction(raced, expected);
        return replay(db, buybackId, requestId);
      }
      throw error;
    }

    const recordedAction = await findActionByClientRequest(db, operator.id, payload.clientRequestId);
    if (!recordedAction) {
      const winner = await findActionForBuyback(db, buybackId, "CASH_RELEASE");
      if (winner) {
        assertCompatibleAction(winner, expected);
        return replay(db, buybackId, requestId);
      }
      throw new ReviewHttpError(409, "PAYOUT_BALANCE_CHANGED", "Another operation changed this payout before release could be recorded.");
    }
    assertCompatibleAction(recordedAction, expected);

    const released = await getBuybackForOperations(db, buybackId);
    if (!released || released.status !== "SETTLED" || released.settlementStatus !== "CASH_AVAILABLE") {
      throw new ReviewHttpError(409, "PAYOUT_BALANCE_CHANGED", "The simulated pending balance changed before release.");
    }
    return jsonResponse({
      buyback: released,
      balances: await getMemberBalances(db, released.memberId),
      simulation: true,
      realFundsMoved: false,
      scheduledReleaseAt: released.scheduledReleaseAt,
      releasedEarlyForTest: released.scheduledReleaseAt !== null && released.scheduledReleaseAt > Math.floor(Date.now() / 1000),
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function replay(db: D1Database, buybackId: string, requestId: string): Promise<Response> {
  const buyback = await getBuybackForOperations(db, buybackId);
  const balances = buyback ? await getMemberBalances(db, buyback.memberId) : null;
  return jsonResponse({ buyback, balances, simulation: true, realFundsMoved: false }, {
    headers: { "idempotent-replayed": "true", "x-request-id": requestId },
  });
}
