import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { addDemoBackgroundGroupBuyCommitment } from "@/lib/group-buy-store";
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
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId"]);
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    if (typeof payload.clientRequestId !== "string") {
      throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    }
    const account = await requirePurchasingAccount(member, payload.accountId);
    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    const result = await addDemoBackgroundGroupBuyCommitment({
      memberId: member.id,
      account,
      runtimeMode,
      campaignId,
      clientRequestId: payload.clientRequestId,
    });
    return jsonResponse({ campaign: result.campaign, quantityBoxes: result.quantityBoxes }, {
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
