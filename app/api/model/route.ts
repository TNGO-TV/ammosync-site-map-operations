import { getCommerceModel } from "@/lib/commerce-store";
import { normalizeCommerceAudience, resolvePurchasingContext } from "@/lib/commerce-audience";
import { ensureCommerceLockerSafe, seedBuyShelf } from "@/lib/commerce-locker";
import { errorResponse, jsonResponse, requireActiveMember, ReviewHttpError } from "@/lib/review";

export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    await ensureCommerceLockerSafe();
    const member = await requireActiveMember();
    const requestedAudienceValue = new URL(request.url).searchParams.get("audience");
    const requestedAudience = normalizeCommerceAudience(requestedAudienceValue);
    if (requestedAudienceValue && !requestedAudience) {
      throw new ReviewHttpError(400, "INVALID_MARKET", "Select the consumer or dealer market.");
    }
    let purchasingAccount;
    try {
      purchasingAccount = await resolvePurchasingContext(member, requestedAudience);
    } catch (error) {
      if (error instanceof ReviewHttpError && error.status === 401) throw error;
      purchasingAccount = {
        accountId: null,
        accountType: requestedAudience ?? "CONSUMER",
        accountDisplayName: member.displayName,
        accountStatus: "ACTIVE" as const,
        canTransact: false,
        operationsPreview: true,
      };
    }
    try {
      const model = await getCommerceModel(member.id, purchasingAccount);
      return jsonResponse({ reviewer: { displayName: member.displayName, role: member.role }, ...model }, {
        headers: { "x-request-id": requestId },
      });
    } catch {
      return jsonResponse({
        reviewer: { displayName: member.displayName, role: member.role },
        purchasingAccount,
        products: seedBuyShelf(),
        recentOrders: [],
      }, {
        headers: { "x-request-id": requestId },
      });
    }
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
