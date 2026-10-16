import { requireDealerClaimActor } from "@/lib/audience-access";
import { buildChatwootShopIdentity } from "@/lib/chatwoot";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { errorResponse, jsonResponse, requireSameOriginJson } from "@/lib/review";

export const dynamic = "force-dynamic";

/**
 * Shop (dealer) Chatwoot identity. Runs inside the Cloudflare Worker (vinext),
 * reading Worker secrets CHATWOOT_HMAC_SHOP / CHATWOOT_WEBSITE_TOKEN_SHOP.
 * Identifier is bound from the dealer session — request body is ignored.
 * 401 without session, 403 without DEALER membership, no-store always.
 */
export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const actor = await requireDealerClaimActor();
    let payload;
    try {
      payload = await buildChatwootShopIdentity(getServerEnvironment(), {
        identifier: String(actor.member.id),
        displayName: actor.member.displayName,
      });
    } catch {
      return jsonResponse({ error: "Misconfigured" }, { status: 500 });
    }
    return jsonResponse(payload);
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
