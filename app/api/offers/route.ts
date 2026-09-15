import { buildOffersCatalog } from "@/lib/offers-catalog";
import { jsonResponse } from "@/lib/review";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = crypto.randomUUID();
  return jsonResponse(buildOffersCatalog(), {
    headers: { "x-request-id": requestId },
  });
}
