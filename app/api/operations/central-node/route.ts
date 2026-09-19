import { loadCentralNodeSnapshot } from "@/lib/central-node/server";
import { errorResponse, jsonResponse, requireOperationsMember } from "@/lib/review";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireOperationsMember();
    const snapshot = await loadCentralNodeSnapshot();
    return jsonResponse(snapshot, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
