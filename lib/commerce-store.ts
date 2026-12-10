import { getD1 } from "@/db";
import type {
  DealerConsignment,
  ExchangeListing,
  ExchangeTrade,
} from "@/app/vault-exchange";
import {
  calculateAverageCostCents,
  EXCHANGE_COMMISSION_BPS,
  EXCHANGE_PILOT_STATE_CODE,
  MERCHANT_ID,
  parseJsonArray,
  percentChange,
  type MarketDriver,
} from "@/lib/commerce";
import { DEMO_LOT_FIXTURE_VERSION, ensureDemoLotFoundation } from "@/lib/custody-ledger";
import { expireDueBuybackOffers } from "@/lib/buyback-expiry";
import {
  dealerConsignmentForParticipant,
  exchangeReceiptForParticipant,
} from "@/lib/exchange-trade-response";
import {
  IntegrationConfigurationError,
  resolveRuntimeMode,
  type RuntimeMode,
} from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import type { CommerceAudience, PurchasingContext } from "@/lib/commerce-audience";
import { listGroupBuyCampaigns } from "@/lib/group-buy-store";

type ProductRow = {
  id: string;
  manufacturer: string;
  productName: string;
  caliber: string;
  specification: string;
  packSize: number;
  mpn: string;
  tone: "AMBER" | "IVORY" | "GRAPHITE";
  offerPriceCents: number;
  offerId: string;
  offerAudience: CommerceAudience;
  minimumBoxes: number;
  quantityIncrementBoxes: number;
  maximumBoxes: number;
  displayUnit: "BOX" | "CASE" | "PALLET";
  boxesPerDisplayUnit: number;
  fulfillmentSummary: string;
  leadTimeSummary: string;
  inventoryBoxes: number;
  warehouseCode: string;
  indexPriceCents: number;
  lowPriceCents: number;
  highPriceCents: number;
  previousIndexCents: number;
  sourceCount: number;
  eligibleSourceCount: number;
  marketConfidencePct: number;
  observedAt: string;
  methodVersion: string;
  marketDataMode: "SEEDED_DEMO" | "MONITORED_MARKET";
  forecast7dCents: number;
  forecast7dLowCents: number;
  forecast7dHighCents: number;
  shortage7dPct: number;
  confidence7dPct: number;
  forecast30dCents: number;
  forecast30dLowCents: number;
  forecast30dHighCents: number;
  shortage30dPct: number;
  confidence30dPct: number;
  forecast90dCents: number;
  forecast90dLowCents: number;
  forecast90dHighCents: number;
  shortage90dPct: number;
  confidence90dPct: number;
  trend: "EASING" | "STABLE" | "TIGHTENING";
  driversJson: string;
  sourceHealthJson: string;
  narrative: string;
  generatedAt: string;
  dataCutoffAt: string;
  modelVersion: string;
  outlookDataMode: "SEEDED_DEMO" | "MONITORED_MARKET";
};

type MerchantRow = {
  id: string;
  legalName: string;
  status: string;
  warehouseCode: string;
  warehouseName: string;
  stateCode: string;
};

type PositionRow = {
  productId: string;
  sealedBoxes: number;
  totalCostCents: number;
  status: string;
  manufacturer: string;
  productName: string;
  caliber: string;
  specification: string;
  packSize: number;
  mpn: string;
  indexPriceCents: number;
  buybackReservedBoxes: number;
  exchangeReservedBoxes: number;
};

type ActivityRow = {
  id: string;
  category: string;
  detail: string;
  state: string;
  entityType: string;
  entityId: string;
  createdAt: string;
};

type RecentOrderRow = {
  id: string;
  quoteId: string;
  productId: string;
  quantity: number;
  fulfillment: "STORAGE" | "PICKUP";
  amountCents: number;
  paymentMethod: "PAYMENTCO" | "AMMOSYNC_CREDIT";
  runtimeMode: RuntimeMode;
  businessDate: string;
  status: string;
  paymentAuthorizationRef: string | null;
  paymentCaptureRef: string | null;
  warehouseHoldRef: string | null;
  failureCode: string | null;
  createdAt: string;
  manufacturer: string;
  mpn: string;
};

type BuybackRow = {
  id: string;
  memberId?: string;
  memberDisplayName?: string;
  productId: string;
  quantity: number;
  indicativeUnitPriceCents: number;
  indicativeTotalCents: number;
  offerUnitPriceCents: number | null;
  offerTotalCents: number | null;
  offerExpiresAt: number | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  settlementMethod: "AMMOSYNC_CREDIT" | "CASH_PAYOUT" | null;
  acceptedAt: string | null;
  inspectionNote: string | null;
  inspectedAt: string | null;
  status: "REVIEW_PENDING" | "OFFERED" | "INSPECTION_PENDING" | "SETTLED" | "PAYOUT_SCHEDULED" | "DECLINED" | "CANCELLED" | "EXPIRED";
  createdAt: string;
  manufacturer: string;
  productName: string;
  mpn: string;
  settlementStatus: "CREDIT_AVAILABLE" | "CASH_PENDING" | "CASH_AVAILABLE" | null;
  settlementAmountCents: number | null;
  cashDelayDays: number | null;
  scheduledReleaseAt: number | null;
  provider: string | null;
  providerReference: string | null;
  releasedAt: string | null;
};

type BalanceRow = {
  storeCreditAvailableCents: number;
  cashPendingCents: number;
  cashAvailableCents: number;
  updatedAt: string | null;
};

type ValueLedgerRow = {
  id: string;
  buybackId: string | null;
  settlementId: string | null;
  orderId: string | null;
  entryType: string;
  bucket: string;
  amountDeltaCents: number;
  createdAt: string;
};

type ExchangeTradeRow = Omit<ExchangeTrade, "timeline" | "receipts">;
type ExchangeTimelineRow = ExchangeTrade["timeline"][number] & { tradeId: string };
type ExchangeReceiptRow = ExchangeTrade["receipts"][number] & { tradeId: string };
type StoredDealerConsignment = DealerConsignment & { operationsNote?: string | null };
type ExchangeOperationsException = {
  tradeId: string;
  failureCode: string;
  safeSummary: string;
  detectedAt: number;
  quantity: number;
  manufacturer: string;
  productName: string;
  mpn: string;
};

type OfferTierRow = {
  offerId: string;
  sequence: number;
  minimumBoxes: number;
  maximumBoxes: number | null;
  quantityIncrementBoxes: number;
  pricePerBoxCents: number;
};

async function ensureDemoExchangeFixture(): Promise<void> {
  const db = getD1();
  const fixture = await db.prepare(`
    SELECT
      EXISTS(SELECT 1 FROM team_members WHERE id = 'usr_exchange_fixture')
      + EXISTS(SELECT 1 FROM dealer_consignments WHERE id = '44444444-4444-4444-8444-444444444444')
      + EXISTS(SELECT 1 FROM exchange_listings WHERE id = '55555555-5555-4555-8555-555555555555')
      AS readyCount
  `).first<{ readyCount: number }>();
  if (Number(fixture?.readyCount) === 3) return;
  await db.batch([
    db.prepare(`
      INSERT OR IGNORE INTO team_members (id, email, display_name, role, status)
      VALUES ('usr_exchange_fixture', 'exchange-fixture@ammosync.invalid', 'Exchange fixture intake', 'CUSTOMER', 'ACTIVE')
    `),
    db.prepare(`
      INSERT OR IGNORE INTO dealer_consignments (
        id, submitted_by_member_id, client_request_id, dealer_display_name, product_id,
        warehouse_code, state_code, quantity, ask_unit_price_cents, status,
        operations_note, created_at, updated_at
      ) VALUES (
        '44444444-4444-4444-8444-444444444444', 'usr_exchange_fixture',
        'seed-consignment-v1', 'Copper State Sporting Goods', 'norma-620340050',
        'FP-AZ-01', 'AZ', 5000, 1325, 'LISTED',
        'Synthetic Vault Verified inventory for TC-E2E-002.',
        '2026-08-27 16:00:00', '2026-08-27 16:00:00'
      )
    `),
    db.prepare(`
      INSERT OR IGNORE INTO exchange_listings (
        id, seller_member_id, client_request_id, source_consignment_id, seller_kind, seller_label,
        product_id, warehouse_code, state_code, quantity_listed, quantity_available,
        ask_unit_price_cents, commission_bps, verification_status, status, created_at, updated_at
      ) VALUES (
        '55555555-5555-4555-8555-555555555555', NULL, 'seed-dealer-listing-v1',
        '44444444-4444-4444-8444-444444444444', 'DEALER', 'Copper State Sporting Goods',
        'norma-620340050', 'FP-AZ-01', 'AZ', 5000, 5000, 1325, 300,
        'VAULT_VERIFIED', 'ACTIVE', '2026-08-27 16:00:00', '2026-08-27 16:00:00'
      )
    `),
  ]);
}

export async function ensureDemoAccount(memberId: string): Promise<void> {
  const db = getD1();
  const existing = await db.prepare(`
    SELECT fixture_version AS fixtureVersion
    FROM demo_accounts WHERE member_id = ? LIMIT 1
  `).bind(memberId).first<{ fixtureVersion: string }>();
  if (existing?.fixtureVersion === DEMO_LOT_FIXTURE_VERSION) return;
  if (!existing) await db.batch([
    db.prepare(`
      INSERT OR IGNORE INTO member_balances (
        member_id, store_credit_available_cents, cash_pending_cents, cash_available_cents
      ) VALUES (?, 0, 0, 0)
    `).bind(memberId),
    db.prepare(`
      INSERT OR IGNORE INTO custody_positions (member_id, product_id, sealed_boxes, total_cost_cents, status)
      VALUES (?, 'federal-ae9ap', 24, 33672, 'AVAILABLE')
    `).bind(memberId),
    db.prepare(`
      INSERT OR IGNORE INTO custody_positions (member_id, product_id, sealed_boxes, total_cost_cents, status)
      VALUES (?, 'winchester-q3131a', 30, 31800, 'AVAILABLE')
    `).bind(memberId),
    db.prepare(`
      INSERT OR IGNORE INTO custody_movements (id, member_id, product_id, order_id, movement_type, quantity_delta, warehouse_code)
      VALUES (?, ?, 'federal-ae9ap', NULL, 'OPENING_BALANCE', 24, 'FP-AZ-01')
    `).bind(`demo-pos-federal-${memberId}`, memberId),
    db.prepare(`
      INSERT OR IGNORE INTO custody_movements (id, member_id, product_id, order_id, movement_type, quantity_delta, warehouse_code)
      VALUES (?, ?, 'winchester-q3131a', NULL, 'OPENING_BALANCE', 30, 'FP-AZ-01')
    `).bind(`demo-pos-winchester-${memberId}`, memberId),
    db.prepare(`
      INSERT OR IGNORE INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id, created_at)
      VALUES (?, ?, 'demo-opening-position', 'CUSTODY', 'Opening test portfolio loaded · 54 sealed boxes', 'Verified', 'demo_account', ?, '2026-08-22 17:58:00')
    `).bind(`demo-activity-position-${memberId}`, memberId, memberId),
    db.prepare(`
      INSERT OR IGNORE INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id, created_at)
      VALUES (?, ?, 'demo-market-refresh', 'MARKET', 'Exact-SKU market and outlook fixtures loaded', 'Seeded demo', 'market_fixture', 'forecast-demo-v1', '2026-08-22 18:34:00')
    `).bind(`demo-activity-market-${memberId}`, memberId),
    db.prepare(`
      INSERT OR IGNORE INTO demo_accounts (member_id, fixture_version)
      VALUES (?, 'commerce-fixture-v1')
    `).bind(memberId),
  ]);
  await ensureDemoLotFoundation(memberId);
}

export async function getCommerceModel(memberId: string, purchasingAccount: PurchasingContext) {
  const runtimeMode = resolveRuntimeMode(getServerEnvironment());
  if (runtimeMode === "DEMO") {
    await ensureDemoExchangeFixture();
    if (purchasingAccount.accountType === "CONSUMER") await ensureDemoAccount(memberId);
  }
  const db = getD1();
  const now = Math.floor(Date.now() / 1000);
  if (purchasingAccount.accountType === "CONSUMER") {
    await expireDueBuybackOffers(db, { now });
  }

  const [
    merchant,
    productsResult,
    offerTiersResult,
    positionsResult,
    activityResult,
    ordersResult,
    buybacksResult,
    balances,
    ledgerResult,
    operatorRecord,
    operationsQueueResult,
    exchangeListingsResult,
    exchangeTradesResult,
    exchangeTimelineResult,
    exchangeReceiptsResult,
    consignmentsResult,
    operationsConsignmentsResult,
    operationsExchangeExceptionsResult,
    groupBuys,
  ] = await Promise.all([
    db.prepare(`
      SELECT ma.id, ma.legal_name AS legalName, ma.status, w.code AS warehouseCode, w.name AS warehouseName, w.state_code AS stateCode
      FROM merchant_accounts ma
      JOIN warehouses w ON w.merchant_id = ma.id AND w.status = 'ACTIVE'
      WHERE ma.id = ? AND ma.status = 'ACTIVE'
      LIMIT 1
    `).bind(MERCHANT_ID).first<MerchantRow>(),
    db.prepare(`
      SELECT
        p.id, p.manufacturer, p.product_name AS productName, p.caliber, p.specification,
        p.pack_size AS packSize, p.mpn, p.tone,
        offer.id AS offerId, offer.audience AS offerAudience,
        offer.price_per_box_cents AS offerPriceCents,
        offer.minimum_boxes AS minimumBoxes,
        offer.quantity_increment_boxes AS quantityIncrementBoxes,
        offer.maximum_boxes AS maximumBoxes,
        offer.display_unit AS displayUnit,
        offer.boxes_per_display_unit AS boxesPerDisplayUnit,
        offer.fulfillment_summary AS fulfillmentSummary,
        offer.lead_time_summary AS leadTimeSummary,
        ib.available_boxes AS inventoryBoxes, ib.warehouse_code AS warehouseCode,
        ms.index_price_cents AS indexPriceCents, ms.low_price_cents AS lowPriceCents,
        ms.high_price_cents AS highPriceCents, ms.previous_index_cents AS previousIndexCents,
        ms.source_count AS sourceCount, ms.eligible_source_count AS eligibleSourceCount,
        ms.confidence_pct AS marketConfidencePct, ms.observed_at AS observedAt,
        ms.method_version AS methodVersion, ms.data_mode AS marketDataMode,
        mo.forecast_7d_cents AS forecast7dCents, mo.forecast_7d_low_cents AS forecast7dLowCents,
        mo.forecast_7d_high_cents AS forecast7dHighCents, mo.shortage_7d_pct AS shortage7dPct,
        mo.confidence_7d_pct AS confidence7dPct,
        mo.forecast_30d_cents AS forecast30dCents, mo.forecast_30d_low_cents AS forecast30dLowCents,
        mo.forecast_30d_high_cents AS forecast30dHighCents, mo.shortage_30d_pct AS shortage30dPct,
        mo.confidence_30d_pct AS confidence30dPct,
        mo.forecast_90d_cents AS forecast90dCents, mo.forecast_90d_low_cents AS forecast90dLowCents,
        mo.forecast_90d_high_cents AS forecast90dHighCents, mo.shortage_90d_pct AS shortage90dPct,
        mo.confidence_90d_pct AS confidence90dPct, mo.trend, mo.drivers_json AS driversJson,
        mo.source_health_json AS sourceHealthJson, mo.narrative, mo.generated_at AS generatedAt,
        mo.data_cutoff_at AS dataCutoffAt, mo.model_version AS modelVersion, mo.data_mode AS outlookDataMode
      FROM products p
      JOIN inventory_balances ib ON ib.product_id = p.id AND ib.merchant_id = ?
      JOIN commerce_offers offer ON offer.product_id = p.id
        AND offer.merchant_id = ib.merchant_id
        AND offer.audience = ?
        AND offer.runtime_mode = ?
        AND offer.status = 'ACTIVE'
        AND offer.starts_at <= ?
        AND (offer.ends_at IS NULL OR offer.ends_at > ?)
      JOIN market_snapshots ms ON ms.id = (
        SELECT latest.id FROM market_snapshots latest
        WHERE latest.product_id = p.id AND latest.data_mode = 'SEEDED_DEMO'
        ORDER BY latest.observed_at DESC LIMIT 1
      )
      JOIN market_outlooks mo ON mo.id = (
        SELECT latest.id FROM market_outlooks latest
        WHERE latest.product_id = p.id AND latest.data_mode = 'SEEDED_DEMO'
        ORDER BY latest.generated_at DESC, latest.id DESC LIMIT 1
      )
      WHERE p.status = 'ACTIVE'
      ORDER BY CASE p.id
        WHEN 'norma-620340050' THEN 1
        WHEN 'norma-620240050' THEN 2
        WHEN 'federal-ae9ap' THEN 3
        WHEN 'winchester-q3131a' THEN 4
        WHEN 'cci-0030' THEN 5
        ELSE 99 END, p.id ASC
    `).bind(MERCHANT_ID, purchasingAccount.accountType, runtimeMode, now, now).all<ProductRow>(),
    db.prepare(`
      SELECT tier.offer_id AS offerId, tier.sequence,
        tier.minimum_boxes AS minimumBoxes, tier.maximum_boxes AS maximumBoxes,
        tier.quantity_increment_boxes AS quantityIncrementBoxes,
        tier.price_per_box_cents AS pricePerBoxCents
      FROM commerce_offer_tiers tier
      JOIN commerce_offers offer ON offer.id = tier.offer_id
      WHERE offer.audience = ? AND offer.runtime_mode = ?
        AND offer.status = 'ACTIVE' AND offer.starts_at <= ?
        AND (offer.ends_at IS NULL OR offer.ends_at > ?)
      ORDER BY tier.offer_id, tier.sequence
    `).bind(purchasingAccount.accountType, runtimeMode, now, now).all<OfferTierRow>(),
    db.prepare(`
      SELECT cp.product_id AS productId, cp.sealed_boxes AS sealedBoxes,
        cp.total_cost_cents AS totalCostCents, cp.status,
        p.manufacturer, p.product_name AS productName, p.caliber, p.specification,
        p.pack_size AS packSize, p.mpn,
        ms.index_price_cents AS indexPriceCents,
        COALESCE((
          SELECT SUM(active.quantity) FROM buyback_requests active
          WHERE active.member_id = cp.member_id AND active.product_id = cp.product_id
            AND (
              active.status IN ('REVIEW_PENDING', 'INSPECTION_PENDING')
              OR (active.status = 'OFFERED' AND active.offer_expires_at > CAST(strftime('%s','now') AS INTEGER))
            )
        ), 0) AS buybackReservedBoxes,
        COALESCE((
          SELECT SUM(listing.quantity_available) FROM exchange_listings listing
          WHERE listing.seller_member_id = cp.member_id AND listing.product_id = cp.product_id
            AND listing.status = 'ACTIVE'
        ), 0) AS exchangeReservedBoxes
      FROM custody_positions cp
      JOIN products p ON p.id = cp.product_id
      JOIN market_snapshots ms ON ms.id = (
        SELECT latest.id FROM market_snapshots latest
        WHERE latest.product_id = p.id AND latest.data_mode = 'SEEDED_DEMO'
        ORDER BY latest.observed_at DESC LIMIT 1
      )
      WHERE cp.member_id = ? AND ? = 'CONSUMER' AND cp.sealed_boxes > 0
      ORDER BY cp.updated_at DESC, cp.product_id ASC
    `).bind(memberId, purchasingAccount.accountType).all<PositionRow>(),
    db.prepare(`
      SELECT activity.id, activity.category, activity.detail, activity.state,
        activity.entity_type AS entityType, activity.entity_id AS entityId,
        activity.created_at AS createdAt
      FROM activity_events activity
      WHERE activity.member_id = ? AND (
        (? = 'CONSUMER' AND (
          activity.entity_type IN ('demo_account', 'market_fixture', 'buyback', 'exchange_listing', 'exchange_trade')
          OR (activity.entity_type = 'quote' AND EXISTS (
            SELECT 1 FROM commerce_quotes quote
            WHERE quote.id = activity.entity_id AND (
              (quote.purchasing_account_id = ? AND quote.audience = 'CONSUMER')
              OR (quote.purchasing_account_id IS NULL AND quote.audience IS NULL)
            )
          ))
          OR (activity.entity_type = 'order' AND EXISTS (
            SELECT 1 FROM commerce_orders commerce_order
            JOIN commerce_quotes quote ON quote.id = commerce_order.quote_id
            WHERE commerce_order.id = activity.entity_id AND (
              (quote.purchasing_account_id = ? AND quote.audience = 'CONSUMER')
              OR (quote.purchasing_account_id IS NULL AND quote.audience IS NULL)
            )
          ))
        ))
        OR (? = 'DEALER' AND (
          activity.entity_type = 'dealer_consignment'
          OR (activity.entity_type = 'quote' AND EXISTS (
            SELECT 1 FROM commerce_quotes quote
            WHERE quote.id = activity.entity_id
              AND quote.purchasing_account_id = ? AND quote.audience = 'DEALER'
          ))
          OR (activity.entity_type = 'order' AND EXISTS (
            SELECT 1 FROM commerce_orders commerce_order
            JOIN commerce_quotes quote ON quote.id = commerce_order.quote_id
            WHERE commerce_order.id = activity.entity_id
              AND quote.purchasing_account_id = ? AND quote.audience = 'DEALER'
          ))
        ))
      )
      ORDER BY activity.created_at DESC, activity.id DESC
      LIMIT 40
    `).bind(
      memberId,
      purchasingAccount.accountType,
      purchasingAccount.accountId,
      purchasingAccount.accountId,
      purchasingAccount.accountType,
      purchasingAccount.accountId,
      purchasingAccount.accountId,
    ).all<ActivityRow>(),
    db.prepare(`
      SELECT o.id, o.quote_id AS quoteId, o.product_id AS productId, o.quantity, o.fulfillment,
        o.amount_cents AS amountCents, o.payment_method AS paymentMethod,
        o.runtime_mode AS runtimeMode, o.business_date AS businessDate,
        o.status, o.payment_authorization_ref AS paymentAuthorizationRef,
        o.payment_capture_ref AS paymentCaptureRef,
        o.warehouse_hold_ref AS warehouseHoldRef,
        o.failure_code AS failureCode,
        o.created_at AS createdAt, p.manufacturer, p.mpn
      FROM commerce_orders o
      JOIN products p ON p.id = o.product_id
      JOIN commerce_quotes q ON q.id = o.quote_id
      WHERE o.member_id = ? AND (
        (q.purchasing_account_id = ? AND q.audience = ?)
        OR (? = 'CONSUMER' AND q.purchasing_account_id IS NULL AND q.audience IS NULL)
      )
      ORDER BY o.created_at DESC
      LIMIT 12
    `).bind(
      memberId,
      purchasingAccount.accountId,
      purchasingAccount.accountType,
      purchasingAccount.accountType,
    ).all<RecentOrderRow>(),
    db.prepare(`
      SELECT b.id, b.product_id AS productId, b.quantity,
        b.indicative_unit_price_cents AS indicativeUnitPriceCents,
        b.indicative_total_cents AS indicativeTotalCents,
        b.offer_unit_price_cents AS offerUnitPriceCents,
        b.offer_total_cents AS offerTotalCents, b.offer_expires_at AS offerExpiresAt,
        b.review_note AS reviewNote, b.reviewed_at AS reviewedAt,
        b.settlement_method AS settlementMethod, b.accepted_at AS acceptedAt,
        b.inspection_note AS inspectionNote, b.inspected_at AS inspectedAt,
        b.status, b.created_at AS createdAt, b.updated_at AS updatedAt,
        p.manufacturer, p.product_name AS productName, p.mpn,
        bs.id AS settlementId, bs.status AS settlementStatus,
        bs.amount_cents AS settlementAmountCents, bs.cash_delay_days AS cashDelayDays,
        bs.scheduled_release_at AS scheduledReleaseAt, bs.provider,
        bs.provider_reference AS providerReference, bs.released_at AS releasedAt
      FROM buyback_requests b
      JOIN products p ON p.id = b.product_id
      LEFT JOIN buyback_settlements bs ON bs.buyback_id = b.id
      WHERE b.member_id = ? AND ? = 'CONSUMER'
      ORDER BY b.created_at DESC
      LIMIT 12
    `).bind(memberId, purchasingAccount.accountType).all<BuybackRow>(),
    db.prepare(`
      SELECT store_credit_available_cents AS storeCreditAvailableCents,
        cash_pending_cents AS cashPendingCents, cash_available_cents AS cashAvailableCents,
        updated_at AS updatedAt
      FROM member_balances WHERE member_id = ? AND ? = 'CONSUMER' LIMIT 1
    `).bind(memberId, purchasingAccount.accountType).first<BalanceRow>(),
    db.prepare(`
      SELECT id, buyback_id AS buybackId, settlement_id AS settlementId, order_id AS orderId,
        entry_type AS entryType, bucket, amount_delta_cents AS amountDeltaCents,
        created_at AS createdAt
      FROM value_ledger_entries
      WHERE member_id = ? AND ? = 'CONSUMER'
      ORDER BY created_at DESC, id DESC LIMIT 30
    `).bind(memberId, purchasingAccount.accountType).all<ValueLedgerRow>(),
    db.prepare(`
      SELECT role FROM team_members WHERE id = ? AND status = 'ACTIVE' LIMIT 1
    `).bind(memberId).first<{ role: "CUSTOMER" | "OPERATIONS" }>(),
    db.prepare(`
      SELECT b.id, b.member_id AS memberId, tm.display_name AS memberDisplayName,
        b.product_id AS productId, b.quantity, b.status,
        b.indicative_unit_price_cents AS indicativeUnitPriceCents,
        b.indicative_total_cents AS indicativeTotalCents,
        b.offer_unit_price_cents AS offerUnitPriceCents,
        b.offer_total_cents AS offerTotalCents, b.offer_expires_at AS offerExpiresAt,
        b.review_note AS reviewNote, b.reviewed_at AS reviewedAt,
        b.settlement_method AS settlementMethod, b.accepted_at AS acceptedAt,
        b.inspection_note AS inspectionNote, b.inspected_at AS inspectedAt,
        b.created_at AS createdAt,
        p.manufacturer, p.product_name AS productName, p.mpn,
        bs.status AS settlementStatus, bs.amount_cents AS settlementAmountCents,
        bs.cash_delay_days AS cashDelayDays,
        bs.scheduled_release_at AS scheduledReleaseAt, bs.provider,
        bs.provider_reference AS providerReference, bs.released_at AS releasedAt
      FROM buyback_requests b
      JOIN team_members tm ON tm.id = b.member_id
      JOIN products p ON p.id = b.product_id
      LEFT JOIN buyback_settlements bs ON bs.buyback_id = b.id
      WHERE b.status IN ('REVIEW_PENDING', 'OFFERED', 'INSPECTION_PENDING', 'PAYOUT_SCHEDULED', 'SETTLED')
        AND ? = 'CONSUMER'
        AND EXISTS (
          SELECT 1 FROM team_members operator
          WHERE operator.id = ? AND operator.role = 'OPERATIONS' AND operator.status = 'ACTIVE'
        )
      ORDER BY CASE b.status
        WHEN 'REVIEW_PENDING' THEN 1
        WHEN 'INSPECTION_PENDING' THEN 2
        WHEN 'PAYOUT_SCHEDULED' THEN 3
        WHEN 'OFFERED' THEN 4
        ELSE 5 END, b.created_at ASC
      LIMIT 50
    `).bind(purchasingAccount.accountType, memberId).all<BuybackRow>(),
    db.prepare(`
      WITH viewer AS (SELECT ? AS account_type, ? AS member_id)
      SELECT l.id,
        CASE
          WHEN (viewer.account_type = 'CONSUMER' AND l.seller_kind = 'MEMBER'
              AND l.seller_member_id = viewer.member_id)
            OR (viewer.account_type = 'DEALER' AND l.seller_kind = 'DEALER'
              AND c.submitted_by_member_id = viewer.member_id)
          THEN 'Your listing'
          ELSE 'Verified counterparty'
        END AS counterpartyLabel,
        CASE
          WHEN (viewer.account_type = 'CONSUMER' AND l.seller_kind = 'MEMBER'
              AND l.seller_member_id = viewer.member_id)
            OR (viewer.account_type = 'DEALER' AND l.seller_kind = 'DEALER'
              AND c.submitted_by_member_id = viewer.member_id)
          THEN 1 ELSE 0
        END AS ownedByMe,
        CASE
          WHEN viewer.account_type = 'CONSUMER'
            AND l.seller_kind = 'MEMBER' AND l.seller_member_id IS NOT NULL
            AND l.seller_member_id <> viewer.member_id
            AND COALESCE((
              SELECT SUM(balance.sealed_boxes)
              FROM custody_lot_balances balance
              JOIN custody_accounts account ON account.id = balance.account_id
              JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
              WHERE account.account_type = 'EXCHANGE_RESERVED'
                AND account.entity_type = 'exchange_listing' AND account.entity_id = l.id
                AND balance.sealed_boxes > 0
                AND COALESCE((
                  SELECT event.verification_status
                  FROM sealed_inventory_lot_events event
                  WHERE event.lot_id = lot.id
                  ORDER BY event.sequence DESC LIMIT 1
                ), lot.verification_status) = 'VERIFIED'
            ), 0) >= l.quantity_available
          THEN 1 ELSE 0
        END AS privateTradeEligible,
        l.product_id AS productId, 'AmmoSync Vault · Arizona' AS custodyLabel,
        l.quantity_listed AS quantityListed,
        l.quantity_available AS quantityAvailable, l.ask_unit_price_cents AS askUnitPriceCents,
        l.commission_bps AS commissionBps, l.verification_status AS verificationStatus,
        l.status, l.created_at AS createdAt, l.updated_at AS updatedAt,
        p.manufacturer, p.product_name AS productName, p.caliber, p.specification,
        p.pack_size AS packSize, p.mpn, ms.index_price_cents AS indexPriceCents
      FROM exchange_listings l
      JOIN products p ON p.id = l.product_id
      LEFT JOIN dealer_consignments c ON c.id = l.source_consignment_id
      CROSS JOIN viewer
      JOIN market_snapshots ms ON ms.id = (
        SELECT latest.id FROM market_snapshots latest
        WHERE latest.product_id = l.product_id AND latest.data_mode = 'SEEDED_DEMO'
        ORDER BY latest.observed_at DESC LIMIT 1
      )
      WHERE (
          (viewer.account_type = 'CONSUMER' AND l.seller_kind IN ('MEMBER', 'DEALER'))
          OR (viewer.account_type = 'DEALER' AND l.seller_kind = 'DEALER')
        ) AND (
          (l.status = 'ACTIVE' AND l.quantity_available > 0)
          OR (viewer.account_type = 'CONSUMER' AND l.seller_kind = 'MEMBER'
            AND l.seller_member_id = viewer.member_id)
          OR (viewer.account_type = 'DEALER' AND l.seller_kind = 'DEALER'
            AND c.submitted_by_member_id = viewer.member_id)
        )
      ORDER BY CASE WHEN l.status = 'ACTIVE' THEN 0 ELSE 1 END,
        CASE
          WHEN (viewer.account_type = 'CONSUMER' AND l.seller_member_id = viewer.member_id)
            OR (viewer.account_type = 'DEALER' AND c.submitted_by_member_id = viewer.member_id)
          THEN 0 ELSE 1
        END,
        l.ask_unit_price_cents ASC, l.created_at DESC
      LIMIT 60
    `).bind(purchasingAccount.accountType, memberId).all<ExchangeListing>(),
    db.prepare(`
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
        CASE
          WHEN exception.status = 'OPEN' THEN 'Automated exception · custody safely held'
          WHEN sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING' THEN 'Automated checks in progress'
          WHEN sandbox.state = 'SETTLED' THEN 'Automatically verified and settled'
          WHEN sandbox.state = 'FAILED_RELEASED' THEN 'Exception resolved · hold released'
          WHEN sandbox.state = 'CANCELLED' THEN 'Cancelled · hold released'
          ELSE CASE WHEN t.status = 'ALLOCATED' THEN 'Completed test trade' ELSE t.status END
        END AS stageLabel,
        CASE WHEN exception.status = 'OPEN' THEN 1 ELSE 0 END AS exceptionOpen,
        p.manufacturer, p.product_name AS productName, p.mpn
      FROM exchange_trades t
      JOIN exchange_listings l ON l.id = t.listing_id
      JOIN products p ON p.id = t.product_id
      LEFT JOIN dealer_consignments c ON c.id = l.source_consignment_id
      LEFT JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = t.id
      LEFT JOIN exchange_trade_sandbox_exceptions exception ON exception.trade_id = t.id
      CROSS JOIN viewer
      WHERE (
          viewer.account_type = 'CONSUMER'
          AND (t.buyer_member_id = viewer.member_id
            OR (l.seller_kind = 'MEMBER' AND l.seller_member_id = viewer.member_id))
        ) OR (
          viewer.account_type = 'DEALER' AND l.seller_kind = 'DEALER'
          AND c.submitted_by_member_id = viewer.member_id
        )
      ORDER BY t.created_at DESC, t.id DESC LIMIT 20
    `).bind(purchasingAccount.accountType, memberId).all<ExchangeTradeRow>(),
    db.prepare(`
      WITH viewer AS (SELECT ? AS account_type, ? AS member_id)
      SELECT event.trade_id AS tradeId, event.sequence, event.event_type AS eventType,
        event.state, event.summary, event.actor_type AS actorType,
        event.occurred_at AS occurredAt
      FROM exchange_trade_timeline_events event
      JOIN exchange_trades trade ON trade.id = event.trade_id
      JOIN exchange_listings listing ON listing.id = trade.listing_id
      LEFT JOIN dealer_consignments consignment ON consignment.id = listing.source_consignment_id
      CROSS JOIN viewer
      WHERE event.visibility = 'PARTICIPANTS'
        AND ((
            viewer.account_type = 'CONSUMER'
            AND (trade.buyer_member_id = viewer.member_id
              OR (listing.seller_kind = 'MEMBER'
                AND listing.seller_member_id = viewer.member_id))
          ) OR (
            viewer.account_type = 'DEALER' AND listing.seller_kind = 'DEALER'
            AND consignment.submitted_by_member_id = viewer.member_id
          ))
      ORDER BY event.sequence ASC
    `).bind(purchasingAccount.accountType, memberId).all<ExchangeTimelineRow>(),
    db.prepare(`
      WITH viewer AS (SELECT ? AS account_type, ? AS member_id)
      SELECT receipt.trade_id AS tradeId, receipt.audience,
        receipt.receipt_type AS receiptType, receipt.receipt_code AS receiptCode,
        receipt.status, receipt.merchandise_subtotal_cents AS merchandiseSubtotalCents,
        receipt.commission_cents AS commissionCents,
        CASE WHEN receipt.audience = 'SELLER'
          THEN receipt.seller_proceeds_cents ELSE NULL END AS sellerProceedsCents,
        CASE WHEN receipt.audience = 'BUYER'
          THEN receipt.buyer_total_cents ELSE NULL END AS buyerTotalCents,
        receipt.issued_at AS issuedAt
      FROM exchange_trade_receipts receipt
      JOIN exchange_trades trade ON trade.id = receipt.trade_id
      JOIN exchange_listings listing ON listing.id = trade.listing_id
      LEFT JOIN dealer_consignments consignment ON consignment.id = listing.source_consignment_id
      CROSS JOIN viewer
      WHERE (
          viewer.account_type = 'CONSUMER'
          AND ((trade.buyer_member_id = viewer.member_id AND receipt.audience = 'BUYER')
            OR (listing.seller_kind = 'MEMBER'
              AND listing.seller_member_id = viewer.member_id
              AND receipt.audience = 'SELLER'))
        ) OR (
          viewer.account_type = 'DEALER' AND listing.seller_kind = 'DEALER'
          AND consignment.submitted_by_member_id = viewer.member_id
          AND receipt.audience = 'SELLER'
        )
      ORDER BY receipt.issued_at ASC, receipt.receipt_type ASC
    `).bind(purchasingAccount.accountType, memberId).all<ExchangeReceiptRow>(),
    db.prepare(`
      SELECT c.id, c.dealer_display_name AS dealerDisplayName, c.product_id AS productId,
        c.warehouse_code AS warehouseCode, c.state_code AS stateCode, c.quantity,
        c.ask_unit_price_cents AS askUnitPriceCents, c.status,
        c.created_at AS createdAt, c.updated_at AS updatedAt,
        p.manufacturer, p.product_name AS productName, p.mpn
      FROM dealer_consignments c
      JOIN products p ON p.id = c.product_id
      WHERE c.submitted_by_member_id = ? AND ? = 'DEALER'
      ORDER BY c.created_at DESC, c.id DESC LIMIT 20
    `).bind(memberId, purchasingAccount.accountType).all<StoredDealerConsignment>(),
    db.prepare(`
      SELECT c.id, c.dealer_display_name AS dealerDisplayName, c.product_id AS productId,
        c.warehouse_code AS warehouseCode, c.state_code AS stateCode, c.quantity,
        c.ask_unit_price_cents AS askUnitPriceCents, c.status,
        c.operations_note AS operationsNote, c.created_at AS createdAt, c.updated_at AS updatedAt,
        p.manufacturer, p.product_name AS productName, p.mpn,
        tm.display_name AS submittedByDisplayName
      FROM dealer_consignments c
      JOIN products p ON p.id = c.product_id
      JOIN team_members tm ON tm.id = c.submitted_by_member_id
      WHERE c.status = 'SUBMITTED' AND ? = 'DEALER' AND EXISTS (
        SELECT 1 FROM team_members operator
        WHERE operator.id = ? AND operator.role = 'OPERATIONS' AND operator.status = 'ACTIVE'
      )
      ORDER BY c.created_at ASC LIMIT 50
    `).bind(purchasingAccount.accountType, memberId).all<StoredDealerConsignment>(),
    db.prepare(`
      SELECT exception.trade_id AS tradeId, exception.failure_code AS failureCode,
        exception.safe_summary AS safeSummary, exception.detected_at AS detectedAt,
        trade.quantity, product.manufacturer, product.product_name AS productName,
        product.mpn
      FROM exchange_trade_sandbox_exceptions exception
      JOIN exchange_trades trade ON trade.id = exception.trade_id
      JOIN exchange_listings listing ON listing.id = trade.listing_id
      LEFT JOIN dealer_consignments consignment ON consignment.id = listing.source_consignment_id
      JOIN products product ON product.id = trade.product_id
      WHERE exception.status = 'OPEN'
        AND ((? = 'CONSUMER' AND listing.seller_kind IN ('MEMBER', 'DEALER'))
          OR (? = 'DEALER' AND listing.seller_kind = 'DEALER'))
        AND EXISTS (
        SELECT 1 FROM team_members operator
        WHERE operator.id = ? AND operator.role = 'OPERATIONS' AND operator.status = 'ACTIVE'
      )
      ORDER BY exception.detected_at ASC LIMIT 50
    `).bind(
      purchasingAccount.accountType,
      purchasingAccount.accountType,
      memberId,
    ).all<ExchangeOperationsException>(),
    listGroupBuyCampaigns({ account: purchasingAccount, runtimeMode, now }),
  ]);

  if (!merchant) {
    throw new IntegrationConfigurationError(
      "MERCHANT_CONFIGURATION_UNAVAILABLE",
      "The active AmmoSync merchant and warehouse configuration is unavailable.",
    );
  }

  const offerTiersByOfferId = new Map<string, OfferTierRow[]>();
  for (const tier of offerTiersResult.results) {
    const tiers = offerTiersByOfferId.get(tier.offerId) ?? [];
    tiers.push(tier);
    offerTiersByOfferId.set(tier.offerId, tiers);
  }

  const products = productsResult.results.map((row) => ({
    id: row.id,
    manufacturer: row.manufacturer,
    productName: row.productName,
    caliber: row.caliber,
    specification: row.specification,
    packSize: Number(row.packSize),
    mpn: row.mpn,
    tone: row.tone.toLowerCase() as Lowercase<ProductRow["tone"]>,
    offerPriceCents: Number(row.offerPriceCents),
    offer: {
      id: row.offerId,
      audience: row.offerAudience,
      minimumBoxes: Number(row.minimumBoxes),
      quantityIncrementBoxes: Number(row.quantityIncrementBoxes),
      maximumBoxes: Number(row.maximumBoxes),
      displayUnit: row.displayUnit,
      boxesPerDisplayUnit: Number(row.boxesPerDisplayUnit),
      fulfillmentSummary: row.fulfillmentSummary,
      leadTimeSummary: row.leadTimeSummary,
      tiers: (offerTiersByOfferId.get(row.offerId) ?? []).map((tier) => ({
        sequence: Number(tier.sequence),
        minimumBoxes: Number(tier.minimumBoxes),
        maximumBoxes: tier.maximumBoxes === null ? null : Number(tier.maximumBoxes),
        quantityIncrementBoxes: Number(tier.quantityIncrementBoxes),
        pricePerBoxCents: Number(tier.pricePerBoxCents),
      })),
    },
    inventoryBoxes: Number(row.inventoryBoxes),
    warehouseCode: row.warehouseCode,
    market: {
      indexPriceCents: Number(row.indexPriceCents),
      lowPriceCents: Number(row.lowPriceCents),
      highPriceCents: Number(row.highPriceCents),
      changePct: percentChange(Number(row.indexPriceCents), Number(row.previousIndexCents)),
      sourceCount: Number(row.sourceCount),
      eligibleSourceCount: Number(row.eligibleSourceCount),
      confidencePct: Number(row.marketConfidencePct),
      observedAt: row.observedAt,
      methodVersion: row.methodVersion,
      dataMode: row.marketDataMode,
      informational: true,
      executable: false,
    },
    outlook: {
      trend: row.trend,
      horizons: [
        { days: 7 as const, expectedCents: Number(row.forecast7dCents), lowCents: Number(row.forecast7dLowCents), highCents: Number(row.forecast7dHighCents), shortageProbabilityPct: Number(row.shortage7dPct), confidencePct: Number(row.confidence7dPct) },
        { days: 30 as const, expectedCents: Number(row.forecast30dCents), lowCents: Number(row.forecast30dLowCents), highCents: Number(row.forecast30dHighCents), shortageProbabilityPct: Number(row.shortage30dPct), confidencePct: Number(row.confidence30dPct) },
        { days: 90 as const, expectedCents: Number(row.forecast90dCents), lowCents: Number(row.forecast90dLowCents), highCents: Number(row.forecast90dHighCents), shortageProbabilityPct: Number(row.shortage90dPct), confidencePct: Number(row.confidence90dPct) },
      ],
      drivers: parseJsonArray<MarketDriver>(row.driversJson),
      sourceHealth: parseJsonArray<{ label: string; value: string }>(row.sourceHealthJson),
      narrative: row.narrative,
      generatedAt: row.generatedAt,
      dataCutoffAt: row.dataCutoffAt,
      modelVersion: row.modelVersion,
      dataMode: row.outlookDataMode,
      informational: true,
      executable: false,
    },
  }));

  const positions = positionsResult.results.map((row) => {
    const sealedBoxes = Number(row.sealedBoxes);
    const packSizeRaw = Number(row.packSize);
    const packSize = Number.isFinite(packSizeRaw) && packSizeRaw > 0 ? packSizeRaw : 0;
    const totalCostCents = Number(row.totalCostCents);
    const indexPriceCents = Number(row.indexPriceCents);
    const buybackReservedBoxes = Number(row.buybackReservedBoxes);
    const exchangeReservedBoxes = Number(row.exchangeReservedBoxes);
    return {
      ...row,
      sealedBoxes: Number.isFinite(sealedBoxes) ? sealedBoxes : 0,
      packSize,
      totalCostCents: Number.isFinite(totalCostCents) ? totalCostCents : 0,
      indexPriceCents: Number.isFinite(indexPriceCents) ? indexPriceCents : 0,
      averageCostCents: calculateAverageCostCents(
        Number.isFinite(totalCostCents) ? totalCostCents : 0,
        Number.isFinite(sealedBoxes) ? sealedBoxes : 0,
      ),
      marketReferenceCents: (Number.isFinite(indexPriceCents) ? indexPriceCents : 0) * (Number.isFinite(sealedBoxes) ? sealedBoxes : 0),
      buybackReservedBoxes: Number.isFinite(buybackReservedBoxes) ? buybackReservedBoxes : 0,
      exchangeReservedBoxes: Number.isFinite(exchangeReservedBoxes) ? exchangeReservedBoxes : 0,
      reservedBoxes: (Number.isFinite(buybackReservedBoxes) ? buybackReservedBoxes : 0)
        + (Number.isFinite(exchangeReservedBoxes) ? exchangeReservedBoxes : 0),
      availableForBuybackBoxes: Math.max(
        0,
        (Number.isFinite(sealedBoxes) ? sealedBoxes : 0)
          - (Number.isFinite(buybackReservedBoxes) ? buybackReservedBoxes : 0)
          - (Number.isFinite(exchangeReservedBoxes) ? exchangeReservedBoxes : 0),
      ),
    };
  });

  const exchangeTimelineByTrade = new Map<string, typeof exchangeTimelineResult.results>();
  for (const event of exchangeTimelineResult.results) {
    const tradeId = String(event.tradeId);
    const events = exchangeTimelineByTrade.get(tradeId) ?? [];
    events.push(event);
    exchangeTimelineByTrade.set(tradeId, events);
  }
  const exchangeReceiptsByTrade = new Map<string, typeof exchangeReceiptsResult.results>();
  for (const storedReceipt of exchangeReceiptsResult.results) {
    const receipt = exchangeReceiptForParticipant(storedReceipt);
    const tradeId = String(receipt.tradeId);
    const receipts = exchangeReceiptsByTrade.get(tradeId) ?? [];
    receipts.push(receipt);
    exchangeReceiptsByTrade.set(tradeId, receipts);
  }
  const exchangeTrades = exchangeTradesResult.results.map((trade) => ({
    ...trade,
    timeline: exchangeTimelineByTrade.get(String(trade.id)) ?? [],
    receipts: exchangeReceiptsByTrade.get(String(trade.id)) ?? [],
  }));

  return {
    environment: {
      mode: runtimeMode,
      dataMode: "SEEDED_DEMO",
      reviewAccessMode: "AUTHENTICATED_PRIVATE_REVIEW",
      reviewAccessExpiresAt: null,
      realOrdersEnabled: false,
      realPaymentsEnabled: false as const,
      warning: runtimeMode === "DEMO"
        ? "Synthetic market fixtures and simulated payments only."
        : "Commerce is locked until identity, policy, provider and explicit launch gates pass.",
    },
    merchant,
    purchasingAccount,
    products,
    groupBuys,
    positions,
    activity: activityResult.results,
    recentOrders: ordersResult.results,
    buybacks: buybacksResult.results,
    balances: balances ?? {
      storeCreditAvailableCents: 0,
      cashPendingCents: 0,
      cashAvailableCents: 0,
      updatedAt: null,
    },
    valueLedger: ledgerResult.results,
    operator: {
      enabled: operatorRecord?.role === "OPERATIONS",
      role: operatorRecord?.role ?? "CUSTOMER",
    },
    operationsQueue: operationsQueueResult.results,
    operationsBuybacks: operationsQueueResult.results,
    exchange: {
      pilotStateCode: EXCHANGE_PILOT_STATE_CODE,
      eligible: runtimeMode === "DEMO",
      commissionBps: EXCHANGE_COMMISSION_BPS,
      custodyRule: "Vault Verified inventory only · no direct buyer-to-seller handoff",
      realPaymentsEnabled: false as const,
      listings: exchangeListingsResult.results,
      trades: exchangeTrades,
      consignments: consignmentsResult.results.map(dealerConsignmentForParticipant),
      operationsConsignments: operationsConsignmentsResult.results,
      operationsExceptions: operationsExchangeExceptionsResult.results,
    },
  };
}

export async function getProductForQuote(
  productId: string,
  runtimeMode: "DEMO" | "PILOT" | "PRODUCTION" | "LIVE",
  account: PurchasingContext,
  quantity: number,
) {
  const requiredDataMode = runtimeMode === "DEMO" ? "SEEDED_DEMO" : "MONITORED_MARKET";
  const now = Math.floor(Date.now() / 1000);
  const db = getD1();
  const product = await db.prepare(`
    SELECT p.id, p.manufacturer, p.product_name AS productName, p.mpn,
      offer.id AS offerId, offer.audience,
      offer.price_per_box_cents AS baseOfferPriceCents,
      offer.minimum_boxes AS minimumBoxes,
      offer.quantity_increment_boxes AS quantityIncrementBoxes,
      offer.maximum_boxes AS maximumBoxes,
      offer.display_unit AS displayUnit,
      offer.boxes_per_display_unit AS boxesPerDisplayUnit,
      offer.fulfillment_summary AS fulfillmentSummary,
      offer.lead_time_summary AS leadTimeSummary,
      ib.available_boxes AS availableBoxes,
      ib.warehouse_code AS warehouseCode, ms.index_price_cents AS marketReferenceCents
    FROM products p
    JOIN inventory_balances ib ON ib.product_id = p.id AND ib.merchant_id = ?
    JOIN commerce_offers offer ON offer.product_id = p.id
      AND offer.merchant_id = ib.merchant_id
      AND offer.audience = ?
      AND offer.runtime_mode = ?
      AND offer.status = 'ACTIVE'
      AND offer.starts_at <= ?
      AND (offer.ends_at IS NULL OR offer.ends_at > ?)
    JOIN market_snapshots ms ON ms.id = (
      SELECT latest.id FROM market_snapshots latest
      WHERE latest.product_id = p.id AND latest.data_mode = ?
        AND (? = 'DEMO' OR (
          length(latest.method_version) > 0
          AND latest.input_manifest_sha256 IS NOT NULL
          AND latest.source_count > 0
          AND latest.eligible_source_count > 0
          AND EXISTS (
            SELECT 1 FROM market_snapshot_publications publication
            WHERE publication.snapshot_id = latest.id
              AND publication.input_manifest_sha256 = latest.input_manifest_sha256
              AND publication.source_count = latest.source_count
              AND publication.eligible_source_count = latest.eligible_source_count
          )
        ))
      ORDER BY latest.observed_at DESC LIMIT 1
    )
    WHERE p.id = ? AND p.status = 'ACTIVE'
    LIMIT 1
  `).bind(
    MERCHANT_ID,
    account.accountType,
    runtimeMode,
    now,
    now,
    requiredDataMode,
    runtimeMode,
    productId,
  ).first<{
    id: string; manufacturer: string; productName: string; mpn: string;
    offerId: string; audience: CommerceAudience; baseOfferPriceCents: number;
    minimumBoxes: number; quantityIncrementBoxes: number; maximumBoxes: number;
    displayUnit: "BOX" | "CASE" | "PALLET"; boxesPerDisplayUnit: number;
    fulfillmentSummary: string; leadTimeSummary: string;
    availableBoxes: number; warehouseCode: string; marketReferenceCents: number;
  }>();
  if (!product) return null;
  if (
    quantity < Number(product.minimumBoxes)
    || quantity > Number(product.maximumBoxes)
    || (quantity - Number(product.minimumBoxes)) % Number(product.quantityIncrementBoxes) !== 0
  ) return null;
  const tier = await db.prepare(`
    SELECT price_per_box_cents AS pricePerBoxCents
    FROM commerce_offer_tiers
    WHERE offer_id = ? AND minimum_boxes <= ?
      AND (maximum_boxes IS NULL OR maximum_boxes >= ?)
      AND (? - minimum_boxes) % quantity_increment_boxes = 0
    ORDER BY minimum_boxes DESC
    LIMIT 1
  `).bind(product.offerId, quantity, quantity, quantity).first<{ pricePerBoxCents: number }>();
  return {
    ...product,
    offerPriceCents: Number(tier?.pricePerBoxCents ?? product.baseOfferPriceCents),
  };
}

export async function getOrderForMember(orderId: string, memberId: string) {
  return await getD1().prepare(`
    SELECT o.id, o.member_id AS memberId, o.quote_id AS quoteId, o.product_id AS productId,
      o.merchant_id AS merchantId, o.quantity, o.fulfillment, o.amount_cents AS amountCents,
      o.payment_method AS paymentMethod, o.runtime_mode AS runtimeMode,
      o.business_date AS businessDate, o.status,
      o.payment_authorization_ref AS paymentAuthorizationRef,
      o.payment_capture_ref AS paymentCaptureRef,
      o.warehouse_hold_ref AS warehouseHoldRef,
      o.failure_code AS failureCode,
      o.created_at AS createdAt, o.updated_at AS updatedAt,
      p.manufacturer, p.product_name AS productName, p.mpn
    FROM commerce_orders o
    JOIN products p ON p.id = o.product_id
    WHERE o.id = ? AND o.member_id = ?
    LIMIT 1
  `).bind(orderId, memberId).first<{
    id: string;
    memberId: string;
    quoteId: string;
    productId: string;
    merchantId: string;
    quantity: number;
    fulfillment: "STORAGE" | "PICKUP";
    amountCents: number;
    paymentMethod: string;
    runtimeMode: RuntimeMode;
    businessDate: string;
    status: string;
    paymentAuthorizationRef: string | null;
    paymentCaptureRef: string | null;
    warehouseHoldRef: string | null;
    failureCode: string | null;
    createdAt: string;
    updatedAt: string;
    manufacturer: string;
    productName: string;
    mpn: string;
  }>();
}
