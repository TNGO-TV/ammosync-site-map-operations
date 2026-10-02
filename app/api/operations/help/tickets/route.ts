import { getD1 } from "@/db";
import { listHelpQueue } from "@/lib/help-desk";
import { errorResponse, jsonResponse, requireOperationsMember } from "@/lib/review";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireOperationsMember();
    const tickets = await listHelpQueue(getD1());
    return jsonResponse({ tickets }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
