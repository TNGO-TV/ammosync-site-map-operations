import { requireDealerClaimActor } from "@/lib/audience-access";
import { listShopPayouts } from "@/lib/shop-payouts";
import { errorResponse, jsonResponse } from "@/lib/review";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    const actor = await requireDealerClaimActor();
    const payouts = await listShopPayouts(actor.member.id);
    return jsonResponse({
      payouts,
      sandbox: {
        honesty: "sandbox",
        paymentToShopLive: false,
        bankTransfer: false,
        message: "Payouts is the accrued ledger after a customer-Flare Rescue. Payment to you is not live. Not a bank transfer.",
      },
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
