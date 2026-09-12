import { getD1 } from "@/db";
import { isUuid } from "@/lib/commerce";
import { getOrderForMember } from "@/lib/commerce-store";
import { getLatestWorkflowStatus } from "@/lib/workflow-status";
import { requirePurchasingAccount } from "@/lib/commerce-audience";
import {
  errorResponse,
  jsonResponse,
  requireActiveMember,
  ReviewHttpError,
} from "@/lib/review";

export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  const requestId = crypto.randomUUID();
  try {
    const member = await requireActiveMember();
    const accountId = new URL(request.url).searchParams.get("accountId");
    if (!accountId) {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    const purchasingAccount = await requirePurchasingAccount(member, accountId);
    if (!purchasingAccount.accountId) {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    const { orderId } = await context.params;
    if (!isUuid(orderId)) {
      throw new ReviewHttpError(400, "INVALID_ORDER", "Select a valid order.");
    }
    const scopedOrder = await getD1().prepare(`
      SELECT 1 AS present
      FROM commerce_orders commerce_order
      JOIN commerce_quotes quote ON quote.id = commerce_order.quote_id
      WHERE commerce_order.id = ? AND commerce_order.member_id = ?
        AND ((quote.purchasing_account_id = ? AND quote.audience = ?)
          OR (? = 'CONSUMER' AND quote.purchasing_account_id IS NULL AND quote.audience IS NULL))
      LIMIT 1
    `).bind(
      orderId,
      member.id,
      purchasingAccount.accountId,
      purchasingAccount.accountType,
      purchasingAccount.accountType,
    ).first<{ present: number }>();
    const order = scopedOrder ? await getOrderForMember(orderId, member.id) : null;
    if (!order) {
      throw new ReviewHttpError(404, "ORDER_NOT_FOUND", "The order was not found.");
    }
    const workflow = await getLatestWorkflowStatus({
      db: getD1(),
      workflowType: "ORDER",
      aggregateId: orderId,
      domainStatus: order.status,
      runtimeMode: order.runtimeMode,
    });
    const pending = workflow?.nextAction === "WAIT";
    return jsonResponse({ order, workflow: workflow ?? null }, {
      status: pending ? 202 : 200,
      headers: {
        "cache-control": "private, no-store",
        ...(pending ? {
          location: `/api/orders/${orderId}?accountId=${encodeURIComponent(purchasingAccount.accountId)}`,
          "retry-after": "2",
        } : {}),
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
