import { requireDealerClaimActor } from "@/lib/audience-access";
import { loadSandboxEventStore } from "@/lib/central-node/server";
import { requestDealerPayoutSandbox } from "@/lib/dealer-payout-sandbox";
import { errorResponse, jsonResponse, requireSameOriginJson } from "@/lib/review";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const actor = await requireDealerClaimActor();
    const result = await requestDealerPayoutSandbox({
      store: loadSandboxEventStore(),
      memberId: actor.member.id,
    });
    return jsonResponse({
      honesty: result.honesty,
      paymentToShopLive: result.paymentToShopLive,
      bankTransfer: result.bankTransfer,
      accruedCount: result.accruedCount,
      accruedCents: result.accruedCents,
      message: result.message,
      payoutsHref: "/dealer/payouts",
    }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
