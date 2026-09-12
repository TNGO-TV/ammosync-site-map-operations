import { getD1 } from "@/db";
import {
  assertCompatibleAction,
  findActionByClientRequest,
  findActionForBuyback,
  getBuybackForOperations,
} from "@/lib/buyback-store";
import { BUYBACK_OFFER_TTL_SECONDS, calculateBuybackUnitCents, isUuid } from "@/lib/commerce";
import { custodyAccountId, requireLotCoverage } from "@/lib/custody-ledger";
import { requireAuthorizedEntityOperation } from "@/lib/eligibility";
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
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "note"]);
    await requireAudienceAccount(operator, payload.accountId, "CONSUMER");
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    const note = normalizeNote(payload.note, "Firm test offer generated from the latest exact-SKU market reference.");
    const fingerprint = JSON.stringify({ action: "OFFER", buybackId, note });
    const expected = { buybackId, actionType: "OFFER" as const, payloadFingerprint: fingerprint };

    const db = getD1();
    const byRequest = await findActionByClientRequest(db, operator.id, payload.clientRequestId);
    if (byRequest) {
      assertCompatibleAction(byRequest, expected);
      return replay(db, buybackId, requestId);
    }
    const previousOffer = await findActionForBuyback(db, buybackId, "OFFER");
    if (previousOffer) {
      assertCompatibleAction(previousOffer, expected);
      return replay(db, buybackId, requestId);
    }

    const buyback = await getBuybackForOperations(db, buybackId);
    if (!buyback) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");
    if (buyback.status !== "REVIEW_PENDING") {
      throw new ReviewHttpError(409, "BUYBACK_NOT_REVIEWABLE", "This buyback is not awaiting an operations offer.");
    }
    await requireLotCoverage({
      db,
      accountId: custodyAccountId.buybackReserved(buybackId),
      productId: buyback.productId,
      quantity: Number(buyback.quantity),
    });
    await requireAuthorizedEntityOperation({
      entityType: "buyback",
      entityId: buybackId,
      capability: "BUYBACK_SELL",
    });

    const market = await db.prepare(`
      SELECT index_price_cents AS indexPriceCents
      FROM market_snapshots
      WHERE product_id = ? AND data_mode = 'SEEDED_DEMO'
      ORDER BY observed_at DESC LIMIT 1
    `).bind(buyback.productId).first<{ indexPriceCents: number }>();
    if (!market) throw new ReviewHttpError(409, "MARKET_REFERENCE_UNAVAILABLE", "No current exact-SKU market reference is available.");

    const unitPriceCents = calculateBuybackUnitCents(Number(market.indexPriceCents));
    const totalCents = unitPriceCents * Number(buyback.quantity);
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = now + BUYBACK_OFFER_TTL_SECONDS;
    const actionId = crypto.randomUUID();

    try {
      await db.batch([
        db.prepare(`
          INSERT INTO buyback_action_requests (
            id, buyback_id, actor_member_id, client_request_id, action_type, payload_fingerprint
          )
          SELECT ?, b.id, ?, ?, 'OFFER', ?
          FROM buyback_requests b
          JOIN custody_positions cp ON cp.member_id = b.member_id AND cp.product_id = b.product_id
          WHERE b.id = ? AND b.status = 'REVIEW_PENDING' AND cp.status = 'AVAILABLE'
            AND b.quantity <= cp.sealed_boxes - COALESCE((
              SELECT SUM(active.quantity)
              FROM buyback_requests active
              WHERE active.member_id = b.member_id AND active.product_id = b.product_id
                AND active.id <> b.id
                AND (
                  active.status IN ('REVIEW_PENDING', 'INSPECTION_PENDING')
                  OR (active.status = 'OFFERED' AND active.offer_expires_at > ?)
                )
            ), 0) - COALESCE((
              SELECT SUM(listing.quantity_available)
              FROM exchange_listings listing
              WHERE listing.seller_member_id = b.member_id AND listing.product_id = b.product_id
                AND listing.status = 'ACTIVE'
            ), 0)
        `).bind(actionId, operator.id, payload.clientRequestId, fingerprint, buybackId, now),
        db.prepare(`
          UPDATE buyback_requests
          SET offer_unit_price_cents = ?, offer_total_cents = ?, offer_expires_at = ?,
            review_note = ?, reviewed_by_member_id = ?, reviewed_at = CURRENT_TIMESTAMP,
            status = 'OFFERED', updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND status = 'REVIEW_PENDING'
            AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(unitPriceCents, totalCents, expiresAt, note, operator.id, buybackId, actionId),
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, b.member_id, ?, 'BUYBACK', ?, 'Firm test offer · 24 hours', 'buyback', b.id
          FROM buyback_requests b
          WHERE b.id = ? AND EXISTS (SELECT 1 FROM buyback_action_requests WHERE id = ?)
        `).bind(
          crypto.randomUUID(),
          `buyback-offer:${buybackId}`,
          `${buyback.quantity} sealed boxes · ${buyback.manufacturer} ${buyback.mpn}`,
          buybackId,
          actionId,
        ),
      ]);
    } catch (error) {
      const raced = await findActionByClientRequest(db, operator.id, payload.clientRequestId) ?? await findActionForBuyback(db, buybackId, "OFFER");
      if (raced) {
        assertCompatibleAction(raced, expected);
        return replay(db, buybackId, requestId);
      }
      throw error;
    }

    const recordedAction = await findActionByClientRequest(db, operator.id, payload.clientRequestId);
    if (!recordedAction) {
      const winner = await findActionForBuyback(db, buybackId, "OFFER");
      if (winner) {
        assertCompatibleAction(winner, expected);
        return replay(db, buybackId, requestId);
      }
      throw new ReviewHttpError(409, "BUYBACK_OFFER_CHANGED", "Another operation changed this buyback before the offer could be recorded.");
    }
    assertCompatibleAction(recordedAction, expected);

    const offered = await getBuybackForOperations(db, buybackId);
    if (!offered || offered.status !== "OFFERED") {
      throw new ReviewHttpError(409, "POSITION_ALREADY_RESERVED", "The unreserved sealed quantity is no longer sufficient for this offer.");
    }
    return jsonResponse({
      buyback: offered,
      simulation: true,
      reservation: { quantity: offered.quantity, beginsAt: "REQUEST", custodyMoved: true },
      operator: { displayName: operator.displayName, role: operator.role },
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

function normalizeNote(value: unknown, fallback: string): string {
  if (value === undefined) return fallback;
  if (typeof value !== "string") throw new ReviewHttpError(400, "INVALID_NOTE", "The review note must be text.");
  const note = value.trim();
  if (note.length < 3 || note.length > 500) throw new ReviewHttpError(400, "INVALID_NOTE", "The review note must be 3–500 characters.");
  return note;
}

async function replay(db: D1Database, buybackId: string, requestId: string): Promise<Response> {
  const buyback = await getBuybackForOperations(db, buybackId);
  return jsonResponse({ buyback, simulation: true, reservation: { quantity: buyback?.quantity ?? 0, beginsAt: "REQUEST", custodyMoved: true } }, {
    headers: { "idempotent-replayed": "true", "x-request-id": requestId },
  });
}
