import { getD1 } from "@/db";
import { replyToHelpTicket } from "@/lib/help-desk";
import { mailContextFromRuntime } from "@/lib/outbound-mail-runtime";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireOperationsMember,
  requireSameOriginJson,
} from "@/lib/review";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ ticketId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireOperationsMember();
    const { ticketId } = await context.params;
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["clientRequestId", "body"]);
    const thread = await replyToHelpTicket({
      db: getD1(),
      ticketId,
      memberId: member.id,
      clientRequestId: String(payload.clientRequestId ?? ""),
      body: String(payload.body ?? ""),
      authorRole: "OPERATIONS",
      context: mailContextFromRuntime(),
    });
    return jsonResponse(thread, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
