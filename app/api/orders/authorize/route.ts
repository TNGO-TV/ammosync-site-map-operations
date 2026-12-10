import { getD1 } from "@/db";
import { isUuid, normalizePaymentMethod } from "@/lib/commerce";
import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";
import { completeDemoVaultOrder } from "@/lib/demo-vault-order";
import { requireDeskCredit, spendDeskCredit } from "@/lib/demo-desk-writes";
import { assertSimulatedMoneyMovementAllowed, resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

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
    if (!paymentMethod) throw new ReviewHttpError(400, "INVALID_PAYMENT_METHOD", "Choose 2A Card, ACH, Bank Transfer, PaymentCo, or AmmoSync Credit.");
    if (runtimeMode === "DEMO" && paymentMethod === "PAYMENTCO") {
      assertSimulatedMoneyMovementAllowed(environment);
    }
    if (runtimeMode !== "DEMO") {
      throw new ReviewHttpError(
        503,
        "AUTHORIZE_PLANE_NOT_IN_THIS_PACK",
        "Pilot/production authorize stays on the previous build. DEMO vault orders use the simulated allocation path.",
      );
    }

    if (paymentMethod === "AMMOSYNC_CREDIT") {
      const quote = await getD1().prepare(`
        SELECT subtotal_cents AS amountCents FROM commerce_quotes
        WHERE id = ? AND member_id = ? AND status = 'ACTIVE' LIMIT 1
      `).bind(String(payload.quoteId), member.id).first<{ amountCents: number }>();
      await requireDeskCredit({
        memberId: member.id,
        amountCents: Number(quote?.amountCents ?? 0),
      });
    }

    const order = await completeDemoVaultOrder({
      member,
      accountId: purchasingAccount.accountId,
      quoteId: String(payload.quoteId),
      clientRequestId: String(payload.clientRequestId),
    });
    if (paymentMethod === "AMMOSYNC_CREDIT") {
      await spendDeskCredit({
        memberId: member.id,
        amountCents: Number(order.amountCents),
        orderId: order.id,
      });
    }
    return jsonResponse({
      order,
      executable: true,
      simulation: true,
      requestId,
    }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

export async function GET() {
  const db = getD1();
  const count = await db.prepare("SELECT COUNT(*) AS n FROM commerce_orders").first<{ n: number }>().catch(() => ({ n: 0 }));
  return jsonResponse({ ok: true, orders: Number(count?.n ?? 0) });
}
