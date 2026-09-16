import { getD1 } from "@/db";
import { WAREHOUSE_CODE } from "@/lib/commerce";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";
import { ReviewHttpError } from "@/lib/review";

export async function insertDeskConsignment(input: {
  memberId: string;
  dealerDisplayName: string;
  productId: string;
  quantity: number;
  askUnitPriceCents: number;
  clientRequestId: string;
}) {
  await ensurePlaceOrderLocker();
  const db = getD1();
  const existing = await db.prepare(`
    SELECT id, client_request_id AS clientRequestId, dealer_display_name AS dealerDisplayName,
      product_id AS productId, quantity, ask_unit_price_cents AS askUnitPriceCents,
      status, created_at AS createdAt
    FROM dealer_consignments
    WHERE submitted_by_member_id = ? AND client_request_id = ?
    LIMIT 1
  `).bind(input.memberId, input.clientRequestId).first<{
    id: string;
    clientRequestId: string;
    dealerDisplayName: string;
    productId: string;
    quantity: number;
    askUnitPriceCents: number;
    status: string;
    createdAt: string;
  }>();
  if (existing) {
    if (
      existing.productId !== input.productId
      || Number(existing.quantity) !== input.quantity
      || Number(existing.askUnitPriceCents) !== input.askUnitPriceCents
    ) {
      throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different consignment.");
    }
    return existing;
  }

  const id = crypto.randomUUID();
  await db.batch([
    db.prepare(`
      INSERT INTO dealer_consignments (
        id, submitted_by_member_id, client_request_id, dealer_display_name,
        product_id, warehouse_code, state_code, quantity, ask_unit_price_cents, status
      ) VALUES (?, ?, ?, ?, ?, ?, 'AZ', ?, ?, 'SUBMITTED')
    `).bind(
      id,
      input.memberId,
      input.clientRequestId,
      input.dealerDisplayName,
      input.productId,
      WAREHOUSE_CODE,
      input.quantity,
      input.askUnitPriceCents,
    ),
    db.prepare(`
      INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
      VALUES (?, ?, ?, 'CUSTODY', ?, 'SUBMITTED', 'dealer_consignment', ?)
    `).bind(
      crypto.randomUUID(),
      input.memberId,
      `dealer-consignment:${id}`,
      `${input.quantity} sealed boxes submitted for vault intake`,
      id,
    ),
  ]);

  return {
    id,
    clientRequestId: input.clientRequestId,
    dealerDisplayName: input.dealerDisplayName,
    productId: input.productId,
    quantity: input.quantity,
    askUnitPriceCents: input.askUnitPriceCents,
    status: "SUBMITTED",
    createdAt: new Date().toISOString(),
  };
}
