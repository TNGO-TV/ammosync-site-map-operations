import { getD1 } from "@/db";
import { calculateBuybackUnitCents, isProductId, isUuid, MERCHANT_ID, WAREHOUSE_CODE } from "@/lib/commerce";
import { requireAudienceAccount } from "@/lib/commerce-audience";
import { custodyAccountId, custodyAccountStatement, prepareLotTransferStatements } from "@/lib/custody-ledger";
import { expireDueBuybackOffers } from "@/lib/buyback-expiry";
import { insertDeskBuyback } from "@/lib/demo-desk-writes";
import { eligibilityAuthorizationStatements, requireCommerceAuthorization } from "@/lib/eligibility";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { assertOnlyKeys, errorResponse, jsonResponse, readJsonObject, requireActiveMember, requireSameOriginJson, ReviewHttpError } from "@/lib/review";

type StoredBuyback = {
  id: string;
  clientRequestId: string;
  productId: string;
  quantity: number;
  indicativeUnitPriceCents: number;
  indicativeTotalCents: number;
  status: string;
  createdAt: string;
};

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "productId", "quantity"]);
    await requireAudienceAccount(member, payload.accountId, "CONSUMER");
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    if (!isProductId(payload.productId)) throw new ReviewHttpError(400, "INVALID_PRODUCT", "Select a valid stored exact SKU.");
    if (!Number.isInteger(payload.quantity) || Number(payload.quantity) < 1 || Number(payload.quantity) > 10_000) {
      throw new ReviewHttpError(400, "INVALID_QUANTITY", "Select a valid number of sealed boxes.");
    }

    const db = getD1();
    const existing = await findBuyback(db, member.id, payload.clientRequestId);
    if (existing) return replayOrConflict(existing, { productId: payload.productId, quantity: Number(payload.quantity) }, requestId);

    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      const created = await insertDeskBuyback({
        memberId: member.id,
        productId: String(payload.productId),
        quantity: Number(payload.quantity),
        clientRequestId: String(payload.clientRequestId),
      });
      return jsonResponse({
        buyback: created,
        merchantId: MERCHANT_ID,
        indicativeOnly: true,
        simulation: true,
        reservation: { quantity: Number(payload.quantity), active: true, custodyMoved: false },
        conditions: "DEMO firm test offer. No cash payout created.",
      }, { status: 201, headers: { "x-request-id": requestId } });
    }

    const now = Math.floor(Date.now() / 1000);
    await expireDueBuybackOffers(db, { memberId: member.id, now });
    const position = await db.prepare(`
      SELECT cp.sealed_boxes AS sealedBoxes, p.manufacturer, p.mpn,
        ms.index_price_cents AS indexPriceCents,
        COALESCE((
          SELECT SUM(active.quantity) FROM buyback_requests active
          WHERE active.member_id = cp.member_id AND active.product_id = cp.product_id
            AND (
              active.status IN ('REVIEW_PENDING', 'INSPECTION_PENDING')
              OR (active.status = 'OFFERED' AND active.offer_expires_at > ?)
            )
        ), 0) AS buybackReservedBoxes,
        COALESCE((
          SELECT SUM(listing.quantity_available) FROM exchange_listings listing
          WHERE listing.seller_member_id = cp.member_id AND listing.product_id = cp.product_id
            AND listing.status = 'ACTIVE'
        ), 0) AS exchangeReservedBoxes
      FROM custody_positions cp
      JOIN products p ON p.id = cp.product_id
      JOIN market_snapshots ms ON ms.id = (
        SELECT latest.id FROM market_snapshots latest
        WHERE latest.product_id = cp.product_id AND latest.data_mode = 'SEEDED_DEMO'
        ORDER BY latest.observed_at DESC LIMIT 1
      )
      WHERE cp.member_id = ? AND cp.product_id = ? AND cp.status = 'AVAILABLE'
      LIMIT 1
    `).bind(now, member.id, payload.productId).first<{
      sealedBoxes: number;
      buybackReservedBoxes: number;
      exchangeReservedBoxes: number;
      manufacturer: string;
      mpn: string;
      indexPriceCents: number;
    }>();
    if (!position) throw new ReviewHttpError(404, "POSITION_NOT_FOUND", "The stored position was not found.");
    if (Number(position.sealedBoxes) - Number(position.buybackReservedBoxes) - Number(position.exchangeReservedBoxes) < Number(payload.quantity)) {
      throw new ReviewHttpError(409, "INSUFFICIENT_UNRESERVED_POSITION", "The request exceeds the sealed quantity that is not already reserved by an active buyback or Exchange listing.");
    }

    const id = crypto.randomUUID();
    const authorization = await requireCommerceAuthorization({
      member,
      capabilities: ["BUYBACK_SELL"],
      productId: String(payload.productId),
      entityType: "buyback",
      entityId: id,
      requestId,
      actionKeyPrefix: `buyback:${id}:request`,
    });
    const unitPriceCents = calculateBuybackUnitCents(Number(position.indexPriceCents));
    const totalCents = unitPriceCents * Number(payload.quantity);
    const reservedAccount = {
      id: custodyAccountId.buybackReserved(id),
      accountType: "BUYBACK_RESERVED" as const,
      warehouseCode: WAREHOUSE_CODE,
      memberId: member.id,
      entityType: "buyback",
      entityId: id,
    };
    const buybackGuard = { table: "buyback_requests" as const, id, status: "REVIEW_PENDING" };
    const lotTransfer = await prepareLotTransferStatements({
      db,
      fromAccountId: custodyAccountId.memberAvailable(member.id),
      toAccountId: reservedAccount.id,
      productId: String(payload.productId),
      quantity: Number(payload.quantity),
      receivedCost: "PRESERVE",
      correlationType: "BUYBACK_RESERVE",
      correlationId: id,
      dedupePrefix: `buyback:${id}:reserve`,
      requestId,
      actorMemberId: member.id,
      guard: buybackGuard,
    });
    try {
      await db.batch([
        ...eligibilityAuthorizationStatements(db, authorization),
        db.prepare(`
          INSERT INTO buyback_requests (
            id, member_id, product_id, client_request_id, quantity,
            indicative_unit_price_cents, indicative_total_cents, status
          )
          SELECT ?, ?, ?, ?, ?, ?, ?, 'REVIEW_PENDING'
          FROM custody_positions cp
          WHERE cp.member_id = ? AND cp.product_id = ? AND cp.status = 'AVAILABLE'
            AND ? <= cp.sealed_boxes - COALESCE((
              SELECT SUM(active.quantity) FROM buyback_requests active
              WHERE active.member_id = cp.member_id AND active.product_id = cp.product_id
                AND (
                  active.status IN ('REVIEW_PENDING', 'INSPECTION_PENDING')
                  OR (active.status = 'OFFERED' AND active.offer_expires_at > ?)
                )
            ), 0) - COALESCE((
              SELECT SUM(listing.quantity_available) FROM exchange_listings listing
              WHERE listing.seller_member_id = cp.member_id AND listing.product_id = cp.product_id
                AND listing.status = 'ACTIVE'
            ), 0)
        `).bind(
          id,
          member.id,
          payload.productId,
          payload.clientRequestId,
          Number(payload.quantity),
          unitPriceCents,
          totalCents,
          member.id,
          payload.productId,
          Number(payload.quantity),
          now,
        ),
        custodyAccountStatement(db, reservedAccount, buybackGuard),
        ...lotTransfer.statements,
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, member_id, ?, 'BUYBACK', ?, 'Review pending · quantity reserved', 'buyback', id
          FROM buyback_requests WHERE id = ?
        `).bind(crypto.randomUUID(), `buyback:${id}`, `${Number(payload.quantity)} sealed boxes · ${position.manufacturer} ${position.mpn}`, id),
      ]);
    } catch (error) {
      const raced = await findBuyback(db, member.id, payload.clientRequestId);
      if (raced) return replayOrConflict(raced, { productId: payload.productId, quantity: Number(payload.quantity) }, requestId);
      throw error;
    }

    const created = await db.prepare(`
      SELECT id, client_request_id AS clientRequestId, product_id AS productId, quantity,
        indicative_unit_price_cents AS indicativeUnitPriceCents,
        indicative_total_cents AS indicativeTotalCents, status, created_at AS createdAt
      FROM buyback_requests WHERE id = ?
    `).bind(id).first<StoredBuyback>();
    if (!created) {
      throw new ReviewHttpError(409, "POSITION_ALREADY_RESERVED", "The sealed quantity was reserved by another active buyback or Exchange listing before this request completed.");
    }
    return jsonResponse({
      buyback: created,
      merchantId: MERCHANT_ID,
      indicativeOnly: true,
      reservation: { quantity: Number(payload.quantity), active: true, custodyMoved: true },
      conditions: "Subject to sealed-unit verification, inspection and Four Peaks policy approval. No cash balance or payout has been created.",
    }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function findBuyback(db: D1Database, memberId: string, clientRequestId: string): Promise<StoredBuyback | null> {
  return await db.prepare(`
    SELECT id, client_request_id AS clientRequestId, product_id AS productId, quantity,
      indicative_unit_price_cents AS indicativeUnitPriceCents,
      indicative_total_cents AS indicativeTotalCents, status, created_at AS createdAt
    FROM buyback_requests WHERE member_id = ? AND client_request_id = ? LIMIT 1
  `).bind(memberId, clientRequestId).first<StoredBuyback>();
}

function replayOrConflict(existing: StoredBuyback, input: { productId: string; quantity: number }, requestId: string): Response {
  if (existing.productId !== input.productId || Number(existing.quantity) !== input.quantity) {
    throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different buyback request.");
  }
  const reservationActive = ["REVIEW_PENDING", "OFFERED", "INSPECTION_PENDING"].includes(existing.status);
  return jsonResponse({
    buyback: existing,
    merchantId: MERCHANT_ID,
    indicativeOnly: true,
    reservation: { quantity: Number(existing.quantity), active: reservationActive, custodyMoved: reservationActive },
    conditions: "Subject to sealed-unit verification, inspection and Four Peaks policy approval. No cash balance or payout has been created.",
  }, { headers: { "idempotent-replayed": "true", "x-request-id": requestId } });
}
