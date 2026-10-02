import { getD1 } from "@/db";
import { getHelpThreadForMember } from "@/lib/help-desk";
import { errorResponse, jsonResponse, requireActiveMember } from "@/lib/review";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ ticketId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    const member = await requireActiveMember();
    const { ticketId } = await context.params;
    const thread = await getHelpThreadForMember(getD1(), ticketId, member.id);
    return jsonResponse(thread, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
