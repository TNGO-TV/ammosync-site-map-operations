CREATE TABLE `dealer_consignments` (
	`id` text PRIMARY KEY NOT NULL,
	`submitted_by_member_id` text NOT NULL,
	`reviewed_by_member_id` text,
	`client_request_id` text NOT NULL,
	`dealer_display_name` text NOT NULL,
	`product_id` text NOT NULL,
	`warehouse_code` text NOT NULL,
	`state_code` text NOT NULL,
	`quantity` integer NOT NULL,
	`ask_unit_price_cents` integer NOT NULL,
	`status` text DEFAULT 'SUBMITTED' NOT NULL,
	`operations_note` text,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`submitted_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`reviewed_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`warehouse_code`) REFERENCES `warehouses`(`code`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `dealer_consignments_name_length` CHECK(length(trim(`dealer_display_name`)) between 2 and 120),
	CONSTRAINT `dealer_consignments_state_code` CHECK(length(`state_code`) = 2),
	CONSTRAINT `dealer_consignments_quantity` CHECK(typeof(`quantity`) = 'integer' and `quantity` between 1 and 100000),
	CONSTRAINT `dealer_consignments_price` CHECK(typeof(`ask_unit_price_cents`) = 'integer' and `ask_unit_price_cents` > 0),
	CONSTRAINT `dealer_consignments_status` CHECK(`status` in ('SUBMITTED', 'LISTED', 'DECLINED', 'CANCELLED')),
	CONSTRAINT `dealer_consignments_note_length` CHECK(`operations_note` is null or length(`operations_note`) <= 500)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dealer_consignments_member_request_unique` ON `dealer_consignments` (`submitted_by_member_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `dealer_consignments_status_created_idx` ON `dealer_consignments` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `exchange_listings` (
	`id` text PRIMARY KEY NOT NULL,
	`seller_member_id` text,
	`client_request_id` text NOT NULL,
	`source_consignment_id` text,
	`seller_kind` text NOT NULL,
	`seller_label` text NOT NULL,
	`product_id` text NOT NULL,
	`warehouse_code` text NOT NULL,
	`state_code` text NOT NULL,
	`quantity_listed` integer NOT NULL,
	`quantity_available` integer NOT NULL,
	`ask_unit_price_cents` integer NOT NULL,
	`commission_bps` integer DEFAULT 300 NOT NULL,
	`verification_status` text DEFAULT 'VAULT_VERIFIED' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`seller_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_consignment_id`) REFERENCES `dealer_consignments`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`warehouse_code`) REFERENCES `warehouses`(`code`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `exchange_listings_owner` CHECK((`seller_kind` = 'MEMBER' and `seller_member_id` is not null and `source_consignment_id` is null) or (`seller_kind` = 'DEALER' and `seller_member_id` is null and `source_consignment_id` is not null)),
	CONSTRAINT `exchange_listings_label_length` CHECK(length(trim(`seller_label`)) between 2 and 120),
	CONSTRAINT `exchange_listings_state_code` CHECK(length(`state_code`) = 2),
	CONSTRAINT `exchange_listings_quantity` CHECK(typeof(`quantity_listed`) = 'integer' and typeof(`quantity_available`) = 'integer' and `quantity_listed` between 1 and 100000 and `quantity_available` between 0 and `quantity_listed`),
	CONSTRAINT `exchange_listings_price` CHECK(typeof(`ask_unit_price_cents`) = 'integer' and `ask_unit_price_cents` > 0),
	CONSTRAINT `exchange_listings_commission` CHECK(`commission_bps` = 300),
	CONSTRAINT `exchange_listings_verification` CHECK(`verification_status` = 'VAULT_VERIFIED'),
	CONSTRAINT `exchange_listings_status` CHECK(`status` in ('ACTIVE', 'SOLD_OUT', 'PAUSED', 'CANCELLED')),
	CONSTRAINT `exchange_listings_status_quantity` CHECK((`status` = 'SOLD_OUT' and `quantity_available` = 0) or (`status` = 'ACTIVE' and `quantity_available` > 0) or (`status` in ('PAUSED', 'CANCELLED')))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_listings_member_request_unique` ON `exchange_listings` (`seller_member_id`,`client_request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_listings_consignment_unique` ON `exchange_listings` (`source_consignment_id`);--> statement-breakpoint
CREATE INDEX `exchange_listings_product_status_price_idx` ON `exchange_listings` (`product_id`,`status`,`ask_unit_price_cents`);--> statement-breakpoint
CREATE INDEX `exchange_listings_seller_status_idx` ON `exchange_listings` (`seller_member_id`,`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `exchange_trades` (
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
	`payment_provider` text DEFAULT 'SIMULATION' NOT NULL,
	`payment_reference` text NOT NULL,
	`status` text DEFAULT 'ALLOCATED' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`listing_id`) REFERENCES `exchange_listings`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`buyer_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`warehouse_code`) REFERENCES `warehouses`(`code`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `exchange_trades_state_code` CHECK(length(`state_code`) = 2),
	CONSTRAINT `exchange_trades_quantity` CHECK(typeof(`quantity`) = 'integer' and `quantity` between 1 and 10000),
	CONSTRAINT `exchange_trades_merchandise` CHECK(typeof(`unit_price_cents`) = 'integer' and typeof(`merchandise_subtotal_cents`) = 'integer' and `unit_price_cents` > 0 and `merchandise_subtotal_cents` = `unit_price_cents` * `quantity`),
	CONSTRAINT `exchange_trades_commission` CHECK(typeof(`commission_bps`) = 'integer' and typeof(`commission_cents`) = 'integer' and `commission_bps` = 300 and `commission_cents` = CAST((`merchandise_subtotal_cents` * `commission_bps` + 5000) / 10000 AS INTEGER)),
	CONSTRAINT `exchange_trades_costs` CHECK(typeof(`payment_cost_cents`) = 'integer' and typeof(`tax_cents`) = 'integer' and typeof(`handling_cents`) = 'integer' and `payment_cost_cents` >= 0 and `tax_cents` >= 0 and `handling_cents` >= 0),
	CONSTRAINT `exchange_trades_seller_proceeds` CHECK(typeof(`seller_proceeds_cents`) = 'integer' and `seller_proceeds_cents` = `merchandise_subtotal_cents` - `commission_cents` and `seller_proceeds_cents` >= 0),
	CONSTRAINT `exchange_trades_total` CHECK(typeof(`total_cents`) = 'integer' and `total_cents` = `merchandise_subtotal_cents` + `payment_cost_cents` + `tax_cents` + `handling_cents`),
	CONSTRAINT `exchange_trades_provider` CHECK(`payment_provider` = 'SIMULATION'),
	CONSTRAINT `exchange_trades_status` CHECK(`status` in ('ALLOCATED', 'CANCELLED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_trades_buyer_request_unique` ON `exchange_trades` (`buyer_member_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `exchange_trades_buyer_created_idx` ON `exchange_trades` (`buyer_member_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `exchange_trades_listing_created_idx` ON `exchange_trades` (`listing_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `exchange_custody_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`trade_id` text NOT NULL,
	`member_id` text,
	`participant_kind` text NOT NULL,
	`participant_label` text NOT NULL,
	`product_id` text NOT NULL,
	`warehouse_code` text NOT NULL,
	`movement_type` text NOT NULL,
	`quantity_delta` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`trade_id`) REFERENCES `exchange_trades`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`warehouse_code`) REFERENCES `warehouses`(`code`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `exchange_custody_participant` CHECK((`participant_kind` = 'MEMBER' and `member_id` is not null) or (`participant_kind` = 'DEALER' and `member_id` is null)),
	CONSTRAINT `exchange_custody_label_length` CHECK(length(trim(`participant_label`)) between 2 and 120),
	CONSTRAINT `exchange_custody_type` CHECK(`movement_type` in ('EXCHANGE_RECEIPT', 'EXCHANGE_RELEASE')),
	CONSTRAINT `exchange_custody_direction` CHECK(typeof(`quantity_delta`) = 'integer' and ((`movement_type` = 'EXCHANGE_RECEIPT' and `quantity_delta` > 0) or (`movement_type` = 'EXCHANGE_RELEASE' and `quantity_delta` < 0)))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_custody_trade_movement_unique` ON `exchange_custody_movements` (`trade_id`,`movement_type`);--> statement-breakpoint
CREATE INDEX `exchange_custody_member_created_idx` ON `exchange_custody_movements` (`member_id`,`created_at`);
