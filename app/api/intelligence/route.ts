import { getIntelligenceModel } from "@/lib/intelligence-store";
import { errorResponse, jsonResponse, requireActiveMember } from "@/lib/review";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireActiveMember();
    return jsonResponse(await getIntelligenceModel(), {
      headers: { "x-request-id": requestId },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

