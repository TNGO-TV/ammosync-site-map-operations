import { getD1 } from "@/db";
import { isUuid, MERCHANT_ID, normalizePaymentMethod } from "@/lib/commerce";
import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";
import { assertSimulatedMoneyMovementAllowed, resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { assertOnlyKeys, errorResponse, jsonResponse, readJsonObject, requireActiveMember, requireSameOriginJson, ReviewHttpError } from "@/lib/review";

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    await ensurePlaceOrderLocker();
    const member = await requireActiveMember();
    const environment = getServerEnvironment();
    const runtimeMode = resolveRuntimeMode(environment);
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "quoteId", "paymentMethod", "paymentInputRef"]);
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    const purchasingAccount = await requirePurchasingAccount(member, payload.accountId);
    if (!purchasingAccount.accountId) {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    if (!isUuid(payload.clientRequestId) || !isUuid(payload.quoteId)) {
      throw new ReviewHttpError(400, "INVALID_REQUEST", "A valid quote and request ID are required.");
    }
    const paymentMethod = normalizePaymentMethod(payload.paymentMethod);
    if (!paymentMethod) throw new ReviewHttpError(400, "INVALID_PAYMENT_METHOD", "Choose PaymentCo simulation or available AmmoSync Credit.");
    if (runtimeMode === "DEMO" && paymentMethod === "PAYMENTCO") {
      assertSimulatedMoneyMovementAllowed(environment);
    }

    const db = getD1();
    const existing = await db.prepare(`
      SELECT id, status FROM commerce_orders
      WHERE member_id = ? AND client_request_id = ? LIMIT 1
    `).bind(member.id, payload.clientRequestId).first<{ id: string; status: string }>();
    if (existing) {
      return jsonResponse({ order: existing, simulation: true }, {
        headers: { "idempotent-replayed": "true", "x-request-id": requestId },
      });
    }

    const quote = await db.prepare(`
      SELECT id, product_id AS productId, quantity, fulfillment,
        subtotal_cents AS subtotalCents, status, expires_at AS expiresAt
      FROM commerce_quotes
      WHERE id = ? AND member_id = ? AND purchasing_account_id = ? AND audience = ?
      LIMIT 1
    `).bind(
      payload.quoteId,
      member.id,
      purchasingAccount.accountId,
      purchasingAccount.accountType,
    ).first<{
      id: string;
      productId: string;
      quantity: number;
      fulfillment: "STORAGE" | "PICKUP";
      subtotalCents: number;
      status: string;
      expiresAt: number;
    }>();
    if (!quote) throw new ReviewHttpError(404, "QUOTE_NOT_FOUND", "The quote was not found.");
    if (quote.status !== "ACTIVE") throw new ReviewHttpError(409, "QUOTE_UNAVAILABLE", "This quote has already been used or cancelled.");
    if (Number(quote.expiresAt) <= Math.floor(Date.now() / 1000)) {
      throw new ReviewHttpError(410, "QUOTE_EXPIRED", "This quote has expired. Request a fresh quote.");
    }

    const orderId = crypto.randomUUID();
    const status = quote.fulfillment === "STORAGE" ? "ALLOCATED" : "PICKUP_RESERVED";
    await db.batch([
      db.prepare(`
        INSERT INTO commerce_orders (
          id, member_id, quote_id, product_id, merchant_id, client_request_id,
          quantity, fulfillment, amount_cents, payment_method, runtime_mode, status,
          payment_authorization_ref
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sim-vault-buy-desk')
      `).bind(
        orderId,
        member.id,
        quote.id,
        quote.productId,
        MERCHANT_ID,
        payload.clientRequestId,
        quote.quantity,
        quote.fulfillment,
        quote.subtotalCents,
        paymentMethod,
        runtimeMode,
        status,
      ),
      db.prepare(`UPDATE commerce_quotes SET status = 'USED' WHERE id = ? AND status = 'ACTIVE'`).bind(quote.id),
      db.prepare(`
        INSERT INTO custody_positions (member_id, product_id, sealed_boxes, total_cost_cents, status)
        VALUES (?, ?, ?, ?, 'AVAILABLE')
        ON CONFLICT(member_id, product_id) DO UPDATE SET
          sealed_boxes = sealed_boxes + excluded.sealed_boxes,
          total_cost_cents = total_cost_cents + excluded.total_cost_cents,
          updated_at = CURRENT_TIMESTAMP
      `).bind(member.id, quote.productId, quote.quantity, quote.subtotalCents),
      db.prepare(`
        INSERT INTO custody_movements (id, member_id, product_id, order_id, movement_type, quantity_delta, warehouse_code)
        VALUES (?, ?, ?, ?, 'PURCHASE_ALLOCATION', ?, 'FP-AZ-01')
      `).bind(crypto.randomUUID(), member.id, quote.productId, orderId, quote.quantity),
      db.prepare(`
        INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
        VALUES (?, ?, ?, 'CUSTODY', ?, ?, 'order', ?)
      `).bind(
        crypto.randomUUID(),
        member.id,
        `order:${orderId}`,
        `${quote.quantity} boxes · vault`,
        status,
        orderId,
      ),
    ]);

    return jsonResponse({
      order: {
        id: orderId,
        status,
        productId: quote.productId,
        quantity: quote.quantity,
        amountCents: quote.subtotalCents,
        fulfillment: quote.fulfillment,
      },
      simulation: runtimeMode === "DEMO",
    }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
