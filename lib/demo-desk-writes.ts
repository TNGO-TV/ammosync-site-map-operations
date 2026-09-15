import { getD1 } from "@/db";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";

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
      indicative_total_cents AS indicativeTotalCents,
      settlement_method AS settlementMethod, client_request_id AS clientRequestId
    FROM buyback_requests
    WHERE member_id = ? AND client_request_id = ?
    LIMIT 1
  `).bind(input.memberId, input.clientRequestId).first();
  if (existing) return existing;

  const id = crypto.randomUUID();
  const indicativeTotalCents = 1200 * input.quantity;
  await db.prepare(`
    INSERT INTO buyback_requests (
      id, member_id, product_id, quantity, status,
      indicative_total_cents, settlement_method, client_request_id
    ) VALUES (?, ?, ?, ?, 'REVIEW_PENDING', ?, NULL, ?)
  `).bind(
    id,
    input.memberId,
    input.productId,
    input.quantity,
    indicativeTotalCents,
    input.clientRequestId,
  ).run();

  return {
    id,
    productId: input.productId,
    quantity: input.quantity,
    status: "REVIEW_PENDING",
    indicativeTotalCents,
    settlementMethod: null,
    clientRequestId: input.clientRequestId,
  };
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
  const id = crypto.randomUUID();
  await db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, seller_label, product_id,
      quantity_listed, quantity_available, ask_unit_price_cents, status
    ) VALUES (?, ?, 'Member vault', ?, ?, ?, ?, 'ACTIVE')
  `).bind(
    id,
    input.memberId,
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
