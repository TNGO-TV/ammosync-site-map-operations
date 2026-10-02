import { getD1 } from "@/db";
import { recordBuySignal } from "@/lib/dealer-signals";
import { mailContextFromRuntime } from "@/lib/outbound-mail-runtime";
import { dispatchOrderConfirmation, type MailReceipt } from "@/lib/outbound-mail";
import { ReviewHttpError, type ActiveMember } from "@/lib/review";

export type DemoVaultOrder = {
  id: string;
  quoteId: string;
  productId: string;
  quantity: number;
  fulfillment: "STORAGE" | "PICKUP";
  amountCents: number;
  status: string;
  manufacturer: string;
  mpn: string;
  confirmationEmail?: MailReceipt;
};

export async function completeDemoVaultOrder(input: {
  member: ActiveMember;
  accountId: string;
  quoteId: string;
  clientRequestId: string;
}): Promise<DemoVaultOrder> {
  const db = getD1();
  const quote = await db.prepare(`
    SELECT quote.id, quote.product_id AS productId, quote.quantity, quote.fulfillment,
      quote.subtotal_cents AS amountCents, quote.status, quote.expires_at AS expiresAt,
      quote.purchasing_account_id AS purchasingAccountId, quote.audience,
      product.manufacturer, product.mpn
    FROM commerce_quotes quote
    LEFT JOIN products product ON product.id = quote.product_id
    WHERE quote.id = ? AND quote.member_id = ?
    LIMIT 1
  `).bind(input.quoteId, input.member.id).first<{
    id: string;
    productId: string;
    quantity: number;
    fulfillment: "STORAGE" | "PICKUP";
    amountCents: number;
    status: string;
    expiresAt: number;
    purchasingAccountId: string | null;
    audience: string | null;
    manufacturer: string | null;
    mpn: string | null;
  }>();
  if (!quote) throw new ReviewHttpError(404, "QUOTE_NOT_FOUND", "The quote was not found.");
  if (quote.purchasingAccountId && quote.purchasingAccountId !== input.accountId) {
    throw new ReviewHttpError(404, "QUOTE_NOT_FOUND", "The quote was not found.");
  }
  const now = Math.floor(Date.now() / 1000);
  if (Number(quote.expiresAt) <= now) {
    await db.prepare("UPDATE commerce_quotes SET status = 'EXPIRED' WHERE id = ? AND status = 'ACTIVE'").bind(quote.id).run();
    throw new ReviewHttpError(410, "QUOTE_EXPIRED", "This quote has expired. Request a fresh executable quote.");
  }
  if (quote.status !== "ACTIVE") {
    throw new ReviewHttpError(409, "QUOTE_UNAVAILABLE", "This quote has already been used or cancelled.");
  }

  const existing = await db.prepare(`
    SELECT id, quote_id AS quoteId, product_id AS productId, quantity, fulfillment,
      amount_cents AS amountCents, status
    FROM commerce_orders
    WHERE member_id = ? AND client_request_id = ?
    LIMIT 1
  `).bind(input.member.id, input.clientRequestId).first<{
    id: string;
    quoteId: string;
    productId: string;
    quantity: number;
    fulfillment: "STORAGE" | "PICKUP";
    amountCents: number;
    status: string;
  }>();
  if (existing) {
    return deliverConfirmation(input.member.id, {
      id: existing.id,
      quoteId: existing.quoteId,
      productId: existing.productId,
      quantity: Number(existing.quantity),
      fulfillment: existing.fulfillment,
      amountCents: Number(existing.amountCents),
      status: existing.status,
      manufacturer: quote.manufacturer ?? "AmmoSync",
      mpn: quote.mpn ?? existing.productId,
    });
  }

  const orderId = crypto.randomUUID();
  const status = quote.fulfillment === "PICKUP" ? "PICKUP_RESERVED" : "ALLOCATED";
  const quantity = Number(quote.quantity);
  const amountCents = Number(quote.amountCents);
  await db.batch([
    db.prepare(`
      INSERT INTO commerce_orders (
        id, member_id, quote_id, product_id, merchant_id, client_request_id,
        quantity, fulfillment, amount_cents, payment_method, runtime_mode,
        business_date, status
      ) VALUES (?, ?, ?, ?, 'mrc_0001', ?, ?, ?, ?, 'PAYMENTCO', 'DEMO', date('now'), ?)
    `).bind(
      orderId,
      input.member.id,
      quote.id,
      quote.productId,
      input.clientRequestId,
      quantity,
      quote.fulfillment,
      amountCents,
      status,
    ),
    db.prepare("UPDATE commerce_quotes SET status = 'USED' WHERE id = ? AND status = 'ACTIVE'").bind(quote.id),
    db.prepare(`
      INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
      VALUES (?, ?, ?, 'ORDER', ?, ?, 'order', ?)
    `).bind(
      crypto.randomUUID(),
      input.member.id,
      `order:${orderId}`,
      `${quantity} boxes · ${quote.manufacturer ?? "SKU"} ${quote.mpn ?? quote.productId}`,
      status,
      orderId,
    ),
    db.prepare(`
      INSERT INTO custody_positions (member_id, product_id, sealed_boxes, total_cost_cents, status)
      VALUES (?, ?, ?, ?, 'AVAILABLE')
      ON CONFLICT(member_id, product_id) DO UPDATE SET
        sealed_boxes = sealed_boxes + excluded.sealed_boxes,
        total_cost_cents = total_cost_cents + excluded.total_cost_cents,
        updated_at = CURRENT_TIMESTAMP
    `).bind(input.member.id, quote.productId, quantity, amountCents),
    db.prepare(`
      INSERT INTO custody_movements (id, member_id, product_id, order_id, movement_type, quantity_delta, warehouse_code)
      VALUES (?, ?, ?, ?, ?, ?, 'FP-AZ-01')
    `).bind(
      crypto.randomUUID(),
      input.member.id,
      quote.productId,
      orderId,
      quote.fulfillment === "PICKUP" ? "PICKUP_RESERVE" : "VAULT_IN",
      quantity,
    ),
  ]);
  await recordBuySignal({
    source: "CONSUMER_ORDER",
    productId: quote.productId,
    mpn: quote.mpn ?? quote.productId,
    manufacturer: quote.manufacturer ?? "AmmoSync",
    boxes: quantity,
    amountCents,
    sourceOrderId: orderId,
  });

  return deliverConfirmation(input.member.id, {
    id: orderId,
    quoteId: quote.id,
    productId: quote.productId,
    quantity,
    fulfillment: quote.fulfillment,
    amountCents,
    status,
    manufacturer: quote.manufacturer ?? "AmmoSync",
    mpn: quote.mpn ?? quote.productId,
  });
}

async function deliverConfirmation(memberId: string, order: DemoVaultOrder): Promise<DemoVaultOrder> {
  try {
    const confirmationEmail = await dispatchOrderConfirmation({
      db: getD1(),
      memberId,
      order,
      context: mailContextFromRuntime(),
    });
    return { ...order, confirmationEmail };
  } catch {
    return {
      ...order,
      confirmationEmail: {
        dedupeKey: `order-confirmation:${order.id}`,
        status: "FAILED",
        provider: null,
        providerMessageId: null,
        errorCode: "MAIL_DISPATCH_FAILED",
      },
    };
  }
}
