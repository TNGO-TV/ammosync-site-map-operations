PRAGMA foreign_keys=OFF;
--> statement-breakpoint
PRAGMA defer_foreign_keys=ON;
--> statement-breakpoint
CREATE TABLE `__new_commerce_offers` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`merchant_id` text NOT NULL,
	`audience` text NOT NULL,
	`price_per_box_cents` integer NOT NULL,
	`minimum_boxes` integer NOT NULL,
	`quantity_increment_boxes` integer NOT NULL,
	`maximum_boxes` integer NOT NULL,
	`display_unit` text NOT NULL,
	`boxes_per_display_unit` integer NOT NULL,
	`fulfillment_summary` text NOT NULL,
	`lead_time_summary` text NOT NULL,
	`runtime_mode` text DEFAULT 'DEMO' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchant_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "commerce_offers_audience" CHECK("audience" in ('CONSUMER', 'DEALER')),
	CONSTRAINT "commerce_offers_money" CHECK(typeof("price_per_box_cents") = 'integer' and "price_per_box_cents" > 0),
	CONSTRAINT "commerce_offers_quantity" CHECK("minimum_boxes" >= 1 and "quantity_increment_boxes" >= 1 and "maximum_boxes" >= "minimum_boxes"),
	CONSTRAINT "commerce_offers_display_unit" CHECK("display_unit" in ('BOX', 'CASE', 'PALLET') and "boxes_per_display_unit" >= 1),
	CONSTRAINT "commerce_offers_text" CHECK(length(trim("fulfillment_summary")) between 3 and 240 and length(trim("lead_time_summary")) between 3 and 240),
	CONSTRAINT "commerce_offers_runtime_mode" CHECK("runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION', 'LIVE')),
	CONSTRAINT "commerce_offers_status" CHECK("status" in ('ACTIVE', 'INACTIVE')),
	CONSTRAINT "commerce_offers_time" CHECK("starts_at" >= 0 and ("ends_at" is null or "ends_at" > "starts_at"))
);
--> statement-breakpoint
INSERT INTO `__new_commerce_offers` (`id`, `product_id`, `merchant_id`, `audience`, `price_per_box_cents`, `minimum_boxes`, `quantity_increment_boxes`, `maximum_boxes`, `display_unit`, `boxes_per_display_unit`, `fulfillment_summary`, `lead_time_summary`, `runtime_mode`, `status`, `starts_at`, `ends_at`, `created_at`, `updated_at`) SELECT `id`, `product_id`, `merchant_id`, `audience`, `price_per_box_cents`, `minimum_boxes`, `quantity_increment_boxes`, `maximum_boxes`, `display_unit`, `boxes_per_display_unit`, `fulfillment_summary`, `lead_time_summary`, `runtime_mode`, `status`, `starts_at`, `ends_at`, `created_at`, `updated_at` FROM `commerce_offers`;
--> statement-breakpoint
DROP TABLE `commerce_offers`;
--> statement-breakpoint
ALTER TABLE `__new_commerce_offers` RENAME TO `commerce_offers`;
--> statement-breakpoint
CREATE INDEX `commerce_offers_audience_status_idx` ON `commerce_offers` (`audience`,`status`,`starts_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_offers_product_audience_mode_unique` ON `commerce_offers` (`product_id`,`merchant_id`,`audience`,`runtime_mode`);
--> statement-breakpoint
CREATE TABLE `__new_group_buy_campaigns` (
	`id` text PRIMARY KEY NOT NULL,
	`offer_id` text NOT NULL,
	`product_id` text NOT NULL,
	`merchant_id` text NOT NULL,
	`audience` text NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`opening_threshold_boxes` integer NOT NULL,
	`minimum_commitment_boxes` integer NOT NULL,
	`commitment_increment_boxes` integer NOT NULL,
	`maximum_commitment_boxes` integer NOT NULL,
	`opens_at` integer NOT NULL,
	`closes_at` integer NOT NULL,
	`runtime_mode` text DEFAULT 'DEMO' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`offer_id`) REFERENCES `commerce_offers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchant_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "group_buy_campaigns_audience" CHECK("audience" in ('CONSUMER', 'DEALER')),
	CONSTRAINT "group_buy_campaigns_title" CHECK(length(trim("title")) between 3 and 160),
	CONSTRAINT "group_buy_campaigns_status" CHECK("status" in ('DRAFT', 'OPEN', 'LOCKED', 'EXPIRED', 'CANCELLED', 'CONVERTED')),
	CONSTRAINT "group_buy_campaigns_quantity" CHECK("opening_threshold_boxes" >= 1 and "minimum_commitment_boxes" >= 1 and "commitment_increment_boxes" >= 1 and "maximum_commitment_boxes" >= "minimum_commitment_boxes" and "opening_threshold_boxes" >= "minimum_commitment_boxes"),
	CONSTRAINT "group_buy_campaigns_time" CHECK("opens_at" >= 0 and "closes_at" > "opens_at"),
	CONSTRAINT "group_buy_campaigns_runtime_mode" CHECK("runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION', 'LIVE'))
);
--> statement-breakpoint
INSERT INTO `__new_group_buy_campaigns` (`id`, `offer_id`, `product_id`, `merchant_id`, `audience`, `title`, `status`, `opening_threshold_boxes`, `minimum_commitment_boxes`, `commitment_increment_boxes`, `maximum_commitment_boxes`, `opens_at`, `closes_at`, `runtime_mode`, `created_at`, `updated_at`) SELECT `id`, `offer_id`, `product_id`, `merchant_id`, `audience`, `title`, `status`, `opening_threshold_boxes`, `minimum_commitment_boxes`, `commitment_increment_boxes`, `maximum_commitment_boxes`, `opens_at`, `closes_at`, `runtime_mode`, `created_at`, `updated_at` FROM `group_buy_campaigns`;
--> statement-breakpoint
DROP TABLE `group_buy_campaigns`;
--> statement-breakpoint
ALTER TABLE `__new_group_buy_campaigns` RENAME TO `group_buy_campaigns`;
--> statement-breakpoint
CREATE INDEX `group_buy_campaigns_audience_status_close_idx` ON `group_buy_campaigns` (`audience`,`status`,`closes_at`);
--> statement-breakpoint
CREATE INDEX `group_buy_campaigns_due_close_idx` ON `group_buy_campaigns` (`closes_at`,`id`) WHERE "group_buy_campaigns"."status" = 'OPEN';
--> statement-breakpoint
CREATE INDEX `group_buy_campaigns_offer_status_idx` ON `group_buy_campaigns` (`offer_id`,`status`);
--> statement-breakpoint
CREATE TABLE `__new_group_buy_close_snapshots` (
  `id` text PRIMARY KEY NOT NULL,
  `campaign_id` text NOT NULL,
  `offer_id` text NOT NULL,
  `product_id` text NOT NULL,
  `merchant_id` text NOT NULL,
  `audience` text NOT NULL,
  `runtime_mode` text NOT NULL,
  `status` text NOT NULL,
  `locked_boxes` integer NOT NULL,
  `selected_tier_threshold_boxes` integer NOT NULL,
  `unit_price_cents` integer NOT NULL,
  `market_reference_cents` integer NOT NULL,
  `stock_available_boxes` integer NOT NULL,
  `warehouse_code` text NOT NULL,
  `acceptance_expires_at` integer NOT NULL,
  `terms_sha256` text NOT NULL,
  `reason_code` text,
  `version` integer DEFAULT 1 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`campaign_id`) REFERENCES `group_buy_campaigns`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`offer_id`) REFERENCES `commerce_offers`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`merchant_id`) REFERENCES `merchant_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`warehouse_code`) REFERENCES `warehouses`(`code`) ON UPDATE no action ON DELETE restrict,
  CONSTRAINT `group_buy_close_snapshots_audience` CHECK (`audience` in ('CONSUMER', 'DEALER')),
  CONSTRAINT `group_buy_close_snapshots_runtime` CHECK (`runtime_mode` in ('DEMO', 'PILOT', 'PRODUCTION', 'LIVE')),
  CONSTRAINT `group_buy_close_snapshots_status` CHECK (`status` in ('ACCEPTING', 'READY', 'CONVERTING', 'CONVERTED', 'CANCELLED', 'MANUAL_REVIEW')),
  CONSTRAINT `group_buy_close_snapshots_quantity` CHECK (`locked_boxes` >= 1 and `selected_tier_threshold_boxes` >= 1 and `stock_available_boxes` >= 0),
  CONSTRAINT `group_buy_close_snapshots_money` CHECK (`unit_price_cents` > 0 and `market_reference_cents` > 0),
  CONSTRAINT `group_buy_close_snapshots_hash` CHECK (length(`terms_sha256`) = 64 and `terms_sha256` not glob '*[^0-9a-f]*'),
  CONSTRAINT `group_buy_close_snapshots_time` CHECK (`acceptance_expires_at` > `created_at` and `updated_at` >= `created_at`),
  CONSTRAINT `group_buy_close_snapshots_version` CHECK (`version` >= 1),
  CONSTRAINT `group_buy_close_snapshots_reason` CHECK (`reason_code` is null or length(`reason_code`) between 3 and 80)
);
--> statement-breakpoint
INSERT INTO `__new_group_buy_close_snapshots` (`id`, `campaign_id`, `offer_id`, `product_id`, `merchant_id`, `audience`, `runtime_mode`, `status`, `locked_boxes`, `selected_tier_threshold_boxes`, `unit_price_cents`, `market_reference_cents`, `stock_available_boxes`, `warehouse_code`, `acceptance_expires_at`, `terms_sha256`, `reason_code`, `version`, `created_at`, `updated_at`) SELECT `id`, `campaign_id`, `offer_id`, `product_id`, `merchant_id`, `audience`, `runtime_mode`, `status`, `locked_boxes`, `selected_tier_threshold_boxes`, `unit_price_cents`, `market_reference_cents`, `stock_available_boxes`, `warehouse_code`, `acceptance_expires_at`, `terms_sha256`, `reason_code`, `version`, `created_at`, `updated_at` FROM `group_buy_close_snapshots`;
--> statement-breakpoint
DROP TABLE `group_buy_close_snapshots`;
--> statement-breakpoint
ALTER TABLE `__new_group_buy_close_snapshots` RENAME TO `group_buy_close_snapshots`;
--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_close_snapshots_campaign_unique` ON `group_buy_close_snapshots` (`campaign_id`);
--> statement-breakpoint
CREATE INDEX `group_buy_close_snapshots_finalization_idx` ON `group_buy_close_snapshots` (`updated_at`,`id`) WHERE "group_buy_close_snapshots"."status" in ('ACCEPTING', 'READY');
--> statement-breakpoint
CREATE INDEX `group_buy_close_snapshots_status_expiry_idx` ON `group_buy_close_snapshots` (`status`,`acceptance_expires_at`);
--> statement-breakpoint
CREATE TABLE `__new_group_buy_participant_acceptances` (
  `id` text PRIMARY KEY NOT NULL,
  `snapshot_id` text NOT NULL,
  `campaign_id` text NOT NULL,
  `commitment_id` text NOT NULL,
  `account_id` text NOT NULL,
  `member_id` text NOT NULL,
  `audience` text NOT NULL,
  `committed_quantity_boxes` integer NOT NULL,
  `accepted_quantity_boxes` integer,
  `unit_price_cents` integer NOT NULL,
  `subtotal_cents` integer,
  `fulfillment` text,
  `payment_method` text,
  `payment_input_ref` text,
  `last_action_request_id` text,
  `status` text NOT NULL,
  `decision_expires_at` integer NOT NULL,
  `decided_at` integer,
  `converted_at` integer,
  `version` integer DEFAULT 1 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`snapshot_id`) REFERENCES `group_buy_close_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`campaign_id`) REFERENCES `group_buy_campaigns`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`commitment_id`) REFERENCES `group_buy_commitments`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`account_id`) REFERENCES `purchasing_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
  CONSTRAINT `group_buy_acceptances_audience` CHECK (`audience` in ('CONSUMER', 'DEALER')),
  CONSTRAINT `group_buy_acceptances_quantity` CHECK (`committed_quantity_boxes` >= 1 and (`accepted_quantity_boxes` is null or `accepted_quantity_boxes` between 1 and `committed_quantity_boxes`)),
  CONSTRAINT `group_buy_acceptances_money` CHECK (`unit_price_cents` > 0 and (`subtotal_cents` is null or `subtotal_cents` = `accepted_quantity_boxes` * `unit_price_cents`)),
  CONSTRAINT `group_buy_acceptances_fulfillment` CHECK (`fulfillment` is null or `fulfillment` in ('STORAGE', 'PICKUP', 'SHIP')),
  CONSTRAINT `group_buy_acceptances_payment` CHECK (`payment_method` is null or `payment_method` in ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD')),
  CONSTRAINT `group_buy_acceptances_request` CHECK (`last_action_request_id` is null or length(`last_action_request_id`) between 8 and 128),
  CONSTRAINT `group_buy_acceptances_status` CHECK (`status` in ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'CONVERTED')),
  CONSTRAINT `group_buy_acceptances_shape` CHECK (
    (`status` = 'PENDING' and `accepted_quantity_boxes` is null and `subtotal_cents` is null and `fulfillment` is null and `payment_method` is null and `last_action_request_id` is null and `decided_at` is null and `converted_at` is null)
    or (`status` in ('ACCEPTED', 'CONVERTED') and `accepted_quantity_boxes` is not null and `subtotal_cents` is not null and `fulfillment` is not null and `payment_method` in ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD') and `last_action_request_id` is not null and `decided_at` is not null and (`status` <> 'CONVERTED' or `converted_at` is not null))
    or (`status` in ('DECLINED', 'EXPIRED', 'CANCELLED') and `accepted_quantity_boxes` is null and `subtotal_cents` is null and `fulfillment` is null and `payment_method` is null and `last_action_request_id` is not null and `decided_at` is not null and `converted_at` is null)
  ),
  CONSTRAINT `group_buy_acceptances_time` CHECK (`decision_expires_at` > `created_at` and `updated_at` >= `created_at` and (`decided_at` is null or `decided_at` between `created_at` and `updated_at`) and (`converted_at` is null or `converted_at` between `decided_at` and `updated_at`)),
  CONSTRAINT `group_buy_acceptances_version` CHECK (`version` >= 1)
);
--> statement-breakpoint
INSERT INTO `__new_group_buy_participant_acceptances` (`id`, `snapshot_id`, `campaign_id`, `commitment_id`, `account_id`, `member_id`, `audience`, `committed_quantity_boxes`, `accepted_quantity_boxes`, `unit_price_cents`, `subtotal_cents`, `fulfillment`, `payment_method`, `payment_input_ref`, `last_action_request_id`, `status`, `decision_expires_at`, `decided_at`, `converted_at`, `version`, `created_at`, `updated_at`) SELECT `id`, `snapshot_id`, `campaign_id`, `commitment_id`, `account_id`, `member_id`, `audience`, `committed_quantity_boxes`, `accepted_quantity_boxes`, `unit_price_cents`, `subtotal_cents`, `fulfillment`, `payment_method`, `payment_input_ref`, `last_action_request_id`, `status`, `decision_expires_at`, `decided_at`, `converted_at`, `version`, `created_at`, `updated_at` FROM `group_buy_participant_acceptances`;
--> statement-breakpoint
DROP TABLE `group_buy_participant_acceptances`;
--> statement-breakpoint
ALTER TABLE `__new_group_buy_participant_acceptances` RENAME TO `group_buy_participant_acceptances`;
--> statement-breakpoint
CREATE INDEX `group_buy_acceptances_account_status_idx` ON `group_buy_participant_acceptances` (`account_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_acceptances_commitment_unique` ON `group_buy_participant_acceptances` (`commitment_id`);
--> statement-breakpoint
CREATE INDEX `group_buy_acceptances_due_expiry_idx` ON `group_buy_participant_acceptances` (`decision_expires_at`,`id`) WHERE "group_buy_participant_acceptances"."status" = 'PENDING';
--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_acceptances_snapshot_account_unique` ON `group_buy_participant_acceptances` (`snapshot_id`,`account_id`);
--> statement-breakpoint
CREATE INDEX `group_buy_acceptances_snapshot_status_idx` ON `group_buy_participant_acceptances` (`snapshot_id`,`status`,`decision_expires_at`);
--> statement-breakpoint
CREATE TABLE `__new_group_buy_conversion_items` (
  `id` text PRIMARY KEY NOT NULL,
  `snapshot_id` text NOT NULL,
  `acceptance_id` text NOT NULL,
  `sequence` integer NOT NULL,
  `conversion_key` text NOT NULL,
  `quantity_boxes` integer NOT NULL,
  `amount_cents` integer NOT NULL,
  `quote_id` text,
  `order_id` text,
  `status` text DEFAULT 'PENDING' NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`snapshot_id`) REFERENCES `group_buy_close_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`acceptance_id`) REFERENCES `group_buy_participant_acceptances`(`id`) ON UPDATE no action ON DELETE restrict,
  CONSTRAINT `group_buy_conversion_items_sequence` CHECK (`sequence` between 1 and 100),
  CONSTRAINT `group_buy_conversion_items_quantity` CHECK (`quantity_boxes` between 1 and 100000),
  CONSTRAINT `group_buy_conversion_items_money` CHECK (`amount_cents` > 0),
  CONSTRAINT `group_buy_conversion_items_identity` CHECK (length(`conversion_key`) between 8 and 180),
  CONSTRAINT `group_buy_conversion_items_status` CHECK (`status` in ('PENDING', 'QUOTE_CREATED', 'ORDER_CREATED', 'CANCELLED', 'MANUAL_REVIEW')),
  CONSTRAINT `group_buy_conversion_items_shape` CHECK ((`status` = 'PENDING' and `quote_id` is null and `order_id` is null) or (`status` = 'QUOTE_CREATED' and `quote_id` is not null and `order_id` is null) or (`status` = 'ORDER_CREATED' and `quote_id` is not null and `order_id` is not null) or (`status` in ('CANCELLED', 'MANUAL_REVIEW') and `order_id` is null)),
  CONSTRAINT `group_buy_conversion_items_time` CHECK (`created_at` >= 0 and `updated_at` >= `created_at`)
);
--> statement-breakpoint
INSERT INTO `__new_group_buy_conversion_items` (`id`, `snapshot_id`, `acceptance_id`, `sequence`, `conversion_key`, `quantity_boxes`, `amount_cents`, `quote_id`, `order_id`, `status`, `created_at`, `updated_at`) SELECT `id`, `snapshot_id`, `acceptance_id`, `sequence`, `conversion_key`, `quantity_boxes`, `amount_cents`, `quote_id`, `order_id`, `status`, `created_at`, `updated_at` FROM `group_buy_conversion_items`;
--> statement-breakpoint
DROP TABLE `group_buy_conversion_items`;
--> statement-breakpoint
ALTER TABLE `__new_group_buy_conversion_items` RENAME TO `group_buy_conversion_items`;
--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_conversion_items_acceptance_sequence_unique` ON `group_buy_conversion_items` (`acceptance_id`,`sequence`);
--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_conversion_items_conversion_key_unique` ON `group_buy_conversion_items` (`conversion_key`);
--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_conversion_items_order_unique` ON `group_buy_conversion_items` (`order_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_conversion_items_quote_unique` ON `group_buy_conversion_items` (`quote_id`);
--> statement-breakpoint
CREATE INDEX `group_buy_conversion_items_snapshot_status_idx` ON `group_buy_conversion_items` (`snapshot_id`,`status`,`updated_at`);
--> statement-breakpoint
CREATE TABLE `__new_commerce_quotes` (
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
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL, `runtime_mode` text NOT NULL DEFAULT 'DEMO'
  CHECK (`runtime_mode` in ('DEMO', 'PILOT', 'PRODUCTION', 'LIVE')), `signed_payload_json` text, `signed_payload_sha256` text, `signature_sha256` text, `signing_key_id` text, `signed_at` integer, `eligibility_evidence_sha256` text, `purchasing_account_id` text REFERENCES `purchasing_accounts`(`id`) ON DELETE restrict, `audience` text CHECK (`audience` is null or `audience` in ('CONSUMER', 'DEALER')), `offer_id` text REFERENCES `commerce_offers`(`id`) ON DELETE restrict, `group_buy_conversion_item_id` text REFERENCES `group_buy_conversion_items`(`id`) ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchant_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "commerce_quotes_quantity" CHECK("quantity" between 1 and 100000),
	CONSTRAINT "commerce_quotes_money" CHECK("unit_price_cents" > 0 and "subtotal_cents" = "unit_price_cents" * "quantity" and "market_reference_cents" > 0),
	CONSTRAINT "commerce_quotes_fulfillment" CHECK("fulfillment" in ('STORAGE', 'PICKUP', 'SHIP')),
	CONSTRAINT "commerce_quotes_status" CHECK("status" in ('ACTIVE', 'USED', 'EXPIRED', 'CANCELLED'))
);
--> statement-breakpoint
INSERT INTO `__new_commerce_quotes` (`id`, `member_id`, `product_id`, `merchant_id`, `client_request_id`, `quantity`, `fulfillment`, `unit_price_cents`, `subtotal_cents`, `market_reference_cents`, `status`, `expires_at`, `created_at`, `runtime_mode`, `signed_payload_json`, `signed_payload_sha256`, `signature_sha256`, `signing_key_id`, `signed_at`, `eligibility_evidence_sha256`, `purchasing_account_id`, `audience`, `offer_id`, `group_buy_conversion_item_id`) SELECT `id`, `member_id`, `product_id`, `merchant_id`, `client_request_id`, `quantity`, `fulfillment`, `unit_price_cents`, `subtotal_cents`, `market_reference_cents`, `status`, `expires_at`, `created_at`, `runtime_mode`, `signed_payload_json`, `signed_payload_sha256`, `signature_sha256`, `signing_key_id`, `signed_at`, `eligibility_evidence_sha256`, `purchasing_account_id`, `audience`, `offer_id`, `group_buy_conversion_item_id` FROM `commerce_quotes`;
--> statement-breakpoint
DROP TABLE `commerce_quotes`;
--> statement-breakpoint
ALTER TABLE `__new_commerce_quotes` RENAME TO `commerce_quotes`;
--> statement-breakpoint
CREATE INDEX `commerce_quotes_account_created_idx` ON `commerce_quotes` (`purchasing_account_id`,`created_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_quotes_group_buy_item_unique` ON `commerce_quotes` (`group_buy_conversion_item_id`);
--> statement-breakpoint
CREATE INDEX `commerce_quotes_member_created_idx` ON `commerce_quotes` (`member_id`,`created_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_quotes_member_request_unique` ON `commerce_quotes` (`member_id`,`client_request_id`);
--> statement-breakpoint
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
	CONSTRAINT "commerce_orders_runtime_mode" CHECK("runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION', 'LIVE')),
	CONSTRAINT "commerce_orders_business_date" CHECK(length("business_date") = 10 and strftime('%Y-%m-%d', "business_date") = "business_date"),
	CONSTRAINT "commerce_orders_status" CHECK("status" in ('PAYMENT_AUTHORIZATION_PENDING', 'AUTHORIZED', 'WAREHOUSE_HOLD_PENDING', 'WAREHOUSE_HELD', 'PAYMENT_CAPTURE_PENDING', 'PAYMENT_CAPTURED', 'CUSTODY_CONFIRM_PENDING', 'ALLOCATED', 'PICKUP_RESERVED', 'SHIP_RESERVED', 'VOID_REQUIRED', 'VOID_PENDING', 'HOLD_RELEASE_REQUIRED', 'HOLD_RELEASE_PENDING', 'REFUND_REQUIRED', 'REFUND_PENDING', 'DECLINED', 'CANCELLED', 'MANUAL_REVIEW')),
	CONSTRAINT "commerce_orders_authorization_reference" CHECK(("status" = 'PAYMENT_AUTHORIZATION_PENDING' and "payment_authorization_ref" is null) or ("status" <> 'PAYMENT_AUTHORIZATION_PENDING')),
	CONSTRAINT "commerce_orders_authorization_expiry" CHECK("payment_authorization_expires_at" is null or "payment_authorization_expires_at" > 0),
	CONSTRAINT "commerce_orders_failure_code" CHECK("failure_code" is null or length("failure_code") between 3 and 80),
	CONSTRAINT "commerce_orders_fulfillment" CHECK("fulfillment" in ('STORAGE', 'PICKUP', 'SHIP')),
	CONSTRAINT "commerce_orders_payment_method" CHECK("payment_method" in ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD')),
	CONSTRAINT "commerce_orders_quantity" CHECK("quantity" between 1 and 100000),
	CONSTRAINT "commerce_orders_amount" CHECK("amount_cents" > 0)
);
--> statement-breakpoint
INSERT INTO `__new_commerce_orders` (`id`, `member_id`, `quote_id`, `product_id`, `merchant_id`, `client_request_id`, `quantity`, `fulfillment`, `amount_cents`, `payment_method`, `runtime_mode`, `business_date`, `status`, `payment_authorization_ref`, `payment_authorization_expires_at`, `payment_capture_ref`, `warehouse_hold_ref`, `failure_code`, `created_at`, `updated_at`) SELECT `id`, `member_id`, `quote_id`, `product_id`, `merchant_id`, `client_request_id`, `quantity`, `fulfillment`, `amount_cents`, `payment_method`, `runtime_mode`, `business_date`, `status`, `payment_authorization_ref`, `payment_authorization_expires_at`, `payment_capture_ref`, `warehouse_hold_ref`, `failure_code`, `created_at`, `updated_at` FROM `commerce_orders`;
--> statement-breakpoint
DROP TABLE `commerce_orders`;
--> statement-breakpoint
ALTER TABLE `__new_commerce_orders` RENAME TO `commerce_orders`;
--> statement-breakpoint
CREATE INDEX `commerce_orders_member_created_idx` ON `commerce_orders` (`member_id`,`created_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_orders_member_request_unique` ON `commerce_orders` (`member_id`,`client_request_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_orders_quote_unique` ON `commerce_orders` (`quote_id`);
--> statement-breakpoint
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
	CONSTRAINT "order_allocations_quantity" CHECK("quantity" between 1 and 100000),
	CONSTRAINT "order_allocations_type" CHECK("allocation_type" in ('STORAGE', 'PICKUP', 'SHIP')),
	CONSTRAINT "order_allocations_state" CHECK("state" in ('ESCROWED', 'ALLOCATED', 'RESERVED', 'RELEASED'))
);
--> statement-breakpoint
INSERT INTO `__new_order_allocations` (`id`, `order_id`, `member_id`, `product_id`, `quantity`, `allocation_type`, `warehouse_code`, `state`, `created_at`, `updated_at`) SELECT `id`, `order_id`, `member_id`, `product_id`, `quantity`, `allocation_type`, `warehouse_code`, `state`, `created_at`, `updated_at` FROM `order_allocations`;
--> statement-breakpoint
DROP TABLE `order_allocations`;
--> statement-breakpoint
ALTER TABLE `__new_order_allocations` RENAME TO `order_allocations`;
--> statement-breakpoint
CREATE INDEX `order_allocations_member_created_idx` ON `order_allocations` (`member_id`,`created_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_allocations_order_unique` ON `order_allocations` (`order_id`);
--> statement-breakpoint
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
	CONSTRAINT "custody_accounts_type" CHECK("account_type" in ('EXTERNAL', 'MERCHANT_AVAILABLE', 'MEMBER_AVAILABLE', 'PICKUP_RESERVED', 'SHIP_RESERVED', 'ORDER_ESCROW', 'EXCHANGE_RESERVED', 'EXCHANGE_TRADE_ESCROW', 'BUYBACK_RESERVED', 'BUYBACK_QUARANTINE', 'DEALER_CONSIGNMENT')),
	CONSTRAINT "custody_accounts_identity" CHECK(("account_type" = 'EXTERNAL' and "merchant_id" is null and "member_id" is null and "entity_type" is null and "entity_id" is null) or ("account_type" = 'MERCHANT_AVAILABLE' and "merchant_id" is not null and "member_id" is null and "entity_type" is null and "entity_id" is null) or ("account_type" = 'MEMBER_AVAILABLE' and "merchant_id" is null and "member_id" is not null and "entity_type" is null and "entity_id" is null) or ("account_type" in ('PICKUP_RESERVED', 'SHIP_RESERVED', 'EXCHANGE_RESERVED', 'BUYBACK_RESERVED', 'BUYBACK_QUARANTINE', 'DEALER_CONSIGNMENT') and "merchant_id" is null and "member_id" is not null and length("entity_type") between 2 and 64 and length("entity_id") between 1 and 128) or ("account_type" in ('ORDER_ESCROW', 'EXCHANGE_TRADE_ESCROW') and "merchant_id" is null and "member_id" is null and length("entity_type") between 2 and 64 and length("entity_id") between 1 and 128))
);
--> statement-breakpoint
INSERT INTO `__new_custody_accounts` (`id`, `account_type`, `warehouse_code`, `merchant_id`, `member_id`, `entity_type`, `entity_id`, `created_at`) SELECT `id`, `account_type`, `warehouse_code`, `merchant_id`, `member_id`, `entity_type`, `entity_id`, `created_at` FROM `custody_accounts`;
--> statement-breakpoint
DROP TABLE `custody_accounts`;
--> statement-breakpoint
ALTER TABLE `__new_custody_accounts` RENAME TO `custody_accounts`;
--> statement-breakpoint
CREATE INDEX `custody_accounts_entity_idx` ON `custody_accounts` (`entity_type`,`entity_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_external_unique` ON `custody_accounts` (`warehouse_code`) WHERE "custody_accounts"."account_type" = 'EXTERNAL';
--> statement-breakpoint
CREATE INDEX `custody_accounts_member_type_idx` ON `custody_accounts` (`member_id`,`account_type`,`warehouse_code`);
--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_member_unique` ON `custody_accounts` (`member_id`,`warehouse_code`) WHERE "custody_accounts"."account_type" = 'MEMBER_AVAILABLE';
--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_merchant_unique` ON `custody_accounts` (`merchant_id`,`warehouse_code`) WHERE "custody_accounts"."account_type" = 'MERCHANT_AVAILABLE';
--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_reserved_entity_unique` ON `custody_accounts` (`account_type`,`entity_type`,`entity_id`,`warehouse_code`) WHERE "custody_accounts"."account_type" in ('PICKUP_RESERVED', 'SHIP_RESERVED', 'ORDER_ESCROW', 'EXCHANGE_RESERVED', 'EXCHANGE_TRADE_ESCROW', 'BUYBACK_RESERVED', 'BUYBACK_QUARANTINE', 'DEALER_CONSIGNMENT');
--> statement-breakpoint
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
	CONSTRAINT "custody_lot_transfers_accounts" CHECK("from_account_id" <> "to_account_id"),
	CONSTRAINT "custody_lot_transfers_quantity" CHECK(typeof("quantity") = 'integer' and "quantity" > 0),
	CONSTRAINT "custody_lot_transfers_cost" CHECK(typeof("released_cost_cents") = 'integer' and "released_cost_cents" >= 0 and typeof("received_cost_cents") = 'integer' and "received_cost_cents" >= 0),
	CONSTRAINT "custody_lot_transfers_correlation" CHECK("correlation_type" in ('DEMO_SEED', 'ORDER_ESCROW', 'ORDER_STORAGE', 'ORDER_PICKUP', 'ORDER_SHIP', 'EXCHANGE_RESERVE', 'EXCHANGE_TRADE_ESCROW', 'EXCHANGE_TRADE', 'EXCHANGE_CANCEL', 'BUYBACK_RESERVE', 'BUYBACK_CANCEL', 'BUYBACK_RELEASE', 'BUYBACK_QUARANTINE', 'CONSIGNMENT_RECEIPT', 'ADJUSTMENT', 'REVERSAL') and length("correlation_id") between 1 and 128),
	CONSTRAINT "custody_lot_transfers_reversal" CHECK(("correlation_type" = 'REVERSAL' and "reversal_of_id" is not null) or ("correlation_type" <> 'REVERSAL' and "reversal_of_id" is null)),
	CONSTRAINT "custody_lot_transfers_request" CHECK(length("request_id") between 8 and 128),
	CONSTRAINT "custody_lot_transfers_evidence" CHECK(length("evidence_sha256") = 64 and "evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
INSERT INTO `__new_custody_lot_transfers` (`id`, `dedupe_key`, `lot_id`, `from_account_id`, `to_account_id`, `quantity`, `released_cost_cents`, `received_cost_cents`, `correlation_type`, `correlation_id`, `reversal_of_id`, `request_id`, `actor_member_id`, `evidence_sha256`, `occurred_at`, `created_at`) SELECT `id`, `dedupe_key`, `lot_id`, `from_account_id`, `to_account_id`, `quantity`, `released_cost_cents`, `received_cost_cents`, `correlation_type`, `correlation_id`, `reversal_of_id`, `request_id`, `actor_member_id`, `evidence_sha256`, `occurred_at`, `created_at` FROM `custody_lot_transfers`;
--> statement-breakpoint
DROP TABLE `custody_lot_transfers`;
--> statement-breakpoint
ALTER TABLE `__new_custody_lot_transfers` RENAME TO `custody_lot_transfers`;
--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_correlation_idx` ON `custody_lot_transfers` (`correlation_type`,`correlation_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `custody_lot_transfers_dedupe_unique` ON `custody_lot_transfers` (`dedupe_key`);
--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_from_lot_idx` ON `custody_lot_transfers` (`from_account_id`,`lot_id`);
--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_lot_created_idx` ON `custody_lot_transfers` (`lot_id`,`created_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `custody_lot_transfers_reversal_unique` ON `custody_lot_transfers` (`reversal_of_id`);
--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_to_lot_idx` ON `custody_lot_transfers` (`to_account_id`,`lot_id`);
--> statement-breakpoint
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
	CONSTRAINT "exchange_trades_state_code" CHECK(length("state_code") = 2),
	CONSTRAINT "exchange_trades_quantity" CHECK(typeof("quantity") = 'integer' and "quantity" between 1 and 100000),
	CONSTRAINT "exchange_trades_merchandise" CHECK(typeof("unit_price_cents") = 'integer' and typeof("merchandise_subtotal_cents") = 'integer' and "unit_price_cents" > 0 and "merchandise_subtotal_cents" = "unit_price_cents" * "quantity"),
	CONSTRAINT "exchange_trades_commission" CHECK(typeof("commission_bps") = 'integer' and typeof("commission_cents") = 'integer' and "commission_bps" = 300 and "commission_cents" = CAST(("merchandise_subtotal_cents" * "commission_bps" + 5000) / 10000 AS INTEGER)),
	CONSTRAINT "exchange_trades_costs" CHECK(typeof("payment_cost_cents") = 'integer' and typeof("tax_cents") = 'integer' and typeof("handling_cents") = 'integer' and "payment_cost_cents" >= 0 and "tax_cents" >= 0 and "handling_cents" >= 0),
	CONSTRAINT "exchange_trades_seller_proceeds" CHECK(typeof("seller_proceeds_cents") = 'integer' and "seller_proceeds_cents" = "merchandise_subtotal_cents" - "commission_cents" and "seller_proceeds_cents" >= 0),
	CONSTRAINT "exchange_trades_total" CHECK(typeof("total_cents") = 'integer' and "total_cents" = "merchandise_subtotal_cents" + "payment_cost_cents" + "tax_cents" + "handling_cents"),
	CONSTRAINT "exchange_trades_provider" CHECK(("payment_provider" is null and "payment_reference" is null) or ("payment_provider" is not null and "payment_reference" is not null)),
	CONSTRAINT "exchange_trades_runtime_mode" CHECK("runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION', 'LIVE')),
	CONSTRAINT "exchange_trades_business_date" CHECK(length("business_date") = 10 and strftime('%Y-%m-%d', "business_date") = "business_date"),
	CONSTRAINT "exchange_trades_failure_code" CHECK("failure_code" is null or length("failure_code") between 3 and 80),
	CONSTRAINT "exchange_trades_status" CHECK("status" in ('PROCESSING', 'ALLOCATED', 'FAILED_RELEASED', 'CANCELLED', 'MANUAL_REVIEW'))
);
--> statement-breakpoint
INSERT INTO `__new_exchange_trades` (`id`, `listing_id`, `buyer_member_id`, `client_request_id`, `product_id`, `warehouse_code`, `state_code`, `quantity`, `unit_price_cents`, `merchandise_subtotal_cents`, `commission_bps`, `commission_cents`, `payment_cost_cents`, `tax_cents`, `handling_cents`, `seller_proceeds_cents`, `total_cents`, `payment_provider`, `payment_reference`, `runtime_mode`, `business_date`, `failure_code`, `status`, `created_at`, `updated_at`) SELECT `id`, `listing_id`, `buyer_member_id`, `client_request_id`, `product_id`, `warehouse_code`, `state_code`, `quantity`, `unit_price_cents`, `merchandise_subtotal_cents`, `commission_bps`, `commission_cents`, `payment_cost_cents`, `tax_cents`, `handling_cents`, `seller_proceeds_cents`, `total_cents`, `payment_provider`, `payment_reference`, `runtime_mode`, `business_date`, `failure_code`, `status`, `created_at`, `updated_at` FROM `exchange_trades`;
--> statement-breakpoint
DROP TABLE `exchange_trades`;
--> statement-breakpoint
ALTER TABLE `__new_exchange_trades` RENAME TO `exchange_trades`;
--> statement-breakpoint
CREATE INDEX `exchange_trades_buyer_created_idx` ON `exchange_trades` (`buyer_member_id`,`created_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_trades_buyer_request_unique` ON `exchange_trades` (`buyer_member_id`,`client_request_id`);
--> statement-breakpoint
CREATE INDEX `exchange_trades_listing_created_idx` ON `exchange_trades` (`listing_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `__new_buyback_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`product_id` text NOT NULL,
	`client_request_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`indicative_unit_price_cents` integer NOT NULL,
	`indicative_total_cents` integer NOT NULL,
	`offer_unit_price_cents` integer,
	`offer_total_cents` integer,
	`offer_expires_at` integer,
	`review_note` text,
	`reviewed_by_member_id` text,
	`reviewed_at` text,
	`settlement_method` text,
	`accepted_at` text,
	`inspection_note` text,
	`inspected_by_member_id` text,
	`inspected_at` text,
	`status` text DEFAULT 'REVIEW_PENDING' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`reviewed_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`inspected_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "buyback_requests_quantity" CHECK(`quantity` between 1 and 100000),
	CONSTRAINT "buyback_requests_money" CHECK(`indicative_unit_price_cents` > 0 and `indicative_total_cents` = `indicative_unit_price_cents` * `quantity`),
	CONSTRAINT "buyback_requests_offer_money" CHECK((`offer_unit_price_cents` is null and `offer_total_cents` is null) or (`offer_unit_price_cents` > 0 and `offer_total_cents` = `offer_unit_price_cents` * `quantity`)),
	CONSTRAINT "buyback_requests_method" CHECK(`settlement_method` is null or `settlement_method` in ('AMMOSYNC_CREDIT', 'CASH_PAYOUT')),
	CONSTRAINT "buyback_requests_status" CHECK(`status` in ('REVIEW_PENDING', 'OFFERED', 'INSPECTION_PENDING', 'SETTLED', 'PAYOUT_SCHEDULED', 'DECLINED', 'CANCELLED', 'EXPIRED'))
);
--> statement-breakpoint
INSERT INTO `__new_buyback_requests` (`id`, `member_id`, `product_id`, `client_request_id`, `quantity`, `indicative_unit_price_cents`, `indicative_total_cents`, `offer_unit_price_cents`, `offer_total_cents`, `offer_expires_at`, `review_note`, `reviewed_by_member_id`, `reviewed_at`, `settlement_method`, `accepted_at`, `inspection_note`, `inspected_by_member_id`, `inspected_at`, `status`, `created_at`, `updated_at`) SELECT `id`, `member_id`, `product_id`, `client_request_id`, `quantity`, `indicative_unit_price_cents`, `indicative_total_cents`, `offer_unit_price_cents`, `offer_total_cents`, `offer_expires_at`, `review_note`, `reviewed_by_member_id`, `reviewed_at`, `settlement_method`, `accepted_at`, `inspection_note`, `inspected_by_member_id`, `inspected_at`, `status`, `created_at`, `updated_at` FROM `buyback_requests`;
--> statement-breakpoint
DROP TABLE `buyback_requests`;
--> statement-breakpoint
ALTER TABLE `__new_buyback_requests` RENAME TO `buyback_requests`;
--> statement-breakpoint
CREATE INDEX `buyback_requests_member_created_idx` ON `buyback_requests` (`member_id`,`created_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `buyback_requests_member_request_unique` ON `buyback_requests` (`member_id`,`client_request_id`);
--> statement-breakpoint
CREATE TABLE `__new_buyback_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`buyback_id` text NOT NULL,
	`merchant_id` text NOT NULL,
	`product_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`warehouse_code` text NOT NULL,
	`state` text DEFAULT 'QUARANTINE' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`buyback_id`) REFERENCES `buyback_requests`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchant_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`warehouse_code`) REFERENCES `warehouses`(`code`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "buyback_receipts_quantity" CHECK(`quantity` between 1 and 100000),
	CONSTRAINT "buyback_receipts_state" CHECK(`state` in ('QUARANTINE', 'RELEASED_TO_STOCK', 'REJECTED'))
);
--> statement-breakpoint
INSERT INTO `__new_buyback_receipts` (`id`, `buyback_id`, `merchant_id`, `product_id`, `quantity`, `warehouse_code`, `state`, `created_at`) SELECT `id`, `buyback_id`, `merchant_id`, `product_id`, `quantity`, `warehouse_code`, `state`, `created_at` FROM `buyback_receipts`;
--> statement-breakpoint
DROP TABLE `buyback_receipts`;
--> statement-breakpoint
ALTER TABLE `__new_buyback_receipts` RENAME TO `buyback_receipts`;
--> statement-breakpoint
CREATE UNIQUE INDEX `buyback_receipts_buyback_unique` ON `buyback_receipts` (`buyback_id`);
--> statement-breakpoint
CREATE INDEX `buyback_receipts_warehouse_state_idx` ON `buyback_receipts` (`warehouse_code`,`state`,`created_at`);
--> statement-breakpoint
CREATE TABLE `__new_workflow_commands` (
	`id` text PRIMARY KEY NOT NULL,
	`workflow_type` text NOT NULL,
	`aggregate_id` text NOT NULL,
	`actor_member_id` text,
	`client_request_id` text,
	`request_id` text NOT NULL,
	`runtime_mode` text NOT NULL,
	`business_date` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`predecessor_command_id` text,
	`compensates_command_id` text,
	`command_type` text NOT NULL,
	`provider_key` text NOT NULL,
	`provider_idempotency_key` text NOT NULL,
	`payload_version` integer DEFAULT 1 NOT NULL,
	`payload_json` text NOT NULL,
	`payload_sha256` text NOT NULL,
	`sensitive_input_ref` text,
	`expected_state` text NOT NULL,
	`success_state` text NOT NULL,
	`rejection_state` text NOT NULL,
	`amount_cents` integer,
	`currency` text,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`claim_count` integer DEFAULT 0 NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 8 NOT NULL,
	`available_at` integer NOT NULL,
	`lease_owner` text,
	`lease_token` text,
	`lease_token_sha256` text,
	`lease_expires_at` integer,
	`dispatch_started_at` integer,
	`provider_reference` text,
	`last_attempt_evidence_sha256` text,
	`result_json` text,
	`result_sha256` text,
	`last_error_code` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`actor_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`predecessor_command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`compensates_command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "workflow_commands_workflow" CHECK("workflow_type" in ('ORDER', 'EXCHANGE_TRADE', 'BUYBACK_SETTLEMENT', 'MEMBER_PAYOUT')),
	CONSTRAINT "workflow_commands_runtime" CHECK("runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION', 'LIVE')),
	CONSTRAINT "workflow_commands_business_date" CHECK(length("business_date") = 10 and date("business_date", '+0 days') = "business_date"),
	CONSTRAINT "workflow_commands_identity" CHECK(length("aggregate_id") between 1 and 128 and length("request_id") between 8 and 128 and length("dedupe_key") between 8 and 180),
	CONSTRAINT "workflow_commands_command" CHECK("command_type" in ('PAYMENT_AUTHORIZE', 'PAYMENT_CAPTURE', 'PAYMENT_VOID', 'PAYMENT_REFUND', 'WAREHOUSE_HOLD_CREATE', 'WAREHOUSE_HOLD_RELEASE', 'WAREHOUSE_CUSTODY_CONFIRM', 'BUYBACK_CASH_RELEASE', 'PAYOUT_CREATE')),
	CONSTRAINT "workflow_commands_provider" CHECK("provider_key" in ('INTERNAL', 'PAYMENTS', 'WAREHOUSE', 'PAYOUTS') and length("provider_idempotency_key") between 8 and 180),
	CONSTRAINT "workflow_commands_provider_binding" CHECK(("command_type" in ('PAYMENT_AUTHORIZE', 'PAYMENT_CAPTURE', 'PAYMENT_VOID', 'PAYMENT_REFUND') and "provider_key" = 'PAYMENTS') or ("command_type" in ('WAREHOUSE_HOLD_CREATE', 'WAREHOUSE_HOLD_RELEASE', 'WAREHOUSE_CUSTODY_CONFIRM') and "provider_key" = 'WAREHOUSE') or ("command_type" = 'BUYBACK_CASH_RELEASE' and "provider_key" = 'INTERNAL') or ("command_type" = 'PAYOUT_CREATE' and "provider_key" = 'PAYOUTS')),
	CONSTRAINT "workflow_commands_payload" CHECK("payload_version" between 1 and 100 and json_valid("payload_json") and json_type("payload_json") = 'object' and length("payload_json") between 2 and 32768 and length("payload_sha256") = 64 and "payload_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "workflow_commands_sensitive_ref" CHECK("sensitive_input_ref" is null or length("sensitive_input_ref") between 8 and 255),
	CONSTRAINT "workflow_commands_states" CHECK(length("expected_state") between 2 and 80 and length("success_state") between 2 and 80 and length("rejection_state") between 2 and 80 and "expected_state" <> "success_state" and "expected_state" <> "rejection_state"),
	CONSTRAINT "workflow_commands_money" CHECK(("command_type" in ('PAYMENT_AUTHORIZE', 'PAYMENT_CAPTURE', 'PAYMENT_REFUND', 'BUYBACK_CASH_RELEASE', 'PAYOUT_CREATE') and typeof("amount_cents") = 'integer' and "amount_cents" > 0 and "currency" = 'USD') or ("command_type" in ('PAYMENT_VOID', 'WAREHOUSE_HOLD_CREATE', 'WAREHOUSE_HOLD_RELEASE', 'WAREHOUSE_CUSTODY_CONFIRM') and "amount_cents" is null and "currency" is null)),
	CONSTRAINT "workflow_commands_status" CHECK("status" in ('PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT', 'RECONCILIATION_REQUIRED', 'SUCCEEDED', 'REJECTED', 'DEAD_LETTER', 'CANCELLED')),
	CONSTRAINT "workflow_commands_attempts" CHECK("claim_count" between 0 and 1000 and "attempt_count" between 0 and "max_attempts" and "max_attempts" between 1 and 100 and "claim_count" >= "attempt_count"),
	CONSTRAINT "workflow_commands_lease" CHECK(("status" = 'IN_FLIGHT' and "lease_owner" is not null and length("lease_owner") between 3 and 120 and "lease_token" is not null and length("lease_token") between 16 and 128 and "lease_token_sha256" is not null and length("lease_token_sha256") = 64 and "lease_token_sha256" not glob '*[^0-9a-f]*' and "lease_expires_at" is not null and "lease_expires_at" > "updated_at") or ("status" <> 'IN_FLIGHT' and "lease_owner" is null and "lease_token" is null and "lease_token_sha256" is null and "lease_expires_at" is null and "dispatch_started_at" is null)),
	CONSTRAINT "workflow_commands_dispatch" CHECK("dispatch_started_at" is null or ("status" = 'IN_FLIGHT' and "attempt_count" >= 1 and "dispatch_started_at" >= "created_at" and "dispatch_started_at" <= "updated_at")),
	CONSTRAINT "workflow_commands_provider_reference" CHECK("provider_reference" is null or length("provider_reference") between 1 and 255),
	CONSTRAINT "workflow_commands_attempt_evidence" CHECK("last_attempt_evidence_sha256" is null or (length("last_attempt_evidence_sha256") = 64 and "last_attempt_evidence_sha256" not glob '*[^0-9a-f]*')),
	CONSTRAINT "workflow_commands_result" CHECK(("result_json" is null and "result_sha256" is null) or ("result_json" is not null and json_valid("result_json") and json_type("result_json") = 'object' and length("result_json") between 2 and 32768 and "result_sha256" is not null and length("result_sha256") = 64 and "result_sha256" not glob '*[^0-9a-f]*')),
	CONSTRAINT "workflow_commands_error" CHECK("last_error_code" is null or length("last_error_code") between 3 and 80),
	CONSTRAINT "workflow_commands_status_shape" CHECK(
    ("status" = 'PENDING' and "claim_count" = 0 and "attempt_count" = 0 and "provider_reference" is null and "last_attempt_evidence_sha256" is null and "result_json" is null and "last_error_code" is null and "completed_at" is null)
    or ("status" = 'IN_FLIGHT' and "claim_count" >= 1 and "provider_reference" is null and "last_attempt_evidence_sha256" is null and "result_json" is null and "last_error_code" is null and "completed_at" is null)
    or ("status" = 'WAITING_PROVIDER' and "claim_count" >= 1 and "attempt_count" >= 1 and "provider_reference" is not null and "last_attempt_evidence_sha256" is not null and "result_json" is null and "last_error_code" is null and "completed_at" is null)
    or ("status" = 'RETRY_WAIT' and "claim_count" >= 1 and "provider_reference" is null and "last_attempt_evidence_sha256" is not null and "result_json" is null and "last_error_code" is not null and "completed_at" is null and "available_at" > "updated_at")
    or ("status" = 'RECONCILIATION_REQUIRED' and "claim_count" >= 1 and "attempt_count" >= 1 and "last_attempt_evidence_sha256" is not null and "result_json" is null and "last_error_code" is not null and "completed_at" is null)
    or ("status" = 'SUCCEEDED' and "claim_count" >= 1 and "attempt_count" >= 1 and ("provider_key" = 'INTERNAL' or "provider_reference" is not null) and "last_attempt_evidence_sha256" is not null and "last_attempt_evidence_sha256" = "result_sha256" and "result_json" is not null and "last_error_code" is null and "completed_at" is not null)
    or ("status" = 'REJECTED' and "claim_count" >= 1 and "attempt_count" >= 1 and ("provider_key" = 'INTERNAL' or "provider_reference" is not null) and "last_attempt_evidence_sha256" is not null and "last_attempt_evidence_sha256" = "result_sha256" and "result_json" is not null and "last_error_code" is not null and "completed_at" is not null)
    or ("status" = 'DEAD_LETTER' and "claim_count" >= 1 and "attempt_count" >= 1 and "last_attempt_evidence_sha256" is not null and "last_attempt_evidence_sha256" = "result_sha256" and "result_json" is not null and "last_error_code" is not null and "completed_at" is not null)
    or ("status" = 'CANCELLED' and "attempt_count" = 0 and "provider_reference" is null and "last_attempt_evidence_sha256" is null and "result_json" is null and "last_error_code" is not null and "completed_at" is not null)
  ),
	CONSTRAINT "workflow_commands_timestamps" CHECK("available_at" >= 0 and "created_at" >= 0 and "updated_at" >= "created_at" and ("completed_at" is null or "completed_at" >= "updated_at"))
);
--> statement-breakpoint
INSERT INTO `__new_workflow_commands` (`id`, `workflow_type`, `aggregate_id`, `actor_member_id`, `client_request_id`, `request_id`, `runtime_mode`, `business_date`, `dedupe_key`, `predecessor_command_id`, `compensates_command_id`, `command_type`, `provider_key`, `provider_idempotency_key`, `payload_version`, `payload_json`, `payload_sha256`, `sensitive_input_ref`, `expected_state`, `success_state`, `rejection_state`, `amount_cents`, `currency`, `status`, `claim_count`, `attempt_count`, `max_attempts`, `available_at`, `lease_owner`, `lease_token`, `lease_token_sha256`, `lease_expires_at`, `dispatch_started_at`, `provider_reference`, `last_attempt_evidence_sha256`, `result_json`, `result_sha256`, `last_error_code`, `created_at`, `updated_at`, `completed_at`) SELECT `id`, `workflow_type`, `aggregate_id`, `actor_member_id`, `client_request_id`, `request_id`, `runtime_mode`, `business_date`, `dedupe_key`, `predecessor_command_id`, `compensates_command_id`, `command_type`, `provider_key`, `provider_idempotency_key`, `payload_version`, `payload_json`, `payload_sha256`, `sensitive_input_ref`, `expected_state`, `success_state`, `rejection_state`, `amount_cents`, `currency`, `status`, `claim_count`, `attempt_count`, `max_attempts`, `available_at`, `lease_owner`, `lease_token`, `lease_token_sha256`, `lease_expires_at`, `dispatch_started_at`, `provider_reference`, `last_attempt_evidence_sha256`, `result_json`, `result_sha256`, `last_error_code`, `created_at`, `updated_at`, `completed_at` FROM `workflow_commands`;
--> statement-breakpoint
DROP TABLE `workflow_commands`;
--> statement-breakpoint
ALTER TABLE `__new_workflow_commands` RENAME TO `workflow_commands`;
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_active_aggregate_unique` ON `workflow_commands` (`workflow_type`,`aggregate_id`) WHERE "workflow_commands"."status" in ('PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT', 'RECONCILIATION_REQUIRED');
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_active_lease_token_unique` ON `workflow_commands` (`lease_token`) WHERE "workflow_commands"."lease_token" is not null;
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_actor_request_unique` ON `workflow_commands` (`actor_member_id`,`client_request_id`) WHERE "workflow_commands"."actor_member_id" is not null and "workflow_commands"."client_request_id" is not null;
--> statement-breakpoint
CREATE INDEX `workflow_commands_business_date_idx` ON `workflow_commands` (`business_date`,`status`,`created_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_buyback_cash_release_aggregate_unique` ON `workflow_commands` (`aggregate_id`) WHERE `workflow_type` = 'BUYBACK_SETTLEMENT' AND `command_type` = 'BUYBACK_CASH_RELEASE';
--> statement-breakpoint
CREATE INDEX `workflow_commands_claim_idx` ON `workflow_commands` (`provider_key`,`runtime_mode`,`status`,`available_at`,`created_at`,`id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_compensation_unique` ON `workflow_commands` (`compensates_command_id`) WHERE "workflow_commands"."compensates_command_id" is not null;
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_dedupe_unique` ON `workflow_commands` (`dedupe_key`);
--> statement-breakpoint
CREATE INDEX `workflow_commands_lease_idx` ON `workflow_commands` (`status`,`lease_expires_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_payout_create_aggregate_unique` ON `workflow_commands` (`aggregate_id`) WHERE `workflow_type` = 'MEMBER_PAYOUT' AND `command_type` = 'PAYOUT_CREATE';
--> statement-breakpoint
CREATE INDEX `workflow_commands_predecessor_idx` ON `workflow_commands` (`predecessor_command_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_provider_idempotency_unique` ON `workflow_commands` (`provider_key`,`provider_idempotency_key`);
--> statement-breakpoint
CREATE INDEX `workflow_commands_provider_reference_idx` ON `workflow_commands` (`provider_key`,`provider_reference`) WHERE "workflow_commands"."provider_reference" is not null;
--> statement-breakpoint
CREATE TABLE `__new_payout_liabilities` (
	`id` text PRIMARY KEY NOT NULL,
	`source_type` text NOT NULL,
	`source_id` text NOT NULL,
	`beneficiary_kind` text NOT NULL,
	`beneficiary_member_id` text,
	`beneficiary_reference` text NOT NULL,
	`buyer_amount_cents` integer,
	`gross_amount_cents` integer NOT NULL,
	`commission_cents` integer NOT NULL,
	`payment_cost_cents` integer DEFAULT 0 NOT NULL,
	`tax_cents` integer DEFAULT 0 NOT NULL,
	`handling_cents` integer DEFAULT 0 NOT NULL,
	`amount_cents` integer NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`runtime_mode` text NOT NULL,
	`status` text DEFAULT 'RECORDED' NOT NULL,
	`originating_command_id` text NOT NULL,
	`payout_command_id` text,
	`evidence_sha256` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`beneficiary_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`originating_command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`payout_command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "payout_liabilities_source" CHECK("source_type" in ('EXCHANGE_TRADE', 'BUYBACK') and length("source_id") between 1 and 128),
	CONSTRAINT "payout_liabilities_beneficiary" CHECK("beneficiary_kind" in ('MEMBER', 'DEALER') and length("beneficiary_reference") between 1 and 180 and (("beneficiary_kind" = 'MEMBER' and "beneficiary_member_id" is not null) or ("beneficiary_kind" = 'DEALER' and "beneficiary_member_id" is null))),
	CONSTRAINT "payout_liabilities_money" CHECK("gross_amount_cents" > 0 and "commission_cents" >= 0 and "payment_cost_cents" >= 0 and "tax_cents" >= 0 and "handling_cents" >= 0 and "amount_cents" = "gross_amount_cents" - "commission_cents" and "amount_cents" > 0 and ("buyer_amount_cents" is null or "buyer_amount_cents" >= "gross_amount_cents") and "currency" = 'USD'),
	CONSTRAINT "payout_liabilities_exchange_money" CHECK("source_type" <> 'EXCHANGE_TRADE' or ("buyer_amount_cents" = "gross_amount_cents" + "payment_cost_cents" + "tax_cents" + "handling_cents" and "commission_cents" = CAST(("gross_amount_cents" * 300 + 5000) / 10000 AS INTEGER))),
	CONSTRAINT "payout_liabilities_buyback_money" CHECK("source_type" <> 'BUYBACK' or ("buyer_amount_cents" is null and "commission_cents" = 0 and "payment_cost_cents" = 0 and "tax_cents" = 0 and "handling_cents" = 0)),
	CONSTRAINT "payout_liabilities_runtime" CHECK("runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION', 'LIVE')),
	CONSTRAINT "payout_liabilities_status" CHECK("status" in ('RECORDED', 'APPROVED', 'RELEASE_PENDING', 'RELEASED', 'CANCELLED', 'MANUAL_REVIEW')),
	CONSTRAINT "payout_liabilities_command_shape" CHECK("status" not in ('RELEASE_PENDING', 'RELEASED') or "payout_command_id" is not null),
	CONSTRAINT "payout_liabilities_evidence" CHECK(length("evidence_sha256") = 64 and "evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "payout_liabilities_time" CHECK("created_at" >= 0 and "updated_at" >= "created_at")
);
--> statement-breakpoint
INSERT INTO `__new_payout_liabilities` (`id`, `source_type`, `source_id`, `beneficiary_kind`, `beneficiary_member_id`, `beneficiary_reference`, `buyer_amount_cents`, `gross_amount_cents`, `commission_cents`, `payment_cost_cents`, `tax_cents`, `handling_cents`, `amount_cents`, `currency`, `runtime_mode`, `status`, `originating_command_id`, `payout_command_id`, `evidence_sha256`, `created_at`, `updated_at`) SELECT `id`, `source_type`, `source_id`, `beneficiary_kind`, `beneficiary_member_id`, `beneficiary_reference`, `buyer_amount_cents`, `gross_amount_cents`, `commission_cents`, `payment_cost_cents`, `tax_cents`, `handling_cents`, `amount_cents`, `currency`, `runtime_mode`, `status`, `originating_command_id`, `payout_command_id`, `evidence_sha256`, `created_at`, `updated_at` FROM `payout_liabilities`;
--> statement-breakpoint
DROP TABLE `payout_liabilities`;
--> statement-breakpoint
ALTER TABLE `__new_payout_liabilities` RENAME TO `payout_liabilities`;
--> statement-breakpoint
CREATE INDEX `payout_liabilities_beneficiary_idx` ON `payout_liabilities` (`beneficiary_member_id`,`status`);
--> statement-breakpoint
CREATE UNIQUE INDEX `payout_liabilities_payout_command_unique` ON `payout_liabilities` (`payout_command_id`) WHERE `payout_command_id` IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX `payout_liabilities_source_unique` ON `payout_liabilities` (`source_type`,`source_id`);
--> statement-breakpoint
CREATE INDEX `payout_liabilities_status_idx` ON `payout_liabilities` (`status`,`created_at`);
--> statement-breakpoint
CREATE TABLE `__new_market_ingestion_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`rights_record_id` text NOT NULL,
	`request_id` text NOT NULL,
	`request_payload_sha256` text NOT NULL,
	`data_mode` text NOT NULL,
	`checkpoint_before` text,
	`checkpoint_after` text,
	`parser_version` text NOT NULL,
	`rules_version` text NOT NULL,
	`model_version` text,
	`status` text DEFAULT 'RUNNING' NOT NULL,
	`started_at` integer NOT NULL,
	`completed_at` integer,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `market_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`rights_record_id`) REFERENCES `market_source_rights`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_ingestion_runs_identity" CHECK(length("request_id") between 8 and 128 and length("request_payload_sha256") = 64 and "request_payload_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_ingestion_runs_mode" CHECK("data_mode" in ('SHADOW', 'LIVE', 'PRODUCTION')),
	CONSTRAINT "market_ingestion_runs_versions" CHECK(length("parser_version") between 1 and 80 and length("rules_version") between 1 and 80 and ("model_version" is null or length("model_version") between 1 and 120)),
	CONSTRAINT "market_ingestion_runs_status" CHECK("status" in ('RUNNING', 'SUCCEEDED', 'FAILED', 'QUARANTINED')),
	CONSTRAINT "market_ingestion_runs_time" CHECK("started_at" >= 0 and ("completed_at" is null or "completed_at" >= "started_at"))
);
--> statement-breakpoint
INSERT INTO `__new_market_ingestion_runs` (`id`, `source_id`, `rights_record_id`, `request_id`, `request_payload_sha256`, `data_mode`, `checkpoint_before`, `checkpoint_after`, `parser_version`, `rules_version`, `model_version`, `status`, `started_at`, `completed_at`, `created_at`) SELECT `id`, `source_id`, `rights_record_id`, `request_id`, `request_payload_sha256`, `data_mode`, `checkpoint_before`, `checkpoint_after`, `parser_version`, `rules_version`, `model_version`, `status`, `started_at`, `completed_at`, `created_at` FROM `market_ingestion_runs`;
--> statement-breakpoint
DROP TABLE `market_ingestion_runs`;
--> statement-breakpoint
ALTER TABLE `__new_market_ingestion_runs` RENAME TO `market_ingestion_runs`;
--> statement-breakpoint
CREATE INDEX `market_ingestion_runs_checkpoint_idx` ON `market_ingestion_runs` (`source_id`,`data_mode`,`started_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_ingestion_runs_request_unique` ON `market_ingestion_runs` (`source_id`,`request_id`);
--> statement-breakpoint
CREATE TABLE `__new_market_source_checkpoints` (
	`source_id` text NOT NULL,
	`data_mode` text NOT NULL,
	`checkpoint_value` text,
	`version` integer DEFAULT 0 NOT NULL,
	`last_run_id` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`source_id`, `data_mode`),
	FOREIGN KEY (`source_id`) REFERENCES `market_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`last_run_id`) REFERENCES `market_ingestion_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_source_checkpoints_mode" CHECK("data_mode" in ('SHADOW', 'LIVE', 'PRODUCTION')),
	CONSTRAINT "market_source_checkpoints_value" CHECK("checkpoint_value" is null or length("checkpoint_value") between 1 and 2048),
	CONSTRAINT "market_source_checkpoints_version" CHECK("version" >= 0 and "updated_at" >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_market_source_checkpoints` (`source_id`, `data_mode`, `checkpoint_value`, `version`, `last_run_id`, `updated_at`) SELECT `source_id`, `data_mode`, `checkpoint_value`, `version`, `last_run_id`, `updated_at` FROM `market_source_checkpoints`;
--> statement-breakpoint
DROP TABLE `market_source_checkpoints`;
--> statement-breakpoint
ALTER TABLE `__new_market_source_checkpoints` RENAME TO `market_source_checkpoints`;
--> statement-breakpoint
CREATE TABLE `__new_market_checkpoint_events` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`run_id` text NOT NULL,
	`data_mode` text NOT NULL,
	`previous_version` integer NOT NULL,
	`next_version` integer NOT NULL,
	`checkpoint_before` text,
	`checkpoint_after` text,
	`evidence_sha256` text NOT NULL,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `market_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`run_id`) REFERENCES `market_ingestion_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_checkpoint_events_mode" CHECK("data_mode" in ('SHADOW', 'LIVE', 'PRODUCTION')),
	CONSTRAINT "market_checkpoint_events_versions" CHECK("previous_version" >= 0 and "next_version" = "previous_version" + 1),
	CONSTRAINT "market_checkpoint_events_values" CHECK(("checkpoint_before" is null or length("checkpoint_before") between 1 and 2048) and ("checkpoint_after" is null or length("checkpoint_after") between 1 and 2048)),
	CONSTRAINT "market_checkpoint_events_evidence" CHECK(length("evidence_sha256") = 64 and "evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_checkpoint_events_time" CHECK("occurred_at" >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_market_checkpoint_events` (`id`, `source_id`, `run_id`, `data_mode`, `previous_version`, `next_version`, `checkpoint_before`, `checkpoint_after`, `evidence_sha256`, `occurred_at`) SELECT `id`, `source_id`, `run_id`, `data_mode`, `previous_version`, `next_version`, `checkpoint_before`, `checkpoint_after`, `evidence_sha256`, `occurred_at` FROM `market_checkpoint_events`;
--> statement-breakpoint
DROP TABLE `market_checkpoint_events`;
--> statement-breakpoint
ALTER TABLE `__new_market_checkpoint_events` RENAME TO `market_checkpoint_events`;
--> statement-breakpoint
CREATE UNIQUE INDEX `market_checkpoint_events_run_unique` ON `market_checkpoint_events` (`run_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_checkpoint_events_source_version_unique` ON `market_checkpoint_events` (`source_id`,`data_mode`,`next_version`);
--> statement-breakpoint
CREATE TABLE `__new_market_raw_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`fetch_attempt_id` text NOT NULL,
	`source_id` text NOT NULL,
	`data_mode` text NOT NULL,
	`media_type` text NOT NULL,
	`raw_body_base64` text NOT NULL,
	`content_sha256` text NOT NULL,
	`byte_length` integer NOT NULL,
	`retrieved_at` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `market_ingestion_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`fetch_attempt_id`) REFERENCES `market_fetch_attempts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`source_id`) REFERENCES `market_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_raw_evidence_mode" CHECK("data_mode" in ('SHADOW', 'LIVE', 'PRODUCTION')),
	CONSTRAINT "market_raw_evidence_media" CHECK(length("media_type") between 3 and 120),
	CONSTRAINT "market_raw_evidence_body" CHECK(length("raw_body_base64") between 1 and 8388608),
	CONSTRAINT "market_raw_evidence_hash" CHECK(length("content_sha256") = 64 and "content_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_raw_evidence_size" CHECK("byte_length" between 1 and 6291456)
);
--> statement-breakpoint
INSERT INTO `__new_market_raw_evidence` (`id`, `run_id`, `fetch_attempt_id`, `source_id`, `data_mode`, `media_type`, `raw_body_base64`, `content_sha256`, `byte_length`, `retrieved_at`, `created_at`) SELECT `id`, `run_id`, `fetch_attempt_id`, `source_id`, `data_mode`, `media_type`, `raw_body_base64`, `content_sha256`, `byte_length`, `retrieved_at`, `created_at` FROM `market_raw_evidence`;
--> statement-breakpoint
DROP TABLE `market_raw_evidence`;
--> statement-breakpoint
ALTER TABLE `__new_market_raw_evidence` RENAME TO `market_raw_evidence`;
--> statement-breakpoint
CREATE UNIQUE INDEX `market_raw_evidence_attempt_unique` ON `market_raw_evidence` (`fetch_attempt_id`);
--> statement-breakpoint
CREATE INDEX `market_raw_evidence_run_idx` ON `market_raw_evidence` (`run_id`,`retrieved_at`);
--> statement-breakpoint
CREATE INDEX `market_raw_evidence_source_hash_idx` ON `market_raw_evidence` (`source_id`,`content_sha256`,`data_mode`);
--> statement-breakpoint
CREATE TABLE `__new_market_normalized_offers` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`raw_evidence_id` text NOT NULL,
	`source_id` text NOT NULL,
	`external_offer_id` text NOT NULL,
	`data_mode` text NOT NULL,
	`observed_at` integer NOT NULL,
	`source_url` text NOT NULL,
	`retailer` text NOT NULL,
	`gtin` text,
	`manufacturer` text,
	`manufacturer_sku` text,
	`package_condition` text NOT NULL,
	`pack_count` integer NOT NULL,
	`rounds_per_pack` integer NOT NULL,
	`total_rounds` integer NOT NULL,
	`item_price_cents` integer NOT NULL,
	`mandatory_shipping_cents` integer NOT NULL,
	`mandatory_hazmat_cents` integer NOT NULL,
	`mandatory_handling_cents` integer NOT NULL,
	`currency` text DEFAULT 'USD' NOT NULL,
	`destination_state_code` text DEFAULT 'AZ' NOT NULL,
	`mandatory_fees_confirmed` integer NOT NULL,
	`landed_price_cents` integer NOT NULL,
	`landed_price_per_round_micros` integer NOT NULL,
	`availability` text NOT NULL,
	`disposition` text NOT NULL,
	`prompt_injection_status` text DEFAULT 'CLEAR' NOT NULL,
	`dedupe_sha256` text NOT NULL,
	`parser_version` text NOT NULL,
	`rules_version` text NOT NULL,
	`model_version` text,
	`created_at` integer NOT NULL, `destination_postal_code` text DEFAULT 'LEGACY_UNSPECIFIED' NOT NULL
CHECK (`destination_postal_code` IN ('85004', 'LEGACY_UNSPECIFIED')),
	FOREIGN KEY (`run_id`) REFERENCES `market_ingestion_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`raw_evidence_id`) REFERENCES `market_raw_evidence`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`source_id`) REFERENCES `market_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_normalized_offers_identity" CHECK(length("external_offer_id") between 1 and 255 and length("source_url") between 9 and 2048 and length(trim("retailer")) between 1 and 160),
	CONSTRAINT "market_normalized_offers_exact_id" CHECK(("gtin" is not null and length("gtin") between 8 and 14 and "gtin" not glob '*[^0-9]*') or ("manufacturer" is not null and length(trim("manufacturer")) between 1 and 120 and "manufacturer_sku" is not null and length("manufacturer_sku") between 1 and 120)),
	CONSTRAINT "market_normalized_offers_sealed" CHECK("package_condition" = 'FACTORY_SEALED'),
	CONSTRAINT "market_normalized_offers_pack" CHECK(typeof("pack_count") = 'integer' and typeof("rounds_per_pack") = 'integer' and typeof("total_rounds") = 'integer' and "pack_count" between 1 and 10000 and "rounds_per_pack" between 1 and 10000 and "total_rounds" = "pack_count" * "rounds_per_pack"),
	CONSTRAINT "market_normalized_offers_money" CHECK(typeof("item_price_cents") = 'integer' and typeof("mandatory_shipping_cents") = 'integer' and typeof("mandatory_hazmat_cents") = 'integer' and typeof("mandatory_handling_cents") = 'integer' and typeof("landed_price_cents") = 'integer' and typeof("landed_price_per_round_micros") = 'integer' and "item_price_cents" > 0 and "mandatory_shipping_cents" >= 0 and "mandatory_hazmat_cents" >= 0 and "mandatory_handling_cents" >= 0 and "landed_price_cents" = "item_price_cents" + "mandatory_shipping_cents" + "mandatory_hazmat_cents" + "mandatory_handling_cents" and "landed_price_per_round_micros" = CAST(("landed_price_cents" * 1000000 + ("total_rounds" / 2)) / "total_rounds" AS INTEGER)),
	CONSTRAINT "market_normalized_offers_landed_scope" CHECK("currency" = 'USD' and length("destination_state_code") = 2 and length("destination_postal_code") between 5 and 20 and "mandatory_fees_confirmed" = 1),
	CONSTRAINT "market_normalized_offers_mode" CHECK("data_mode" in ('SHADOW', 'LIVE', 'PRODUCTION')),
	CONSTRAINT "market_normalized_offers_availability" CHECK("availability" in ('IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN')),
	CONSTRAINT "market_normalized_offers_disposition" CHECK("disposition" in ('NORMALIZED', 'EXCLUDED', 'QUARANTINED')),
	CONSTRAINT "market_normalized_offers_prompt" CHECK("prompt_injection_status" in ('CLEAR', 'SUSPECTED', 'CONFIRMED') and ("prompt_injection_status" = 'CLEAR' or "disposition" = 'QUARANTINED')),
	CONSTRAINT "market_normalized_offers_dedupe" CHECK(length("dedupe_sha256") = 64 and "dedupe_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
INSERT INTO `__new_market_normalized_offers` (`id`, `run_id`, `raw_evidence_id`, `source_id`, `external_offer_id`, `data_mode`, `observed_at`, `source_url`, `retailer`, `gtin`, `manufacturer`, `manufacturer_sku`, `package_condition`, `pack_count`, `rounds_per_pack`, `total_rounds`, `item_price_cents`, `mandatory_shipping_cents`, `mandatory_hazmat_cents`, `mandatory_handling_cents`, `currency`, `destination_state_code`, `mandatory_fees_confirmed`, `landed_price_cents`, `landed_price_per_round_micros`, `availability`, `disposition`, `prompt_injection_status`, `dedupe_sha256`, `parser_version`, `rules_version`, `model_version`, `created_at`, `destination_postal_code`) SELECT `id`, `run_id`, `raw_evidence_id`, `source_id`, `external_offer_id`, `data_mode`, `observed_at`, `source_url`, `retailer`, `gtin`, `manufacturer`, `manufacturer_sku`, `package_condition`, `pack_count`, `rounds_per_pack`, `total_rounds`, `item_price_cents`, `mandatory_shipping_cents`, `mandatory_hazmat_cents`, `mandatory_handling_cents`, `currency`, `destination_state_code`, `mandatory_fees_confirmed`, `landed_price_cents`, `landed_price_per_round_micros`, `availability`, `disposition`, `prompt_injection_status`, `dedupe_sha256`, `parser_version`, `rules_version`, `model_version`, `created_at`, `destination_postal_code` FROM `market_normalized_offers`;
--> statement-breakpoint
DROP TABLE `market_normalized_offers`;
--> statement-breakpoint
ALTER TABLE `__new_market_normalized_offers` RENAME TO `market_normalized_offers`;
--> statement-breakpoint
CREATE UNIQUE INDEX `market_normalized_offers_dedupe_unique` ON `market_normalized_offers` (`source_id`,`data_mode`,`dedupe_sha256`);
--> statement-breakpoint
CREATE INDEX `market_normalized_offers_mode_time_idx` ON `market_normalized_offers` (`data_mode`,`observed_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_normalized_offers_natural_unique` ON `market_normalized_offers` (`source_id`,`data_mode`,`external_offer_id`,`observed_at`);
--> statement-breakpoint
CREATE INDEX `market_normalized_offers_review_idx` ON `market_normalized_offers` (`disposition`,`prompt_injection_status`);
--> statement-breakpoint
CREATE TABLE `__new_market_methodology_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`version` text NOT NULL,
	`scope` text NOT NULL,
	`feature_schema_version` text NOT NULL,
	`rules_json` text NOT NULL,
	`rules_sha256` text NOT NULL,
	`document_sha256` text NOT NULL,
	`minimum_observations` integer NOT NULL,
	`minimum_independent_groups` integer NOT NULL,
	`minimum_completeness_bps` integer NOT NULL,
	`maximum_group_share_bps` integer NOT NULL,
	`minimum_savings_bps` integer NOT NULL,
	`reference_stale_after_seconds` integer NOT NULL,
	`supersedes_id` text,
	`approved_by_member_id` text NOT NULL,
	`approval_evidence_sha256` text NOT NULL,
	`approved_at` integer NOT NULL,
	`effective_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`supersedes_id`) REFERENCES `market_methodology_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_methodology_versions_scope" CHECK("scope" in ('US_AZ_DELIVERED_BEFORE_TAX_V1', 'US_NATIONWIDE_DELIVERED_BEFORE_TAX_V1')),
	CONSTRAINT "market_methodology_versions_identity" CHECK(length("version") between 3 and 80 and length("feature_schema_version") between 3 and 80),
	CONSTRAINT "market_methodology_versions_rules" CHECK(json_valid("rules_json") and json_type("rules_json") = 'object' and length("rules_json") between 2 and 32768),
	CONSTRAINT "market_methodology_versions_hashes" CHECK(length("rules_sha256") = 64 and "rules_sha256" not glob '*[^0-9a-f]*' and length("document_sha256") = 64 and "document_sha256" not glob '*[^0-9a-f]*' and length("approval_evidence_sha256") = 64 and "approval_evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_methodology_versions_thresholds" CHECK("minimum_observations" between 1 and 100000 and "minimum_independent_groups" between 1 and 10000 and "minimum_completeness_bps" between 1 and 10000 and "maximum_group_share_bps" between 1 and 10000 and "minimum_savings_bps" between 1 and 10000 and "reference_stale_after_seconds" between 60 and 2592000),
	CONSTRAINT "market_methodology_versions_time" CHECK("approved_at" >= 0 and "effective_at" >= "approved_at" and "created_at" >= 0),
	CONSTRAINT "market_methodology_versions_supersedes" CHECK("supersedes_id" is null or "supersedes_id" <> "id")
);
--> statement-breakpoint
INSERT INTO `__new_market_methodology_versions` (`id`, `version`, `scope`, `feature_schema_version`, `rules_json`, `rules_sha256`, `document_sha256`, `minimum_observations`, `minimum_independent_groups`, `minimum_completeness_bps`, `maximum_group_share_bps`, `minimum_savings_bps`, `reference_stale_after_seconds`, `supersedes_id`, `approved_by_member_id`, `approval_evidence_sha256`, `approved_at`, `effective_at`, `created_at`) SELECT `id`, `version`, `scope`, `feature_schema_version`, `rules_json`, `rules_sha256`, `document_sha256`, `minimum_observations`, `minimum_independent_groups`, `minimum_completeness_bps`, `maximum_group_share_bps`, `minimum_savings_bps`, `reference_stale_after_seconds`, `supersedes_id`, `approved_by_member_id`, `approval_evidence_sha256`, `approved_at`, `effective_at`, `created_at` FROM `market_methodology_versions`;
--> statement-breakpoint
DROP TABLE `market_methodology_versions`;
--> statement-breakpoint
ALTER TABLE `__new_market_methodology_versions` RENAME TO `market_methodology_versions`;
--> statement-breakpoint
CREATE INDEX `market_methodology_versions_scope_effective_idx` ON `market_methodology_versions` (`scope`,`effective_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_methodology_versions_scope_effective_unique` ON `market_methodology_versions` (`scope`,`effective_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_methodology_versions_version_unique` ON `market_methodology_versions` (`version`);
--> statement-breakpoint
CREATE TABLE `__new_market_comparable_classes` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`class_key` text NOT NULL,
	`version` integer NOT NULL,
	`criteria_json` text NOT NULL,
	`criteria_sha256` text NOT NULL,
	`supersedes_id` text,
	`approved_by_member_id` text NOT NULL,
	`approval_evidence_sha256` text NOT NULL,
	`approved_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`supersedes_id`) REFERENCES `market_comparable_classes`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_comparable_classes_scope" CHECK("scope" in ('US_AZ_DELIVERED_BEFORE_TAX_V1', 'US_NATIONWIDE_DELIVERED_BEFORE_TAX_V1')),
	CONSTRAINT "market_comparable_classes_identity" CHECK(length("class_key") between 3 and 120 and "version" >= 1),
	CONSTRAINT "market_comparable_classes_criteria" CHECK(json_valid("criteria_json") and json_type("criteria_json") = 'object' and length("criteria_json") between 2 and 32768),
	CONSTRAINT "market_comparable_classes_hashes" CHECK(length("criteria_sha256") = 64 and "criteria_sha256" not glob '*[^0-9a-f]*' and length("approval_evidence_sha256") = 64 and "approval_evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_comparable_classes_chain" CHECK(("version" = 1 and "supersedes_id" is null) or ("version" > 1 and "supersedes_id" is not null and "supersedes_id" <> "id")),
	CONSTRAINT "market_comparable_classes_time" CHECK("approved_at" >= 0 and "created_at" >= "approved_at")
);
--> statement-breakpoint
INSERT INTO `__new_market_comparable_classes` (`id`, `scope`, `class_key`, `version`, `criteria_json`, `criteria_sha256`, `supersedes_id`, `approved_by_member_id`, `approval_evidence_sha256`, `approved_at`, `created_at`) SELECT `id`, `scope`, `class_key`, `version`, `criteria_json`, `criteria_sha256`, `supersedes_id`, `approved_by_member_id`, `approval_evidence_sha256`, `approved_at`, `created_at` FROM `market_comparable_classes`;
--> statement-breakpoint
DROP TABLE `market_comparable_classes`;
--> statement-breakpoint
ALTER TABLE `__new_market_comparable_classes` RENAME TO `market_comparable_classes`;
--> statement-breakpoint
CREATE UNIQUE INDEX `market_comparable_classes_key_version_unique` ON `market_comparable_classes` (`class_key`,`version`);
--> statement-breakpoint
CREATE INDEX `market_comparable_classes_scope_key_idx` ON `market_comparable_classes` (`scope`,`class_key`,`version`);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_comparable_classes_supersedes_unique` ON `market_comparable_classes` (`supersedes_id`);
--> statement-breakpoint
CREATE TABLE `__new_market_feature_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`methodology_id` text NOT NULL,
	`purpose` text NOT NULL,
	`scope` text NOT NULL,
	`data_mode` text NOT NULL,
	`feature_schema_version` text NOT NULL,
	`data_cutoff_at` integer NOT NULL,
	`built_at` integer NOT NULL,
	`features_json` text NOT NULL,
	`features_sha256` text NOT NULL,
	`input_manifest_sha256` text NOT NULL,
	`input_count` integer NOT NULL,
	`included_input_count` integer NOT NULL,
	`independent_group_count` integer NOT NULL,
	`maximum_group_share_bps` integer NOT NULL,
	`status` text DEFAULT 'BUILDING' NOT NULL,
	`failure_code` text,
	`terminal_evidence_sha256` text,
	`completed_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `intelligence_products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`methodology_id`) REFERENCES `market_methodology_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_feature_snapshots_purpose" CHECK("purpose" in ('BENCHMARK', 'MODEL_TRAINING', 'MODEL_EVALUATION')),
	CONSTRAINT "market_feature_snapshots_scope" CHECK("scope" in ('US_AZ_DELIVERED_BEFORE_TAX_V1', 'US_NATIONWIDE_DELIVERED_BEFORE_TAX_V1') and "data_mode" in ('SHADOW', 'LIVE', 'PRODUCTION')),
	CONSTRAINT "market_feature_snapshots_schema" CHECK(length("feature_schema_version") between 3 and 80),
	CONSTRAINT "market_feature_snapshots_features" CHECK(json_valid("features_json") and json_type("features_json") = 'object' and length("features_json") between 2 and 131072),
	CONSTRAINT "market_feature_snapshots_hashes" CHECK(length("features_sha256") = 64 and "features_sha256" not glob '*[^0-9a-f]*' and length("input_manifest_sha256") = 64 and "input_manifest_sha256" not glob '*[^0-9a-f]*' and ("terminal_evidence_sha256" is null or (length("terminal_evidence_sha256") = 64 and "terminal_evidence_sha256" not glob '*[^0-9a-f]*'))),
	CONSTRAINT "market_feature_snapshots_counts" CHECK("input_count" >= 0 and "included_input_count" between 0 and "input_count" and "independent_group_count" between 0 and "included_input_count" and "maximum_group_share_bps" between 0 and 10000),
	CONSTRAINT "market_feature_snapshots_time" CHECK("data_cutoff_at" >= 0 and "built_at" >= "data_cutoff_at" and "created_at" >= "built_at" and ("completed_at" is null or "completed_at" >= "built_at")),
	CONSTRAINT "market_feature_snapshots_status" CHECK("status" in ('BUILDING', 'SEALED', 'QUARANTINED') and (("status" = 'BUILDING' and "completed_at" is null and "terminal_evidence_sha256" is null and "failure_code" is null) or ("status" = 'SEALED' and "completed_at" is not null and "terminal_evidence_sha256" is not null and "failure_code" is null) or ("status" = 'QUARANTINED' and "completed_at" is not null and "terminal_evidence_sha256" is not null and length("failure_code") between 3 and 80)))
);
--> statement-breakpoint
INSERT INTO `__new_market_feature_snapshots` (`id`, `product_id`, `methodology_id`, `purpose`, `scope`, `data_mode`, `feature_schema_version`, `data_cutoff_at`, `built_at`, `features_json`, `features_sha256`, `input_manifest_sha256`, `input_count`, `included_input_count`, `independent_group_count`, `maximum_group_share_bps`, `status`, `failure_code`, `terminal_evidence_sha256`, `completed_at`, `created_at`) SELECT `id`, `product_id`, `methodology_id`, `purpose`, `scope`, `data_mode`, `feature_schema_version`, `data_cutoff_at`, `built_at`, `features_json`, `features_sha256`, `input_manifest_sha256`, `input_count`, `included_input_count`, `independent_group_count`, `maximum_group_share_bps`, `status`, `failure_code`, `terminal_evidence_sha256`, `completed_at`, `created_at` FROM `market_feature_snapshots`;
--> statement-breakpoint
DROP TABLE `market_feature_snapshots`;
--> statement-breakpoint
ALTER TABLE `__new_market_feature_snapshots` RENAME TO `market_feature_snapshots`;
--> statement-breakpoint
CREATE UNIQUE INDEX `market_feature_snapshots_identity_unique` ON `market_feature_snapshots` (`product_id`,`purpose`,`scope`,`data_cutoff_at`,`methodology_id`,`feature_schema_version`);
--> statement-breakpoint
CREATE INDEX `market_feature_snapshots_product_cutoff_idx` ON `market_feature_snapshots` (`product_id`,`scope`,`data_cutoff_at`);
--> statement-breakpoint
CREATE INDEX `market_feature_snapshots_status_idx` ON `market_feature_snapshots` (`status`,`purpose`,`built_at`);
--> statement-breakpoint
CREATE TABLE `__new_market_prediction_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`model_version_id` text NOT NULL,
	`feature_snapshot_id` text NOT NULL,
	`purpose` text NOT NULL,
	`data_mode` text NOT NULL,
	`request_payload_sha256` text NOT NULL,
	`status` text DEFAULT 'RUNNING' NOT NULL,
	`result_manifest_sha256` text,
	`failure_code` text,
	`terminal_evidence_sha256` text,
	`started_at` integer NOT NULL,
	`completed_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`model_version_id`) REFERENCES `market_model_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`feature_snapshot_id`) REFERENCES `market_feature_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_prediction_runs_purpose" CHECK("purpose" in ('BASELINE', 'CHALLENGER', 'CHAMPION_REPLAY')),
	CONSTRAINT "market_prediction_runs_scope" CHECK("data_mode" in ('SHADOW', 'LIVE', 'PRODUCTION')),
	CONSTRAINT "market_prediction_runs_request" CHECK(length("request_id") between 8 and 128 and length("request_payload_sha256") = 64 and "request_payload_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_prediction_runs_hashes" CHECK(("result_manifest_sha256" is null or (length("result_manifest_sha256") = 64 and "result_manifest_sha256" not glob '*[^0-9a-f]*')) and ("terminal_evidence_sha256" is null or (length("terminal_evidence_sha256") = 64 and "terminal_evidence_sha256" not glob '*[^0-9a-f]*'))),
	CONSTRAINT "market_prediction_runs_time" CHECK("started_at" >= 0 and "created_at" >= "started_at" and ("completed_at" is null or "completed_at" >= "started_at")),
	CONSTRAINT "market_prediction_runs_status" CHECK("status" in ('RUNNING', 'SUCCEEDED', 'FAILED', 'QUARANTINED') and (("status" = 'RUNNING' and "result_manifest_sha256" is null and "failure_code" is null and "terminal_evidence_sha256" is null and "completed_at" is null) or ("status" = 'SUCCEEDED' and "result_manifest_sha256" is not null and "failure_code" is null and "terminal_evidence_sha256" is not null and "completed_at" is not null) or ("status" in ('FAILED', 'QUARANTINED') and "result_manifest_sha256" is null and length("failure_code") between 3 and 80 and "terminal_evidence_sha256" is not null and "completed_at" is not null)))
);
--> statement-breakpoint
INSERT INTO `__new_market_prediction_runs` (`id`, `request_id`, `model_version_id`, `feature_snapshot_id`, `purpose`, `data_mode`, `request_payload_sha256`, `status`, `result_manifest_sha256`, `failure_code`, `terminal_evidence_sha256`, `started_at`, `completed_at`, `created_at`) SELECT `id`, `request_id`, `model_version_id`, `feature_snapshot_id`, `purpose`, `data_mode`, `request_payload_sha256`, `status`, `result_manifest_sha256`, `failure_code`, `terminal_evidence_sha256`, `started_at`, `completed_at`, `created_at` FROM `market_prediction_runs`;
--> statement-breakpoint
DROP TABLE `market_prediction_runs`;
--> statement-breakpoint
ALTER TABLE `__new_market_prediction_runs` RENAME TO `market_prediction_runs`;
--> statement-breakpoint
CREATE INDEX `market_prediction_runs_feature_idx` ON `market_prediction_runs` (`feature_snapshot_id`,`started_at`);
--> statement-breakpoint
CREATE INDEX `market_prediction_runs_model_status_idx` ON `market_prediction_runs` (`model_version_id`,`status`,`started_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_prediction_runs_request_unique` ON `market_prediction_runs` (`request_id`);
--> statement-breakpoint
CREATE TABLE `__new_market_model_promotion_events` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`target_type` text NOT NULL,
	`sequence` integer NOT NULL,
	`event_type` text NOT NULL,
	`from_model_version_id` text,
	`to_model_version_id` text,
	`evaluation_id` text,
	`actor_type` text NOT NULL,
	`decided_by_member_id` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`effective_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`from_model_version_id`) REFERENCES `market_model_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`to_model_version_id`) REFERENCES `market_model_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`evaluation_id`) REFERENCES `market_model_evaluations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`decided_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_model_promotion_events_scope" CHECK("scope" in ('US_AZ_DELIVERED_BEFORE_TAX_V1', 'US_NATIONWIDE_DELIVERED_BEFORE_TAX_V1')),
	CONSTRAINT "market_model_promotion_events_target" CHECK("target_type" in ('PRICE_PER_ROUND', 'SHORTAGE_PROBABILITY', 'AVAILABILITY_RATE', 'SUPPLY_PRESSURE')),
	CONSTRAINT "market_model_promotion_events_sequence" CHECK("sequence" >= 1),
	CONSTRAINT "market_model_promotion_events_event" CHECK("event_type" in ('PROMOTED', 'RETIRED', 'ROLLED_BACK') and "actor_type" = 'HUMAN'),
	CONSTRAINT "market_model_promotion_events_shape" CHECK(("event_type" = 'PROMOTED' and "to_model_version_id" is not null and "evaluation_id" is not null) or ("event_type" = 'RETIRED' and "from_model_version_id" is not null and "to_model_version_id" is null and "evaluation_id" is null) or ("event_type" = 'ROLLED_BACK' and "from_model_version_id" is not null and "to_model_version_id" is not null and "evaluation_id" is null)),
	CONSTRAINT "market_model_promotion_events_hash" CHECK(length("evidence_sha256") = 64 and "evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_model_promotion_events_time" CHECK("effective_at" >= 0 and "created_at" >= "effective_at")
);
--> statement-breakpoint
INSERT INTO `__new_market_model_promotion_events` (`id`, `scope`, `target_type`, `sequence`, `event_type`, `from_model_version_id`, `to_model_version_id`, `evaluation_id`, `actor_type`, `decided_by_member_id`, `evidence_sha256`, `effective_at`, `created_at`) SELECT `id`, `scope`, `target_type`, `sequence`, `event_type`, `from_model_version_id`, `to_model_version_id`, `evaluation_id`, `actor_type`, `decided_by_member_id`, `evidence_sha256`, `effective_at`, `created_at` FROM `market_model_promotion_events`;
--> statement-breakpoint
DROP TABLE `market_model_promotion_events`;
--> statement-breakpoint
ALTER TABLE `__new_market_model_promotion_events` RENAME TO `market_model_promotion_events`;
--> statement-breakpoint
CREATE INDEX `market_model_promotion_events_effective_idx` ON `market_model_promotion_events` (`scope`,`target_type`,`effective_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_model_promotion_events_scope_sequence_unique` ON `market_model_promotion_events` (`scope`,`target_type`,`sequence`);
--> statement-breakpoint
CREATE TABLE `__new_retail_observations` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`observed_at` text NOT NULL,
	`source_id` text NOT NULL,
	`source_name` text NOT NULL,
	`retailer` text NOT NULL,
	`source_url` text NOT NULL,
	`listed_price_cents` integer NOT NULL,
	`shipping_price_cents` integer,
	`pack_rounds` integer NOT NULL,
	`availability` text NOT NULL,
	`evidence_status` text NOT NULL,
	`rights_basis` text NOT NULL,
	`capture_hash` text NOT NULL,
	`confidence_pct` integer NOT NULL,
	`retrieved_at` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL, `data_mode` text NOT NULL DEFAULT 'SEEDED_DEMO'
  CHECK (`data_mode` in ('SEEDED_DEMO', 'SHADOW', 'LIVE', 'PRODUCTION')),
	FOREIGN KEY (`product_id`) REFERENCES `intelligence_products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "retail_observations_prices" CHECK(typeof("listed_price_cents") = 'integer' and "listed_price_cents" > 0 and ("shipping_price_cents" is null or (typeof("shipping_price_cents") = 'integer' and "shipping_price_cents" >= 0))),
	CONSTRAINT "retail_observations_pack" CHECK("pack_rounds" between 1 and 10000),
	CONSTRAINT "retail_observations_availability" CHECK("availability" in ('IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN')),
	CONSTRAINT "retail_observations_evidence_status" CHECK("evidence_status" in ('OBSERVED_PUBLIC', 'LICENSED_BACKFILL')),
	CONSTRAINT "retail_observations_rights_basis" CHECK("rights_basis" in ('LICENSED_API', 'AFFILIATE_FEED', 'DIRECT_MERCHANT', 'PARTNER_EXPORT')),
	CONSTRAINT "retail_observations_confidence" CHECK("confidence_pct" between 0 and 100),
	CONSTRAINT "retail_observations_utc" CHECK(substr("observed_at", -1, 1) = 'Z' and substr("retrieved_at", -1, 1) = 'Z')
);
--> statement-breakpoint
INSERT INTO `__new_retail_observations` (`id`, `product_id`, `observed_at`, `source_id`, `source_name`, `retailer`, `source_url`, `listed_price_cents`, `shipping_price_cents`, `pack_rounds`, `availability`, `evidence_status`, `rights_basis`, `capture_hash`, `confidence_pct`, `retrieved_at`, `created_at`, `data_mode`) SELECT `id`, `product_id`, `observed_at`, `source_id`, `source_name`, `retailer`, `source_url`, `listed_price_cents`, `shipping_price_cents`, `pack_rounds`, `availability`, `evidence_status`, `rights_basis`, `capture_hash`, `confidence_pct`, `retrieved_at`, `created_at`, `data_mode` FROM `retail_observations`;
--> statement-breakpoint
DROP TABLE `retail_observations`;
--> statement-breakpoint
ALTER TABLE `__new_retail_observations` RENAME TO `retail_observations`;
--> statement-breakpoint
CREATE UNIQUE INDEX `retail_observations_capture_unique` ON `retail_observations` (`capture_hash`);
--> statement-breakpoint
CREATE INDEX `retail_observations_product_observed_idx` ON `retail_observations` (`product_id`,`observed_at`);
--> statement-breakpoint
CREATE INDEX `retail_observations_source_observed_idx` ON `retail_observations` (`source_id`,`observed_at`);
--> statement-breakpoint
CREATE TABLE `__new_market_snapshots` (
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
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL, `input_manifest_sha256` text
  CHECK (`input_manifest_sha256` is null or (length(`input_manifest_sha256`) = 64 and `input_manifest_sha256` not glob '*[^0-9a-f]*')),
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "market_snapshots_prices" CHECK("low_price_cents" > 0 and "index_price_cents" >= "low_price_cents" and "high_price_cents" >= "index_price_cents"),
	CONSTRAINT "market_snapshots_confidence" CHECK("confidence_pct" between 0 and 100),
	CONSTRAINT "market_snapshots_source_counts" CHECK("source_count" >= "eligible_source_count" and "eligible_source_count" >= 0),
	CONSTRAINT "market_snapshots_data_mode" CHECK("data_mode" in ('SEEDED_DEMO', 'MONITORED_MARKET', 'LIVE', 'PRODUCTION'))
);
--> statement-breakpoint
INSERT INTO `__new_market_snapshots` (`id`, `product_id`, `index_price_cents`, `low_price_cents`, `high_price_cents`, `previous_index_cents`, `source_count`, `eligible_source_count`, `confidence_pct`, `observed_at`, `method_version`, `data_mode`, `created_at`, `input_manifest_sha256`) SELECT `id`, `product_id`, `index_price_cents`, `low_price_cents`, `high_price_cents`, `previous_index_cents`, `source_count`, `eligible_source_count`, `confidence_pct`, `observed_at`, `method_version`, `data_mode`, `created_at`, `input_manifest_sha256` FROM `market_snapshots`;
--> statement-breakpoint
DROP TABLE `market_snapshots`;
--> statement-breakpoint
ALTER TABLE `__new_market_snapshots` RENAME TO `market_snapshots`;
--> statement-breakpoint
CREATE INDEX `market_snapshots_product_observed_idx` ON `market_snapshots` (`product_id`,`observed_at`);
--> statement-breakpoint
CREATE TABLE `__new_market_outlooks` (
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
	CONSTRAINT "market_outlooks_ranges_7d" CHECK("forecast_7d_low_cents" <= "forecast_7d_cents" and "forecast_7d_cents" <= "forecast_7d_high_cents"),
	CONSTRAINT "market_outlooks_ranges_30d" CHECK("forecast_30d_low_cents" <= "forecast_30d_cents" and "forecast_30d_cents" <= "forecast_30d_high_cents"),
	CONSTRAINT "market_outlooks_ranges_90d" CHECK("forecast_90d_low_cents" <= "forecast_90d_cents" and "forecast_90d_cents" <= "forecast_90d_high_cents"),
	CONSTRAINT "market_outlooks_shortage_monotonic" CHECK("shortage_7d_pct" between 0 and 100 and "shortage_30d_pct" between "shortage_7d_pct" and 100 and "shortage_90d_pct" between "shortage_30d_pct" and 100),
	CONSTRAINT "market_outlooks_confidence" CHECK("confidence_7d_pct" between 0 and 100 and "confidence_30d_pct" between 0 and 100 and "confidence_90d_pct" between 0 and 100),
	CONSTRAINT "market_outlooks_trend" CHECK("trend" in ('EASING', 'STABLE', 'TIGHTENING')),
	CONSTRAINT "market_outlooks_data_mode" CHECK("data_mode" in ('SEEDED_DEMO', 'MONITORED_MARKET', 'LIVE', 'PRODUCTION'))
);
--> statement-breakpoint
INSERT INTO `__new_market_outlooks` (`id`, `product_id`, `forecast_7d_cents`, `forecast_7d_low_cents`, `forecast_7d_high_cents`, `shortage_7d_pct`, `confidence_7d_pct`, `forecast_30d_cents`, `forecast_30d_low_cents`, `forecast_30d_high_cents`, `shortage_30d_pct`, `confidence_30d_pct`, `forecast_90d_cents`, `forecast_90d_low_cents`, `forecast_90d_high_cents`, `shortage_90d_pct`, `confidence_90d_pct`, `trend`, `drivers_json`, `source_health_json`, `narrative`, `generated_at`, `data_cutoff_at`, `model_version`, `data_mode`) SELECT `id`, `product_id`, `forecast_7d_cents`, `forecast_7d_low_cents`, `forecast_7d_high_cents`, `shortage_7d_pct`, `confidence_7d_pct`, `forecast_30d_cents`, `forecast_30d_low_cents`, `forecast_30d_high_cents`, `shortage_30d_pct`, `confidence_30d_pct`, `forecast_90d_cents`, `forecast_90d_low_cents`, `forecast_90d_high_cents`, `shortage_90d_pct`, `confidence_90d_pct`, `trend`, `drivers_json`, `source_health_json`, `narrative`, `generated_at`, `data_cutoff_at`, `model_version`, `data_mode` FROM `market_outlooks`;
--> statement-breakpoint
DROP TABLE `market_outlooks`;
--> statement-breakpoint
ALTER TABLE `__new_market_outlooks` RENAME TO `market_outlooks`;
--> statement-breakpoint
CREATE UNIQUE INDEX `market_outlooks_product_mode_generated_unique` ON `market_outlooks` (`product_id`,`data_mode`,`generated_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `inventory_hub_balances` (
	`product_id` text NOT NULL,
	`warehouse_code` text NOT NULL,
	`merchant_id` text DEFAULT 'mrc_0001' NOT NULL,
	`available_boxes` integer NOT NULL,
	`reserved_boxes` integer DEFAULT 0 NOT NULL,
	`source` text DEFAULT 'LIVE_HUB_LEDGER' NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`product_id`, `warehouse_code`),
	CONSTRAINT "inventory_hub_balances_boxes" CHECK("available_boxes" >= 0 and "reserved_boxes" >= 0)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `inventory_hub_balances_warehouse_idx` ON `inventory_hub_balances` (`warehouse_code`, `product_id`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `inventory_hub_balances_merchant_idx` ON `inventory_hub_balances` (`merchant_id`, `warehouse_code`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `dealer_buy_signals` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`product_id` text NOT NULL,
	`mpn` text NOT NULL,
	`manufacturer` text NOT NULL,
	`caliber` text DEFAULT '' NOT NULL,
	`boxes` integer NOT NULL,
	`amount_cents` integer DEFAULT 0 NOT NULL,
	`warehouse_code` text DEFAULT 'FP-AZ-01' NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`source_order_id` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`taken_by_member_id` text,
	CONSTRAINT "dealer_buy_signals_boxes" CHECK("boxes" between 1 and 100000),
	CONSTRAINT "dealer_buy_signals_status" CHECK("status" in ('OPEN', 'TAKEN', 'RESERVED', 'CANCELLED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `dealer_buy_signals_order_unique` ON `dealer_buy_signals` (`source_order_id`) WHERE `source_order_id` IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `dealer_buy_signals_hub_status_idx` ON `dealer_buy_signals` (`warehouse_code`, `status`, `created_at`);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `dealer_buy_signals_created_idx` ON `dealer_buy_signals` (`created_at`);
--> statement-breakpoint
PRAGMA defer_foreign_keys=OFF;
--> statement-breakpoint
PRAGMA foreign_keys=ON;

