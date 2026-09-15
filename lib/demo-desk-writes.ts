import { getD1 } from "@/db";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";
import { ReviewHttpError } from "@/lib/review";

async function purchasedBoxes(db: D1Database, memberId: string, productId: string) {
  const row = await db.prepare(`
    SELECT
      MAX(0,
        COALESCE(cp.sealed_boxes, 0) - COALESCE((
          SELECT SUM(movement.quantity_delta)
          FROM custody_movements movement
          WHERE movement.member_id = cp.member_id
            AND movement.product_id = cp.product_id
            AND movement.movement_type = 'OPENING_BALANCE'
        ), 0)
      ) AS purchasedBoxes,
      COALESCE((
        SELECT SUM(active.quantity) FROM buyback_requests active
        WHERE active.member_id = cp.member_id AND active.product_id = cp.product_id
          AND active.status IN ('REVIEW_PENDING', 'OFFERED', 'INSPECTION_PENDING')
      ), 0) AS buybackReserved,
      COALESCE((
        SELECT SUM(listing.quantity_available) FROM exchange_listings listing
        WHERE listing.seller_member_id = cp.member_id AND listing.product_id = cp.product_id
          AND listing.status = 'ACTIVE'
      ), 0) AS exchangeReserved
    FROM custody_positions cp
    WHERE cp.member_id = ? AND cp.product_id = ? AND cp.status = 'AVAILABLE'
    LIMIT 1
  `).bind(memberId, productId).first<{
    purchasedBoxes: number;
    buybackReserved: number;
    exchangeReserved: number;
  }>();
  if (!row) throw new ReviewHttpError(404, "POSITION_NOT_FOUND", "The stored position was not found.");
  return {
    purchasedBoxes: Number(row.purchasedBoxes),
    freeBoxes: Number(row.purchasedBoxes) - Number(row.buybackReserved) - Number(row.exchangeReserved),
  };
}

export async function insertDeskBuyback(input: {
  memberId: string;
  productId: string;
  quantity: number;
  clientRequestId: string;
}) {
  await ensurePlaceOrderLocker();
  const db = getD1();
  const existing = await db.prepare(`
    SELECT id, product_id AS productId, quantity, status,
      indicative_unit_price_cents AS indicativeUnitPriceCents,
      indicative_total_cents AS indicativeTotalCents,
      client_request_id AS clientRequestId, created_at AS createdAt
    FROM buyback_requests
    WHERE member_id = ? AND client_request_id = ?
    LIMIT 1
  `).bind(input.memberId, input.clientRequestId).first<{
    id: string;
    productId: string;
    quantity: number;
    status: string;
    indicativeUnitPriceCents: number;
    indicativeTotalCents: number;
    clientRequestId: string;
    createdAt: string;
  }>();
  if (existing) {
    if (existing.productId !== input.productId || Number(existing.quantity) !== input.quantity) {
      throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different buyback request.");
    }
    return existing;
  }

  const position = await purchasedBoxes(db, input.memberId, input.productId);
  if (position.freeBoxes < input.quantity) {
    throw new ReviewHttpError(
      409,
      "INSUFFICIENT_UNRESERVED_POSITION",
      "The request exceeds the sealed quantity that is not already reserved.",
    );
  }

  const id = crypto.randomUUID();
  const indicativeUnitPriceCents = 1200;
  const indicativeTotalCents = indicativeUnitPriceCents * input.quantity;
  const offerExpiresAt = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  await db.prepare(`
    INSERT INTO buyback_requests (
      id, member_id, product_id, client_request_id, quantity,
      indicative_unit_price_cents, indicative_total_cents,
      offer_unit_price_cents, offer_total_cents, offer_expires_at, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OFFERED')
  `).bind(
    id,
    input.memberId,
    input.productId,
    input.clientRequestId,
    input.quantity,
    indicativeUnitPriceCents,
    indicativeTotalCents,
    indicativeUnitPriceCents,
    indicativeTotalCents,
    offerExpiresAt,
  ).run();

  return {
    id,
    productId: input.productId,
    quantity: input.quantity,
    status: "OFFERED",
    indicativeUnitPriceCents,
    indicativeTotalCents,
    clientRequestId: input.clientRequestId,
    createdAt: new Date().toISOString(),
  };
}

export async function acceptDeskBuyback(input: {
  memberId: string;
  buybackId: string;
}) {
  const db = getD1();
  const now = Math.floor(Date.now() / 1000);
  await db.prepare(`
    UPDATE buyback_requests
    SET status = 'INSPECTION_PENDING', updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND member_id = ? AND status = 'OFFERED'
      AND (offer_expires_at IS NULL OR offer_expires_at > ?)
  `).bind(input.buybackId, input.memberId, now).run();
}

export async function cancelDeskBuyback(input: {
  memberId: string;
  buybackId: string;
}) {
  const db = getD1();
  await db.prepare(`
    UPDATE buyback_requests
    SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND member_id = ? AND status IN ('REVIEW_PENDING', 'OFFERED')
  `).bind(input.buybackId, input.memberId).run();
}

export async function insertDeskListing(input: {
  memberId: string;
  productId: string;
  quantity: number;
  askUnitPriceCents: number;
  clientRequestId: string;
}) {
  await ensurePlaceOrderLocker();
  const db = getD1();
  const existing = await db.prepare(`
    SELECT id, product_id AS productId, quantity_listed AS quantityListed,
      quantity_available AS quantityAvailable, ask_unit_price_cents AS askUnitPriceCents,
      status, client_request_id AS clientRequestId, created_at AS createdAt
    FROM exchange_listings
    WHERE seller_member_id = ? AND client_request_id = ?
    LIMIT 1
  `).bind(input.memberId, input.clientRequestId).first();
  if (existing) return existing;

  const position = await purchasedBoxes(db, input.memberId, input.productId);
  if (position.freeBoxes < input.quantity) {
    throw new ReviewHttpError(409, "INSUFFICIENT_UNRESERVED_POSITION", "Those boxes are not free to list.");
  }
  const id = crypto.randomUUID();
  await db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, seller_label, product_id,
      quantity_listed, quantity_available, ask_unit_price_cents, status
    ) VALUES (?, ?, ?, 'Member vault', ?, ?, ?, ?, 'ACTIVE')
  `).bind(
    id,
    input.memberId,
    input.clientRequestId,
    input.productId,
    input.quantity,
    input.quantity,
    input.askUnitPriceCents,
  ).run();
  return {
    id,
    sellerMemberId: input.memberId,
    sellerLabel: "Member vault",
    productId: input.productId,
    quantityListed: input.quantity,
    quantityAvailable: input.quantity,
    askUnitPriceCents: input.askUnitPriceCents,
    status: "ACTIVE",
    clientRequestId: input.clientRequestId,
  };
}
