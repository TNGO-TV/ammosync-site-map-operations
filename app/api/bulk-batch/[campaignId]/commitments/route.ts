import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { commitDeskDealerPool, DEALER_POOL_CAMPAIGN_ID } from "@/lib/demo-dealer-writes";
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
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "quantityBoxes"]);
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
    const result = await commitDeskDealerPool({
      accountId: account.accountId ?? "",
      campaignId,
      quantityBoxes: Number(payload.quantityBoxes),
    });
    return jsonResponse({ campaign: result.campaign }, {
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
