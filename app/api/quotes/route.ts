import { getD1 } from "@/db";
import { isProductId, isUuid, MERCHANT_ID, normalizeFulfillment, QUOTE_TTL_SECONDS } from "@/lib/commerce";
import { getProductForQuote } from "@/lib/commerce-store";
import { requirePurchasingAccount, type CommerceAudience } from "@/lib/commerce-audience";
import { BUY_SHELF_SEED } from "@/lib/commerce-locker";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";
import { custodyAccountId, getLotBackedAvailableBoxes } from "@/lib/custody-ledger";
import { eligibilityAuthorizationStatements, requireCommerceAuthorization } from "@/lib/eligibility";
import { resolveRuntimeMode, type RuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { assertOnlyKeys, errorResponse, jsonResponse, readJsonObject, requireActiveMember, requireSameOriginJson, ReviewHttpError } from "@/lib/review";
import { quoteEligibilityEvidenceSha256, signQuotePayload } from "@/lib/signed-quote";

type StoredQuote = {
  id: string;
  clientRequestId: string;
  purchasingAccountId: string | null;
  audience: CommerceAudience | null;
  offerId: string | null;
  productId: string;
  merchantId: string;
  quantity: number;
  fulfillment: "STORAGE" | "PICKUP" | "SHIP";
  unitPriceCents: number;
  subtotalCents: number;
  marketReferenceCents: number;
  status: string;
  expiresAt: number;
  runtimeMode: RuntimeMode;
  createdAt: string;
};

type QuoteProduct = {
  offerId: string;
  offerPriceCents: number;
  availableBoxes: number;
  warehouseCode: string;
  manufacturer: string;
  mpn: string;
  marketReferenceCents: number;
};

function seededProduct(productId: string, offerId: string, quantity: number): QuoteProduct | null {
  const product = BUY_SHELF_SEED.find((item) => item.id === productId && item.offer.id === offerId);
  if (!product) return null;
  if (quantity < product.offer.minimumBoxes || quantity > product.offer.maximumBoxes) return null;
  return {
    offerId: product.offer.id,
    offerPriceCents: product.offerPriceCents,
    availableBoxes: product.inventoryBoxes,
    warehouseCode: product.warehouseCode,
    manufacturer: product.manufacturer,
    mpn: product.mpn,
    marketReferenceCents: product.offerPriceCents,
  };
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    await ensurePlaceOrderLocker();
    const member = await requireActiveMember();
    const environment = getServerEnvironment();
    const runtimeMode = resolveRuntimeMode(environment);
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "offerId", "clientRequestId", "productId", "quantity", "fulfillment"]);

    const accountId = payload.accountId;
    const offerId = payload.offerId;
    const clientRequestId = payload.clientRequestId;
    const productId = payload.productId;
    const quantity = payload.quantity;
    const fulfillment = normalizeFulfillment(payload.fulfillment);
    if (typeof accountId !== "string" || accountId.length < 8 || accountId.length > 128) {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    if (typeof offerId !== "string" || offerId.length < 8 || offerId.length > 180) {
      throw new ReviewHttpError(404, "OFFER_NOT_FOUND", "The selected offer is unavailable.");
    }
    if (!isUuid(clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    if (!isProductId(productId)) throw new ReviewHttpError(400, "INVALID_PRODUCT", "Select a valid exact SKU.");
    if (!Number.isInteger(quantity) || Number(quantity) < 1 || Number(quantity) > 100_000) throw new ReviewHttpError(400, "INVALID_QUANTITY", "Quantity must be 1–100000 sealed boxes.");
    if (!fulfillment) throw new ReviewHttpError(400, "INVALID_FULFILLMENT", "Select storage, pickup, or ship.");

    const account = await requirePurchasingAccount(member, accountId);
    if (account.accountType === "DEALER" && fulfillment === "STORAGE") {
      throw new ReviewHttpError(
        409,
        "DEALER_STORAGE_NOT_ENABLED",
        "Dealer orders require warehouse pickup while the separate dealer custody and freight rail is being integrated.",
      );
    }
    const db = getD1();
    const existing = await findQuote(db, member.id, clientRequestId);
    if (existing) return replayOrConflict(existing, {
      purchasingAccountId: accountId,
      audience: account.accountType,
      offerId,
      productId,
      quantity: Number(quantity),
      fulfillment,
      runtimeMode,
    }, requestId);

    let product: QuoteProduct | null = null;
    try {
      const lookedUp = await getProductForQuote(productId, runtimeMode, account, Number(quantity));
      if (lookedUp && lookedUp.offerId === offerId) {
        product = {
          offerId: lookedUp.offerId,
          offerPriceCents: Number(lookedUp.offerPriceCents),
          availableBoxes: Number(lookedUp.availableBoxes),
          warehouseCode: lookedUp.warehouseCode,
          manufacturer: lookedUp.manufacturer,
          mpn: lookedUp.mpn,
          marketReferenceCents: Number(lookedUp.marketReferenceCents),
        };
      }
    } catch {
      product = null;
    }
    if (!product && runtimeMode === "DEMO") {
      product = seededProduct(String(productId), String(offerId), Number(quantity));
    }
    if (!product) {
      throw new ReviewHttpError(404, "OFFER_NOT_FOUND", "The selected offer is unavailable for this account and quantity.");
    }

    let lotBackedBoxes = Number(product.availableBoxes);
    try {
      lotBackedBoxes = await getLotBackedAvailableBoxes({
        db,
        accountId: custodyAccountId.merchantAvailable(MERCHANT_ID, product.warehouseCode),
        productId: String(productId),
      });
    } catch {
      if (runtimeMode !== "DEMO") throw new ReviewHttpError(503, "LOT_LEDGER_UNAVAILABLE", "Exact-lot inventory is unavailable.");
    }
    if (Math.min(Number(product.availableBoxes), lotBackedBoxes) < Number(quantity)) {
      throw new ReviewHttpError(409, "INSUFFICIENT_LOT_BACKED_INVENTORY", "The requested quantity is not currently backed by eligible exact-lot inventory.");
    }

    const id = crypto.randomUUID();
    const authorization = await requireCommerceAuthorization({
      member,
      capabilities: fulfillment === "PICKUP" ? ["PURCHASE", "TAKE_POSSESSION"] : ["PURCHASE"],
      productId: String(productId),
      entityType: "quote",
      entityId: id,
      requestId,
      actionKeyPrefix: `quote:${id}:create`,
    });
    const unitPriceCents = Number(product.offerPriceCents);
    const subtotalCents = unitPriceCents * Number(quantity);
    const expiresAt = Math.floor(Date.now() / 1000) + QUOTE_TTL_SECONDS;
    const signedAt = Math.floor(Date.now() / 1000);
    const eligibilityEvidenceSha256 = await quoteEligibilityEvidenceSha256(authorization);
    const signed = await signQuotePayload({
      environment,
      payload: {
        quoteId: id,
        memberId: member.id,
        purchasingAccountId: accountId,
        audience: account.accountType,
        offerId: String(offerId),
        productId: String(productId),
        merchantId: MERCHANT_ID,
        quantity: Number(quantity),
        fulfillment,
        unitPriceCents,
        subtotalCents,
        marketReferenceCents: Number(product.marketReferenceCents),
        runtimeMode,
        eligibilityEvidenceSha256,
        expiresAt,
        signedAt,
        version: 2,
      },
    });
    try {
      await db.batch([
        ...eligibilityAuthorizationStatements(db, authorization),
        db.prepare(`
          INSERT INTO commerce_quotes (
            id, member_id, purchasing_account_id, audience, offer_id,
            product_id, merchant_id, client_request_id, quantity, fulfillment,
            unit_price_cents, subtotal_cents, market_reference_cents, status, expires_at,
            runtime_mode, signed_payload_json, signed_payload_sha256, signature_sha256,
            signing_key_id, signed_at, eligibility_evidence_sha256
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          id,
          member.id,
          accountId,
          account.accountType,
          offerId,
          productId,
          MERCHANT_ID,
          clientRequestId,
          Number(quantity),
          fulfillment,
          unitPriceCents,
          subtotalCents,
          Number(product.marketReferenceCents),
          expiresAt,
          runtimeMode,
          signed.signedPayloadJson,
          signed.signedPayloadSha256,
          signed.signatureSha256,
          signed.signingKeyId,
          signedAt,
          eligibilityEvidenceSha256,
        ),
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          VALUES (?, ?, ?, 'QUOTE', ?, '10 minutes', 'quote', ?)
        `).bind(crypto.randomUUID(), member.id, `quote:${id}`, `${Number(quantity)} boxes · ${product.manufacturer} ${product.mpn}`, id),
      ]);
    } catch (error) {
      const raced = await findQuote(db, member.id, clientRequestId);
      if (raced) return replayOrConflict(raced, {
        purchasingAccountId: accountId,
        audience: account.accountType,
        offerId: String(offerId),
        productId: String(productId),
        quantity: Number(quantity),
        fulfillment,
        runtimeMode,
      }, requestId);
      throw error;
    }

    const created = await db.prepare(`
      SELECT id, client_request_id AS clientRequestId,
        purchasing_account_id AS purchasingAccountId, audience, offer_id AS offerId,
        product_id AS productId, merchant_id AS merchantId,
        quantity, fulfillment, unit_price_cents AS unitPriceCents, subtotal_cents AS subtotalCents,
        market_reference_cents AS marketReferenceCents, status, expires_at AS expiresAt,
        runtime_mode AS runtimeMode, created_at AS createdAt
      FROM commerce_quotes WHERE id = ?
    `).bind(id).first<StoredQuote>();
    return jsonResponse({ quote: created, executable: true, simulation: runtimeMode === "DEMO" }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function findQuote(db: D1Database, memberId: string, clientRequestId: string): Promise<StoredQuote | null> {
  try {
    return await db.prepare(`
      SELECT id, client_request_id AS clientRequestId,
        purchasing_account_id AS purchasingAccountId, audience, offer_id AS offerId,
        product_id AS productId, merchant_id AS merchantId,
        quantity, fulfillment, unit_price_cents AS unitPriceCents, subtotal_cents AS subtotalCents,
        market_reference_cents AS marketReferenceCents, status, expires_at AS expiresAt,
        runtime_mode AS runtimeMode, created_at AS createdAt
      FROM commerce_quotes WHERE member_id = ? AND client_request_id = ? LIMIT 1
    `).bind(memberId, clientRequestId).first<StoredQuote>();
  } catch {
    return null;
  }
}

function replayOrConflict(existing: StoredQuote, input: {
  purchasingAccountId: string;
  audience: CommerceAudience;
  offerId: string;
  productId: string;
  quantity: number;
  fulfillment: string;
  runtimeMode: RuntimeMode;
}, requestId: string): Response {
  if (
    existing.purchasingAccountId !== input.purchasingAccountId
    || existing.audience !== input.audience
    || existing.offerId !== input.offerId
    || existing.productId !== input.productId
    || Number(existing.quantity) !== input.quantity
    || existing.fulfillment !== input.fulfillment
    || existing.runtimeMode !== input.runtimeMode
  ) {
    throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different quote.");
  }
  const executable = existing.status === "ACTIVE"
    && Number(existing.expiresAt) > Math.floor(Date.now() / 1000);
  return jsonResponse({ quote: existing, executable, simulation: existing.runtimeMode === "DEMO" }, {
    headers: { "idempotent-replayed": "true", "x-request-id": requestId },
  });
}
