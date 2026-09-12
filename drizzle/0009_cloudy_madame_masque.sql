CREATE TABLE `sealed_inventory_lot_events` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`lot_id` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`verification_status` text NOT NULL,
	`source_type` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`reason_code` text NOT NULL,
	`occurred_at` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`lot_id`) REFERENCES `sealed_inventory_lots`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "sealed_inventory_lot_events_status" CHECK("sealed_inventory_lot_events"."verification_status" in ('VERIFIED', 'QUARANTINED', 'LEGACY_UNVERIFIED', 'REJECTED')),
	CONSTRAINT "sealed_inventory_lot_events_source" CHECK("sealed_inventory_lot_events"."source_type" in ('WAREHOUSE', 'PROVIDER', 'OPERATIONS', 'SYSTEM')),
	CONSTRAINT "sealed_inventory_lot_events_evidence" CHECK(length("sealed_inventory_lot_events"."evidence_sha256") = 64 and "sealed_inventory_lot_events"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "sealed_inventory_lot_events_reason" CHECK(length("sealed_inventory_lot_events"."reason_code") between 3 and 80)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sealed_inventory_lot_events_id_unique` ON `sealed_inventory_lot_events` (`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `sealed_inventory_lot_events_dedupe_unique` ON `sealed_inventory_lot_events` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `sealed_inventory_lot_events_lot_sequence_idx` ON `sealed_inventory_lot_events` (`lot_id`,`sequence`);
--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lots_pack_match`
BEFORE INSERT ON `sealed_inventory_lots`
WHEN NOT EXISTS (
  SELECT 1 FROM `products` p
  WHERE p.id = NEW.product_id AND p.pack_size = NEW.rounds_per_box
)
BEGIN SELECT RAISE(ABORT, 'sealed inventory lot pack identity mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lots_no_update`
BEFORE UPDATE ON `sealed_inventory_lots`
BEGIN SELECT RAISE(ABORT, 'sealed inventory lots are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lots_no_delete`
BEFORE DELETE ON `sealed_inventory_lots`
BEGIN SELECT RAISE(ABORT, 'sealed inventory lots are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_no_update`
BEFORE UPDATE ON `sealed_inventory_lot_events`
BEGIN SELECT RAISE(ABORT, 'sealed inventory lot events are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_no_delete`
BEFORE DELETE ON `sealed_inventory_lot_events`
BEGIN SELECT RAISE(ABORT, 'sealed inventory lot events are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_time_order`
BEFORE INSERT ON `sealed_inventory_lot_events`
WHEN NEW.occurred_at < (SELECT received_at FROM sealed_inventory_lots WHERE id = NEW.lot_id)
BEGIN SELECT RAISE(ABORT, 'lot verification event predates receipt'); END;--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_monotonic_time`
BEFORE INSERT ON `sealed_inventory_lot_events`
WHEN NEW.occurred_at < COALESCE((
  SELECT MAX(occurred_at) FROM sealed_inventory_lot_events WHERE lot_id = NEW.lot_id
), (SELECT received_at FROM sealed_inventory_lots WHERE id = NEW.lot_id))
BEGIN SELECT RAISE(ABORT, 'lot verification event time is not monotonic'); END;--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_no_legacy_downgrade`
BEFORE INSERT ON `sealed_inventory_lot_events`
WHEN COALESCE(
  (SELECT verification_status FROM sealed_inventory_lot_events WHERE lot_id = NEW.lot_id ORDER BY sequence DESC LIMIT 1),
  (SELECT verification_status FROM sealed_inventory_lots WHERE id = NEW.lot_id)
) IN ('VERIFIED', 'QUARANTINED') AND NEW.verification_status = 'LEGACY_UNVERIFIED'
BEGIN SELECT RAISE(ABORT, 'verified lot history cannot be downgraded to legacy'); END;--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_rejected_terminal`
BEFORE INSERT ON `sealed_inventory_lot_events`
WHEN COALESCE(
  (SELECT verification_status FROM sealed_inventory_lot_events WHERE lot_id = NEW.lot_id ORDER BY sequence DESC LIMIT 1),
  (SELECT verification_status FROM sealed_inventory_lots WHERE id = NEW.lot_id)
) = 'REJECTED' AND NEW.verification_status <> 'REJECTED'
BEGIN SELECT RAISE(ABORT, 'rejected lot verification is terminal'); END;--> statement-breakpoint
CREATE TRIGGER `sealed_inventory_lot_events_legacy_terminal`
BEFORE INSERT ON `sealed_inventory_lot_events`
WHEN COALESCE(
  (SELECT verification_status FROM sealed_inventory_lot_events WHERE lot_id = NEW.lot_id ORDER BY sequence DESC LIMIT 1),
  (SELECT verification_status FROM sealed_inventory_lots WHERE id = NEW.lot_id)
) = 'LEGACY_UNVERIFIED' AND NEW.verification_status NOT IN ('LEGACY_UNVERIFIED', 'REJECTED')
BEGIN SELECT RAISE(ABORT, 'legacy unverified lots cannot be promoted'); END;--> statement-breakpoint
CREATE TRIGGER `custody_accounts_no_update`
BEFORE UPDATE ON `custody_accounts`
BEGIN SELECT RAISE(ABORT, 'custody accounts are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `custody_accounts_no_delete`
BEFORE DELETE ON `custody_accounts`
BEGIN SELECT RAISE(ABORT, 'custody accounts are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `custody_accounts_entity_binding`
BEFORE INSERT ON `custody_accounts`
WHEN
  (NEW.account_type = 'PICKUP_RESERVED' AND NOT EXISTS (
    SELECT 1 FROM commerce_orders o
    JOIN order_allocations allocation ON allocation.order_id = o.id
    WHERE o.id = NEW.entity_id AND NEW.entity_type = 'order'
      AND o.member_id = NEW.member_id AND allocation.warehouse_code = NEW.warehouse_code
      AND o.fulfillment = 'PICKUP'
  ))
  OR (NEW.account_type = 'EXCHANGE_RESERVED' AND NOT EXISTS (
    SELECT 1 FROM exchange_listings l
    WHERE l.id = NEW.entity_id AND NEW.entity_type = 'exchange_listing'
      AND l.seller_member_id = NEW.member_id AND l.warehouse_code = NEW.warehouse_code
      AND l.seller_kind = 'MEMBER'
  ))
  OR (NEW.account_type IN ('BUYBACK_RESERVED', 'BUYBACK_QUARANTINE') AND NOT EXISTS (
    SELECT 1 FROM buyback_requests b
    WHERE b.id = NEW.entity_id AND NEW.entity_type = 'buyback'
      AND b.member_id = NEW.member_id
  ))
  OR (NEW.account_type = 'DEALER_CONSIGNMENT' AND NOT EXISTS (
    SELECT 1 FROM dealer_consignments c
    WHERE c.id = NEW.entity_id AND NEW.entity_type = 'dealer_consignment'
      AND c.submitted_by_member_id = NEW.member_id AND c.warehouse_code = NEW.warehouse_code
  ))
BEGIN SELECT RAISE(ABORT, 'custody account entity binding mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_no_update`
BEFORE UPDATE ON `custody_lot_transfers`
BEGIN SELECT RAISE(ABORT, 'custody lot transfers are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_no_delete`
BEFORE DELETE ON `custody_lot_transfers`
BEGIN SELECT RAISE(ABORT, 'custody lot transfers are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_warehouse_match`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NOT EXISTS (
  SELECT 1
  FROM sealed_inventory_lots lot
  JOIN custody_accounts source ON source.id = NEW.from_account_id
  JOIN custody_accounts destination ON destination.id = NEW.to_account_id
  WHERE lot.id = NEW.lot_id
    AND source.warehouse_code = lot.warehouse_code
    AND destination.warehouse_code = lot.warehouse_code
)
BEGIN SELECT RAISE(ABORT, 'lot and custody account warehouse mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_time_order`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.occurred_at < (SELECT received_at FROM sealed_inventory_lots WHERE id = NEW.lot_id)
  OR NEW.occurred_at < COALESCE((
    SELECT MAX(occurred_at) FROM custody_lot_transfers WHERE lot_id = NEW.lot_id
  ), (SELECT received_at FROM sealed_inventory_lots WHERE id = NEW.lot_id))
BEGIN SELECT RAISE(ABORT, 'custody transfer time is not monotonic'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_lot_status`
BEFORE INSERT ON `custody_lot_transfers`
WHEN COALESCE(
  (SELECT verification_status FROM sealed_inventory_lot_events WHERE lot_id = NEW.lot_id ORDER BY sequence DESC LIMIT 1),
  (SELECT verification_status FROM sealed_inventory_lots WHERE id = NEW.lot_id)
) IN ('QUARANTINED', 'REJECTED')
AND (SELECT account_type FROM custody_accounts WHERE id = NEW.to_account_id)
  NOT IN ('BUYBACK_QUARANTINE', 'EXTERNAL')
BEGIN SELECT RAISE(ABORT, 'quarantined or rejected lot cannot enter available custody'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_external_cap`
BEFORE INSERT ON `custody_lot_transfers`
WHEN (SELECT account_type FROM custody_accounts WHERE id = NEW.from_account_id) = 'EXTERNAL'
AND COALESCE((
  SELECT SUM(CASE
    WHEN source.account_type = 'EXTERNAL' THEN transfer.quantity
    WHEN destination.account_type = 'EXTERNAL' THEN -transfer.quantity
    ELSE 0 END)
  FROM custody_lot_transfers transfer
  JOIN custody_accounts source ON source.id = transfer.from_account_id
  JOIN custody_accounts destination ON destination.id = transfer.to_account_id
  WHERE transfer.lot_id = NEW.lot_id
), 0) + NEW.quantity > (SELECT declared_boxes FROM sealed_inventory_lots WHERE id = NEW.lot_id)
BEGIN SELECT RAISE(ABORT, 'lot receipt exceeds declared sealed boxes'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_quantity_overdraft`
BEFORE INSERT ON `custody_lot_transfers`
WHEN (SELECT account_type FROM custody_accounts WHERE id = NEW.from_account_id) <> 'EXTERNAL'
AND COALESCE((
  SELECT sealed_boxes FROM custody_lot_balances
  WHERE account_id = NEW.from_account_id AND lot_id = NEW.lot_id
), 0) < NEW.quantity
BEGIN SELECT RAISE(ABORT, 'custody lot quantity overdraft'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_cost_overdraft`
BEFORE INSERT ON `custody_lot_transfers`
WHEN (SELECT account_type FROM custody_accounts WHERE id = NEW.from_account_id) <> 'EXTERNAL'
AND COALESCE((
  SELECT cost_basis_cents FROM custody_lot_balances
  WHERE account_id = NEW.from_account_id AND lot_id = NEW.lot_id
), 0) < NEW.released_cost_cents
BEGIN SELECT RAISE(ABORT, 'custody lot cost overdraft'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_external_cost`
BEFORE INSERT ON `custody_lot_transfers`
WHEN (SELECT account_type FROM custody_accounts WHERE id = NEW.from_account_id) = 'EXTERNAL'
  AND NEW.released_cost_cents <> 0
BEGIN SELECT RAISE(ABORT, 'external custody cannot release internal cost basis'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_exact_release_cost`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.correlation_type <> 'REVERSAL'
  AND (SELECT account_type FROM custody_accounts WHERE id = NEW.from_account_id) <> 'EXTERNAL'
  AND NEW.released_cost_cents <> (
    SELECT CASE
      WHEN balance.sealed_boxes = NEW.quantity THEN balance.cost_basis_cents
      ELSE CAST(ROUND(balance.cost_basis_cents * 1.0 * NEW.quantity / balance.sealed_boxes) AS INTEGER)
    END
    FROM custody_lot_balances balance
    WHERE balance.account_id = NEW.from_account_id AND balance.lot_id = NEW.lot_id
  )
BEGIN SELECT RAISE(ABORT, 'custody lot release cost is not exact'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_domain_binding`
BEFORE INSERT ON `custody_lot_transfers`
WHEN
  (NEW.correlation_type IN ('ORDER_STORAGE', 'ORDER_PICKUP') AND NOT EXISTS (
    SELECT 1 FROM commerce_orders o
    JOIN order_allocations allocation ON allocation.order_id = o.id
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE o.id = NEW.correlation_id AND lot.product_id = o.product_id
      AND allocation.member_id = o.member_id AND allocation.product_id = o.product_id
      AND allocation.warehouse_code = lot.warehouse_code
      AND source.account_type = 'MERCHANT_AVAILABLE' AND source.merchant_id = o.merchant_id
      AND destination.member_id = o.member_id
      AND ((NEW.correlation_type = 'ORDER_STORAGE' AND allocation.allocation_type = 'STORAGE'
          AND destination.account_type = 'MEMBER_AVAILABLE')
        OR (NEW.correlation_type = 'ORDER_PICKUP' AND destination.account_type = 'PICKUP_RESERVED'
          AND allocation.allocation_type = 'PICKUP'
          AND destination.entity_type = 'order' AND destination.entity_id = o.id))
  ))
  OR (NEW.correlation_type = 'EXCHANGE_RESERVE' AND NOT EXISTS (
    SELECT 1 FROM exchange_listings l
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE l.id = NEW.correlation_id AND l.status IN ('ACTIVE', 'PAUSED') AND l.seller_kind = 'MEMBER'
      AND lot.product_id = l.product_id
      AND source.account_type = 'MEMBER_AVAILABLE' AND source.member_id = l.seller_member_id
      AND destination.account_type = 'EXCHANGE_RESERVED'
      AND destination.entity_type = 'exchange_listing' AND destination.entity_id = l.id
      AND destination.member_id = l.seller_member_id
  ))
  OR (NEW.correlation_type = 'EXCHANGE_TRADE' AND NOT EXISTS (
    SELECT 1 FROM exchange_trades t
    JOIN exchange_listings l ON l.id = t.listing_id
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE t.id = NEW.correlation_id AND lot.product_id = t.product_id
      AND destination.account_type = 'MEMBER_AVAILABLE' AND destination.member_id = t.buyer_member_id
      AND ((l.seller_kind = 'MEMBER' AND source.account_type = 'EXCHANGE_RESERVED'
          AND source.entity_type = 'exchange_listing' AND source.entity_id = l.id)
        OR (l.seller_kind = 'DEALER' AND source.account_type = 'DEALER_CONSIGNMENT'
          AND source.entity_type = 'dealer_consignment' AND source.entity_id = l.source_consignment_id))
  ))
  OR (NEW.correlation_type = 'EXCHANGE_CANCEL' AND NOT EXISTS (
    SELECT 1 FROM exchange_listings l
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE l.id = NEW.correlation_id AND l.status = 'CANCELLED' AND lot.product_id = l.product_id
      AND source.account_type = 'EXCHANGE_RESERVED' AND source.entity_id = l.id
      AND destination.account_type = 'MEMBER_AVAILABLE' AND destination.member_id = l.seller_member_id
  ))
  OR (NEW.correlation_type = 'BUYBACK_RESERVE' AND NOT EXISTS (
    SELECT 1 FROM buyback_requests b
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE b.id = NEW.correlation_id
      AND b.status IN ('REVIEW_PENDING', 'OFFERED', 'INSPECTION_PENDING')
      AND lot.product_id = b.product_id
      AND source.account_type = 'MEMBER_AVAILABLE' AND source.member_id = b.member_id
      AND destination.account_type = 'BUYBACK_RESERVED' AND destination.entity_id = b.id
      AND destination.member_id = b.member_id
  ))
  OR (NEW.correlation_type = 'BUYBACK_CANCEL' AND NOT EXISTS (
    SELECT 1 FROM buyback_requests b
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE b.id = NEW.correlation_id AND b.status = 'CANCELLED' AND lot.product_id = b.product_id
      AND source.account_type = 'BUYBACK_RESERVED' AND source.entity_id = b.id
      AND destination.account_type = 'MEMBER_AVAILABLE' AND destination.member_id = b.member_id
  ))
  OR (NEW.correlation_type = 'BUYBACK_RELEASE' AND NOT EXISTS (
    SELECT 1 FROM buyback_requests b
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE b.id = NEW.correlation_id AND b.status IN ('DECLINED', 'EXPIRED') AND lot.product_id = b.product_id
      AND source.account_type = 'BUYBACK_RESERVED' AND source.entity_id = b.id
      AND destination.account_type = 'MEMBER_AVAILABLE' AND destination.member_id = b.member_id
  ))
  OR (NEW.correlation_type = 'BUYBACK_QUARANTINE' AND NOT EXISTS (
    SELECT 1 FROM buyback_requests b
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE b.id = NEW.correlation_id AND lot.product_id = b.product_id
      AND (b.status = 'DECLINED' OR EXISTS (
        SELECT 1 FROM buyback_settlements settlement
        WHERE settlement.buyback_id = b.id AND settlement.member_id = b.member_id
      ))
      AND source.account_type = 'BUYBACK_RESERVED' AND source.entity_id = b.id
      AND destination.account_type = 'BUYBACK_QUARANTINE' AND destination.entity_id = b.id
      AND source.member_id = b.member_id AND destination.member_id = b.member_id
  ))
  OR (NEW.correlation_type = 'CONSIGNMENT_RECEIPT' AND NOT EXISTS (
    SELECT 1 FROM dealer_consignments c
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE c.id = NEW.correlation_id AND lot.product_id = c.product_id
      AND source.account_type = 'EXTERNAL'
      AND destination.account_type = 'DEALER_CONSIGNMENT'
      AND destination.entity_type = 'dealer_consignment' AND destination.entity_id = c.id
  ))
BEGIN SELECT RAISE(ABORT, 'custody transfer domain binding mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_reversal_match`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.reversal_of_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM custody_lot_transfers original
  WHERE original.id = NEW.reversal_of_id
    AND original.lot_id = NEW.lot_id
    AND original.from_account_id = NEW.to_account_id
    AND original.to_account_id = NEW.from_account_id
    AND original.quantity = NEW.quantity
    AND original.released_cost_cents = NEW.received_cost_cents
    AND original.received_cost_cents = NEW.released_cost_cents
    AND original.reversal_of_id IS NULL
)
BEGIN SELECT RAISE(ABORT, 'custody lot reversal does not mirror original transfer'); END;
