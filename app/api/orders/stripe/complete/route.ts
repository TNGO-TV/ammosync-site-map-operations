import { completeDemoVaultOrder } from "@/lib/demo-vault-order";
import { retrieveStripeCheckoutSession } from "@/lib/stripe-sandbox";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["sessionId"]);
    if (typeof payload.sessionId !== "string") {
      throw new ReviewHttpError(400, "INVALID_STRIPE_SESSION", "Stripe session is missing.");
    }
    const session = await retrieveStripeCheckoutSession(payload.sessionId);
    if (session.payment_status !== "paid") {
      throw new ReviewHttpError(409, "STRIPE_NOT_PAID", "Stripe has not captured this Checkout yet.");
    }
    const accountId = session.metadata?.accountId ?? "";
    const quoteIds = (session.metadata?.quoteIds ?? "").split(",").filter(Boolean);
    const clientRequestIds = (session.metadata?.clientRequestIds ?? "").split(",").filter(Boolean);
    if (!accountId || quoteIds.length === 0 || quoteIds.length !== clientRequestIds.length) {
      throw new ReviewHttpError(409, "STRIPE_METADATA_MISSING", "This Checkout is missing the order mapping.");
    }
    const orders = [];
    for (let index = 0; index < quoteIds.length; index += 1) {
      orders.push(await completeDemoVaultOrder({
        member,
        accountId,
        quoteId: quoteIds[index],
        clientRequestId: clientRequestIds[index],
      }));
    }
    return jsonResponse({ orders, paid: true }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
