import { BUY_SHELF_SEED } from "@/lib/buy-shelf-catalog";
import { postCustomerSearchSignal } from "@/lib/dealer-signals";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["productId", "boxes", "warehouseCode"]);
    const product = BUY_SHELF_SEED.find((row) => row.id === payload.productId);
    if (!product) throw new ReviewHttpError(400, "UNKNOWN_SKU", "Choose a live SKU.");
    const boxes = typeof payload.boxes === "number" ? payload.boxes : 1;
    const signal = await postCustomerSearchSignal({
      memberId: member.id,
      productId: product.id,
      mpn: product.mpn,
      manufacturer: product.manufacturer,
      caliber: product.caliber,
      boxes,
      warehouseCode: typeof payload.warehouseCode === "string" ? payload.warehouseCode : undefined,
    });
    return jsonResponse({
      signal,
      nearestRouting: false,
      reserveAtDealer: false,
      charged: false,
      note: "Signal released. Not a purchase. It is on the shop Signals board. A licensed shop can reserve it at their counter. Nearest-shop routing is not live.",
    }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
