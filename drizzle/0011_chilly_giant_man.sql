DROP TRIGGER IF EXISTS `custody_accounts_no_update`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_accounts_no_delete`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_accounts_entity_binding`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_no_update`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_no_delete`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_warehouse_match`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_time_order`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_lot_status`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_external_cap`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_quantity_overdraft`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_cost_overdraft`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_external_cost`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_exact_release_cost`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_domain_binding`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_transfers_reversal_match`;--> statement-breakpoint
DROP VIEW IF EXISTS `custody_lot_balances`;--> statement-breakpoint
PRAGMA defer_foreign_keys=ON;--> statement-breakpoint
DROP TRIGGER IF EXISTS `payment_events_no_delete`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `value_ledger_entries_no_delete`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_movements_no_delete`;--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_custody_movements_no_delete`;--> statement-breakpoint
CREATE TABLE `__migration_0011_payment_events` AS SELECT * FROM `payment_events`;--> statement-breakpoint
CREATE TABLE `__migration_0011_order_allocations` AS SELECT * FROM `order_allocations`;--> statement-breakpoint
CREATE TABLE `__migration_0011_custody_movements` AS SELECT * FROM `custody_movements`;--> statement-breakpoint
CREATE TABLE `__migration_0011_value_ledger_entries` AS SELECT * FROM `value_ledger_entries`;--> statement-breakpoint
CREATE TABLE `__migration_0011_custody_lot_transfers` AS SELECT * FROM `custody_lot_transfers`;--> statement-breakpoint
CREATE TABLE `__migration_0011_exchange_custody_movements` AS SELECT * FROM `exchange_custody_movements`;--> statement-breakpoint
DELETE FROM `payment_events`;--> statement-breakpoint
DELETE FROM `order_allocations`;--> statement-breakpoint
DELETE FROM `custody_movements`;--> statement-breakpoint
DELETE FROM `value_ledger_entries`;--> statement-breakpoint
DELETE FROM `custody_lot_transfers`;--> statement-breakpoint
DELETE FROM `exchange_custody_movements`;--> statement-breakpoint
CREATE TABLE `__new_commerce_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`quote_id` text NOT NULL,
	`product_id` text NOT NULL,
	`merchant_id` text DEFAULT 'mrc_0001' NOT NULL,
	`client_request_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`fulfillment` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`payment_method` text DEFAULT 'PAYMENTCO' NOT NULL,
	`runtime_mode` text DEFAULT 'DEMO' NOT NULL,
	`business_date` text DEFAULT (date('now', '-7 hours')) NOT NULL,
	`status` text NOT NULL,
	`payment_authorization_ref` text,
	`payment_authorization_expires_at` integer,
	`payment_capture_ref` text,
	`warehouse_hold_ref` text,
	`failure_code` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`quote_id`) REFERENCES `commerce_quotes`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "commerce_orders_runtime_mode" CHECK("__new_commerce_orders"."runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION')),
	CONSTRAINT "commerce_orders_business_date" CHECK(length("__new_commerce_orders"."business_date") = 10 and strftime('%Y-%m-%d', "__new_commerce_orders"."business_date") = "__new_commerce_orders"."business_date"),
	CONSTRAINT "commerce_orders_status" CHECK("__new_commerce_orders"."status" in ('PAYMENT_AUTHORIZATION_PENDING', 'AUTHORIZED', 'WAREHOUSE_HOLD_PENDING', 'WAREHOUSE_HELD', 'PAYMENT_CAPTURE_PENDING', 'PAYMENT_CAPTURED', 'CUSTODY_CONFIRM_PENDING', 'ALLOCATED', 'PICKUP_RESERVED', 'VOID_REQUIRED', 'VOID_PENDING', 'HOLD_RELEASE_REQUIRED', 'HOLD_RELEASE_PENDING', 'REFUND_REQUIRED', 'REFUND_PENDING', 'DECLINED', 'CANCELLED', 'MANUAL_REVIEW')),
	CONSTRAINT "commerce_orders_authorization_reference" CHECK(("__new_commerce_orders"."status" = 'PAYMENT_AUTHORIZATION_PENDING' and "__new_commerce_orders"."payment_authorization_ref" is null) or ("__new_commerce_orders"."status" <> 'PAYMENT_AUTHORIZATION_PENDING')),
	CONSTRAINT "commerce_orders_authorization_expiry" CHECK("__new_commerce_orders"."payment_authorization_expires_at" is null or "__new_commerce_orders"."payment_authorization_expires_at" > 0),
	CONSTRAINT "commerce_orders_failure_code" CHECK("__new_commerce_orders"."failure_code" is null or length("__new_commerce_orders"."failure_code") between 3 and 80),
	CONSTRAINT "commerce_orders_fulfillment" CHECK("__new_commerce_orders"."fulfillment" in ('STORAGE', 'PICKUP')),
	CONSTRAINT "commerce_orders_payment_method" CHECK("__new_commerce_orders"."payment_method" in ('PAYMENTCO', 'AMMOSYNC_CREDIT')),
	CONSTRAINT "commerce_orders_quantity" CHECK("__new_commerce_orders"."quantity" between 1 and 50),
	CONSTRAINT "commerce_orders_amount" CHECK("__new_commerce_orders"."amount_cents" > 0)
);
--> statement-breakpoint
INSERT INTO `__new_commerce_orders`("id", "member_id", "quote_id", "product_id", "merchant_id", "client_request_id", "quantity", "fulfillment", "amount_cents", "payment_method", "runtime_mode", "business_date", "status", "payment_authorization_ref", "payment_authorization_expires_at", "payment_capture_ref", "warehouse_hold_ref", "failure_code", "created_at", "updated_at")
SELECT "id", "member_id", "quote_id", "product_id", "merchant_id", "client_request_id", "quantity", "fulfillment", "amount_cents", "payment_method", 'DEMO', COALESCE(date("created_at", '-7 hours'), date('now', '-7 hours')), "status", "payment_authorization_ref", NULL,
  (SELECT event.provider_reference FROM `__migration_0011_payment_events` event
    WHERE event.order_id = commerce_orders.id AND event.event_type = 'CAPTURED'
    ORDER BY event.created_at DESC, event.id DESC LIMIT 1),
  NULL, NULL, "created_at", "updated_at"
FROM `commerce_orders`;--> statement-breakpoint
DROP TABLE `commerce_orders`;--> statement-breakpoint
ALTER TABLE `__new_commerce_orders` RENAME TO `commerce_orders`;--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_orders_quote_unique` ON `commerce_orders` (`quote_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_orders_member_request_unique` ON `commerce_orders` (`member_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `commerce_orders_member_created_idx` ON `commerce_orders` (`member_id`,`created_at`);--> statement-breakpoint
INSERT INTO `payment_events` SELECT * FROM `__migration_0011_payment_events`;--> statement-breakpoint
INSERT INTO `custody_movements` SELECT * FROM `__migration_0011_custody_movements`;--> statement-breakpoint
INSERT INTO `value_ledger_entries` SELECT * FROM `__migration_0011_value_ledger_entries`;--> statement-breakpoint
CREATE TABLE `__new_custody_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`account_type` text NOT NULL,
	`warehouse_code` text NOT NULL,
	`merchant_id` text,
	`member_id` text,
	`entity_type` text,
	`entity_id` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`warehouse_code`) REFERENCES `warehouses`(`code`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchant_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "custody_accounts_type" CHECK("__new_custody_accounts"."account_type" in ('EXTERNAL', 'MERCHANT_AVAILABLE', 'MEMBER_AVAILABLE', 'PICKUP_RESERVED', 'ORDER_ESCROW', 'EXCHANGE_RESERVED', 'EXCHANGE_TRADE_ESCROW', 'BUYBACK_RESERVED', 'BUYBACK_QUARANTINE', 'DEALER_CONSIGNMENT')),
	CONSTRAINT "custody_accounts_identity" CHECK(("__new_custody_accounts"."account_type" = 'EXTERNAL' and "__new_custody_accounts"."merchant_id" is null and "__new_custody_accounts"."member_id" is null and "__new_custody_accounts"."entity_type" is null and "__new_custody_accounts"."entity_id" is null) or ("__new_custody_accounts"."account_type" = 'MERCHANT_AVAILABLE' and "__new_custody_accounts"."merchant_id" is not null and "__new_custody_accounts"."member_id" is null and "__new_custody_accounts"."entity_type" is null and "__new_custody_accounts"."entity_id" is null) or ("__new_custody_accounts"."account_type" = 'MEMBER_AVAILABLE' and "__new_custody_accounts"."merchant_id" is null and "__new_custody_accounts"."member_id" is not null and "__new_custody_accounts"."entity_type" is null and "__new_custody_accounts"."entity_id" is null) or ("__new_custody_accounts"."account_type" in ('PICKUP_RESERVED', 'EXCHANGE_RESERVED', 'BUYBACK_RESERVED', 'BUYBACK_QUARANTINE', 'DEALER_CONSIGNMENT') and "__new_custody_accounts"."merchant_id" is null and "__new_custody_accounts"."member_id" is not null and length("__new_custody_accounts"."entity_type") between 2 and 64 and length("__new_custody_accounts"."entity_id") between 1 and 128) or ("__new_custody_accounts"."account_type" in ('ORDER_ESCROW', 'EXCHANGE_TRADE_ESCROW') and "__new_custody_accounts"."merchant_id" is null and "__new_custody_accounts"."member_id" is null and length("__new_custody_accounts"."entity_type") between 2 and 64 and length("__new_custody_accounts"."entity_id") between 1 and 128))
);
--> statement-breakpoint
INSERT INTO `__new_custody_accounts`("id", "account_type", "warehouse_code", "merchant_id", "member_id", "entity_type", "entity_id", "created_at") SELECT "id", "account_type", "warehouse_code", "merchant_id", "member_id", "entity_type", "entity_id", "created_at" FROM `custody_accounts`;--> statement-breakpoint
DROP TABLE `custody_accounts`;--> statement-breakpoint
ALTER TABLE `__new_custody_accounts` RENAME TO `custody_accounts`;--> statement-breakpoint
CREATE INDEX `custody_accounts_member_type_idx` ON `custody_accounts` (`member_id`,`account_type`,`warehouse_code`);--> statement-breakpoint
CREATE INDEX `custody_accounts_entity_idx` ON `custody_accounts` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_external_unique` ON `custody_accounts` (`warehouse_code`) WHERE "custody_accounts"."account_type" = 'EXTERNAL';--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_merchant_unique` ON `custody_accounts` (`merchant_id`,`warehouse_code`) WHERE "custody_accounts"."account_type" = 'MERCHANT_AVAILABLE';--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_member_unique` ON `custody_accounts` (`member_id`,`warehouse_code`) WHERE "custody_accounts"."account_type" = 'MEMBER_AVAILABLE';--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_reserved_entity_unique` ON `custody_accounts` (`account_type`,`entity_type`,`entity_id`,`warehouse_code`) WHERE "custody_accounts"."account_type" in ('PICKUP_RESERVED', 'ORDER_ESCROW', 'EXCHANGE_RESERVED', 'EXCHANGE_TRADE_ESCROW', 'BUYBACK_RESERVED', 'BUYBACK_QUARANTINE', 'DEALER_CONSIGNMENT');--> statement-breakpoint
CREATE TABLE `__new_custody_lot_transfers` (
	`id` text PRIMARY KEY NOT NULL,
	`dedupe_key` text NOT NULL,
	`lot_id` text NOT NULL,
	`from_account_id` text NOT NULL,
	`to_account_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`released_cost_cents` integer NOT NULL,
	`received_cost_cents` integer NOT NULL,
	`correlation_type` text NOT NULL,
	`correlation_id` text NOT NULL,
	`reversal_of_id` text,
	`request_id` text NOT NULL,
	`actor_member_id` text,
	`evidence_sha256` text NOT NULL,
	`occurred_at` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`lot_id`) REFERENCES `sealed_inventory_lots`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`from_account_id`) REFERENCES `custody_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`to_account_id`) REFERENCES `custody_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`actor_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "custody_lot_transfers_accounts" CHECK("__new_custody_lot_transfers"."from_account_id" <> "__new_custody_lot_transfers"."to_account_id"),
	CONSTRAINT "custody_lot_transfers_quantity" CHECK(typeof("__new_custody_lot_transfers"."quantity") = 'integer' and "__new_custody_lot_transfers"."quantity" > 0),
	CONSTRAINT "custody_lot_transfers_cost" CHECK(typeof("__new_custody_lot_transfers"."released_cost_cents") = 'integer' and "__new_custody_lot_transfers"."released_cost_cents" >= 0 and typeof("__new_custody_lot_transfers"."received_cost_cents") = 'integer' and "__new_custody_lot_transfers"."received_cost_cents" >= 0),
	CONSTRAINT "custody_lot_transfers_correlation" CHECK("__new_custody_lot_transfers"."correlation_type" in ('DEMO_SEED', 'ORDER_ESCROW', 'ORDER_STORAGE', 'ORDER_PICKUP', 'EXCHANGE_RESERVE', 'EXCHANGE_TRADE_ESCROW', 'EXCHANGE_TRADE', 'EXCHANGE_CANCEL', 'BUYBACK_RESERVE', 'BUYBACK_CANCEL', 'BUYBACK_RELEASE', 'BUYBACK_QUARANTINE', 'CONSIGNMENT_RECEIPT', 'ADJUSTMENT', 'REVERSAL') and length("__new_custody_lot_transfers"."correlation_id") between 1 and 128),
	CONSTRAINT "custody_lot_transfers_reversal" CHECK(("__new_custody_lot_transfers"."correlation_type" = 'REVERSAL' and "__new_custody_lot_transfers"."reversal_of_id" is not null) or ("__new_custody_lot_transfers"."correlation_type" <> 'REVERSAL' and "__new_custody_lot_transfers"."reversal_of_id" is null)),
	CONSTRAINT "custody_lot_transfers_request" CHECK(length("__new_custody_lot_transfers"."request_id") between 8 and 128),
	CONSTRAINT "custody_lot_transfers_evidence" CHECK(length("__new_custody_lot_transfers"."evidence_sha256") = 64 and "__new_custody_lot_transfers"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
INSERT INTO `__new_custody_lot_transfers`("id", "dedupe_key", "lot_id", "from_account_id", "to_account_id", "quantity", "released_cost_cents", "received_cost_cents", "correlation_type", "correlation_id", "reversal_of_id", "request_id", "actor_member_id", "evidence_sha256", "occurred_at", "created_at") SELECT "id", "dedupe_key", "lot_id", "from_account_id", "to_account_id", "quantity", "released_cost_cents", "received_cost_cents", "correlation_type", "correlation_id", "reversal_of_id", "request_id", "actor_member_id", "evidence_sha256", "occurred_at", "created_at" FROM `custody_lot_transfers`;--> statement-breakpoint
DROP TABLE `custody_lot_transfers`;--> statement-breakpoint
ALTER TABLE `__new_custody_lot_transfers` RENAME TO `custody_lot_transfers`;--> statement-breakpoint
CREATE UNIQUE INDEX `custody_lot_transfers_dedupe_unique` ON `custody_lot_transfers` (`dedupe_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `custody_lot_transfers_reversal_unique` ON `custody_lot_transfers` (`reversal_of_id`);--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_lot_created_idx` ON `custody_lot_transfers` (`lot_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_from_lot_idx` ON `custody_lot_transfers` (`from_account_id`,`lot_id`);--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_to_lot_idx` ON `custody_lot_transfers` (`to_account_id`,`lot_id`);--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_correlation_idx` ON `custody_lot_transfers` (`correlation_type`,`correlation_id`);--> statement-breakpoint
INSERT INTO `custody_lot_transfers` SELECT * FROM `__migration_0011_custody_lot_transfers`;--> statement-breakpoint
CREATE TABLE `__new_exchange_trades` (
	`id` text PRIMARY KEY NOT NULL,
	`listing_id` text NOT NULL,
	`buyer_member_id` text NOT NULL,
	`client_request_id` text NOT NULL,
	`product_id` text NOT NULL,
	`warehouse_code` text NOT NULL,
	`state_code` text NOT NULL,
	`quantity` integer NOT NULL,
	`unit_price_cents` integer NOT NULL,
	`merchandise_subtotal_cents` integer NOT NULL,
	`commission_bps` integer DEFAULT 300 NOT NULL,
	`commission_cents` integer NOT NULL,
	`payment_cost_cents` integer DEFAULT 0 NOT NULL,
	`tax_cents` integer DEFAULT 0 NOT NULL,
	`handling_cents` integer DEFAULT 0 NOT NULL,
	`seller_proceeds_cents` integer NOT NULL,
	`total_cents` integer NOT NULL,
	`payment_provider` text DEFAULT 'SIMULATION',
	`payment_reference` text,
	`runtime_mode` text DEFAULT 'DEMO' NOT NULL,
	`business_date` text DEFAULT (date('now', '-7 hours')) NOT NULL,
	`failure_code` text,
	`status` text DEFAULT 'ALLOCATED' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `exchange_listings`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`buyer_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`warehouse_code`) REFERENCES `warehouses`(`code`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "exchange_trades_state_code" CHECK(length("__new_exchange_trades"."state_code") = 2),
	CONSTRAINT "exchange_trades_quantity" CHECK(typeof("__new_exchange_trades"."quantity") = 'integer' and "__new_exchange_trades"."quantity" between 1 and 10000),
	CONSTRAINT "exchange_trades_merchandise" CHECK(typeof("__new_exchange_trades"."unit_price_cents") = 'integer' and typeof("__new_exchange_trades"."merchandise_subtotal_cents") = 'integer' and "__new_exchange_trades"."unit_price_cents" > 0 and "__new_exchange_trades"."merchandise_subtotal_cents" = "__new_exchange_trades"."unit_price_cents" * "__new_exchange_trades"."quantity"),
	CONSTRAINT "exchange_trades_commission" CHECK(typeof("__new_exchange_trades"."commission_bps") = 'integer' and typeof("__new_exchange_trades"."commission_cents") = 'integer' and "__new_exchange_trades"."commission_bps" = 300 and "__new_exchange_trades"."commission_cents" = CAST(("__new_exchange_trades"."merchandise_subtotal_cents" * "__new_exchange_trades"."commission_bps" + 5000) / 10000 AS INTEGER)),
	CONSTRAINT "exchange_trades_costs" CHECK(typeof("__new_exchange_trades"."payment_cost_cents") = 'integer' and typeof("__new_exchange_trades"."tax_cents") = 'integer' and typeof("__new_exchange_trades"."handling_cents") = 'integer' and "__new_exchange_trades"."payment_cost_cents" >= 0 and "__new_exchange_trades"."tax_cents" >= 0 and "__new_exchange_trades"."handling_cents" >= 0),
	CONSTRAINT "exchange_trades_seller_proceeds" CHECK(typeof("__new_exchange_trades"."seller_proceeds_cents") = 'integer' and "__new_exchange_trades"."seller_proceeds_cents" = "__new_exchange_trades"."merchandise_subtotal_cents" - "__new_exchange_trades"."commission_cents" and "__new_exchange_trades"."seller_proceeds_cents" >= 0),
	CONSTRAINT "exchange_trades_total" CHECK(typeof("__new_exchange_trades"."total_cents") = 'integer' and "__new_exchange_trades"."total_cents" = "__new_exchange_trades"."merchandise_subtotal_cents" + "__new_exchange_trades"."payment_cost_cents" + "__new_exchange_trades"."tax_cents" + "__new_exchange_trades"."handling_cents"),
	CONSTRAINT "exchange_trades_provider" CHECK(("__new_exchange_trades"."payment_provider" is null and "__new_exchange_trades"."payment_reference" is null) or ("__new_exchange_trades"."payment_provider" is not null and "__new_exchange_trades"."payment_reference" is not null)),
	CONSTRAINT "exchange_trades_runtime_mode" CHECK("__new_exchange_trades"."runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION')),
	CONSTRAINT "exchange_trades_business_date" CHECK(length("__new_exchange_trades"."business_date") = 10 and strftime('%Y-%m-%d', "__new_exchange_trades"."business_date") = "__new_exchange_trades"."business_date"),
	CONSTRAINT "exchange_trades_failure_code" CHECK("__new_exchange_trades"."failure_code" is null or length("__new_exchange_trades"."failure_code") between 3 and 80),
	CONSTRAINT "exchange_trades_status" CHECK("__new_exchange_trades"."status" in ('PROCESSING', 'ALLOCATED', 'FAILED_RELEASED', 'CANCELLED', 'MANUAL_REVIEW'))
);
--> statement-breakpoint
INSERT INTO `__new_exchange_trades`("id", "listing_id", "buyer_member_id", "client_request_id", "product_id", "warehouse_code", "state_code", "quantity", "unit_price_cents", "merchandise_subtotal_cents", "commission_bps", "commission_cents", "payment_cost_cents", "tax_cents", "handling_cents", "seller_proceeds_cents", "total_cents", "payment_provider", "payment_reference", "runtime_mode", "business_date", "failure_code", "status", "created_at", "updated_at") SELECT "id", "listing_id", "buyer_member_id", "client_request_id", "product_id", "warehouse_code", "state_code", "quantity", "unit_price_cents", "merchandise_subtotal_cents", "commission_bps", "commission_cents", "payment_cost_cents", "tax_cents", "handling_cents", "seller_proceeds_cents", "total_cents", "payment_provider", "payment_reference", 'DEMO', COALESCE(date("created_at", '-7 hours'), date('now', '-7 hours')), NULL, "status", "created_at", "created_at" FROM `exchange_trades`;--> statement-breakpoint
DROP TABLE `exchange_trades`;--> statement-breakpoint
ALTER TABLE `__new_exchange_trades` RENAME TO `exchange_trades`;--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_trades_buyer_request_unique` ON `exchange_trades` (`buyer_member_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `exchange_trades_buyer_created_idx` ON `exchange_trades` (`buyer_member_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `exchange_trades_listing_created_idx` ON `exchange_trades` (`listing_id`,`created_at`);--> statement-breakpoint
INSERT INTO `exchange_custody_movements` SELECT * FROM `__migration_0011_exchange_custody_movements`;--> statement-breakpoint
CREATE TABLE `__new_order_allocations` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`member_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`allocation_type` text NOT NULL,
	`warehouse_code` text NOT NULL,
	`state` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `commerce_orders`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "order_allocations_quantity" CHECK("__new_order_allocations"."quantity" between 1 and 50),
	CONSTRAINT "order_allocations_type" CHECK("__new_order_allocations"."allocation_type" in ('STORAGE', 'PICKUP')),
	CONSTRAINT "order_allocations_state" CHECK("__new_order_allocations"."state" in ('ESCROWED', 'ALLOCATED', 'RESERVED', 'RELEASED'))
);
--> statement-breakpoint
INSERT INTO `__new_order_allocations`("id", "order_id", "member_id", "product_id", "quantity", "allocation_type", "warehouse_code", "state", "created_at", "updated_at") SELECT "id", "order_id", "member_id", "product_id", "quantity", "allocation_type", "warehouse_code", "state", "created_at", "created_at" FROM `order_allocations`;--> statement-breakpoint
DROP TABLE `order_allocations`;--> statement-breakpoint
ALTER TABLE `__new_order_allocations` RENAME TO `order_allocations`;--> statement-breakpoint
CREATE UNIQUE INDEX `order_allocations_order_unique` ON `order_allocations` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_allocations_member_created_idx` ON `order_allocations` (`member_id`,`created_at`);--> statement-breakpoint
INSERT INTO `order_allocations` (
  `id`, `order_id`, `member_id`, `product_id`, `quantity`, `allocation_type`,
  `warehouse_code`, `state`, `created_at`, `updated_at`
)
SELECT `id`, `order_id`, `member_id`, `product_id`, `quantity`, `allocation_type`,
  `warehouse_code`, `state`, `created_at`, `created_at`
FROM `__migration_0011_order_allocations`;--> statement-breakpoint
CREATE VIEW `custody_lot_balances` AS
  SELECT account_id, lot_id,
    SUM(quantity_delta) AS sealed_boxes,
    SUM(cost_delta_cents) AS cost_basis_cents
  FROM (
    SELECT to_account_id AS account_id, lot_id, quantity AS quantity_delta,
      received_cost_cents AS cost_delta_cents
    FROM custody_lot_transfers
    UNION ALL
    SELECT from_account_id AS account_id, lot_id, -quantity AS quantity_delta,
      -released_cost_cents AS cost_delta_cents
    FROM custody_lot_transfers
  ) entries
  GROUP BY account_id, lot_id
  HAVING SUM(quantity_delta) <> 0 OR SUM(cost_delta_cents) <> 0;--> statement-breakpoint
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
  OR (NEW.account_type = 'ORDER_ESCROW' AND NOT EXISTS (
    SELECT 1 FROM commerce_orders o
    JOIN order_allocations allocation ON allocation.order_id = o.id
    WHERE o.id = NEW.entity_id AND NEW.entity_type = 'order'
      AND NEW.member_id IS NULL AND NEW.merchant_id IS NULL
      AND allocation.warehouse_code = NEW.warehouse_code
      AND allocation.state = 'ESCROWED'
      AND o.runtime_mode <> 'DEMO'
      AND o.status = 'PAYMENT_AUTHORIZATION_PENDING'
  ))
  OR (NEW.account_type = 'EXCHANGE_RESERVED' AND NOT EXISTS (
    SELECT 1 FROM exchange_listings l
    WHERE l.id = NEW.entity_id AND NEW.entity_type = 'exchange_listing'
      AND l.seller_member_id = NEW.member_id AND l.warehouse_code = NEW.warehouse_code
      AND l.seller_kind = 'MEMBER'
  ))
  OR (NEW.account_type = 'EXCHANGE_TRADE_ESCROW' AND NOT EXISTS (
    SELECT 1 FROM exchange_trades t
    WHERE t.id = NEW.entity_id AND NEW.entity_type = 'exchange_trade'
      AND NEW.member_id IS NULL AND NEW.merchant_id IS NULL
      AND t.warehouse_code = NEW.warehouse_code AND t.status = 'PROCESSING'
      AND t.runtime_mode <> 'DEMO'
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
  (NEW.correlation_type = 'ORDER_ESCROW' AND NOT EXISTS (
    SELECT 1 FROM commerce_orders o
    JOIN order_allocations allocation ON allocation.order_id = o.id
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE o.id = NEW.correlation_id
      AND o.status = 'PAYMENT_AUTHORIZATION_PENDING'
      AND o.runtime_mode <> 'DEMO'
      AND allocation.state = 'ESCROWED'
      AND allocation.member_id = o.member_id AND allocation.product_id = o.product_id
      AND allocation.warehouse_code = lot.warehouse_code AND lot.product_id = o.product_id
      AND source.account_type = 'MERCHANT_AVAILABLE' AND source.merchant_id = o.merchant_id
      AND destination.account_type = 'ORDER_ESCROW'
      AND destination.entity_type = 'order' AND destination.entity_id = o.id
      AND COALESCE((
        SELECT SUM(existing.quantity) FROM custody_lot_transfers existing
        WHERE existing.correlation_type = 'ORDER_ESCROW'
          AND existing.correlation_id = o.id
      ), 0) + NEW.quantity <= o.quantity
  ))
  OR (NEW.correlation_type IN ('ORDER_STORAGE', 'ORDER_PICKUP') AND NOT EXISTS (
    SELECT 1 FROM commerce_orders o
    JOIN order_allocations allocation ON allocation.order_id = o.id
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE o.id = NEW.correlation_id AND lot.product_id = o.product_id
      AND allocation.member_id = o.member_id AND allocation.product_id = o.product_id
      AND allocation.warehouse_code = lot.warehouse_code
      AND (
        (o.runtime_mode = 'DEMO'
          AND source.account_type = 'MERCHANT_AVAILABLE' AND source.merchant_id = o.merchant_id)
        OR (o.runtime_mode <> 'DEMO' AND source.account_type = 'ORDER_ESCROW'
          AND source.entity_type = 'order' AND source.entity_id = o.id)
      )
      AND destination.member_id = o.member_id
      AND ((NEW.correlation_type = 'ORDER_STORAGE' AND allocation.allocation_type = 'STORAGE'
          AND allocation.state = 'ALLOCATED' AND destination.account_type = 'MEMBER_AVAILABLE')
        OR (NEW.correlation_type = 'ORDER_PICKUP' AND destination.account_type = 'PICKUP_RESERVED'
          AND allocation.allocation_type = 'PICKUP' AND allocation.state = 'RESERVED'
          AND destination.entity_type = 'order' AND destination.entity_id = o.id))
      AND COALESCE((
        SELECT SUM(existing.quantity) FROM custody_lot_transfers existing
        WHERE existing.correlation_type = NEW.correlation_type
          AND existing.correlation_id = o.id
      ), 0) + NEW.quantity <= o.quantity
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
  OR (NEW.correlation_type = 'EXCHANGE_TRADE_ESCROW' AND NOT EXISTS (
    SELECT 1 FROM exchange_trades t
    JOIN exchange_listings l ON l.id = t.listing_id
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE t.id = NEW.correlation_id AND t.status = 'PROCESSING'
      AND t.runtime_mode <> 'DEMO'
      AND lot.product_id = t.product_id AND lot.warehouse_code = t.warehouse_code
      AND destination.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND destination.entity_type = 'exchange_trade' AND destination.entity_id = t.id
      AND ((l.seller_kind = 'MEMBER' AND source.account_type = 'EXCHANGE_RESERVED'
          AND source.entity_type = 'exchange_listing' AND source.entity_id = l.id)
        OR (l.seller_kind = 'DEALER' AND source.account_type = 'DEALER_CONSIGNMENT'
          AND source.entity_type = 'dealer_consignment' AND source.entity_id = l.source_consignment_id))
      AND COALESCE((
        SELECT SUM(existing.quantity) FROM custody_lot_transfers existing
        WHERE existing.correlation_type = 'EXCHANGE_TRADE_ESCROW'
          AND existing.correlation_id = t.id
      ), 0) + NEW.quantity <= t.quantity
  ))
  OR (NEW.correlation_type = 'EXCHANGE_TRADE' AND NOT EXISTS (
    SELECT 1 FROM exchange_trades t
    JOIN exchange_listings l ON l.id = t.listing_id
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE t.id = NEW.correlation_id AND lot.product_id = t.product_id
      AND destination.account_type = 'MEMBER_AVAILABLE' AND destination.member_id = t.buyer_member_id
      AND ((t.runtime_mode <> 'DEMO' AND source.account_type = 'EXCHANGE_TRADE_ESCROW'
          AND source.entity_type = 'exchange_trade' AND source.entity_id = t.id)
        OR (t.runtime_mode = 'DEMO' AND l.seller_kind = 'MEMBER'
          AND source.account_type = 'EXCHANGE_RESERVED'
          AND source.entity_type = 'exchange_listing' AND source.entity_id = l.id)
        OR (t.runtime_mode = 'DEMO' AND l.seller_kind = 'DEALER'
          AND source.account_type = 'DEALER_CONSIGNMENT'
          AND source.entity_type = 'dealer_consignment' AND source.entity_id = l.source_consignment_id))
      AND COALESCE((
        SELECT SUM(existing.quantity) FROM custody_lot_transfers existing
        WHERE existing.correlation_type = 'EXCHANGE_TRADE'
          AND existing.correlation_id = t.id
      ), 0) + NEW.quantity <= t.quantity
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
BEGIN SELECT RAISE(ABORT, 'custody lot reversal does not mirror original transfer'); END;--> statement-breakpoint
CREATE TRIGGER `commerce_orders_immutable_identity`
BEFORE UPDATE ON `commerce_orders`
WHEN NEW.id IS NOT OLD.id
  OR NEW.member_id IS NOT OLD.member_id
  OR NEW.quote_id IS NOT OLD.quote_id
  OR NEW.product_id IS NOT OLD.product_id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.client_request_id IS NOT OLD.client_request_id
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.fulfillment IS NOT OLD.fulfillment
  OR NEW.amount_cents IS NOT OLD.amount_cents
  OR NEW.payment_method IS NOT OLD.payment_method
  OR NEW.runtime_mode IS NOT OLD.runtime_mode
  OR NEW.business_date IS NOT OLD.business_date
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'commerce order identity is immutable'); END;--> statement-breakpoint
CREATE TRIGGER `commerce_orders_provider_references_set_once`
BEFORE UPDATE ON `commerce_orders`
WHEN (OLD.payment_authorization_ref IS NOT NULL AND NEW.payment_authorization_ref IS NOT OLD.payment_authorization_ref)
  OR (OLD.payment_capture_ref IS NOT NULL AND NEW.payment_capture_ref IS NOT OLD.payment_capture_ref)
  OR (OLD.warehouse_hold_ref IS NOT NULL AND NEW.warehouse_hold_ref IS NOT OLD.warehouse_hold_ref)
BEGIN SELECT RAISE(ABORT, 'commerce order provider references are set-once'); END;--> statement-breakpoint
CREATE TRIGGER `commerce_orders_non_demo_initial_state`
BEFORE INSERT ON `commerce_orders`
WHEN NEW.runtime_mode <> 'DEMO' AND (
  NEW.status <> 'PAYMENT_AUTHORIZATION_PENDING'
  OR NEW.payment_authorization_ref IS NOT NULL
  OR NEW.payment_capture_ref IS NOT NULL
  OR NEW.warehouse_hold_ref IS NOT NULL
  OR NEW.failure_code IS NOT NULL
)
BEGIN SELECT RAISE(ABORT, 'non-Demo commerce orders must start pending without provider outcome evidence'); END;--> statement-breakpoint
CREATE TRIGGER `commerce_orders_reference_shape_insert`
BEFORE INSERT ON `commerce_orders`
WHEN (NEW.status IN (
  'AUTHORIZED', 'WAREHOUSE_HOLD_PENDING', 'WAREHOUSE_HELD',
  'PAYMENT_CAPTURE_PENDING', 'PAYMENT_CAPTURED', 'CUSTODY_CONFIRM_PENDING',
  'ALLOCATED', 'PICKUP_RESERVED', 'VOID_REQUIRED', 'VOID_PENDING',
  'HOLD_RELEASE_REQUIRED', 'HOLD_RELEASE_PENDING', 'REFUND_REQUIRED', 'REFUND_PENDING'
) AND NEW.payment_authorization_ref IS NULL)
  OR (NEW.status IN (
    'WAREHOUSE_HELD', 'PAYMENT_CAPTURE_PENDING', 'PAYMENT_CAPTURED',
    'CUSTODY_CONFIRM_PENDING', 'ALLOCATED', 'PICKUP_RESERVED',
    'HOLD_RELEASE_REQUIRED', 'HOLD_RELEASE_PENDING', 'REFUND_REQUIRED', 'REFUND_PENDING'
  ) AND NEW.warehouse_hold_ref IS NULL)
  OR (NEW.status IN (
    'PAYMENT_CAPTURED', 'CUSTODY_CONFIRM_PENDING', 'ALLOCATED',
    'PICKUP_RESERVED', 'REFUND_REQUIRED', 'REFUND_PENDING'
  ) AND NEW.payment_capture_ref IS NULL)
BEGIN SELECT RAISE(ABORT, 'commerce order state is missing provider evidence'); END;--> statement-breakpoint
CREATE TRIGGER `commerce_orders_status_transition`
BEFORE UPDATE ON `commerce_orders`
WHEN NEW.status <> OLD.status AND NOT (
  (OLD.status = 'PAYMENT_AUTHORIZATION_PENDING' AND NEW.status IN ('AUTHORIZED', 'DECLINED', 'CANCELLED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'AUTHORIZED' AND (
    NEW.status IN ('WAREHOUSE_HOLD_PENDING', 'VOID_REQUIRED', 'CANCELLED', 'MANUAL_REVIEW')
    OR (OLD.runtime_mode = 'DEMO' AND NEW.status IN ('ALLOCATED', 'PICKUP_RESERVED'))
  ))
  OR (OLD.status = 'WAREHOUSE_HOLD_PENDING' AND NEW.status IN ('WAREHOUSE_HELD', 'VOID_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'WAREHOUSE_HELD' AND NEW.status IN ('PAYMENT_CAPTURE_PENDING', 'HOLD_RELEASE_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'PAYMENT_CAPTURE_PENDING' AND NEW.status IN ('PAYMENT_CAPTURED', 'HOLD_RELEASE_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'PAYMENT_CAPTURED' AND NEW.status IN ('CUSTODY_CONFIRM_PENDING', 'REFUND_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'CUSTODY_CONFIRM_PENDING' AND NEW.status IN ('ALLOCATED', 'PICKUP_RESERVED', 'REFUND_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'VOID_REQUIRED' AND NEW.status IN ('VOID_PENDING', 'MANUAL_REVIEW'))
  OR (OLD.status = 'VOID_PENDING' AND NEW.status IN ('CANCELLED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'HOLD_RELEASE_REQUIRED' AND NEW.status IN ('HOLD_RELEASE_PENDING', 'MANUAL_REVIEW'))
  OR (OLD.status = 'HOLD_RELEASE_PENDING' AND NEW.status IN ('CANCELLED', 'VOID_REQUIRED', 'REFUND_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'REFUND_REQUIRED' AND NEW.status IN ('REFUND_PENDING', 'MANUAL_REVIEW'))
  OR (OLD.status = 'REFUND_PENDING' AND NEW.status IN ('CANCELLED', 'HOLD_RELEASE_REQUIRED', 'MANUAL_REVIEW'))
)
BEGIN SELECT RAISE(ABORT, 'illegal commerce order status transition'); END;--> statement-breakpoint
CREATE TRIGGER `commerce_orders_reference_shape`
BEFORE UPDATE ON `commerce_orders`
WHEN (NEW.status IN (
  'AUTHORIZED', 'WAREHOUSE_HOLD_PENDING', 'WAREHOUSE_HELD',
  'PAYMENT_CAPTURE_PENDING', 'PAYMENT_CAPTURED', 'CUSTODY_CONFIRM_PENDING',
  'ALLOCATED', 'PICKUP_RESERVED', 'VOID_REQUIRED', 'VOID_PENDING',
  'HOLD_RELEASE_REQUIRED', 'HOLD_RELEASE_PENDING', 'REFUND_REQUIRED', 'REFUND_PENDING'
) AND NEW.payment_authorization_ref IS NULL)
  OR (NEW.status IN (
    'WAREHOUSE_HELD', 'PAYMENT_CAPTURE_PENDING', 'PAYMENT_CAPTURED',
    'CUSTODY_CONFIRM_PENDING', 'ALLOCATED', 'PICKUP_RESERVED',
    'HOLD_RELEASE_REQUIRED', 'HOLD_RELEASE_PENDING', 'REFUND_REQUIRED', 'REFUND_PENDING'
  ) AND NEW.warehouse_hold_ref IS NULL)
  OR (NEW.status IN ('PAYMENT_CAPTURED', 'CUSTODY_CONFIRM_PENDING', 'ALLOCATED', 'PICKUP_RESERVED', 'REFUND_REQUIRED', 'REFUND_PENDING')
    AND NEW.payment_capture_ref IS NULL)
BEGIN SELECT RAISE(ABORT, 'commerce order state is missing provider evidence'); END;--> statement-breakpoint
CREATE TRIGGER `commerce_orders_no_delete`
BEFORE DELETE ON `commerce_orders`
BEGIN SELECT RAISE(ABORT, 'commerce orders cannot be deleted'); END;--> statement-breakpoint
CREATE TRIGGER `order_allocations_immutable_identity`
BEFORE UPDATE ON `order_allocations`
WHEN NEW.id IS NOT OLD.id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.member_id IS NOT OLD.member_id
  OR NEW.product_id IS NOT OLD.product_id
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.allocation_type IS NOT OLD.allocation_type
  OR NEW.warehouse_code IS NOT OLD.warehouse_code
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'order allocation identity is immutable'); END;--> statement-breakpoint
CREATE TRIGGER `order_allocations_order_binding`
BEFORE INSERT ON `order_allocations`
WHEN NOT EXISTS (
  SELECT 1 FROM commerce_orders orders
  WHERE orders.id = NEW.order_id
    AND orders.member_id = NEW.member_id
    AND orders.product_id = NEW.product_id
    AND orders.quantity = NEW.quantity
    AND orders.fulfillment = NEW.allocation_type
    AND (
      (orders.runtime_mode = 'DEMO' AND NEW.state IN ('ALLOCATED', 'RESERVED'))
      OR (orders.runtime_mode <> 'DEMO' AND NEW.state = 'ESCROWED'
        AND orders.status = 'PAYMENT_AUTHORIZATION_PENDING')
    )
)
BEGIN SELECT RAISE(ABORT, 'order allocation does not match its order'); END;--> statement-breakpoint
CREATE TRIGGER `order_allocations_state_transition`
BEFORE UPDATE ON `order_allocations`
WHEN NEW.state <> OLD.state AND NOT (
  OLD.state = 'ESCROWED' AND NEW.state IN ('ALLOCATED', 'RESERVED', 'RELEASED')
)
BEGIN SELECT RAISE(ABORT, 'illegal order allocation state transition'); END;--> statement-breakpoint
CREATE TRIGGER `order_allocations_no_delete`
BEFORE DELETE ON `order_allocations`
BEGIN SELECT RAISE(ABORT, 'order allocations cannot be deleted'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trades_immutable_identity`
BEFORE UPDATE ON `exchange_trades`
WHEN NEW.id IS NOT OLD.id
  OR NEW.listing_id IS NOT OLD.listing_id
  OR NEW.buyer_member_id IS NOT OLD.buyer_member_id
  OR NEW.client_request_id IS NOT OLD.client_request_id
  OR NEW.product_id IS NOT OLD.product_id
  OR NEW.warehouse_code IS NOT OLD.warehouse_code
  OR NEW.state_code IS NOT OLD.state_code
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.unit_price_cents IS NOT OLD.unit_price_cents
  OR NEW.merchandise_subtotal_cents IS NOT OLD.merchandise_subtotal_cents
  OR NEW.commission_bps IS NOT OLD.commission_bps
  OR NEW.commission_cents IS NOT OLD.commission_cents
  OR NEW.payment_cost_cents IS NOT OLD.payment_cost_cents
  OR NEW.tax_cents IS NOT OLD.tax_cents
  OR NEW.handling_cents IS NOT OLD.handling_cents
  OR NEW.seller_proceeds_cents IS NOT OLD.seller_proceeds_cents
  OR NEW.total_cents IS NOT OLD.total_cents
  OR NEW.runtime_mode IS NOT OLD.runtime_mode
  OR NEW.business_date IS NOT OLD.business_date
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'exchange trade identity is immutable'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trades_provider_reference_set_once`
BEFORE UPDATE ON `exchange_trades`
WHEN (OLD.payment_provider IS NOT NULL AND NEW.payment_provider IS NOT OLD.payment_provider)
  OR (OLD.payment_reference IS NOT NULL AND NEW.payment_reference IS NOT OLD.payment_reference)
BEGIN SELECT RAISE(ABORT, 'exchange trade payment evidence is set-once'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trades_listing_binding`
BEFORE INSERT ON `exchange_trades`
WHEN NOT EXISTS (
  SELECT 1 FROM exchange_listings listing
  WHERE listing.id = NEW.listing_id
    AND listing.product_id = NEW.product_id
    AND listing.warehouse_code = NEW.warehouse_code
    AND listing.state_code = NEW.state_code
    AND listing.ask_unit_price_cents = NEW.unit_price_cents
)
BEGIN SELECT RAISE(ABORT, 'exchange trade does not match its listing'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trades_non_demo_initial_state`
BEFORE INSERT ON `exchange_trades`
WHEN NEW.runtime_mode <> 'DEMO' AND (
  NEW.status <> 'PROCESSING'
  OR NEW.payment_provider IS NOT NULL
  OR NEW.payment_reference IS NOT NULL
  OR NEW.failure_code IS NOT NULL
)
BEGIN SELECT RAISE(ABORT, 'non-Demo exchange trades must start processing without provider outcome evidence'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trades_status_transition`
BEFORE UPDATE ON `exchange_trades`
WHEN NEW.status <> OLD.status AND NOT (
  OLD.status = 'PROCESSING'
  AND NEW.status IN ('ALLOCATED', 'FAILED_RELEASED', 'CANCELLED', 'MANUAL_REVIEW')
)
BEGIN SELECT RAISE(ABORT, 'illegal exchange trade status transition'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trades_non_demo_terminal_evidence`
BEFORE UPDATE ON `exchange_trades`
WHEN OLD.runtime_mode <> 'DEMO' AND NEW.status <> OLD.status AND (
  (NEW.status = 'ALLOCATED' AND (
    NEW.payment_provider IS NULL OR NEW.payment_reference IS NULL
    OR NOT EXISTS (
      SELECT 1 FROM workflow_commands command
      WHERE command.workflow_type = 'EXCHANGE_TRADE'
        AND command.aggregate_id = OLD.id
        AND command.command_type = 'PAYMENT_AUTHORIZE'
        AND command.status = 'SUCCEEDED'
        AND command.provider_reference = NEW.payment_reference
    )
    OR COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts escrow ON escrow.id = balance.account_id
      WHERE escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
        AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = OLD.id
    ), 0) <> 0
    OR COALESCE((
      SELECT SUM(transfer.quantity)
      FROM custody_lot_transfers transfer
      JOIN custody_accounts source ON source.id = transfer.from_account_id
      JOIN custody_accounts destination ON destination.id = transfer.to_account_id
      WHERE transfer.correlation_type = 'EXCHANGE_TRADE'
        AND transfer.correlation_id = OLD.id
        AND source.account_type = 'EXCHANGE_TRADE_ESCROW'
        AND source.entity_type = 'exchange_trade' AND source.entity_id = OLD.id
        AND destination.account_type = 'MEMBER_AVAILABLE'
        AND destination.member_id = OLD.buyer_member_id
    ), 0) <> OLD.quantity
  ))
  OR (NEW.status IN ('FAILED_RELEASED', 'CANCELLED') AND (
    NEW.failure_code IS NULL
    OR COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts escrow ON escrow.id = balance.account_id
      WHERE escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
        AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = OLD.id
    ), 0) <> 0
  ))
)
BEGIN SELECT RAISE(ABORT, 'non-Demo exchange trade terminal state lacks payment or custody evidence'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trades_no_delete`
BEFORE DELETE ON `exchange_trades`
BEGIN SELECT RAISE(ABORT, 'exchange trades cannot be deleted'); END;--> statement-breakpoint
CREATE TRIGGER `workflow_commands_order_aggregate_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.runtime_mode <> 'DEMO' AND NEW.workflow_type = 'ORDER' AND NOT EXISTS (
  SELECT 1 FROM commerce_orders o
  WHERE o.id = NEW.aggregate_id
    AND o.member_id IS NEW.actor_member_id
    AND o.runtime_mode = NEW.runtime_mode
    AND o.business_date = NEW.business_date
    AND o.status = NEW.expected_state
    AND (NEW.amount_cents IS NULL OR NEW.amount_cents = o.amount_cents)
    AND (NEW.currency IS NULL OR NEW.currency = 'USD')
    AND NEW.command_type = 'PAYMENT_AUTHORIZE'
    AND NEW.predecessor_command_id IS NULL
    AND NEW.expected_state = 'PAYMENT_AUTHORIZATION_PENDING'
    AND NEW.success_state = 'AUTHORIZED'
    AND NEW.rejection_state = 'DECLINED'
    AND NEW.provider_key = 'PAYMENTS'
    AND NEW.client_request_id = o.client_request_id
    AND NEW.sensitive_input_ref IS NOT NULL
    AND NEW.amount_cents = o.amount_cents AND NEW.currency = 'USD'
    AND json_extract(NEW.payload_json, '$.orderId') = o.id
    AND json_extract(NEW.payload_json, '$.quoteId') = o.quote_id
    AND json_extract(NEW.payload_json, '$.merchantAccountId') = o.merchant_id
    AND json_extract(NEW.payload_json, '$.customerReference') = o.member_id
    AND json_extract(NEW.payload_json, '$.amountCents') = o.amount_cents
    AND json_extract(NEW.payload_json, '$.currency') = 'USD'
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts escrow ON escrow.id = balance.account_id
      WHERE escrow.account_type = 'ORDER_ESCROW'
        AND escrow.entity_type = 'order' AND escrow.entity_id = o.id
    ), 0) = o.quantity
)
BEGIN SELECT RAISE(ABORT, 'workflow command order binding mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `workflow_commands_exchange_trade_aggregate_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.runtime_mode <> 'DEMO' AND NEW.workflow_type = 'EXCHANGE_TRADE' AND NOT EXISTS (
  SELECT 1 FROM exchange_trades t
  WHERE t.id = NEW.aggregate_id
    AND t.buyer_member_id IS NEW.actor_member_id
    AND t.runtime_mode = NEW.runtime_mode
    AND t.business_date = NEW.business_date
    AND t.status = 'PROCESSING'
    AND NEW.command_type = 'PAYMENT_AUTHORIZE'
    AND NEW.predecessor_command_id IS NULL
    AND NEW.client_request_id = t.client_request_id
    AND NEW.expected_state = 'PAYMENT_AUTHORIZATION_PENDING'
    AND NEW.success_state = 'PAYMENT_AUTHORIZED'
    AND NEW.rejection_state = 'PAYMENT_AUTHORIZATION_REJECTED'
    AND NEW.provider_key = 'PAYMENTS'
    AND NEW.amount_cents = t.total_cents AND NEW.currency = 'USD'
    AND NEW.sensitive_input_ref IS NOT NULL
    AND json_extract(NEW.payload_json, '$.tradeId') = t.id
    AND json_extract(NEW.payload_json, '$.listingId') = t.listing_id
    AND json_extract(NEW.payload_json, '$.amountCents') = t.total_cents
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts escrow ON escrow.id = balance.account_id
      WHERE escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
        AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = t.id
    ), 0) = t.quantity
)
BEGIN SELECT RAISE(ABORT, 'workflow command exchange trade binding mismatch'); END;--> statement-breakpoint
DROP TABLE `__migration_0011_payment_events`;--> statement-breakpoint
DROP TABLE `__migration_0011_order_allocations`;--> statement-breakpoint
DROP TABLE `__migration_0011_custody_movements`;--> statement-breakpoint
DROP TABLE `__migration_0011_value_ledger_entries`;--> statement-breakpoint
DROP TABLE `__migration_0011_custody_lot_transfers`;--> statement-breakpoint
DROP TABLE `__migration_0011_exchange_custody_movements`;--> statement-breakpoint
CREATE TRIGGER `payment_events_no_delete`
BEFORE DELETE ON `payment_events`
BEGIN SELECT RAISE(ABORT, 'payment events are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `value_ledger_entries_no_delete`
BEFORE DELETE ON `value_ledger_entries`
BEGIN SELECT RAISE(ABORT, 'value ledger entries are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `custody_movements_no_delete`
BEFORE DELETE ON `custody_movements`
BEGIN SELECT RAISE(ABORT, 'custody movements are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_custody_movements_no_delete`
BEFORE DELETE ON `exchange_custody_movements`
BEGIN SELECT RAISE(ABORT, 'exchange custody movements are append-only'); END;--> statement-breakpoint
CREATE TABLE `__migration_0011_foreign_key_guard` (
  `violation_count` integer NOT NULL CHECK (`violation_count` = 0)
);--> statement-breakpoint
INSERT INTO `__migration_0011_foreign_key_guard` (`violation_count`)
SELECT COUNT(*) FROM pragma_foreign_key_check;--> statement-breakpoint
DROP TABLE `__migration_0011_foreign_key_guard`;
