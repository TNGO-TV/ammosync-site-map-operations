import { getCommerceModel } from "@/lib/commerce-store";
import {
  ensureDefaultConsumerAccount,
  normalizeCommerceAudience,
  resolvePurchasingContext,
} from "@/lib/commerce-audience";
import { ensureCommerceLockerSafe, seedBuyShelf } from "@/lib/commerce-locker";
import { errorResponse, jsonResponse, requireActiveMember, ReviewHttpError } from "@/lib/review";

export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    await ensureCommerceLockerSafe();
    const member = await requireActiveMember();
    await ensureDefaultConsumerAccount(member);
    const requestedAudienceValue = new URL(request.url).searchParams.get("audience");
    const requestedAudience = normalizeCommerceAudience(requestedAudienceValue);
    if (requestedAudienceValue && !requestedAudience) {
      throw new ReviewHttpError(400, "INVALID_MARKET", "Select the consumer or dealer market.");
    }
    const purchasingAccount = await resolvePurchasingContext(member, requestedAudience);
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
