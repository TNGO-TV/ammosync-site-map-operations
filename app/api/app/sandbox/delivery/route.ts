import { requireConsumerPortalActor } from "@/lib/audience-access";
import { loadSandboxEventStore } from "@/lib/central-node/server";
import { listFourPeaksHubDisplay } from "@/lib/central-node/map-hooks";
import {
  DELIVERY_CARRIER_DISPATCH_LIVE,
  deliverySandboxBanner,
  recordDeliverySandboxEvent,
} from "@/lib/delivery-sandbox";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireConsumerPortalActor();
    return jsonResponse({
      audience: "client",
      honesty: "sandbox",
      carrierDispatch: DELIVERY_CARRIER_DISPATCH_LIVE,
      hubs: listFourPeaksHubDisplay().map((hub) => ({ code: hub.code, name: hub.name, stateCode: hub.stateCode })),
      message: deliverySandboxBanner(),
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const actor = await requireConsumerPortalActor();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["action", "hubCode", "productId", "mpn"]);
    const action = payload.action === "REQUEST_RELEASE"
      ? "REQUEST_RELEASE" as const
      : payload.action === "REQUEST_DELIVERY"
        ? "REQUEST_DELIVERY" as const
        : null;
    if (!action) {
      throw new ReviewHttpError(
        400,
        "INVALID_DELIVERY_ACTION",
        "Choose Request Delivery or Request Release. Carrier dispatch is off.",
      );
    }
    const result = await recordDeliverySandboxEvent({
      store: loadSandboxEventStore(),
      action,
      memberId: actor.member.id,
      hubCode: payload.hubCode,
      productId: typeof payload.productId === "string" ? payload.productId : undefined,
      mpn: typeof payload.mpn === "string" ? payload.mpn : undefined,
    });
    return jsonResponse({
      honesty: result.honesty,
      carrierDispatch: result.carrierDispatch,
      productionShipment: result.productionShipment,
      hubCode: result.hubCode,
      action: result.action,
      message: result.message,
      deliverHref: result.action === "REQUEST_DELIVERY" ? "/app/deliver" : undefined,
    }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
