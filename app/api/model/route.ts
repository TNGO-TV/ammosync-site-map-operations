import { getCommerceModel } from "@/lib/commerce-store";
import { normalizeCommerceAudience, resolvePurchasingContext } from "@/lib/commerce-audience";
import { errorResponse, jsonResponse, requireActiveMember, ReviewHttpError } from "@/lib/review";

export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    const member = await requireActiveMember();
    const requestedAudienceValue = new URL(request.url).searchParams.get("audience");
    const requestedAudience = normalizeCommerceAudience(requestedAudienceValue);
    if (requestedAudienceValue && !requestedAudience) {
      throw new ReviewHttpError(400, "INVALID_MARKET", "Select the consumer or dealer market.");
    }
    const purchasingAccount = await resolvePurchasingContext(member, requestedAudience);
    const model = await getCommerceModel(member.id, purchasingAccount);
    return jsonResponse({ reviewer: { displayName: member.displayName, role: member.role }, ...model }, {
      headers: { "x-request-id": requestId },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
