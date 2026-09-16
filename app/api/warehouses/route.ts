import { listWarehouseNetwork } from "@/lib/warehouse-network";
import { errorResponse, jsonResponse, requireActiveMember } from "@/lib/review";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireActiveMember();
    const warehouses = await listWarehouseNetwork();
    return jsonResponse({ warehouses }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
