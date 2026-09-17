import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { DEALER_POOL_CAMPAIGN_ID } from "@/lib/demo-dealer-writes";
import { commitDeskGroupBuy } from "@/lib/group-buy-seed";
import { commitToGroupBuy } from "@/lib/group-buy-store";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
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

export async function POST(request: Request, context: { params: Promise<{ campaignId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const { campaignId } = await context.params;
    if (campaignId === DEALER_POOL_CAMPAIGN_ID) {
      throw new ReviewHttpError(403, "USE_BULK_BATCH", "Dealers commit on /api/bulk-batch. Group Buy is consumer only.");
    }
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "quantityBoxes"]);
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    if (typeof payload.clientRequestId !== "string") {
      throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    }
    const account = await requirePurchasingAccount(member, payload.accountId);
    if (account.accountType !== "CONSUMER") {
      throw new ReviewHttpError(403, "GROUP_BUY_REQUIRES_CONSUMER", "Group Buy is the consumer roster. Dealers use Bulk Batch.");
    }
    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      const result = await commitDeskGroupBuy({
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
    }
    const result = await commitToGroupBuy({
      memberId: member.id,
      account,
      runtimeMode,
      campaignId,
      clientRequestId: payload.clientRequestId,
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
