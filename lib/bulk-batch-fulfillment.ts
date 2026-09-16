import { getD1 } from "@/db";

export type BatchFulfillment = "STORAGE" | "PICKUP" | "DELIVER";

export function dealerBatchFulfillment(value: unknown): "STORAGE" | "PICKUP" {
  return value === "STORAGE" ? "STORAGE" : "PICKUP";
}

export function consumerGroupFulfillment(value: unknown): "STORAGE" | "DELIVER" {
  return value === "DELIVER" ? "DELIVER" : "STORAGE";
}

export async function stampDealerBatchFulfillment(input: {
  campaignId: string;
  accountId: string;
  quoteId?: string | null;
  orderId?: string | null;
  fulfillment: BatchFulfillment;
}): Promise<void> {
  const db = getD1();
  await db.prepare(`
    UPDATE group_buy_participant_acceptances
    SET fulfillment = ?
    WHERE campaign_id = ? AND account_id = ?
  `).bind(input.fulfillment, input.campaignId, input.accountId).run();
  if (input.quoteId) {
    await db.prepare(`UPDATE commerce_quotes SET fulfillment = ? WHERE id = ?`).bind(input.fulfillment, input.quoteId).run();
  }
  if (input.orderId) {
    await db.prepare(`UPDATE commerce_orders SET fulfillment = ? WHERE id = ?`).bind(input.fulfillment, input.orderId).run();
  }
}
