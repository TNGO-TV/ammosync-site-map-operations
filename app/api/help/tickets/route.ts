import { getD1 } from "@/db";
import { listHelpTickets, openHelpTicket } from "@/lib/help-desk";
import { mailContextFromRuntime } from "@/lib/outbound-mail-runtime";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
} from "@/lib/review";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    const member = await requireActiveMember();
    const tickets = await listHelpTickets(getD1(), member.id);
    return jsonResponse({ tickets }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["clientRequestId", "subject", "body", "orderId"]);
    const thread = await openHelpTicket({
      db: getD1(),
      memberId: member.id,
      clientRequestId: String(payload.clientRequestId ?? ""),
      subject: String(payload.subject ?? ""),
      body: String(payload.body ?? ""),
      orderId: typeof payload.orderId === "string" && payload.orderId ? payload.orderId : null,
      context: mailContextFromRuntime(),
    });
    return jsonResponse(thread, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
