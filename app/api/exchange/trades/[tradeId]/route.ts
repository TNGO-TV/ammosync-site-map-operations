import { getD1 } from "@/db";
import { isUuid } from "@/lib/commerce";
import { exchangeReceiptForParticipant } from "@/lib/exchange-trade-response";
import {
  errorResponse,
  jsonResponse,
  requireActiveMember,
  ReviewHttpError,
} from "@/lib/review";
import { getLatestWorkflowStatus } from "@/lib/workflow-status";
import { requirePurchasingAccount } from "@/lib/commerce-audience";

export async function GET(
  request: Request,
  context: { params: Promise<{ tradeId: string }> },
) {
  const requestId = crypto.randomUUID();
  try {
    const member = await requireActiveMember();
    const accountId = new URL(request.url).searchParams.get("accountId");
    if (!accountId) {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    const purchasingAccount = await requirePurchasingAccount(member, accountId);
    const { tradeId } = await context.params;
    if (!isUuid(tradeId)) {
      throw new ReviewHttpError(400, "INVALID_TRADE", "Select a valid Exchange trade.");
    }
    const db = getD1();
    const trade = await db.prepare(`
      WITH viewer AS (SELECT ? AS account_type, ? AS member_id)
      SELECT t.id, t.listing_id AS listingId, t.product_id AS productId,
        t.quantity, t.unit_price_cents AS unitPriceCents,
        t.merchandise_subtotal_cents AS merchandiseSubtotalCents,
        t.commission_cents AS commissionCents,
        CASE WHEN viewer.account_type = 'CONSUMER' AND t.buyer_member_id = viewer.member_id
          THEN t.payment_cost_cents ELSE NULL END AS paymentCostCents,
        CASE WHEN viewer.account_type = 'CONSUMER' AND t.buyer_member_id = viewer.member_id
          THEN t.tax_cents ELSE NULL END AS taxCents,
        CASE WHEN viewer.account_type = 'CONSUMER' AND t.buyer_member_id = viewer.member_id
          THEN t.handling_cents ELSE NULL END AS handlingCents,
        CASE WHEN viewer.account_type = 'CONSUMER' AND t.buyer_member_id = viewer.member_id
          THEN NULL ELSE t.seller_proceeds_cents END AS sellerProceedsCents,
        CASE WHEN viewer.account_type = 'CONSUMER' AND t.buyer_member_id = viewer.member_id
          THEN t.total_cents ELSE NULL END AS totalCents,
        t.runtime_mode AS runtimeMode, t.business_date AS businessDate,
        t.failure_code AS failureCode, t.status, t.created_at AS createdAt,
        CASE WHEN viewer.account_type = 'CONSUMER' AND t.buyer_member_id = viewer.member_id
          THEN 'BUYER' ELSE 'SELLER' END AS participantRole,
        CASE WHEN viewer.account_type = 'CONSUMER' AND t.buyer_member_id = viewer.member_id
          THEN 'Verified seller' ELSE 'Verified buyer' END AS counterpartyLabel,
        sandbox.state AS verificationState,
        sandbox.verification_outcome AS verificationOutcome,
        CASE WHEN exception.status = 'OPEN' THEN 1 ELSE 0 END AS exceptionOpen,
        product.manufacturer, product.product_name AS productName, product.mpn
      FROM exchange_trades t
      JOIN exchange_listings listing ON listing.id = t.listing_id
      JOIN products product ON product.id = t.product_id
      LEFT JOIN dealer_consignments consignment ON consignment.id = listing.source_consignment_id
      LEFT JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = t.id
      LEFT JOIN exchange_trade_sandbox_exceptions exception ON exception.trade_id = t.id
      CROSS JOIN viewer
      WHERE t.id = ? AND ((
          viewer.account_type = 'CONSUMER'
          AND (t.buyer_member_id = viewer.member_id
            OR (listing.seller_kind = 'MEMBER' AND listing.seller_member_id = viewer.member_id))
        ) OR (
          viewer.account_type = 'DEALER' AND listing.seller_kind = 'DEALER'
          AND consignment.submitted_by_member_id = viewer.member_id
        ))
      LIMIT 1
    `).bind(
      purchasingAccount.accountType,
      member.id,
      tradeId,
    ).first();
    if (!trade) {
      throw new ReviewHttpError(404, "TRADE_NOT_FOUND", "The Exchange trade was not found.");
    }
    const typedTrade = trade as {
      participantRole: "BUYER" | "SELLER";
      status: string;
      runtimeMode: "DEMO" | "PILOT" | "PRODUCTION";
      verificationState: string | null;
    };
    const [timelineResult, receiptsResult] = await Promise.all([
      db.prepare(`
        SELECT sequence, event_type AS eventType, state, summary,
          actor_type AS actorType, occurred_at AS occurredAt
        FROM exchange_trade_timeline_events
        WHERE trade_id = ? AND visibility = 'PARTICIPANTS'
        ORDER BY sequence ASC
      `).bind(tradeId).all(),
      db.prepare(`
        SELECT audience, receipt_type AS receiptType, receipt_code AS receiptCode,
          status, merchandise_subtotal_cents AS merchandiseSubtotalCents,
          commission_cents AS commissionCents,
          CASE WHEN audience = 'SELLER'
            THEN seller_proceeds_cents ELSE NULL END AS sellerProceedsCents,
          CASE WHEN audience = 'BUYER'
            THEN buyer_total_cents ELSE NULL END AS buyerTotalCents,
          issued_at AS issuedAt
        FROM exchange_trade_receipts
        WHERE trade_id = ? AND audience = ?
        ORDER BY issued_at ASC, receipt_type ASC
      `).bind(tradeId, typedTrade.participantRole).all(),
    ]);
    const workflow = await getLatestWorkflowStatus({
      db,
      workflowType: "EXCHANGE_TRADE",
      aggregateId: tradeId,
      domainStatus: typedTrade.status,
      runtimeMode: typedTrade.runtimeMode,
    });
    const pending = typedTrade.verificationState === "FUNDS_HELD_VERIFICATION_PENDING"
      || workflow?.nextAction === "WAIT";
    return jsonResponse({
      trade: {
        ...trade,
        timeline: timelineResult.results,
        receipts: receiptsResult.results.map((receipt: Record<string, unknown>) => exchangeReceiptForParticipant(
          receipt as typeof receipt & { audience: "BUYER" | "SELLER" },
        )),
      },
      workflow: workflow ?? null,
    }, {
      status: pending ? 202 : 200,
      headers: {
        "cache-control": "private, no-store",
        ...(pending ? {
          location: `/api/exchange/trades/${tradeId}?accountId=${encodeURIComponent(accountId)}`,
          "retry-after": "2",
        } : {}),
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
