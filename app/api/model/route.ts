import {
  ensureAudienceMembership,
  ensureDefaultConsumerAccount,
  normalizeCommerceAudience,
  resolvePurchasingContext,
} from "@/lib/commerce-audience";
import { getDeskModel } from "@/lib/desk-model";
import { errorResponse, jsonResponse, requireActiveMember, ReviewHttpError } from "@/lib/review";

export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    const member = await requireActiveMember();
    await ensureDefaultConsumerAccount(member);
    const requestedAudienceValue = new URL(request.url).searchParams.get("audience");
    const requestedAudience = normalizeCommerceAudience(requestedAudienceValue);
    if (requestedAudienceValue && !requestedAudience) {
      throw new ReviewHttpError(400, "INVALID_MARKET", "Select the consumer or dealer market.");
    }
    if (requestedAudience) {
      await ensureAudienceMembership(member, requestedAudience);
    }
    const purchasingAccount = await resolvePurchasingContext(member, requestedAudience);
    const model = await getDeskModel(member.id, purchasingAccount);
    return jsonResponse({
      reviewer: { displayName: member.displayName, role: member.role },
      ...model,
    }, {
      headers: { "x-request-id": requestId },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
