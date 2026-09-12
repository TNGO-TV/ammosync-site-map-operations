import { getD1 } from "@/db";
import { isUuid } from "@/lib/commerce";
import { custodyAccountId, custodyAccountStatement, prepareLotTransferStatements } from "@/lib/custody-ledger";
import { requirePurchasingAccount } from "@/lib/commerce-audience";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export async function POST(request: Request, context: { params: Promise<{ listingId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const { listingId } = await context.params;
    if (!isUuid(listingId)) throw new ReviewHttpError(400, "INVALID_LISTING", "Select a valid Exchange listing.");
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId"]);
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    const purchasingAccount = await requirePurchasingAccount(member, payload.accountId);
    if (purchasingAccount.accountType !== "CONSUMER") {
      throw new ReviewHttpError(404, "CONSUMER_ACCOUNT_REQUIRED", "Member Exchange listings are available only to Consumer accounts.");
    }
    if (!isUuid(payload.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");

    const db = getD1();
    const listing = await db.prepare(`
      SELECT id, status, product_id AS productId, warehouse_code AS warehouseCode,
        quantity_available AS quantityAvailable,
        EXISTS (
          SELECT 1 FROM exchange_trades trade
          WHERE trade.listing_id = exchange_listings.id AND trade.status = 'PROCESSING'
        ) AS hasProcessingTrade
      FROM exchange_listings WHERE id = ? AND seller_member_id = ? LIMIT 1
    `).bind(listingId, member.id).first<{
      id: string;
      status: string;
      productId: string;
      warehouseCode: string;
      quantityAvailable: number;
      hasProcessingTrade: number;
    }>();
    if (!listing) throw new ReviewHttpError(404, "LISTING_NOT_FOUND", "The member Exchange listing was not found.");
    if (listing.status === "CANCELLED") return jsonResponse({ listing }, { headers: { "idempotent-replayed": "true", "x-request-id": requestId } });
    if (listing.status !== "ACTIVE") throw new ReviewHttpError(409, "LISTING_NOT_CANCELLABLE", "Only an active listing can be cancelled.");
    if (Boolean(listing.hasProcessingTrade)) {
      throw new ReviewHttpError(409, "LISTING_TRADE_PROCESSING", "This listing has a payment-pending trade and cannot be cancelled yet.");
    }

    const memberAccount = {
      id: custodyAccountId.memberAvailable(member.id, listing.warehouseCode),
      accountType: "MEMBER_AVAILABLE" as const,
      warehouseCode: listing.warehouseCode,
      memberId: member.id,
    };
    const cancellationGuard = { table: "exchange_listings" as const, id: listingId, status: "CANCELLED" };
    const lotTransfer = await prepareLotTransferStatements({
      db,
      fromAccountId: custodyAccountId.exchangeReserved(listingId, listing.warehouseCode),
      toAccountId: memberAccount.id,
      productId: listing.productId,
      quantity: Number(listing.quantityAvailable),
      receivedCost: "PRESERVE",
      correlationType: "EXCHANGE_CANCEL",
      correlationId: listingId,
      dedupePrefix: `exchange-listing:${listingId}:cancel`,
      requestId,
      actorMemberId: member.id,
      guard: cancellationGuard,
    });

    try {
      await db.batch([
        db.prepare(`
          UPDATE exchange_listings
          SET status = 'CANCELLED', quantity_available = 0, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND seller_member_id = ? AND status = 'ACTIVE'
            AND NOT EXISTS (
              SELECT 1 FROM exchange_trades trade
              WHERE trade.listing_id = exchange_listings.id AND trade.status = 'PROCESSING'
            )
        `).bind(listingId, member.id),
        custodyAccountStatement(db, memberAccount, cancellationGuard),
        ...lotTransfer.statements,
        db.prepare(`
          INSERT OR IGNORE INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
          SELECT ?, ?, ?, 'CUSTODY', ?, 'Exchange listing cancelled · quantity released', 'exchange_listing', ?
          FROM exchange_listings
          WHERE id = ? AND seller_member_id = ? AND status = 'CANCELLED'
        `).bind(
          crypto.randomUUID(),
          member.id,
          `exchange-listing-cancel:${listingId}`,
          `${Number(listing.quantityAvailable)} sealed boxes`,
          listingId,
          listingId,
          member.id,
        ),
      ]);
    } catch (error) {
      const raced = await db.prepare(`
        SELECT id, status, quantity_available AS quantityAvailable, updated_at AS updatedAt
        FROM exchange_listings WHERE id = ? AND seller_member_id = ?
      `).bind(listingId, member.id).first<{ status: string }>();
      if (raced?.status === "CANCELLED") {
        return jsonResponse({ listing: raced }, {
          headers: { "idempotent-replayed": "true", "x-request-id": requestId },
        });
      }
      throw error;
    }
    const updated = await db.prepare(`
      SELECT id, status, quantity_available AS quantityAvailable, updated_at AS updatedAt
      FROM exchange_listings WHERE id = ? AND seller_member_id = ?
    `).bind(listingId, member.id).first<{ status: string }>();
    if (updated?.status !== "CANCELLED") {
      const processing = await db.prepare(`
        SELECT 1 AS present FROM exchange_trades
        WHERE listing_id = ? AND status = 'PROCESSING' LIMIT 1
      `).bind(listingId).first();
      if (processing) {
        throw new ReviewHttpError(409, "LISTING_TRADE_PROCESSING", "This listing has a payment-pending trade and cannot be cancelled yet.");
      }
      throw new ReviewHttpError(409, "LISTING_CHANGED", "The listing changed before cancellation could complete.");
    }
    return jsonResponse({ listing: updated }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
