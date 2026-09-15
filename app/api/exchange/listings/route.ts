import { getD1 } from "@/db";
import {
  EXCHANGE_COMMISSION_BPS,
  EXCHANGE_PILOT_STATE_CODE,
  isExchangeStateEnabled,
  isProductId,
  isUuid,
  WAREHOUSE_CODE,
} from "@/lib/commerce";
import { custodyAccountId, custodyAccountStatement, prepareLotTransferStatements } from "@/lib/custody-ledger";
import { expireDueBuybackOffers } from "@/lib/buyback-expiry";
import { insertDeskListing } from "@/lib/demo-desk-writes";
import { eligibilityAuthorizationStatements, requireCommerceAuthorization } from "@/lib/eligibility";
import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

type StoredListing = {
  id: string;
  clientRequestId: string;
  productId: string;
  quantityListed: number;
  quantityAvailable: number;
  askUnitPriceCents: number;
  status: string;
  createdAt: string;
};

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "productId", "quantity", "askUnitPriceCents", "stateCode"]);
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    const purchasingAccount = await requirePurchasingAccount(member, payload.accountId);
    if (purchasingAccount.accountType !== "CONSUMER") {
      throw new ReviewHttpError(404, "CONSUMER_ACCOUNT_REQUIRED", "Member Exchange listings are available only to Consumer accounts.");
    }
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    if (!isProductId(payload.productId)) throw new ReviewHttpError(400, "INVALID_PRODUCT", "Select a valid stored exact SKU.");
    if (!Number.isInteger(payload.quantity) || Number(payload.quantity) < 1 || Number(payload.quantity) > 10_000) {
      throw new ReviewHttpError(400, "INVALID_QUANTITY", "List between 1 and 10,000 whole sealed boxes.");
    }
    if (!Number.isInteger(payload.askUnitPriceCents) || Number(payload.askUnitPriceCents) < 100 || Number(payload.askUnitPriceCents) > 1_000_000) {
      throw new ReviewHttpError(400, "INVALID_PRICE", "Enter a valid whole-cent asking price per sealed box.");
    }
    if (!isExchangeStateEnabled(payload.stateCode)) {
      throw new ReviewHttpError(403, "STATE_NOT_ENABLED", `The working Exchange is limited to the ${EXCHANGE_PILOT_STATE_CODE} pilot.`);
    }

    const db = getD1();
    const existing = await findListing(db, member.id, payload.clientRequestId);
    if (existing) return replayOrConflict(existing, payload, requestId);

    if (resolveRuntimeMode(getServerEnvironment()) === "DEMO") {
      const listing = await insertDeskListing({
        memberId: member.id,
        productId: String(payload.productId),
        quantity: Number(payload.quantity),
        askUnitPriceCents: Number(payload.askUnitPriceCents),
        clientRequestId: String(payload.clientRequestId),
      });
      return jsonResponse({
        listing,
        feePolicy: { commissionBps: EXCHANGE_COMMISSION_BPS, basis: "MERCHANDISE_SUBTOTAL_ONLY" },
        custody: "Vault Verified inventory remains at Four Peaks; no direct handoff is permitted.",
        simulation: true,
      }, { status: 201, headers: { "x-request-id": requestId } });
    }

    await expireDueBuybackOffers(db, { memberId: member.id });

    const id = crypto.randomUUID();
    const authorization = await requireCommerceAuthorization({
      member,
      capabilities: ["EXCHANGE_SELL"],
      productId: String(payload.productId),
      entityType: "exchange_listing",
      entityId: id,
      requestId,
      actionKeyPrefix: `exchange-listing:${id}:create`,
    });
    const reservedAccount = {
      id: custodyAccountId.exchangeReserved(id),
      accountType: "EXCHANGE_RESERVED" as const,
      warehouseCode: WAREHOUSE_CODE,
      memberId: member.id,
      entityType: "exchange_listing",
      entityId: id,
    };
    const listingGuard = { table: "exchange_listings" as const, id };
    const lotTransfer = await prepareLotTransferStatements({
      db,
      fromAccountId: custodyAccountId.memberAvailable(member.id),
      toAccountId: reservedAccount.id,
      productId: String(payload.productId),
      quantity: Number(payload.quantity),
      receivedCost: "PRESERVE",
      correlationType: "EXCHANGE_RESERVE",
      correlationId: id,
      dedupePrefix: `exchange-listing:${id}:reserve`,
      requestId,
      actorMemberId: member.id,
      guard: listingGuard,
      verifiedOnly: true,
    });
    const quantity = Number(payload.quantity);
    const price = Number(payload.askUnitPriceCents);
    const now = Math.floor(Date.now() / 1000);
    try {
      await db.batch([
        ...eligibilityAuthorizationStatements(db, authorization),
        db.prepare(`
          INSERT INTO exchange_listings (
            id, seller_member_id, client_request_id, source_consignment_id, seller_kind,
            seller_label, product_id, warehouse_code, state_code, quantity_listed,
            quantity_available, ask_unit_price_cents, commission_bps,
            verification_status, status
          )
          SELECT ?, cp.member_id, ?, NULL, 'MEMBER', tm.display_name, cp.product_id,
            ?, ?, ?, ?, ?, ?, 'VAULT_VERIFIED', 'ACTIVE'
          FROM custody_positions cp
          JOIN team_members tm ON tm.id = cp.member_id
          WHERE cp.member_id = ? AND cp.product_id = ? AND cp.status = 'AVAILABLE'
            AND ? <= cp.sealed_boxes
              - COALESCE((
                SELECT SUM(active.quantity) FROM buyback_requests active
                WHERE active.member_id = cp.member_id AND active.product_id = cp.product_id
                  AND (
                    active.status IN ('REVIEW_PENDING', 'INSPECTION_PENDING')
                    OR (active.status = 'OFFERED' AND active.offer_expires_at > ?)
                  )
              ), 0)
              - COALESCE((
                SELECT SUM(active_listing.quantity_available) FROM exchange_listings active_listing
                WHERE active_listing.seller_member_id = cp.member_id
                  AND active_listing.product_id = cp.product_id
                  AND active_listing.status = 'ACTIVE'
              ), 0)
        `).bind(
          id,
          payload.clientRequestId,
          WAREHOUSE_CODE,
          EXCHANGE_PILOT_STATE_CODE,
          quantity,
          quantity,
          price,
          EXCHANGE_COMMISSION_BPS,
          member.id,
          payload.productId,
          quantity,
          now,
        ),
        custodyAccountStatement(db, reservedAccount, listingGuard),
        ...lotTransfer.statements,
        db.prepare(`
          INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, l.seller_member_id, ?, 'CUSTODY',
            l.quantity_listed || ' sealed boxes listed · ' || p.manufacturer || ' ' || p.mpn,
            'Vault Verified · Exchange active', 'exchange_listing', l.id
          FROM exchange_listings l JOIN products p ON p.id = l.product_id WHERE l.id = ?
        `).bind(crypto.randomUUID(), `exchange-listing:${id}`, id),
      ]);
    } catch (error) {
      const raced = await findListing(db, member.id, payload.clientRequestId);
      if (raced) return replayOrConflict(raced, payload, requestId);
      throw error;
    }

    const listing = await findListingById(db, id, member.id);
    if (!listing) {
      throw new ReviewHttpError(409, "POSITION_ALREADY_RESERVED", "Those boxes were reserved by another buyback or Exchange listing before this request completed.");
    }
    return jsonResponse({
      listing,
      feePolicy: { commissionBps: EXCHANGE_COMMISSION_BPS, basis: "MERCHANDISE_SUBTOTAL_ONLY" },
      custody: "Vault Verified inventory remains at Four Peaks; no direct handoff is permitted.",
    }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

async function findListing(db: D1Database, memberId: string, clientRequestId: unknown) {
  return await db.prepare(`
    SELECT id, client_request_id AS clientRequestId, product_id AS productId,
      quantity_listed AS quantityListed, quantity_available AS quantityAvailable,
      ask_unit_price_cents AS askUnitPriceCents, status, created_at AS createdAt
    FROM exchange_listings
    WHERE seller_member_id = ? AND client_request_id = ? LIMIT 1
  `).bind(memberId, clientRequestId).first<StoredListing>();
}

async function findListingById(db: D1Database, listingId: string, memberId: string) {
  return await db.prepare(`
    SELECT id, client_request_id AS clientRequestId, product_id AS productId,
      quantity_listed AS quantityListed, quantity_available AS quantityAvailable,
      ask_unit_price_cents AS askUnitPriceCents, status, created_at AS createdAt
    FROM exchange_listings WHERE id = ? AND seller_member_id = ? LIMIT 1
  `).bind(listingId, memberId).first<StoredListing>();
}

function replayOrConflict(existing: StoredListing, payload: Record<string, unknown>, requestId: string) {
  if (existing.productId !== payload.productId
    || Number(existing.quantityListed) !== Number(payload.quantity)
    || Number(existing.askUnitPriceCents) !== Number(payload.askUnitPriceCents)) {
    throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different Exchange listing.");
  }
  return jsonResponse({
    listing: existing,
    feePolicy: { commissionBps: EXCHANGE_COMMISSION_BPS, basis: "MERCHANDISE_SUBTOTAL_ONLY" },
    custody: "Vault Verified inventory remains at Four Peaks; no direct handoff is permitted.",
  }, { headers: { "idempotent-replayed": "true", "x-request-id": requestId } });
}
