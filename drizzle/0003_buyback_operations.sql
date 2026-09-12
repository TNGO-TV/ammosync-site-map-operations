ALTER TABLE `team_members` ADD COLUMN `role` text DEFAULT 'CUSTOMER' NOT NULL CHECK(`role` in ('CUSTOMER', 'OPERATIONS'));--> statement-breakpoint
UPDATE `team_members` SET `role` = 'OPERATIONS';--> statement-breakpoint
ALTER TABLE `commerce_orders` ADD COLUMN `payment_method` text DEFAULT 'PAYMENTCO' NOT NULL CHECK(`payment_method` in ('PAYMENTCO', 'AMMOSYNC_CREDIT'));--> statement-breakpoint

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
	CONSTRAINT "buyback_requests_quantity" CHECK(`quantity` between 1 and 10000),
	CONSTRAINT "buyback_requests_money" CHECK(`indicative_unit_price_cents` > 0 and `indicative_total_cents` = `indicative_unit_price_cents` * `quantity`),
	CONSTRAINT "buyback_requests_offer_money" CHECK((`offer_unit_price_cents` is null and `offer_total_cents` is null) or (`offer_unit_price_cents` > 0 and `offer_total_cents` = `offer_unit_price_cents` * `quantity`)),
	CONSTRAINT "buyback_requests_method" CHECK(`settlement_method` is null or `settlement_method` in ('AMMOSYNC_CREDIT', 'CASH_PAYOUT')),
	CONSTRAINT "buyback_requests_status" CHECK(`status` in ('REVIEW_PENDING', 'OFFERED', 'INSPECTION_PENDING', 'SETTLED', 'PAYOUT_SCHEDULED', 'DECLINED', 'CANCELLED', 'EXPIRED'))
);--> statement-breakpoint
INSERT INTO `__new_buyback_requests` (
	`id`, `member_id`, `product_id`, `client_request_id`, `quantity`,
	`indicative_unit_price_cents`, `indicative_total_cents`, `status`, `created_at`, `updated_at`
)
SELECT
	`id`, `member_id`, `product_id`, `client_request_id`, `quantity`,
	`indicative_unit_price_cents`, `indicative_total_cents`,
	CASE WHEN `status` IN ('DECLINED', 'CANCELLED') THEN `status` ELSE 'REVIEW_PENDING' END,
	`created_at`, `updated_at`
FROM `buyback_requests`;--> statement-breakpoint
DROP TABLE `buyback_requests`;--> statement-breakpoint
ALTER TABLE `__new_buyback_requests` RENAME TO `buyback_requests`;--> statement-breakpoint
CREATE UNIQUE INDEX `buyback_requests_member_request_unique` ON `buyback_requests` (`member_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `buyback_requests_member_created_idx` ON `buyback_requests` (`member_id`,`created_at`);--> statement-breakpoint

CREATE TABLE `buyback_action_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`buyback_id` text NOT NULL,
	`actor_member_id` text NOT NULL,
	`client_request_id` text NOT NULL,
	`action_type` text NOT NULL,
	`payload_fingerprint` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`buyback_id`) REFERENCES `buyback_requests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actor_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "buyback_actions_type" CHECK(`action_type` in ('OFFER', 'ACCEPT', 'INSPECTION', 'CASH_RELEASE', 'REJECT', 'CANCEL'))
);--> statement-breakpoint
CREATE UNIQUE INDEX `buyback_actions_actor_request_unique` ON `buyback_action_requests` (`actor_member_id`,`client_request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `buyback_actions_buyback_type_unique` ON `buyback_action_requests` (`buyback_id`,`action_type`);--> statement-breakpoint
CREATE INDEX `buyback_actions_buyback_created_idx` ON `buyback_action_requests` (`buyback_id`,`created_at`);--> statement-breakpoint

CREATE TABLE `buyback_settlements` (
	`id` text PRIMARY KEY NOT NULL,
	`buyback_id` text NOT NULL,
	`member_id` text NOT NULL,
	`merchant_id` text NOT NULL,
	`settlement_method` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`released_cost_cents` integer NOT NULL,
	`cash_delay_days` integer DEFAULT 14 NOT NULL,
	`scheduled_release_at` integer,
	`status` text NOT NULL,
	`provider` text DEFAULT 'SIMULATION' NOT NULL,
	`provider_reference` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`released_at` text,
	FOREIGN KEY (`buyback_id`) REFERENCES `buyback_requests`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`merchant_id`) REFERENCES `merchant_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "buyback_settlements_method" CHECK(`settlement_method` in ('AMMOSYNC_CREDIT', 'CASH_PAYOUT')),
	CONSTRAINT "buyback_settlements_amount" CHECK(`amount_cents` > 0 and `released_cost_cents` >= 0),
	CONSTRAINT "buyback_settlements_delay" CHECK(`cash_delay_days` between 0 and 365),
	CONSTRAINT "buyback_settlements_status" CHECK(`status` in ('CREDIT_AVAILABLE', 'CASH_PENDING', 'CASH_AVAILABLE'))
);--> statement-breakpoint
CREATE UNIQUE INDEX `buyback_settlements_buyback_unique` ON `buyback_settlements` (`buyback_id`);--> statement-breakpoint
CREATE INDEX `buyback_settlements_member_created_idx` ON `buyback_settlements` (`member_id`,`created_at`);--> statement-breakpoint

CREATE TABLE `buyback_receipts` (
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
	CONSTRAINT "buyback_receipts_quantity" CHECK(`quantity` between 1 and 10000),
	CONSTRAINT "buyback_receipts_state" CHECK(`state` in ('QUARANTINE', 'RELEASED_TO_STOCK', 'REJECTED'))
);--> statement-breakpoint
CREATE UNIQUE INDEX `buyback_receipts_buyback_unique` ON `buyback_receipts` (`buyback_id`);--> statement-breakpoint
CREATE INDEX `buyback_receipts_warehouse_state_idx` ON `buyback_receipts` (`warehouse_code`,`state`,`created_at`);--> statement-breakpoint

CREATE TABLE `member_balances` (
	`member_id` text PRIMARY KEY NOT NULL,
	`store_credit_available_cents` integer DEFAULT 0 NOT NULL,
	`cash_pending_cents` integer DEFAULT 0 NOT NULL,
	`cash_available_cents` integer DEFAULT 0 NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "member_balances_nonnegative" CHECK(`store_credit_available_cents` >= 0 and `cash_pending_cents` >= 0 and `cash_available_cents` >= 0)
);--> statement-breakpoint
INSERT INTO `member_balances` (`member_id`) SELECT `id` FROM `team_members`;--> statement-breakpoint

CREATE TABLE `value_ledger_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`buyback_id` text,
	`settlement_id` text,
	`order_id` text,
	`dedupe_key` text NOT NULL,
	`entry_type` text NOT NULL,
	`bucket` text NOT NULL,
	`amount_delta_cents` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`buyback_id`) REFERENCES `buyback_requests`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`settlement_id`) REFERENCES `buyback_settlements`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`order_id`) REFERENCES `commerce_orders`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "value_ledger_entry_type" CHECK(`entry_type` in ('BUYBACK_CREDIT', 'CASH_SCHEDULED', 'CASH_PENDING_RELEASED', 'CASH_AVAILABLE', 'PURCHASE_DEBIT')),
	CONSTRAINT "value_ledger_bucket" CHECK(`bucket` in ('STORE_CREDIT_AVAILABLE', 'CASH_PENDING', 'CASH_AVAILABLE')),
	CONSTRAINT "value_ledger_nonzero" CHECK(`amount_delta_cents` <> 0),
	CONSTRAINT "value_ledger_direction" CHECK((`entry_type` in ('PURCHASE_DEBIT', 'CASH_PENDING_RELEASED') and `amount_delta_cents` < 0) or (`entry_type` in ('BUYBACK_CREDIT', 'CASH_SCHEDULED', 'CASH_AVAILABLE') and `amount_delta_cents` > 0)),
	CONSTRAINT "value_ledger_source" CHECK((`entry_type` = 'PURCHASE_DEBIT' and `order_id` is not null and `buyback_id` is null and `settlement_id` is null) or (`entry_type` <> 'PURCHASE_DEBIT' and `order_id` is null and `buyback_id` is not null and `settlement_id` is not null))
);--> statement-breakpoint
CREATE UNIQUE INDEX `value_ledger_member_dedupe_unique` ON `value_ledger_entries` (`member_id`,`dedupe_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `value_ledger_order_type_unique` ON `value_ledger_entries` (`order_id`,`entry_type`);--> statement-breakpoint
CREATE INDEX `value_ledger_member_created_idx` ON `value_ledger_entries` (`member_id`,`created_at`);--> statement-breakpoint

ALTER TABLE `custody_movements` ADD COLUMN `buyback_id` text REFERENCES `buyback_requests`(`id`) ON UPDATE no action ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX `custody_movements_buyback_unique` ON `custody_movements` (`buyback_id`);--> statement-breakpoint
