import { isUuid } from "@/lib/commerce";
import { requireAudienceAccount } from "@/lib/commerce-audience";
import { handoffDeskOrder } from "@/lib/demo-desk-writes";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export async function POST(request: Request, context: { params: Promise<{ orderId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const { orderId } = await context.params;
    if (!isUuid(orderId)) throw new ReviewHttpError(400, "INVALID_ORDER", "Select a valid order.");

    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "action"]);
    await requireAudienceAccount(member, payload.accountId, "CONSUMER");
    if (!isUuid(payload.clientRequestId)) {
      throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    }
    const action = payload.action === "RESERVE" || payload.action === "CONFIRM" ? payload.action : null;
    if (!action) {
      throw new ReviewHttpError(400, "INVALID_HANDOFF_ACTION", "Choose request pickup or confirm handoff.");
    }

    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode !== "DEMO") {
      throw new ReviewHttpError(
        503,
        "HANDOFF_PLANE_NOT_IN_THIS_PACK",
        "Deliver handoff on this build uses the DEMO order path.",
      );
    }

    const order = await handoffDeskOrder({
      memberId: member.id,
      orderId,
      action,
    });
    return jsonResponse({
      order,
      simulation: true,
      nextAction: order.status === "READY_FOR_HANDOFF"
        ? "Warehouse pickup is ready for FFL handoff."
        : "Confirm the handoff when the warehouse can release the boxes.",
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
