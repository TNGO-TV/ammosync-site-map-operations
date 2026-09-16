import { getD1 } from "@/db";
import { isUuid } from "@/lib/commerce";
import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { createStripeCheckoutSession } from "@/lib/stripe-sandbox";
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
    assertOnlyKeys(payload, ["accountId", "quoteIds", "clientRequestIds", "origin"]);
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    await requirePurchasingAccount(member, payload.accountId);
    const quoteIds = Array.isArray(payload.quoteIds) ? payload.quoteIds.filter((id): id is string => typeof id === "string" && isUuid(id)) : [];
    const clientRequestIds = Array.isArray(payload.clientRequestIds)
      ? payload.clientRequestIds.filter((id): id is string => typeof id === "string" && isUuid(id))
      : [];
    if (quoteIds.length === 0 || quoteIds.length !== clientRequestIds.length) {
      throw new ReviewHttpError(400, "INVALID_REQUEST", "A quote is required before Stripe Checkout.");
    }
    const origin = typeof payload.origin === "string" ? payload.origin : "";
    if (!/^https:\/\/[a-z0-9.-]+/i.test(origin)) {
      throw new ReviewHttpError(400, "INVALID_ORIGIN", "Checkout return URL is missing.");
    }

    const quotes = await getD1().prepare(`
      SELECT id, subtotal_cents AS amountCents, product_id AS productId
      FROM commerce_quotes
      WHERE member_id = ? AND status = 'ACTIVE' AND id IN (${quoteIds.map(() => "?").join(",")})
    `).bind(member.id, ...quoteIds).all<{ id: string; amountCents: number; productId: string }>();
    if ((quotes.results ?? []).length !== quoteIds.length) {
      throw new ReviewHttpError(404, "QUOTE_NOT_FOUND", "The quote was not found.");
    }
    const amountCents = (quotes.results ?? []).reduce((sum, row) => sum + Number(row.amountCents), 0);
    const checkout = await createStripeCheckoutSession({
      origin,
      accountId: payload.accountId,
      quoteIds,
      clientRequestIds,
      amountCents,
      label: `AmmoSync order · ${(quotes.results ?? []).map((row) => row.productId).join(", ")}`,
    });
    return jsonResponse({ checkout }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
