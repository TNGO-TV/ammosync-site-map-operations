// GET /api/dealer-map/search?state=NV&q=... : ops/owner-only closest-dealership search (internal tool).
// Token comes from the Worker env (REGISTRY_API_TOKEN), server-side only. No D1, no writes.
// Street + city + state are geocoded server-side; the browser only ever sees name, city, state, website and lat/lon. Never street or ZIP.
import { env } from "cloudflare:workers";
import { getOwnerUser } from "@/lib/owner-user";
import { ReviewHttpError } from "@/lib/review-error";
import { DealerSearchError, DEALER_SEARCH_CACHE_SECONDS, parseDealerSearch, searchDealers } from "@/lib/dealer-map/street-search";

const HEADERS = { "cache-control": `private, max-age=${DEALER_SEARCH_CACHE_SECONDS}`, "x-content-type-options": "nosniff" };
const NO_STORE = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };

export async function GET(request: Request) {
  try {
    const owner = await getOwnerUser();
    if (!owner) {
      throw new ReviewHttpError(
        403,
        "OPERATIONS_REQUIRED",
        "Closest-dealer lookup is limited to AmmoSync operations.",
      );
    }
  } catch (e) {
    if (e instanceof ReviewHttpError) return Response.json({ message: e.message }, { status: e.status, headers: NO_STORE });
    throw e;
  }
  try {
    const query = parseDealerSearch(new URL(request.url).searchParams);
    const token = (env as unknown as { REGISTRY_API_TOKEN?: string }).REGISTRY_API_TOKEN;
    const result = await searchDealers(query, token);
    return Response.json({ ...result, state: query.state, q: query.q }, { headers: HEADERS });
  } catch (e) {
    const status = e instanceof DealerSearchError ? e.status : 502;
    const message = status === 400 && e instanceof Error ? e.message : "The dealer list is not available right now.";
    return Response.json({ message }, { status: status === 400 ? 400 : 503, headers: NO_STORE });
  }
}
