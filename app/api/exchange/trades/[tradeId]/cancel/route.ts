import { getD1 } from "@/db";
import { isUuid } from "@/lib/commerce";
import { isPrivateExchangeSandboxEnabled } from "@/lib/exchange-sandbox";
import { finalizePrivateExchangeSandbox } from "@/lib/exchange-sandbox-store";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { requireAudienceAccount } from "@/lib/commerce-audience";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export async function POST(
  request: Request,
  context: { params: Promise<{ tradeId: string }> },
) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const buyer = await requireActiveMember();
    const environment = getServerEnvironment();
    if (resolveRuntimeMode(environment) !== "DEMO"
      || !isPrivateExchangeSandboxEnabled(environment)) {
      throw new ReviewHttpError(503, "PRIVATE_SANDBOX_DISABLED", "Private-trade cancellation is disabled for this deployment.");
    }
    const { tradeId } = await context.params;
    if (!isUuid(tradeId)) {
      throw new ReviewHttpError(400, "INVALID_TRADE", "Select a valid private Exchange transaction.");
    }
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId"]);
    await requireAudienceAccount(buyer, payload.accountId, "CONSUMER");
    if (!isUuid(payload.clientRequestId)) {
      throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    }
    const result = await finalizePrivateExchangeSandbox({
      actionType: "BUYER_CANCEL",
      actor: buyer,
      clientRequestId: String(payload.clientRequestId),
      db: getD1(),
      requestId,
      tradeId,
    });
    return jsonResponse(result, {
      headers: {
        ...(result.replayed ? { "idempotent-replayed": "true" } : {}),
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
