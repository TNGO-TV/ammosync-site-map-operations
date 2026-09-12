import { getMemberEligibilitySummary } from "@/lib/eligibility";
import { errorResponse, jsonResponse, requireActiveMember } from "@/lib/review";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    const member = await requireActiveMember();
    const eligibility = await getMemberEligibilitySummary(member.id);
    return jsonResponse({ eligibility }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
