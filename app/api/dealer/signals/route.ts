import { BUY_SHELF_SEED } from "@/lib/buy-shelf-catalog";
import { listDealerSignals, postDealerNeed, takeDealerSignal } from "@/lib/dealer-signals";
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

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireActiveMember();
    const signals = await listDealerSignals();
    return jsonResponse({ signals, catalog: BUY_SHELF_SEED.map((row) => ({
      id: row.id,
      mpn: row.mpn,
      manufacturer: row.manufacturer,
      caliber: row.caliber,
    })) }, { headers: { "x-request-id": requestId } });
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
    assertOnlyKeys(payload, ["productId", "boxes", "signalId", "action"]);
    if (payload.action === "TAKE") {
      if (typeof payload.signalId !== "string") {
        throw new ReviewHttpError(400, "INVALID_REQUEST", "A signal id is required.");
      }
      const signal = await takeDealerSignal(payload.signalId, member.id);
      return jsonResponse({ signal }, { headers: { "x-request-id": requestId } });
    }
    const product = BUY_SHELF_SEED.find((row) => row.id === payload.productId);
    if (!product) throw new ReviewHttpError(400, "UNKNOWN_SKU", "Choose a live SKU.");
    if (typeof payload.boxes !== "number") {
      throw new ReviewHttpError(400, "INVALID_QUANTITY", "Need 1 to 500 boxes.");
    }
    const signal = await postDealerNeed({
      memberId: member.id,
      productId: product.id,
      mpn: product.mpn,
      manufacturer: product.manufacturer,
      caliber: product.caliber,
      boxes: payload.boxes,
    });
    return jsonResponse({ signal }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
