import { dealerBatchFulfillment, stampDealerBatchFulfillment } from "@/lib/bulk-batch-fulfillment";
import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { confirmDeskDealerPool, DEALER_POOL_CAMPAIGN_ID, placeDeskDealerPoolOrder } from "@/lib/demo-dealer-writes";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export async function POST(request: Request, context: { params: Promise<{ campaignId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const { campaignId } = await context.params;
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, [
      "accountId",
      "clientRequestId",
      "decision",
      "acceptedQuantityBoxes",
      "fulfillment",
      "paymentMethod",
      "paymentInputRef",
    ]);
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    const account = await requirePurchasingAccount(member, payload.accountId);
    if (account.accountType !== "DEALER") {
      throw new ReviewHttpError(403, "BULK_BATCH_REQUIRES_DEALER", "Bulk Batch is for verified dealers only.");
    }
    if (campaignId !== DEALER_POOL_CAMPAIGN_ID) {
      throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The Bulk Batch campaign was not found.");
    }
    if (payload.decision !== "ACCEPT") {
      throw new ReviewHttpError(400, "INVALID_DECISION", "Bulk Batch confirm is accept only on this desk.");
    }
    const fulfillment = dealerBatchFulfillment(payload.fulfillment);
    const result = await confirmDeskDealerPool({
      accountId: account.accountId ?? "",
      campaignId,
    });
    const order = await placeDeskDealerPoolOrder({
      member,
      accountId: account.accountId ?? "",
      campaignId,
    }) as { id?: string; quoteId?: string; status?: string };
    await stampDealerBatchFulfillment({
      campaignId,
      accountId: account.accountId ?? "",
      quoteId: order.quoteId ?? null,
      orderId: order.id ?? null,
      fulfillment,
    });
    return jsonResponse({
      campaign: result.campaign,
      order,
      fulfillment,
      simulation: true,
      conversionPending: false,
      replayed: result.replayed,
    }, {
      status: result.replayed ? 200 : 201,
      headers: {
        ...(result.replayed ? { "idempotent-replayed": "true" } : {}),
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
