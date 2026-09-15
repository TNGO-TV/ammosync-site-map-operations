import { getD1 } from "@/db";
import { ensureDefaultConsumerAccount, resolvePurchasingContext } from "@/lib/commerce-audience";
import { BUY_SHELF_SEED } from "@/lib/commerce-locker";
import { ensureCommerceLockerSafe } from "@/lib/commerce-locker";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";
import { completeDemoVaultOrder } from "@/lib/demo-vault-order";
import { errorResponse, jsonResponse, requireOperationsMember, ReviewHttpError } from "@/lib/review";
import { quoteEligibilityEvidenceSha256, signQuotePayload } from "@/lib/signed-quote";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await ensureCommerceLockerSafe();
    await ensurePlaceOrderLocker();
    const member = await requireOperationsMember();
    await ensureDefaultConsumerAccount(member);
    const account = await resolvePurchasingContext(member, "CONSUMER");
    if (!account.accountId) {
      throw new ReviewHttpError(503, "PURCHASING_ACCOUNT_UNAVAILABLE", "Could not open a consumer purchasing account.");
    }
    const db = getD1();
    const sku = BUY_SHELF_SEED[0];
    const environment = getServerEnvironment();
    const runtimeMode = resolveRuntimeMode(environment);
    const quoteId = crypto.randomUUID();
    const clientRequestId = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const signed = await signQuotePayload({
      environment,
      payload: {
        quoteId,
        memberId: member.id,
        purchasingAccountId: account.accountId,
        audience: "CONSUMER",
        offerId: sku.offer.id,
        productId: sku.id,
        merchantId: "mrc_0001",
        quantity: 1,
        fulfillment: "STORAGE",
        unitPriceCents: sku.offerPriceCents,
        subtotalCents: sku.offerPriceCents,
        marketReferenceCents: sku.offerPriceCents,
        runtimeMode,
        eligibilityEvidenceSha256: await quoteEligibilityEvidenceSha256({ simulation: true, grants: [] }),
        expiresAt: now + 600,
        signedAt: now,
        version: 2,
      },
    });
    await db.prepare(`
      INSERT INTO commerce_quotes (
        id, member_id, purchasing_account_id, audience, offer_id,
        product_id, merchant_id, client_request_id, quantity, fulfillment,
        unit_price_cents, subtotal_cents, market_reference_cents, status, expires_at,
        runtime_mode, signed_payload_json, signed_payload_sha256, signature_sha256,
        signing_key_id, signed_at, eligibility_evidence_sha256
      ) VALUES (?, ?, ?, 'CONSUMER', ?, ?, 'mrc_0001', ?, 1, 'STORAGE', ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      quoteId,
      member.id,
      account.accountId,
      sku.offer.id,
      sku.id,
      clientRequestId,
      sku.offerPriceCents,
      sku.offerPriceCents,
      sku.offerPriceCents,
      now + 600,
      runtimeMode,
      signed.signedPayloadJson,
      signed.signedPayloadSha256,
      signed.signatureSha256,
      signed.signingKeyId,
      now,
      await quoteEligibilityEvidenceSha256({ simulation: true, grants: [] }),
    ).run();
    const order = await completeDemoVaultOrder({
      member,
      accountId: account.accountId,
      quoteId,
      clientRequestId: crypto.randomUUID(),
    });
    const positions = await db.prepare(`
      SELECT product_id AS productId, sealed_boxes AS sealedBoxes
      FROM custody_positions WHERE member_id = ? AND sealed_boxes > 0
    `).bind(member.id).all();
    return jsonResponse({
      ok: true,
      memberId: member.id,
      accountId: account.accountId,
      order,
      positions: positions.results ?? [],
      requestId,
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
