CREATE TABLE `activity_events` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`category` text NOT NULL,
	`detail` text NOT NULL,
	`state` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "activity_events_category" CHECK("activity_events"."category" in ('MARKET', 'QUOTE', 'PAYMENT', 'CUSTODY', 'PICKUP', 'BUYBACK', 'SYSTEM')),
	CONSTRAINT "activity_events_detail_length" CHECK(length("activity_events"."detail") between 3 and 500)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `activity_events_member_dedupe_unique` ON `activity_events` (`member_id`,`dedupe_key`);--> statement-breakpoint
CREATE INDEX `activity_events_member_created_idx` ON `activity_events` (`member_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `buyback_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`product_id` text NOT NULL,
	`client_request_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`indicative_unit_price_cents` integer NOT NULL,
	`indicative_total_cents` integer NOT NULL,
	`status` text DEFAULT 'REVIEW_PENDING' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "buyback_requests_quantity" CHECK("buyback_requests"."quantity" between 1 and 10000),
	CONSTRAINT "buyback_requests_money" CHECK("buyback_requests"."indicative_unit_price_cents" > 0 and "buyback_requests"."indicative_total_cents" = "buyback_requests"."indicative_unit_price_cents" * "buyback_requests"."quantity"),
	CONSTRAINT "buyback_requests_status" CHECK("buyback_requests"."status" in ('REVIEW_PENDING', 'OFFERED', 'ACCEPTED', 'DECLINED', 'CANCELLED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `buyback_requests_member_request_unique` ON `buyback_requests` (`member_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `buyback_requests_member_created_idx` ON `buyback_requests` (`member_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `commerce_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`quote_id` text NOT NULL,
	`product_id` text NOT NULL,
	`merchant_id` text DEFAULT 'mrc_0001' NOT NULL,
	`client_request_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`fulfillment` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`status` text NOT NULL,
	`payment_authorization_ref` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`quote_id`) REFERENCES `commerce_quotes`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "commerce_orders_status" CHECK("commerce_orders"."status" in ('AUTHORIZED', 'ALLOCATED', 'PICKUP_RESERVED', 'DECLINED', 'CANCELLED')),
	CONSTRAINT "commerce_orders_fulfillment" CHECK("commerce_orders"."fulfillment" in ('STORAGE', 'PICKUP')),
	CONSTRAINT "commerce_orders_quantity" CHECK("commerce_orders"."quantity" between 1 and 50),
	CONSTRAINT "commerce_orders_amount" CHECK("commerce_orders"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_orders_quote_unique` ON `commerce_orders` (`quote_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_orders_member_request_unique` ON `commerce_orders` (`member_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `commerce_orders_member_created_idx` ON `commerce_orders` (`member_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `commerce_quotes` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`product_id` text NOT NULL,
	`merchant_id` text DEFAULT 'mrc_0001' NOT NULL,
	`client_request_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`fulfillment` text NOT NULL,
	`unit_price_cents` integer NOT NULL,
	`subtotal_cents` integer NOT NULL,
	`market_reference_cents` integer NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchant_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "commerce_quotes_quantity" CHECK("commerce_quotes"."quantity" between 1 and 50),
	CONSTRAINT "commerce_quotes_money" CHECK("commerce_quotes"."unit_price_cents" > 0 and "commerce_quotes"."subtotal_cents" = "commerce_quotes"."unit_price_cents" * "commerce_quotes"."quantity" and "commerce_quotes"."market_reference_cents" > 0),
	CONSTRAINT "commerce_quotes_fulfillment" CHECK("commerce_quotes"."fulfillment" in ('STORAGE', 'PICKUP')),
	CONSTRAINT "commerce_quotes_status" CHECK("commerce_quotes"."status" in ('ACTIVE', 'USED', 'EXPIRED', 'CANCELLED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_quotes_member_request_unique` ON `commerce_quotes` (`member_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `commerce_quotes_member_created_idx` ON `commerce_quotes` (`member_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `custody_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`product_id` text NOT NULL,
	`order_id` text,
	`movement_type` text NOT NULL,
	`quantity_delta` integer NOT NULL,
	`warehouse_code` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`order_id`) REFERENCES `commerce_orders`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "custody_movements_type" CHECK("custody_movements"."movement_type" in ('OPENING_BALANCE', 'PURCHASE_ALLOCATION', 'BUYBACK_RELEASE')),
	CONSTRAINT "custody_movements_nonzero" CHECK("custody_movements"."quantity_delta" <> 0)
);
--> statement-breakpoint
CREATE INDEX `custody_movements_member_created_idx` ON `custody_movements` (`member_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `custody_positions` (
	`member_id` text NOT NULL,
	`product_id` text NOT NULL,
	`sealed_boxes` integer NOT NULL,
	`total_cost_cents` integer NOT NULL,
	`status` text DEFAULT 'AVAILABLE' NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`member_id`, `product_id`),
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "custody_positions_units" CHECK("custody_positions"."sealed_boxes" >= 0),
	CONSTRAINT "custody_positions_cost" CHECK("custody_positions"."total_cost_cents" >= 0),
	CONSTRAINT "custody_positions_status" CHECK("custody_positions"."status" in ('AVAILABLE', 'HELD', 'CLOSED'))
);
--> statement-breakpoint
CREATE INDEX `custody_positions_member_status_idx` ON `custody_positions` (`member_id`,`status`);--> statement-breakpoint
CREATE TABLE `demo_accounts` (
	`member_id` text PRIMARY KEY NOT NULL,
	`seeded_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`fixture_version` text NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `inventory_balances` (
	`product_id` text PRIMARY KEY NOT NULL,
	`merchant_id` text DEFAULT 'mrc_0001' NOT NULL,
	`warehouse_code` text NOT NULL,
	`available_boxes` integer NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchant_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`warehouse_code`) REFERENCES `warehouses`(`code`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "inventory_available_nonnegative" CHECK("inventory_balances"."available_boxes" >= 0)
);
--> statement-breakpoint
CREATE INDEX `inventory_merchant_warehouse_idx` ON `inventory_balances` (`merchant_id`,`warehouse_code`);--> statement-breakpoint
CREATE TABLE `market_outlooks` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`forecast_7d_cents` integer NOT NULL,
	`forecast_7d_low_cents` integer NOT NULL,
	`forecast_7d_high_cents` integer NOT NULL,
	`shortage_7d_pct` integer NOT NULL,
	`confidence_7d_pct` integer NOT NULL,
	`forecast_30d_cents` integer NOT NULL,
	`forecast_30d_low_cents` integer NOT NULL,
	`forecast_30d_high_cents` integer NOT NULL,
	`shortage_30d_pct` integer NOT NULL,
	`confidence_30d_pct` integer NOT NULL,
	`forecast_90d_cents` integer NOT NULL,
	`forecast_90d_low_cents` integer NOT NULL,
	`forecast_90d_high_cents` integer NOT NULL,
	`shortage_90d_pct` integer NOT NULL,
	`confidence_90d_pct` integer NOT NULL,
	`trend` text NOT NULL,
	`drivers_json` text NOT NULL,
	`source_health_json` text NOT NULL,
	`narrative` text NOT NULL,
	`generated_at` text NOT NULL,
	`data_cutoff_at` text NOT NULL,
	`model_version` text NOT NULL,
	`data_mode` text DEFAULT 'SEEDED_DEMO' NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "market_outlooks_ranges_7d" CHECK("market_outlooks"."forecast_7d_low_cents" <= "market_outlooks"."forecast_7d_cents" and "market_outlooks"."forecast_7d_cents" <= "market_outlooks"."forecast_7d_high_cents"),
	CONSTRAINT "market_outlooks_ranges_30d" CHECK("market_outlooks"."forecast_30d_low_cents" <= "market_outlooks"."forecast_30d_cents" and "market_outlooks"."forecast_30d_cents" <= "market_outlooks"."forecast_30d_high_cents"),
	CONSTRAINT "market_outlooks_ranges_90d" CHECK("market_outlooks"."forecast_90d_low_cents" <= "market_outlooks"."forecast_90d_cents" and "market_outlooks"."forecast_90d_cents" <= "market_outlooks"."forecast_90d_high_cents"),
	CONSTRAINT "market_outlooks_shortage_monotonic" CHECK("market_outlooks"."shortage_7d_pct" between 0 and 100 and "market_outlooks"."shortage_30d_pct" between "market_outlooks"."shortage_7d_pct" and 100 and "market_outlooks"."shortage_90d_pct" between "market_outlooks"."shortage_30d_pct" and 100),
	CONSTRAINT "market_outlooks_confidence" CHECK("market_outlooks"."confidence_7d_pct" between 0 and 100 and "market_outlooks"."confidence_30d_pct" between 0 and 100 and "market_outlooks"."confidence_90d_pct" between 0 and 100),
	CONSTRAINT "market_outlooks_trend" CHECK("market_outlooks"."trend" in ('EASING', 'STABLE', 'TIGHTENING')),
	CONSTRAINT "market_outlooks_data_mode" CHECK("market_outlooks"."data_mode" in ('SEEDED_DEMO', 'MONITORED_MARKET'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_outlooks_product_unique` ON `market_outlooks` (`product_id`);--> statement-breakpoint
CREATE TABLE `market_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`index_price_cents` integer NOT NULL,
	`low_price_cents` integer NOT NULL,
	`high_price_cents` integer NOT NULL,
	`previous_index_cents` integer NOT NULL,
	`source_count` integer NOT NULL,
	`eligible_source_count` integer NOT NULL,
	`confidence_pct` integer NOT NULL,
	`observed_at` text NOT NULL,
	`method_version` text NOT NULL,
	`data_mode` text DEFAULT 'SEEDED_DEMO' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "market_snapshots_prices" CHECK("market_snapshots"."low_price_cents" > 0 and "market_snapshots"."index_price_cents" >= "market_snapshots"."low_price_cents" and "market_snapshots"."high_price_cents" >= "market_snapshots"."index_price_cents"),
	CONSTRAINT "market_snapshots_confidence" CHECK("market_snapshots"."confidence_pct" between 0 and 100),
	CONSTRAINT "market_snapshots_source_counts" CHECK("market_snapshots"."source_count" >= "market_snapshots"."eligible_source_count" and "market_snapshots"."eligible_source_count" >= 0),
	CONSTRAINT "market_snapshots_data_mode" CHECK("market_snapshots"."data_mode" in ('SEEDED_DEMO', 'MONITORED_MARKET'))
);
--> statement-breakpoint
CREATE INDEX `market_snapshots_product_observed_idx` ON `market_snapshots` (`product_id`,`observed_at`);--> statement-breakpoint
CREATE TABLE `merchant_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`legal_name` text NOT NULL,
	`platform_role` text NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "merchant_accounts_role" CHECK("merchant_accounts"."platform_role" = 'AMMOSYNC_MERCHANT'),
	CONSTRAINT "merchant_accounts_status" CHECK("merchant_accounts"."status" in ('ACTIVE', 'INACTIVE'))
);
--> statement-breakpoint
CREATE TABLE `order_allocations` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`member_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`allocation_type` text NOT NULL,
	`warehouse_code` text NOT NULL,
	`state` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `commerce_orders`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "order_allocations_quantity" CHECK("order_allocations"."quantity" between 1 and 50),
	CONSTRAINT "order_allocations_type" CHECK("order_allocations"."allocation_type" in ('STORAGE', 'PICKUP')),
	CONSTRAINT "order_allocations_state" CHECK("order_allocations"."state" in ('ALLOCATED', 'RESERVED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_allocations_order_unique` ON `order_allocations` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_allocations_member_created_idx` ON `order_allocations` (`member_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `payment_events` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`member_id` text NOT NULL,
	`merchant_id` text NOT NULL,
	`event_type` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`provider` text NOT NULL,
	`provider_reference` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `commerce_orders`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "payment_events_type" CHECK("payment_events"."event_type" in ('AUTHORIZED', 'CAPTURED', 'VOIDED', 'REFUNDED')),
	CONSTRAINT "payment_events_amount" CHECK("payment_events"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_events_order_type_unique` ON `payment_events` (`order_id`,`event_type`);--> statement-breakpoint
CREATE INDEX `payment_events_member_created_idx` ON `payment_events` (`member_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`manufacturer` text NOT NULL,
	`product_name` text NOT NULL,
	`caliber` text NOT NULL,
	`specification` text NOT NULL,
	`pack_size` integer NOT NULL,
	`mpn` text NOT NULL,
	`tone` text NOT NULL,
	`offer_price_cents` integer NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "products_pack_size" CHECK("products"."pack_size" between 1 and 10000),
	CONSTRAINT "products_offer_price" CHECK("products"."offer_price_cents" > 0),
	CONSTRAINT "products_tone" CHECK("products"."tone" in ('AMBER', 'IVORY', 'GRAPHITE')),
	CONSTRAINT "products_status" CHECK("products"."status" in ('ACTIVE', 'INACTIVE'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_mpn_pack_unique` ON `products` (`manufacturer`,`mpn`,`pack_size`);--> statement-breakpoint
CREATE INDEX `products_caliber_status_idx` ON `products` (`caliber`,`status`);--> statement-breakpoint
CREATE TABLE `warehouses` (
	`code` text PRIMARY KEY NOT NULL,
	`merchant_id` text NOT NULL,
	`name` text NOT NULL,
	`state_code` text NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchant_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "warehouses_state_code" CHECK(length("warehouses"."state_code") = 2),
	CONSTRAINT "warehouses_status" CHECK("warehouses"."status" in ('ACTIVE', 'INACTIVE'))
);
--> statement-breakpoint
CREATE INDEX `warehouses_merchant_status_idx` ON `warehouses` (`merchant_id`,`status`);
--> statement-breakpoint
INSERT INTO `merchant_accounts` (`id`, `legal_name`, `platform_role`, `status`) VALUES
  ('mrc_0001', 'Four Peaks LLC', 'AMMOSYNC_MERCHANT', 'ACTIVE');
--> statement-breakpoint
INSERT INTO `warehouses` (`code`, `merchant_id`, `name`, `state_code`, `status`) VALUES
  ('FP-AZ-01', 'mrc_0001', 'Four Peaks Arizona Test Warehouse', 'AZ', 'ACTIVE');
--> statement-breakpoint
INSERT INTO `products` (`id`, `manufacturer`, `product_name`, `caliber`, `specification`, `pack_size`, `mpn`, `tone`, `offer_price_cents`, `status`) VALUES
  ('federal-ae9ap', 'Federal', 'American Eagle Handgun', '9mm Luger', '124 GR · FMJ', 50, 'AE9AP', 'AMBER', 1428, 'ACTIVE'),
  ('winchester-q3131a', 'Winchester', 'USA White Box M193', '5.56 NATO', '55 GR · FMJ', 20, 'Q3131A', 'IVORY', 1084, 'ACTIVE'),
  ('cci-0030', 'CCI', 'Blazer Brass', '.45 Auto', '230 GR · FMJ', 50, '0030', 'GRAPHITE', 2490, 'ACTIVE');
--> statement-breakpoint
INSERT INTO `inventory_balances` (`product_id`, `merchant_id`, `warehouse_code`, `available_boxes`) VALUES
  ('federal-ae9ap', 'mrc_0001', 'FP-AZ-01', 284),
  ('winchester-q3131a', 'mrc_0001', 'FP-AZ-01', 172),
  ('cci-0030', 'mrc_0001', 'FP-AZ-01', 42);
--> statement-breakpoint
INSERT INTO `market_snapshots` (`id`, `product_id`, `index_price_cents`, `low_price_cents`, `high_price_cents`, `previous_index_cents`, `source_count`, `eligible_source_count`, `confidence_pct`, `observed_at`, `method_version`, `data_mode`) VALUES
  ('snap-federal-demo-20260822', 'federal-ae9ap', 1446, 1399, 1520, 1421, 42, 36, 91, '2026-08-22T18:00:00Z', 'index-demo-v1', 'SEEDED_DEMO'),
  ('snap-winchester-demo-20260822', 'winchester-q3131a', 1106, 1029, 1174, 1099, 34, 28, 88, '2026-08-22T18:00:00Z', 'index-demo-v1', 'SEEDED_DEMO'),
  ('snap-cci-demo-20260822', 'cci-0030', 2518, 2399, 2690, 2491, 21, 16, 74, '2026-08-22T18:00:00Z', 'index-demo-v1', 'SEEDED_DEMO');
--> statement-breakpoint
INSERT INTO `market_outlooks` (
  `id`, `product_id`,
  `forecast_7d_cents`, `forecast_7d_low_cents`, `forecast_7d_high_cents`, `shortage_7d_pct`, `confidence_7d_pct`,
  `forecast_30d_cents`, `forecast_30d_low_cents`, `forecast_30d_high_cents`, `shortage_30d_pct`, `confidence_30d_pct`,
  `forecast_90d_cents`, `forecast_90d_low_cents`, `forecast_90d_high_cents`, `shortage_90d_pct`, `confidence_90d_pct`,
  `trend`, `drivers_json`, `source_health_json`, `narrative`, `generated_at`, `data_cutoff_at`, `model_version`, `data_mode`
) VALUES
  (
    'outlook-federal-demo-v1', 'federal-ae9ap',
    1452, 1418, 1489, 8, 87,
    1477, 1385, 1579, 18, 78,
    1516, 1298, 1773, 30, 64,
    'TIGHTENING',
    '[{"label":"Demand velocity","direction":"UP","evidence":"Up 9% in the seeded 14-day fixture"},{"label":"Seller breadth","direction":"UP","evidence":"Qualified in-stock breadth down 4%"},{"label":"Distributor lead time","direction":"NEUTRAL","evidence":"Stable at nine days"}]',
    '[{"label":"Qualified sources","value":"36"},{"label":"In stock","value":"31"},{"label":"Median observation age","value":"3h"}]',
    'Risk is gradually rising for Federal AE9AP. The deterministic model estimates an 18% chance of a tight-supply event within 30 days, driven by firmer demand and slightly narrower seller breadth.',
    '2026-08-22T18:00:00Z', '2026-08-22T17:45:00Z', 'forecast-demo-v1', 'SEEDED_DEMO'
  ),
  (
    'outlook-winchester-demo-v1', 'winchester-q3131a',
    1111, 1077, 1148, 12, 84,
    1134, 1041, 1237, 29, 73,
    1183, 951, 1468, 46, 58,
    'TIGHTENING',
    '[{"label":"Demand velocity","direction":"UP","evidence":"Up 17% in the seeded 14-day fixture"},{"label":"Seller breadth","direction":"UP","evidence":"Qualified in-stock breadth down 11%"},{"label":"Distributor lead time","direction":"UP","evidence":"Increased four days to 15 days"}]',
    '[{"label":"Qualified sources","value":"28"},{"label":"In stock","value":"20"},{"label":"Median observation age","value":"5h"}]',
    'Supply risk is rising for Winchester Q3131A. The deterministic model estimates a 29% chance of a tight-supply event within 30 days, led by declining seller breadth and longer replenishment times.',
    '2026-08-22T18:00:00Z', '2026-08-22T17:45:00Z', 'forecast-demo-v1', 'SEEDED_DEMO'
  ),
  (
    'outlook-cci-demo-v1', 'cci-0030',
    2532, 2438, 2639, 20, 69,
    2596, 2350, 2874, 41, 57,
    2708, 2124, 3452, 60, 42,
    'TIGHTENING',
    '[{"label":"Seller breadth","direction":"UP","evidence":"Qualified in-stock breadth down 18%"},{"label":"Distributor lead time","direction":"UP","evidence":"Increased seven days to 21 days"},{"label":"Coverage quality","direction":"NEUTRAL","evidence":"Limited to 16 qualified sources"}]',
    '[{"label":"Qualified sources","value":"16"},{"label":"In stock","value":"9"},{"label":"Median observation age","value":"8h"}]',
    'CCI 0030 carries elevated uncertainty and tightening risk. The deterministic model estimates a 41% chance of a tight-supply event within 30 days, but lower source coverage reduces confidence.',
    '2026-08-22T18:00:00Z', '2026-08-22T17:45:00Z', 'forecast-demo-v1', 'SEEDED_DEMO'
  );
--> statement-breakpoint
INSERT OR IGNORE INTO `review_features` (`id`, `area`, `title`, `summary`, `status`, `voting_open`, `sort_order`) VALUES
  ('market-outlook', 'Market', 'AI shortage and market outlook', 'Explainable 7-, 30- and 90-day price ranges, tight-supply probabilities, confidence and evidence drivers.', 'BUILDING', 1, 15);
