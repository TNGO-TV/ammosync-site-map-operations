import { resolvePurchasingContext } from "@/lib/commerce-audience";
import { listDeskDealerPool } from "@/lib/demo-dealer-writes";
import { listGroupBuyCampaigns } from "@/lib/group-buy-store";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { errorResponse, jsonResponse, requireActiveMember, ReviewHttpError } from "@/lib/review";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    const member = await requireActiveMember();
    const account = await resolvePurchasingContext(member, "DEALER");
    if (account.accountType !== "DEALER") {
      throw new ReviewHttpError(403, "BULK_BATCH_REQUIRES_DEALER", "Bulk Batch is for verified dealers only.");
    }
    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    const campaigns = runtimeMode === "DEMO"
      ? await listDeskDealerPool(account.accountId ?? "")
      : await listGroupBuyCampaigns({ account, runtimeMode }).catch(() => []);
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
