export type CustodyHealth = {
  verifiedMerchantBoxes: number;
  unverifiedInternalRows: number;
  ledgerAnomalyRows: number;
  merchantMismatchRows: number;
  memberMismatchRows: number;
  workflowMismatchRows: number;
  demoResidueRows: number;
};

type HealthRow = Omit<CustodyHealth, "workflowMismatchRows" | "demoResidueRows">;

export async function getCustodyHealth(db: D1Database, now = Math.floor(Date.now() / 1000)): Promise<CustodyHealth> {
  const [health, workflow, demo] = await Promise.all([
    db.prepare(`
      WITH current_lots AS (
        SELECT lot.id AS lot_id, lot.product_id, lot.warehouse_code,
          COALESCE((
            SELECT event.verification_status
            FROM sealed_inventory_lot_events event
            WHERE event.lot_id = lot.id
            ORDER BY event.sequence DESC LIMIT 1
          ), lot.verification_status) AS effective_status
        FROM sealed_inventory_lots lot
      ), internal_balances AS (
        SELECT balance.account_id, balance.lot_id, balance.sealed_boxes,
          balance.cost_basis_cents, account.account_type, account.merchant_id,
          account.member_id, account.entity_type, account.entity_id,
          account.warehouse_code, lot.product_id,
          lot.effective_status
        FROM custody_lot_balances balance
        JOIN custody_accounts account ON account.id = balance.account_id
        JOIN current_lots lot ON lot.lot_id = balance.lot_id
        WHERE account.account_type <> 'EXTERNAL'
      ), merchant_actual AS (
        SELECT merchant_id, product_id, warehouse_code,
          SUM(sealed_boxes) AS boxes
        FROM internal_balances
        WHERE account_type = 'MERCHANT_AVAILABLE'
        GROUP BY merchant_id, product_id, warehouse_code
      ), merchant_keys AS (
        SELECT merchant_id, product_id, warehouse_code FROM inventory_balances
        UNION
        SELECT merchant_id, product_id, warehouse_code FROM merchant_actual
      ), merchant_mismatch AS (
        SELECT key.merchant_id, key.product_id, key.warehouse_code
        FROM merchant_keys key
        LEFT JOIN inventory_balances legacy
          ON legacy.merchant_id = key.merchant_id
          AND legacy.product_id = key.product_id
          AND legacy.warehouse_code = key.warehouse_code
        LEFT JOIN merchant_actual actual
          ON actual.merchant_id = key.merchant_id
          AND actual.product_id = key.product_id
          AND actual.warehouse_code = key.warehouse_code
        WHERE COALESCE(legacy.available_boxes, 0) <> COALESCE(actual.boxes, 0)
      ), member_actual_entries AS (
        SELECT member_id, product_id, sealed_boxes, cost_basis_cents
        FROM internal_balances
        WHERE account_type IN ('MEMBER_AVAILABLE', 'EXCHANGE_RESERVED', 'BUYBACK_RESERVED')
          AND member_id IS NOT NULL
        UNION ALL
        SELECT listing.seller_member_id, balance.product_id,
          balance.sealed_boxes, balance.cost_basis_cents
        FROM internal_balances balance
        JOIN exchange_trades trade
          ON balance.account_type = 'EXCHANGE_TRADE_ESCROW'
          AND balance.entity_type = 'exchange_trade'
          AND balance.entity_id = trade.id
        JOIN exchange_listings listing ON listing.id = trade.listing_id
        WHERE listing.seller_kind = 'MEMBER'
          AND listing.seller_member_id IS NOT NULL
      ), member_actual AS (
        SELECT member_id, product_id, SUM(sealed_boxes) AS boxes,
          SUM(cost_basis_cents) AS cost
        FROM member_actual_entries
        GROUP BY member_id, product_id
      ), member_keys AS (
        SELECT member_id, product_id FROM custody_positions
        UNION
        SELECT member_id, product_id FROM member_actual
      ), member_mismatch AS (
        SELECT key.member_id, key.product_id
        FROM member_keys key
        LEFT JOIN custody_positions legacy
          ON legacy.member_id = key.member_id AND legacy.product_id = key.product_id
        LEFT JOIN member_actual actual
          ON actual.member_id = key.member_id AND actual.product_id = key.product_id
        WHERE COALESCE(legacy.sealed_boxes, 0) <> COALESCE(actual.boxes, 0)
          OR COALESCE(legacy.total_cost_cents, 0) <> COALESCE(actual.cost, 0)
      )
      SELECT
        COALESCE(SUM(CASE
          WHEN account_type = 'MERCHANT_AVAILABLE' AND effective_status = 'VERIFIED'
            AND sealed_boxes > 0 THEN sealed_boxes ELSE 0 END), 0) AS verifiedMerchantBoxes,
        COALESCE(SUM(CASE
          WHEN sealed_boxes > 0 AND effective_status <> 'VERIFIED' THEN 1 ELSE 0 END), 0) AS unverifiedInternalRows,
        COALESCE(SUM(CASE
          WHEN sealed_boxes < 0 OR cost_basis_cents < 0
            OR (sealed_boxes = 0 AND cost_basis_cents <> 0) THEN 1 ELSE 0 END), 0) AS ledgerAnomalyRows,
        (SELECT COUNT(*) FROM merchant_mismatch) AS merchantMismatchRows,
        (SELECT COUNT(*) FROM member_mismatch) AS memberMismatchRows
      FROM internal_balances
    `).first<HealthRow>(),
    db.prepare(`
      WITH actual AS (
        SELECT account.account_type AS account_type,
          account.entity_type AS entity_type, account.entity_id AS entity_id,
          lot.product_id AS product_id, SUM(balance.sealed_boxes) AS boxes
        FROM custody_accounts account
        JOIN custody_lot_balances balance ON balance.account_id = account.id
        JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
        WHERE account.account_type IN (
          'PICKUP_RESERVED', 'ORDER_ESCROW', 'EXCHANGE_RESERVED',
          'EXCHANGE_TRADE_ESCROW', 'BUYBACK_RESERVED',
          'BUYBACK_QUARANTINE', 'DEALER_CONSIGNMENT'
        )
        GROUP BY account.account_type, account.entity_type, account.entity_id, lot.product_id
      ), expected AS (
        SELECT 'EXCHANGE_RESERVED' AS account_type, 'exchange_listing' AS entity_type,
          listing.id AS entity_id, listing.product_id,
          listing.quantity_available AS boxes
        FROM exchange_listings listing
        WHERE listing.seller_kind = 'MEMBER' AND listing.status IN ('ACTIVE', 'PAUSED')
          AND listing.quantity_available > 0
        UNION ALL
        SELECT 'BUYBACK_RESERVED', 'buyback', buyback.id, buyback.product_id,
          buyback.quantity
        FROM buyback_requests buyback
        WHERE buyback.status IN ('REVIEW_PENDING', 'INSPECTION_PENDING')
          OR (buyback.status = 'OFFERED' AND buyback.offer_expires_at > ?)
        UNION ALL
        SELECT 'BUYBACK_QUARANTINE', 'buyback', receipt.buyback_id,
          receipt.product_id, receipt.quantity
        FROM buyback_receipts receipt
        WHERE receipt.state IN ('QUARANTINE', 'REJECTED')
        UNION ALL
        SELECT 'PICKUP_RESERVED', 'order', orders.id, orders.product_id,
          orders.quantity
        FROM commerce_orders orders
        WHERE orders.status = 'PICKUP_RESERVED'
        UNION ALL
        SELECT 'ORDER_ESCROW', 'order', orders.id, orders.product_id,
          orders.quantity
        FROM commerce_orders orders
        JOIN order_allocations allocation ON allocation.order_id = orders.id
        WHERE allocation.state = 'ESCROWED'
          AND orders.status IN (
            'PAYMENT_AUTHORIZATION_PENDING', 'AUTHORIZED',
            'WAREHOUSE_HOLD_PENDING', 'WAREHOUSE_HELD',
            'PAYMENT_CAPTURE_PENDING', 'PAYMENT_CAPTURED',
            'CUSTODY_CONFIRM_PENDING', 'VOID_REQUIRED', 'VOID_PENDING',
            'HOLD_RELEASE_REQUIRED', 'HOLD_RELEASE_PENDING',
            'REFUND_REQUIRED', 'REFUND_PENDING', 'MANUAL_REVIEW'
          )
        UNION ALL
        SELECT 'EXCHANGE_TRADE_ESCROW', 'exchange_trade', trade.id,
          trade.product_id, trade.quantity
        FROM exchange_trades trade
        WHERE trade.status IN ('PROCESSING', 'MANUAL_REVIEW')
        UNION ALL
        SELECT 'DEALER_CONSIGNMENT', 'dealer_consignment', consignment.id,
          consignment.product_id, listing.quantity_available
        FROM dealer_consignments consignment
        JOIN exchange_listings listing ON listing.source_consignment_id = consignment.id
        WHERE consignment.status = 'LISTED'
          AND listing.status IN ('ACTIVE', 'PAUSED')
          AND listing.quantity_available > 0
      ), keys AS (
        SELECT account_type, entity_type, entity_id, product_id FROM actual
        UNION
        SELECT account_type, entity_type, entity_id, product_id FROM expected
      )
      SELECT COUNT(*) AS count
      FROM keys key
      LEFT JOIN actual
        ON actual.account_type = key.account_type
        AND actual.entity_type = key.entity_type
        AND actual.entity_id = key.entity_id
        AND actual.product_id = key.product_id
      LEFT JOIN expected
        ON expected.account_type = key.account_type
        AND expected.entity_type = key.entity_type
        AND expected.entity_id = key.entity_id
        AND expected.product_id = key.product_id
      WHERE COALESCE(actual.boxes, 0) <> COALESCE(expected.boxes, 0)
    `).bind(now).first<{ count: number }>(),
    db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM demo_accounts)
        + (SELECT COUNT(*) FROM sealed_inventory_lots
            WHERE source_type = 'LEGACY_UNVERIFIED'
              OR verification_status = 'LEGACY_UNVERIFIED')
        + (SELECT COUNT(*) FROM custody_lot_transfers
            WHERE correlation_type = 'DEMO_SEED') AS count
    `).first<{ count: number }>(),
  ]);
  return {
    verifiedMerchantBoxes: Number(health?.verifiedMerchantBoxes ?? 0),
    unverifiedInternalRows: Number(health?.unverifiedInternalRows ?? 0),
    ledgerAnomalyRows: Number(health?.ledgerAnomalyRows ?? 0),
    merchantMismatchRows: Number(health?.merchantMismatchRows ?? 0),
    memberMismatchRows: Number(health?.memberMismatchRows ?? 0),
    workflowMismatchRows: Number(workflow?.count ?? 0),
    demoResidueRows: Number(demo?.count ?? 0),
  };
}

export function isVerifiedCustodyReady(health: CustodyHealth): boolean {
  return health.verifiedMerchantBoxes > 0
    && health.unverifiedInternalRows === 0
    && health.ledgerAnomalyRows === 0
    && health.merchantMismatchRows === 0
    && health.memberMismatchRows === 0
    && health.workflowMismatchRows === 0;
}
