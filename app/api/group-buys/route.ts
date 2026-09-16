import { normalizeCommerceAudience, resolvePurchasingContext } from "@/lib/commerce-audience";
import { listDeskDealerPool } from "@/lib/demo-dealer-writes";
import { ensureConsumerGroupBuyCampaign, listDeskGroupBuys } from "@/lib/group-buy-seed";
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
    if (account.accountType !== "DEALER") {
      await ensureConsumerGroupBuyCampaign();
    }
    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      const campaigns = account.accountType === "DEALER"
        ? await listDeskDealerPool(account.accountId ?? "")
        : await listDeskGroupBuys(account.accountId ?? "");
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
    }
    let campaigns: Awaited<ReturnType<typeof listGroupBuyCampaigns>> = [];
    try {
      campaigns = await listGroupBuyCampaigns({ account, runtimeMode });
    } catch {
      campaigns = [];
    }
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
