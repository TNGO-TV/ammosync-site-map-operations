import { normalizeCommerceAudience, resolvePurchasingContext } from "@/lib/commerce-audience";
import { listGroupBuyCampaigns } from "@/lib/group-buy-store";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { errorResponse, jsonResponse, requireActiveMember, ReviewHttpError } from "@/lib/review";

export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    const member = await requireActiveMember();
    const requested = new URL(request.url).searchParams.get("audience");
    const requestedAudience = requested ? normalizeCommerceAudience(requested) : null;
    if (requested && !requestedAudience) {
      throw new ReviewHttpError(400, "INVALID_MARKET", "Select the consumer or dealer market.");
    }
    const account = await resolvePurchasingContext(member, requestedAudience);
    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    const campaigns = await listGroupBuyCampaigns({ account, runtimeMode });
    return jsonResponse({
      account: {
        id: account.accountId,
        type: account.accountType,
        displayName: account.accountDisplayName,
        canTransact: account.canTransact,
        operationsPreview: account.operationsPreview,
      },
      campaigns,
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
