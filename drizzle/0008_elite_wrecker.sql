CREATE TABLE `custody_accounts` (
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
	CONSTRAINT "custody_accounts_type" CHECK("custody_accounts"."account_type" in ('EXTERNAL', 'MERCHANT_AVAILABLE', 'MEMBER_AVAILABLE', 'PICKUP_RESERVED', 'EXCHANGE_RESERVED', 'BUYBACK_RESERVED', 'BUYBACK_QUARANTINE', 'DEALER_CONSIGNMENT')),
	CONSTRAINT "custody_accounts_identity" CHECK(("custody_accounts"."account_type" = 'EXTERNAL' and "custody_accounts"."merchant_id" is null and "custody_accounts"."member_id" is null and "custody_accounts"."entity_type" is null and "custody_accounts"."entity_id" is null) or ("custody_accounts"."account_type" = 'MERCHANT_AVAILABLE' and "custody_accounts"."merchant_id" is not null and "custody_accounts"."member_id" is null and "custody_accounts"."entity_type" is null and "custody_accounts"."entity_id" is null) or ("custody_accounts"."account_type" = 'MEMBER_AVAILABLE' and "custody_accounts"."merchant_id" is null and "custody_accounts"."member_id" is not null and "custody_accounts"."entity_type" is null and "custody_accounts"."entity_id" is null) or ("custody_accounts"."account_type" in ('PICKUP_RESERVED', 'EXCHANGE_RESERVED', 'BUYBACK_RESERVED', 'BUYBACK_QUARANTINE', 'DEALER_CONSIGNMENT') and "custody_accounts"."merchant_id" is null and "custody_accounts"."member_id" is not null and length("custody_accounts"."entity_type") between 2 and 64 and length("custody_accounts"."entity_id") between 1 and 128))
);
--> statement-breakpoint
CREATE INDEX `custody_accounts_member_type_idx` ON `custody_accounts` (`member_id`,`account_type`,`warehouse_code`);--> statement-breakpoint
CREATE INDEX `custody_accounts_entity_idx` ON `custody_accounts` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_external_unique` ON `custody_accounts` (`warehouse_code`) WHERE `account_type` = 'EXTERNAL';--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_merchant_unique` ON `custody_accounts` (`merchant_id`,`warehouse_code`) WHERE `account_type` = 'MERCHANT_AVAILABLE';--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_member_unique` ON `custody_accounts` (`member_id`,`warehouse_code`) WHERE `account_type` = 'MEMBER_AVAILABLE';--> statement-breakpoint
CREATE UNIQUE INDEX `custody_accounts_reserved_entity_unique` ON `custody_accounts` (`account_type`,`entity_type`,`entity_id`,`warehouse_code`) WHERE `account_type` in ('PICKUP_RESERVED', 'EXCHANGE_RESERVED', 'BUYBACK_RESERVED', 'BUYBACK_QUARANTINE', 'DEALER_CONSIGNMENT');--> statement-breakpoint
CREATE TABLE `custody_lot_transfers` (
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
	CONSTRAINT "custody_lot_transfers_accounts" CHECK("custody_lot_transfers"."from_account_id" <> "custody_lot_transfers"."to_account_id"),
	CONSTRAINT "custody_lot_transfers_quantity" CHECK(typeof("custody_lot_transfers"."quantity") = 'integer' and "custody_lot_transfers"."quantity" > 0),
	CONSTRAINT "custody_lot_transfers_cost" CHECK(typeof("custody_lot_transfers"."released_cost_cents") = 'integer' and "custody_lot_transfers"."released_cost_cents" >= 0 and typeof("custody_lot_transfers"."received_cost_cents") = 'integer' and "custody_lot_transfers"."received_cost_cents" >= 0),
	CONSTRAINT "custody_lot_transfers_correlation" CHECK("custody_lot_transfers"."correlation_type" in ('DEMO_SEED', 'ORDER_STORAGE', 'ORDER_PICKUP', 'EXCHANGE_RESERVE', 'EXCHANGE_TRADE', 'EXCHANGE_CANCEL', 'BUYBACK_RESERVE', 'BUYBACK_CANCEL', 'BUYBACK_RELEASE', 'BUYBACK_QUARANTINE', 'CONSIGNMENT_RECEIPT', 'ADJUSTMENT', 'REVERSAL') and length("custody_lot_transfers"."correlation_id") between 1 and 128),
	CONSTRAINT "custody_lot_transfers_reversal" CHECK(("custody_lot_transfers"."correlation_type" = 'REVERSAL' and "custody_lot_transfers"."reversal_of_id" is not null) or ("custody_lot_transfers"."correlation_type" <> 'REVERSAL' and "custody_lot_transfers"."reversal_of_id" is null)),
	CONSTRAINT "custody_lot_transfers_request" CHECK(length("custody_lot_transfers"."request_id") between 8 and 128),
	CONSTRAINT "custody_lot_transfers_evidence" CHECK(length("custody_lot_transfers"."evidence_sha256") = 64 and "custody_lot_transfers"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `custody_lot_transfers_dedupe_unique` ON `custody_lot_transfers` (`dedupe_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `custody_lot_transfers_reversal_unique` ON `custody_lot_transfers` (`reversal_of_id`);--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_lot_created_idx` ON `custody_lot_transfers` (`lot_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_from_lot_idx` ON `custody_lot_transfers` (`from_account_id`,`lot_id`);--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_to_lot_idx` ON `custody_lot_transfers` (`to_account_id`,`lot_id`);--> statement-breakpoint
CREATE INDEX `custody_lot_transfers_correlation_idx` ON `custody_lot_transfers` (`correlation_type`,`correlation_id`);--> statement-breakpoint
CREATE TABLE `sealed_inventory_lots` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`warehouse_code` text NOT NULL,
	`manufacturer_lot_code` text NOT NULL,
	`source_type` text NOT NULL,
	`source_reference` text NOT NULL,
	`verification_status` text NOT NULL,
	`declared_boxes` integer NOT NULL,
	`rounds_per_box` integer NOT NULL,
	`evidence_sha256` text,
	`received_at` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`warehouse_code`) REFERENCES `warehouses`(`code`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "sealed_inventory_lots_code" CHECK(length(trim("sealed_inventory_lots"."manufacturer_lot_code")) between 2 and 120),
	CONSTRAINT "sealed_inventory_lots_source" CHECK("sealed_inventory_lots"."source_type" in ('SUPPLIER_RECEIPT', 'BUYBACK_RECEIPT', 'DEALER_CONSIGNMENT', 'LEGACY_UNVERIFIED')),
	CONSTRAINT "sealed_inventory_lots_source_reference" CHECK(length("sealed_inventory_lots"."source_reference") between 3 and 180),
	CONSTRAINT "sealed_inventory_lots_verification" CHECK("sealed_inventory_lots"."verification_status" in ('VERIFIED', 'QUARANTINED', 'LEGACY_UNVERIFIED', 'REJECTED')),
	CONSTRAINT "sealed_inventory_lots_quantities" CHECK(typeof("sealed_inventory_lots"."declared_boxes") = 'integer' and "sealed_inventory_lots"."declared_boxes" > 0 and typeof("sealed_inventory_lots"."rounds_per_box") = 'integer' and "sealed_inventory_lots"."rounds_per_box" > 0),
	CONSTRAINT "sealed_inventory_lots_evidence" CHECK(("sealed_inventory_lots"."verification_status" = 'VERIFIED' and length("sealed_inventory_lots"."evidence_sha256") = 64 and "sealed_inventory_lots"."evidence_sha256" not glob '*[^0-9a-f]*') or ("sealed_inventory_lots"."verification_status" <> 'VERIFIED' and ("sealed_inventory_lots"."evidence_sha256" is null or (length("sealed_inventory_lots"."evidence_sha256") = 64 and "sealed_inventory_lots"."evidence_sha256" not glob '*[^0-9a-f]*'))))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sealed_inventory_lots_identity_unique` ON `sealed_inventory_lots` (`warehouse_code`,`product_id`,`manufacturer_lot_code`,`source_reference`);--> statement-breakpoint
CREATE INDEX `sealed_inventory_lots_product_status_idx` ON `sealed_inventory_lots` (`product_id`,`verification_status`,`received_at`);--> statement-breakpoint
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
  HAVING SUM(quantity_delta) <> 0 OR SUM(cost_delta_cents) <> 0
;
