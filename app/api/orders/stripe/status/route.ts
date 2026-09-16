import { stripeSandboxConfigured } from "@/lib/stripe-sandbox";
import { errorResponse, jsonResponse, requireActiveMember } from "@/lib/review";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireActiveMember();
    return jsonResponse({ configured: stripeSandboxConfigured() }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
