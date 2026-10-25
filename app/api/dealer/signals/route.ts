import { BUY_SHELF_SEED } from "@/lib/buy-shelf-catalog";
import { requireDealerClaimActor } from "@/lib/audience-access";
import { listDealerSignals, postDealerNeed, postDealerOffer, takeDealerSignal } from "@/lib/dealer-signals";
import { accrueShopPayout } from "@/lib/shop-payouts";
import { NETWORK_WAREHOUSES } from "@/lib/warehouse-network";
import { fanOutSignals, redactForShop, SIGNALS_CAPTURE } from "@/lib/signals-fanout";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    const actor = await requireDealerClaimActor();
    const requested = new URL(request.url).searchParams.get("warehouseCode") ?? "";
    const hub = NETWORK_WAREHOUSES.some((site) => site.code === requested) ? requested : NETWORK_WAREHOUSES[0].code;
    const signals = fanOutSignals(await listDealerSignals(), hub).map((row) => redactForShop(row, actor.member.id));
    return jsonResponse({
      hub,
      fanOut: "location",
      capture: SIGNALS_CAPTURE,
      signals,
      catalog: BUY_SHELF_SEED.map((row) => ({
        id: row.id,
        mpn: row.mpn,
        manufacturer: row.manufacturer,
        caliber: row.caliber,
      })),
      warehouses: NETWORK_WAREHOUSES.map((site) => ({
        code: site.code,
        name: site.name,
        stateCode: site.stateCode,
      })),
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const actor = await requireDealerClaimActor();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["productId", "boxes", "signalId", "action", "warehouseCode"]);
    if (payload.action === "TAKE") {
      if (typeof payload.signalId !== "string") {
        throw new ReviewHttpError(400, "INVALID_REQUEST", "A signal id is required.");
      }
      const signal = await takeDealerSignal(payload.signalId, actor.member.id);
      if (signal.source === "CUSTOMER_SEARCH" && signal.status === "RESERVED") {
        await accrueShopPayout({
          signalId: signal.id,
          memberId: actor.member.id,
          boxes: signal.boxes,
          amountCents: signal.amountCents,
        });
      }
      return jsonResponse({ signal: redactForShop(signal, actor.member.id), accrued: signal.source === "CUSTOMER_SEARCH", capture: SIGNALS_CAPTURE }, { headers: { "x-request-id": requestId } });
    }
    const product = BUY_SHELF_SEED.find((row) => row.id === payload.productId);
    if (!product) throw new ReviewHttpError(400, "UNKNOWN_SKU", "Choose a live SKU.");
    if (typeof payload.boxes !== "number") {
      throw new ReviewHttpError(400, "INVALID_QUANTITY", "Need 1 to 500 boxes.");
    }
    const warehouseCode = typeof payload.warehouseCode === "string" ? payload.warehouseCode : undefined;
    if (payload.action === "OFFER") {
      const signal = await postDealerOffer({
        memberId: actor.member.id,
        productId: product.id,
        mpn: product.mpn,
        manufacturer: product.manufacturer,
        caliber: product.caliber,
        boxes: payload.boxes,
        warehouseCode,
      });
      return jsonResponse({ signal: redactForShop(signal, actor.member.id) }, { headers: { "x-request-id": requestId } });
    }
    const signal = await postDealerNeed({
      memberId: actor.member.id,
      productId: product.id,
      mpn: product.mpn,
      manufacturer: product.manufacturer,
      caliber: product.caliber,
      boxes: payload.boxes,
      warehouseCode,
    });
    return jsonResponse({ signal: redactForShop(signal, actor.member.id) }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
