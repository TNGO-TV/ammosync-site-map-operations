import { requireAudienceAccess } from "@/lib/audience-access";
import { BUY_SHELF_SEED } from "@/lib/buy-shelf-catalog";
import { bookRangeDay, listRangeDays } from "@/lib/range-sync";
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
    const access = await requireAudienceAccess("CONSUMER", "/app/range");
    const days = await listRangeDays(access.member.id);
    return jsonResponse({
      days,
      catalog: BUY_SHELF_SEED.map((row) => ({ id: row.id, mpn: row.mpn, manufacturer: row.manufacturer })),
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const access = await requireAudienceAccess("CONSUMER", "/app/range");
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["productId", "boxes", "rangeDate", "handoff"]);
    if (typeof payload.productId !== "string" || typeof payload.rangeDate !== "string") {
      throw new ReviewHttpError(400, "INVALID_REQUEST", "SKU and date are required.");
    }
    if (payload.handoff !== "RANGE_ISSUE" && payload.handoff !== "DELIVER") {
      throw new ReviewHttpError(400, "INVALID_HANDOFF", "Choose hold for range or deliver.");
    }
    const day = await bookRangeDay({
      memberId: access.member.id,
      productId: payload.productId,
      boxes: Number(payload.boxes),
      rangeDate: payload.rangeDate,
      handoff: payload.handoff,
    });
    return jsonResponse({ day }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
