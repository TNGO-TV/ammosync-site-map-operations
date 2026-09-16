import { listHubInventory } from "@/lib/hub-inventory";
import { errorResponse, jsonResponse, requireActiveMember } from "@/lib/review";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireActiveMember();
    const network = await listHubInventory();
    return jsonResponse(network, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
