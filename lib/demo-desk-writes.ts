import { getD1 } from "@/db";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";
import { ReviewHttpError } from "@/lib/review";

async function ensureDeskWriteSchema() {
  const db = getD1();
  for (const sql of [
    "ALTER TABLE buyback_requests ADD COLUMN settlement_method TEXT",
    "ALTER TABLE buyback_requests ADD COLUMN accepted_at TEXT",
  ]) {
    try {
      await db.prepare(sql).run();
    } catch {
      // Column already exists on this locker.
    }
  }
}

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

async function getDeskBuyback(db: D1Database, buybackId: string, memberId: string) {
  return await db.prepare(`
    SELECT id, member_id AS memberId, product_id AS productId, quantity, status,
      indicative_unit_price_cents AS indicativeUnitPriceCents,
      indicative_total_cents AS indicativeTotalCents,
      offer_expires_at AS offerExpiresAt,
      client_request_id AS clientRequestId,
      created_at AS createdAt
    FROM buyback_requests
    WHERE id = ? AND member_id = ?
    LIMIT 1
  `).bind(buybackId, memberId).first<{
    id: string;
    memberId: string;
    productId: string;
    quantity: number;
    status: string;
    indicativeUnitPriceCents: number;
    indicativeTotalCents: number;
    offerExpiresAt: number | null;
    clientRequestId: string;
    createdAt: string;
  }>();
}

export async function insertDeskBuyback(input: {
  memberId: string;
  productId: string;
  quantity: number;
  clientRequestId: string;
}) {
  await ensurePlaceOrderLocker();
  await ensureDeskWriteSchema();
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
  settlementMethod?: string;
}) {
  await ensurePlaceOrderLocker();
  await ensureDeskWriteSchema();
  const db = getD1();
  const existing = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!existing) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");
  if (existing.status === "INSPECTION_PENDING") return existing;
  if (existing.status !== "OFFERED") {
    throw new ReviewHttpError(409, "BUYBACK_NOT_ACCEPTABLE", "This buyback does not have an active firm offer.");
  }
  const now = Math.floor(Date.now() / 1000);
  if (existing.offerExpiresAt != null && Number(existing.offerExpiresAt) <= now) {
    throw new ReviewHttpError(410, "BUYBACK_OFFER_EXPIRED", "This firm test offer has expired. Create a new buyback request for a fresh review.");
  }
  try {
    await db.prepare(`
      UPDATE buyback_requests
      SET status = 'INSPECTION_PENDING',
        settlement_method = COALESCE(?, settlement_method),
        accepted_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND member_id = ? AND status = 'OFFERED'
    `).bind(input.settlementMethod ?? null, input.buybackId, input.memberId).run();
  } catch {
    await db.prepare(`
      UPDATE buyback_requests
      SET status = 'INSPECTION_PENDING', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND member_id = ? AND status = 'OFFERED'
    `).bind(input.buybackId, input.memberId).run();
  }
  const accepted = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!accepted || accepted.status !== "INSPECTION_PENDING") {
    throw new ReviewHttpError(409, "BUYBACK_OFFER_CHANGED", "The firm offer changed before it could be accepted.");
  }
  return accepted;
}

export async function cancelDeskBuyback(input: {
  memberId: string;
  buybackId: string;
}) {
  await ensurePlaceOrderLocker();
  await ensureDeskWriteSchema();
  const db = getD1();
  const existing = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!existing) throw new ReviewHttpError(404, "BUYBACK_NOT_FOUND", "The buyback request was not found.");
  if (existing.status === "CANCELLED") return existing;
  if (!["REVIEW_PENDING", "OFFERED"].includes(existing.status)) {
    throw new ReviewHttpError(409, "BUYBACK_NOT_CANCELLABLE", "Only a pending review or unaccepted firm offer can be cancelled.");
  }
  await db.prepare(`
    UPDATE buyback_requests
    SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP
    WHERE id = ? AND member_id = ? AND status IN ('REVIEW_PENDING', 'OFFERED')
  `).bind(input.buybackId, input.memberId).run();
  const cancelled = await getDeskBuyback(db, input.buybackId, input.memberId);
  if (!cancelled || cancelled.status !== "CANCELLED") {
    throw new ReviewHttpError(409, "BUYBACK_CANCEL_CHANGED", "The buyback state changed before cancellation was saved.");
  }
  return cancelled;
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
