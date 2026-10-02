import { getD1 } from "@/db";
import { getHelpThreadForOperations } from "@/lib/help-desk";
import { errorResponse, jsonResponse, requireOperationsMember } from "@/lib/review";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ ticketId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    await requireOperationsMember();
    const { ticketId } = await context.params;
    const thread = await getHelpThreadForOperations(getD1(), ticketId);
    return jsonResponse(thread, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
