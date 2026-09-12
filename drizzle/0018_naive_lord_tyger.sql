CREATE TABLE `commerce_offer_tiers` (
	`offer_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`minimum_boxes` integer NOT NULL,
	`maximum_boxes` integer,
	`quantity_increment_boxes` integer NOT NULL,
	`price_per_box_cents` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`offer_id`, `sequence`),
	FOREIGN KEY (`offer_id`) REFERENCES `commerce_offers`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "commerce_offer_tiers_sequence" CHECK("commerce_offer_tiers"."sequence" between 1 and 100),
	CONSTRAINT "commerce_offer_tiers_quantity" CHECK("commerce_offer_tiers"."minimum_boxes" >= 1 and "commerce_offer_tiers"."quantity_increment_boxes" >= 1 and ("commerce_offer_tiers"."maximum_boxes" is null or "commerce_offer_tiers"."maximum_boxes" >= "commerce_offer_tiers"."minimum_boxes")),
	CONSTRAINT "commerce_offer_tiers_money" CHECK(typeof("commerce_offer_tiers"."price_per_box_cents") = 'integer' and "commerce_offer_tiers"."price_per_box_cents" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_offer_tiers_offer_minimum_unique` ON `commerce_offer_tiers` (`offer_id`,`minimum_boxes`);--> statement-breakpoint
CREATE TABLE `commerce_offers` (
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
	CONSTRAINT "commerce_offers_audience" CHECK("commerce_offers"."audience" in ('CONSUMER', 'DEALER')),
	CONSTRAINT "commerce_offers_money" CHECK(typeof("commerce_offers"."price_per_box_cents") = 'integer' and "commerce_offers"."price_per_box_cents" > 0),
	CONSTRAINT "commerce_offers_quantity" CHECK("commerce_offers"."minimum_boxes" >= 1 and "commerce_offers"."quantity_increment_boxes" >= 1 and "commerce_offers"."maximum_boxes" >= "commerce_offers"."minimum_boxes"),
	CONSTRAINT "commerce_offers_display_unit" CHECK("commerce_offers"."display_unit" in ('BOX', 'CASE', 'PALLET') and "commerce_offers"."boxes_per_display_unit" >= 1),
	CONSTRAINT "commerce_offers_text" CHECK(length(trim("commerce_offers"."fulfillment_summary")) between 3 and 240 and length(trim("commerce_offers"."lead_time_summary")) between 3 and 240),
	CONSTRAINT "commerce_offers_runtime_mode" CHECK("commerce_offers"."runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION')),
	CONSTRAINT "commerce_offers_status" CHECK("commerce_offers"."status" in ('ACTIVE', 'INACTIVE')),
	CONSTRAINT "commerce_offers_time" CHECK("commerce_offers"."starts_at" >= 0 and ("commerce_offers"."ends_at" is null or "commerce_offers"."ends_at" > "commerce_offers"."starts_at"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_offers_product_audience_mode_unique` ON `commerce_offers` (`product_id`,`merchant_id`,`audience`,`runtime_mode`);--> statement-breakpoint
CREATE INDEX `commerce_offers_audience_status_idx` ON `commerce_offers` (`audience`,`status`,`starts_at`);--> statement-breakpoint
CREATE TABLE `group_buy_actions` (
	`id` text PRIMARY KEY NOT NULL,
	`commitment_id` text NOT NULL,
	`campaign_id` text NOT NULL,
	`account_id` text NOT NULL,
	`actor_member_id` text NOT NULL,
	`audience` text NOT NULL,
	`client_request_id` text NOT NULL,
	`action_type` text NOT NULL,
	`quantity_boxes` integer NOT NULL,
	`payload_sha256` text NOT NULL,
	`result_status` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`commitment_id`) REFERENCES `group_buy_commitments`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`campaign_id`) REFERENCES `group_buy_campaigns`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`account_id`) REFERENCES `purchasing_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`actor_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "group_buy_actions_audience" CHECK("group_buy_actions"."audience" in ('CONSUMER', 'DEALER')),
	CONSTRAINT "group_buy_actions_type" CHECK("group_buy_actions"."action_type" in ('JOIN', 'UPDATE', 'WITHDRAW')),
	CONSTRAINT "group_buy_actions_quantity" CHECK("group_buy_actions"."quantity_boxes" >= 1),
	CONSTRAINT "group_buy_actions_request" CHECK(length("group_buy_actions"."client_request_id") between 8 and 128),
	CONSTRAINT "group_buy_actions_hash" CHECK(length("group_buy_actions"."payload_sha256") = 64 and "group_buy_actions"."payload_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "group_buy_actions_result" CHECK("group_buy_actions"."result_status" in ('ACTIVE', 'WITHDRAWN')),
	CONSTRAINT "group_buy_actions_shape" CHECK(("group_buy_actions"."action_type" in ('JOIN', 'UPDATE') and "group_buy_actions"."result_status" = 'ACTIVE') or ("group_buy_actions"."action_type" = 'WITHDRAW' and "group_buy_actions"."result_status" = 'WITHDRAWN')),
	CONSTRAINT "group_buy_actions_time" CHECK("group_buy_actions"."created_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_actions_account_request_unique` ON `group_buy_actions` (`account_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `group_buy_actions_commitment_created_idx` ON `group_buy_actions` (`commitment_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `group_buy_actions_campaign_created_idx` ON `group_buy_actions` (`campaign_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `group_buy_campaigns` (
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
	CONSTRAINT "group_buy_campaigns_audience" CHECK("group_buy_campaigns"."audience" in ('CONSUMER', 'DEALER')),
	CONSTRAINT "group_buy_campaigns_title" CHECK(length(trim("group_buy_campaigns"."title")) between 3 and 160),
	CONSTRAINT "group_buy_campaigns_status" CHECK("group_buy_campaigns"."status" in ('DRAFT', 'OPEN', 'LOCKED', 'EXPIRED', 'CANCELLED', 'CONVERTED')),
	CONSTRAINT "group_buy_campaigns_quantity" CHECK("group_buy_campaigns"."opening_threshold_boxes" >= 1 and "group_buy_campaigns"."minimum_commitment_boxes" >= 1 and "group_buy_campaigns"."commitment_increment_boxes" >= 1 and "group_buy_campaigns"."maximum_commitment_boxes" >= "group_buy_campaigns"."minimum_commitment_boxes" and "group_buy_campaigns"."opening_threshold_boxes" >= "group_buy_campaigns"."minimum_commitment_boxes"),
	CONSTRAINT "group_buy_campaigns_time" CHECK("group_buy_campaigns"."opens_at" >= 0 and "group_buy_campaigns"."closes_at" > "group_buy_campaigns"."opens_at"),
	CONSTRAINT "group_buy_campaigns_runtime_mode" CHECK("group_buy_campaigns"."runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION'))
);
--> statement-breakpoint
CREATE INDEX `group_buy_campaigns_audience_status_close_idx` ON `group_buy_campaigns` (`audience`,`status`,`closes_at`);--> statement-breakpoint
CREATE INDEX `group_buy_campaigns_offer_status_idx` ON `group_buy_campaigns` (`offer_id`,`status`);--> statement-breakpoint
CREATE TABLE `group_buy_commitments` (
	`id` text PRIMARY KEY NOT NULL,
	`campaign_id` text NOT NULL,
	`account_id` text NOT NULL,
	`created_by_member_id` text NOT NULL,
	`audience` text NOT NULL,
	`quantity_boxes` integer NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`last_action_request_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`withdrawn_at` integer,
	FOREIGN KEY (`campaign_id`) REFERENCES `group_buy_campaigns`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`account_id`) REFERENCES `purchasing_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "group_buy_commitments_audience" CHECK("group_buy_commitments"."audience" in ('CONSUMER', 'DEALER')),
	CONSTRAINT "group_buy_commitments_quantity" CHECK("group_buy_commitments"."quantity_boxes" >= 1),
	CONSTRAINT "group_buy_commitments_status" CHECK("group_buy_commitments"."status" in ('ACTIVE', 'WITHDRAWN', 'EXPIRED', 'CONVERTED')),
	CONSTRAINT "group_buy_commitments_version" CHECK("group_buy_commitments"."version" >= 1),
	CONSTRAINT "group_buy_commitments_request" CHECK(length("group_buy_commitments"."last_action_request_id") between 8 and 128),
	CONSTRAINT "group_buy_commitments_time" CHECK("group_buy_commitments"."created_at" >= 0 and "group_buy_commitments"."updated_at" >= "group_buy_commitments"."created_at" and ("group_buy_commitments"."withdrawn_at" is null or "group_buy_commitments"."withdrawn_at" between "group_buy_commitments"."created_at" and "group_buy_commitments"."updated_at")),
	CONSTRAINT "group_buy_commitments_shape" CHECK(("group_buy_commitments"."status" = 'WITHDRAWN' and "group_buy_commitments"."withdrawn_at" is not null) or ("group_buy_commitments"."status" <> 'WITHDRAWN' and "group_buy_commitments"."withdrawn_at" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_commitments_campaign_account_unique` ON `group_buy_commitments` (`campaign_id`,`account_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_commitments_account_request_unique` ON `group_buy_commitments` (`account_id`,`last_action_request_id`);--> statement-breakpoint
CREATE INDEX `group_buy_commitments_campaign_status_idx` ON `group_buy_commitments` (`campaign_id`,`status`,`updated_at`);--> statement-breakpoint
CREATE INDEX `group_buy_commitments_account_updated_idx` ON `group_buy_commitments` (`account_id`,`updated_at`);--> statement-breakpoint
CREATE TABLE `group_buy_tiers` (
	`campaign_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`threshold_boxes` integer NOT NULL,
	`price_per_box_cents` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`campaign_id`, `sequence`),
	FOREIGN KEY (`campaign_id`) REFERENCES `group_buy_campaigns`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "group_buy_tiers_sequence" CHECK("group_buy_tiers"."sequence" between 1 and 100),
	CONSTRAINT "group_buy_tiers_quantity" CHECK("group_buy_tiers"."threshold_boxes" >= 1),
	CONSTRAINT "group_buy_tiers_money" CHECK(typeof("group_buy_tiers"."price_per_box_cents") = 'integer' and "group_buy_tiers"."price_per_box_cents" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_tiers_campaign_threshold_unique` ON `group_buy_tiers` (`campaign_id`,`threshold_boxes`);--> statement-breakpoint
CREATE TABLE `purchasing_account_members` (
	`account_id` text NOT NULL,
	`account_type` text NOT NULL,
	`member_id` text NOT NULL,
	`role` text DEFAULT 'OWNER' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`account_id`, `member_id`),
	FOREIGN KEY (`account_id`) REFERENCES `purchasing_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "purchasing_account_members_type" CHECK("purchasing_account_members"."account_type" in ('CONSUMER', 'DEALER')),
	CONSTRAINT "purchasing_account_members_role" CHECK("purchasing_account_members"."role" in ('OWNER', 'BUYER')),
	CONSTRAINT "purchasing_account_members_status" CHECK("purchasing_account_members"."status" in ('ACTIVE', 'DISABLED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchasing_account_members_member_type_unique` ON `purchasing_account_members` (`member_id`,`account_type`);--> statement-breakpoint
CREATE INDEX `purchasing_account_members_account_status_idx` ON `purchasing_account_members` (`account_id`,`status`);--> statement-breakpoint
CREATE TABLE `purchasing_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`account_type` text DEFAULT 'CONSUMER' NOT NULL,
	`display_name` text NOT NULL,
	`state_code` text DEFAULT 'AZ' NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`verification_basis` text DEFAULT 'SELF_SERVICE' NOT NULL,
	`verified_at` integer,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "purchasing_accounts_type" CHECK("purchasing_accounts"."account_type" in ('CONSUMER', 'DEALER')),
	CONSTRAINT "purchasing_accounts_status" CHECK("purchasing_accounts"."status" in ('PENDING', 'ACTIVE', 'SUSPENDED')),
	CONSTRAINT "purchasing_accounts_identity" CHECK(length("purchasing_accounts"."id") between 8 and 128 and length(trim("purchasing_accounts"."display_name")) between 1 and 120 and length("purchasing_accounts"."state_code") = 2),
	CONSTRAINT "purchasing_accounts_verification_basis" CHECK("purchasing_accounts"."verification_basis" in ('SELF_SERVICE', 'DEALER_VERIFIED', 'OPERATIONS_PROVISIONED')),
	CONSTRAINT "purchasing_accounts_verification_time" CHECK("purchasing_accounts"."verified_at" is null or "purchasing_accounts"."verified_at" >= 0),
	CONSTRAINT "purchasing_accounts_version" CHECK("purchasing_accounts"."version" >= 1),
	CONSTRAINT "purchasing_accounts_dealer_gate" CHECK("purchasing_accounts"."account_type" <> 'DEALER' or "purchasing_accounts"."status" <> 'ACTIVE' or ("purchasing_accounts"."verified_at" is not null and "purchasing_accounts"."verification_basis" in ('DEALER_VERIFIED', 'OPERATIONS_PROVISIONED'))),
	CONSTRAINT "purchasing_accounts_consumer_basis" CHECK("purchasing_accounts"."account_type" <> 'CONSUMER' or "purchasing_accounts"."verification_basis" in ('SELF_SERVICE', 'OPERATIONS_PROVISIONED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchasing_accounts_id_type_unique` ON `purchasing_accounts` (`id`,`account_type`);--> statement-breakpoint
CREATE INDEX `purchasing_accounts_type_status_idx` ON `purchasing_accounts` (`account_type`,`status`);
--> statement-breakpoint
INSERT INTO `purchasing_accounts` (
	`id`, `account_type`, `display_name`, `state_code`, `status`,
	`verification_basis`, `verified_at`, `version`
)
SELECT 'consumer:' || member.id, 'CONSUMER', member.display_name, 'AZ', 'ACTIVE',
	'SELF_SERVICE', CAST(strftime('%s','now') AS INTEGER), 1
FROM `team_members` member
WHERE NOT EXISTS (
	SELECT 1 FROM `purchasing_accounts` account
	WHERE account.id = 'consumer:' || member.id
);
--> statement-breakpoint
INSERT INTO `purchasing_account_members` (
	`account_id`, `account_type`, `member_id`, `role`, `status`
)
SELECT 'consumer:' || member.id, 'CONSUMER', member.id, 'OWNER', 'ACTIVE'
FROM `team_members` member
WHERE NOT EXISTS (
	SELECT 1 FROM `purchasing_account_members` membership
	WHERE membership.account_id = 'consumer:' || member.id
		AND membership.member_id = member.id
);
--> statement-breakpoint
INSERT INTO `purchasing_accounts` (
	`id`, `account_type`, `display_name`, `state_code`, `status`,
	`verification_basis`, `verified_at`, `version`
)
SELECT 'dealer:demo:' || member.id, 'DEALER', member.display_name || ' · Dealer test account',
	'AZ', 'ACTIVE', 'OPERATIONS_PROVISIONED', CAST(strftime('%s','now') AS INTEGER), 1
FROM `team_members` member
WHERE member.role = 'OPERATIONS' AND member.status = 'ACTIVE'
	AND NOT EXISTS (
		SELECT 1 FROM `purchasing_accounts` account
		WHERE account.id = 'dealer:demo:' || member.id
	);
--> statement-breakpoint
INSERT INTO `purchasing_account_members` (
	`account_id`, `account_type`, `member_id`, `role`, `status`
)
SELECT 'dealer:demo:' || member.id, 'DEALER', member.id, 'OWNER', 'ACTIVE'
FROM `team_members` member
WHERE member.role = 'OPERATIONS' AND member.status = 'ACTIVE'
	AND NOT EXISTS (
		SELECT 1 FROM `purchasing_account_members` membership
		WHERE membership.account_id = 'dealer:demo:' || member.id
			AND membership.member_id = member.id
	);
--> statement-breakpoint
INSERT INTO `commerce_offers` (
	`id`, `product_id`, `merchant_id`, `audience`, `price_per_box_cents`,
	`minimum_boxes`, `quantity_increment_boxes`, `maximum_boxes`,
	`display_unit`, `boxes_per_display_unit`, `fulfillment_summary`,
	`lead_time_summary`, `runtime_mode`, `status`, `starts_at`
)
SELECT 'offer:demo:consumer:' || product.id, product.id, 'mrc_0001', 'CONSUMER',
	product.offer_price_cents, 1, 1, 50, 'BOX', 1,
	'Individual storage or pickup', 'Seeded Demo inventory · immediate test quote',
	'DEMO', 'ACTIVE', CAST(strftime('%s','now') AS INTEGER)
FROM `products` product
WHERE product.status = 'ACTIVE';
--> statement-breakpoint
INSERT INTO `commerce_offers` (
	`id`, `product_id`, `merchant_id`, `audience`, `price_per_box_cents`,
	`minimum_boxes`, `quantity_increment_boxes`, `maximum_boxes`,
	`display_unit`, `boxes_per_display_unit`, `fulfillment_summary`,
	`lead_time_summary`, `runtime_mode`, `status`, `starts_at`
)
SELECT 'offer:demo:dealer:' || product.id, product.id, 'mrc_0001', 'DEALER',
	CAST(product.offer_price_cents * 90 / 100 AS INTEGER), 20, 20, 40, 'CASE', 20,
	'Case-lot commercial allocation', 'Seeded Demo supply · freight confirmation required',
	'DEMO', 'ACTIVE', CAST(strftime('%s','now') AS INTEGER)
FROM `products` product
WHERE product.status = 'ACTIVE';
--> statement-breakpoint
INSERT INTO `commerce_offer_tiers` (
	`offer_id`, `sequence`, `minimum_boxes`, `maximum_boxes`,
	`quantity_increment_boxes`, `price_per_box_cents`
)
SELECT offer.id, 1, 1, 9, 1, offer.price_per_box_cents
FROM `commerce_offers` offer WHERE offer.audience = 'CONSUMER' AND offer.runtime_mode = 'DEMO';
--> statement-breakpoint
INSERT INTO `commerce_offer_tiers` (
	`offer_id`, `sequence`, `minimum_boxes`, `maximum_boxes`,
	`quantity_increment_boxes`, `price_per_box_cents`
)
SELECT offer.id, 2, 10, 24, 1, CAST(offer.price_per_box_cents * 98 / 100 AS INTEGER)
FROM `commerce_offers` offer WHERE offer.audience = 'CONSUMER' AND offer.runtime_mode = 'DEMO';
--> statement-breakpoint
INSERT INTO `commerce_offer_tiers` (
	`offer_id`, `sequence`, `minimum_boxes`, `maximum_boxes`,
	`quantity_increment_boxes`, `price_per_box_cents`
)
SELECT offer.id, 3, 25, 50, 1, CAST(offer.price_per_box_cents * 96 / 100 AS INTEGER)
FROM `commerce_offers` offer WHERE offer.audience = 'CONSUMER' AND offer.runtime_mode = 'DEMO';
--> statement-breakpoint
INSERT INTO `commerce_offer_tiers` (
	`offer_id`, `sequence`, `minimum_boxes`, `maximum_boxes`,
	`quantity_increment_boxes`, `price_per_box_cents`
)
SELECT offer.id, 1, 20, 20, 20, offer.price_per_box_cents
FROM `commerce_offers` offer WHERE offer.audience = 'DEALER' AND offer.runtime_mode = 'DEMO';
--> statement-breakpoint
INSERT INTO `commerce_offer_tiers` (
	`offer_id`, `sequence`, `minimum_boxes`, `maximum_boxes`,
	`quantity_increment_boxes`, `price_per_box_cents`
)
SELECT offer.id, 2, 40, 40, 20, CAST(offer.price_per_box_cents * 97 / 100 AS INTEGER)
FROM `commerce_offers` offer WHERE offer.audience = 'DEALER' AND offer.runtime_mode = 'DEMO';
--> statement-breakpoint
INSERT INTO `group_buy_campaigns` (
	`id`, `offer_id`, `product_id`, `merchant_id`, `audience`, `title`, `status`,
	`opening_threshold_boxes`, `minimum_commitment_boxes`,
	`commitment_increment_boxes`, `maximum_commitment_boxes`,
	`opens_at`, `closes_at`, `runtime_mode`
) SELECT
	'group:demo:consumer:norma-124', 'offer:demo:consumer:norma-620340050',
	'norma-620340050', 'mrc_0001', 'CONSUMER', 'Community 9mm training buy', 'OPEN',
	100, 2, 2, 20, CAST(strftime('%s','now') AS INTEGER),
	CAST(strftime('%s','now') AS INTEGER) + 31536000, 'DEMO'
WHERE EXISTS (
	SELECT 1 FROM `commerce_offers` offer
	WHERE offer.id = 'offer:demo:consumer:norma-620340050'
)
UNION ALL SELECT
	'group:demo:dealer:norma-124', 'offer:demo:dealer:norma-620340050',
	'norma-620340050', 'mrc_0001', 'DEALER', 'Dealer 9mm case pool', 'OPEN',
	1000, 20, 20, 200, CAST(strftime('%s','now') AS INTEGER),
	CAST(strftime('%s','now') AS INTEGER) + 31536000, 'DEMO'
WHERE EXISTS (
	SELECT 1 FROM `commerce_offers` offer
	WHERE offer.id = 'offer:demo:dealer:norma-620340050'
);
--> statement-breakpoint
INSERT INTO `group_buy_tiers` (`campaign_id`, `sequence`, `threshold_boxes`, `price_per_box_cents`)
SELECT 'group:demo:consumer:norma-124', 1, 100, 1395
WHERE EXISTS (SELECT 1 FROM `group_buy_campaigns` WHERE id = 'group:demo:consumer:norma-124')
UNION ALL SELECT 'group:demo:consumer:norma-124', 2, 200, 1355
WHERE EXISTS (SELECT 1 FROM `group_buy_campaigns` WHERE id = 'group:demo:consumer:norma-124')
UNION ALL SELECT 'group:demo:consumer:norma-124', 3, 400, 1310
WHERE EXISTS (SELECT 1 FROM `group_buy_campaigns` WHERE id = 'group:demo:consumer:norma-124');
--> statement-breakpoint
INSERT INTO `group_buy_tiers` (`campaign_id`, `sequence`, `threshold_boxes`, `price_per_box_cents`)
SELECT 'group:demo:dealer:norma-124', 1, 1000, 1250
WHERE EXISTS (SELECT 1 FROM `group_buy_campaigns` WHERE id = 'group:demo:dealer:norma-124')
UNION ALL SELECT 'group:demo:dealer:norma-124', 2, 2000, 1210
WHERE EXISTS (SELECT 1 FROM `group_buy_campaigns` WHERE id = 'group:demo:dealer:norma-124')
UNION ALL SELECT 'group:demo:dealer:norma-124', 3, 5000, 1160
WHERE EXISTS (SELECT 1 FROM `group_buy_campaigns` WHERE id = 'group:demo:dealer:norma-124');
--> statement-breakpoint
CREATE TRIGGER `purchasing_account_members_insert_binding`
BEFORE INSERT ON `purchasing_account_members`
WHEN NOT EXISTS (
	SELECT 1 FROM `purchasing_accounts` account
	WHERE account.id = NEW.account_id AND account.account_type = NEW.account_type
)
BEGIN SELECT RAISE(ABORT, 'purchasing account membership audience mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `purchasing_account_members_update_binding`
BEFORE UPDATE ON `purchasing_account_members`
WHEN NEW.account_id IS NOT OLD.account_id
	OR NEW.account_type IS NOT OLD.account_type
	OR NEW.member_id IS NOT OLD.member_id
	OR NOT EXISTS (
		SELECT 1 FROM `purchasing_accounts` account
		WHERE account.id = NEW.account_id AND account.account_type = NEW.account_type
	)
BEGIN SELECT RAISE(ABORT, 'invalid purchasing account membership update'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_offer_binding_insert`
BEFORE INSERT ON `group_buy_campaigns`
WHEN NOT EXISTS (
	SELECT 1 FROM `commerce_offers` offer
	WHERE offer.id = NEW.offer_id AND offer.product_id = NEW.product_id
		AND offer.merchant_id = NEW.merchant_id AND offer.audience = NEW.audience
		AND offer.runtime_mode = NEW.runtime_mode
		AND offer.status = 'ACTIVE' AND offer.starts_at <= NEW.opens_at
		AND (offer.ends_at IS NULL OR offer.ends_at >= NEW.closes_at)
)
BEGIN SELECT RAISE(ABORT, 'group campaign offer audience mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_offer_binding_update`
BEFORE UPDATE ON `group_buy_campaigns`
WHEN NEW.offer_id IS NOT OLD.offer_id OR NEW.product_id IS NOT OLD.product_id
	OR NEW.merchant_id IS NOT OLD.merchant_id OR NEW.audience IS NOT OLD.audience
	OR NEW.runtime_mode IS NOT OLD.runtime_mode
BEGIN SELECT RAISE(ABORT, 'group campaign commercial identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_new_draft`
BEFORE INSERT ON `group_buy_campaigns`
WHEN NEW.status <> 'DRAFT'
BEGIN SELECT RAISE(ABORT, 'new group campaigns must begin as drafts'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_status_transition`
BEFORE UPDATE OF `status` ON `group_buy_campaigns`
WHEN NEW.status IS NOT OLD.status AND NOT (
	(OLD.status = 'DRAFT' AND NEW.status IN ('OPEN', 'CANCELLED'))
	OR (OLD.status = 'OPEN' AND NEW.status IN ('LOCKED', 'EXPIRED', 'CANCELLED'))
	OR (OLD.status = 'LOCKED' AND NEW.status IN ('CONVERTED', 'CANCELLED'))
)
BEGIN SELECT RAISE(ABORT, 'invalid group campaign status transition'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_open_binding`
BEFORE UPDATE OF `status` ON `group_buy_campaigns`
WHEN OLD.status = 'DRAFT' AND NEW.status = 'OPEN' AND (
	NOT EXISTS (
		SELECT 1 FROM `commerce_offers` offer
		WHERE offer.id = NEW.offer_id AND offer.product_id = NEW.product_id
			AND offer.merchant_id = NEW.merchant_id AND offer.audience = NEW.audience
			AND offer.runtime_mode = NEW.runtime_mode AND offer.status = 'ACTIVE'
			AND offer.starts_at <= NEW.opens_at
			AND (offer.ends_at IS NULL OR offer.ends_at >= NEW.closes_at)
	)
	OR NOT EXISTS (
		SELECT 1 FROM `group_buy_tiers` tier
		WHERE tier.campaign_id = NEW.id
			AND tier.threshold_boxes = NEW.opening_threshold_boxes
	)
)
BEGIN SELECT RAISE(ABORT, 'group campaign cannot open without an active offer and opening tier'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_lock_threshold`
BEFORE UPDATE OF `status` ON `group_buy_campaigns`
WHEN OLD.status = 'OPEN' AND NEW.status = 'LOCKED' AND (
	SELECT COALESCE(SUM(commitment.quantity_boxes), 0)
	FROM `group_buy_commitments` commitment
	WHERE commitment.campaign_id = OLD.id AND commitment.status = 'ACTIVE'
) < OLD.opening_threshold_boxes
BEGIN SELECT RAISE(ABORT, 'group campaign threshold has not been reached'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_terms_immutable`
BEFORE UPDATE ON `group_buy_campaigns`
WHEN OLD.status <> 'DRAFT' AND (
	NEW.title IS NOT OLD.title
	OR NEW.opening_threshold_boxes IS NOT OLD.opening_threshold_boxes
	OR NEW.minimum_commitment_boxes IS NOT OLD.minimum_commitment_boxes
	OR NEW.commitment_increment_boxes IS NOT OLD.commitment_increment_boxes
	OR NEW.maximum_commitment_boxes IS NOT OLD.maximum_commitment_boxes
	OR NEW.opens_at IS NOT OLD.opens_at OR NEW.closes_at IS NOT OLD.closes_at
)
BEGIN SELECT RAISE(ABORT, 'open group campaign terms are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_tiers_insert_draft_only`
BEFORE INSERT ON `group_buy_tiers`
WHEN NOT EXISTS (
	SELECT 1 FROM `group_buy_campaigns` campaign
	WHERE campaign.id = NEW.campaign_id AND campaign.status = 'DRAFT'
)
BEGIN SELECT RAISE(ABORT, 'group buy tiers can only be added while the campaign is a draft'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_tiers_no_update`
BEFORE UPDATE ON `group_buy_tiers`
BEGIN SELECT RAISE(ABORT, 'group buy tiers are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_tiers_no_delete`
BEFORE DELETE ON `group_buy_tiers`
BEGIN SELECT RAISE(ABORT, 'group buy tiers are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_commitments_insert_binding`
BEFORE INSERT ON `group_buy_commitments`
WHEN NOT EXISTS (
	SELECT 1
	FROM `group_buy_campaigns` campaign
	JOIN `commerce_offers` offer ON offer.id = campaign.offer_id
		AND offer.product_id = campaign.product_id
		AND offer.merchant_id = campaign.merchant_id
		AND offer.audience = campaign.audience
		AND offer.runtime_mode = campaign.runtime_mode
		AND offer.status = 'ACTIVE'
		AND offer.starts_at <= NEW.created_at
		AND (offer.ends_at IS NULL OR offer.ends_at > NEW.created_at)
	JOIN `purchasing_accounts` account ON account.id = NEW.account_id
	JOIN `purchasing_account_members` membership
		ON membership.account_id = account.id AND membership.member_id = NEW.created_by_member_id
	WHERE campaign.id = NEW.campaign_id
		AND campaign.audience = NEW.audience
		AND account.account_type = NEW.audience AND account.status = 'ACTIVE'
		AND membership.account_type = NEW.audience AND membership.status = 'ACTIVE'
		AND campaign.status = 'OPEN'
		AND NEW.created_at >= campaign.opens_at AND NEW.created_at < campaign.closes_at
		AND NEW.status = 'ACTIVE' AND NEW.withdrawn_at IS NULL
		AND NEW.quantity_boxes BETWEEN campaign.minimum_commitment_boxes AND campaign.maximum_commitment_boxes
		AND (NEW.quantity_boxes - campaign.minimum_commitment_boxes) % campaign.commitment_increment_boxes = 0
)
BEGIN SELECT RAISE(ABORT, 'group commitment account, audience, window or quantity mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_commitments_no_delete`
BEFORE DELETE ON `group_buy_commitments`
BEGIN SELECT RAISE(ABORT, 'group commitments cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_commitments_transition`
BEFORE UPDATE ON `group_buy_commitments`
WHEN NEW.id IS NOT OLD.id OR NEW.campaign_id IS NOT OLD.campaign_id
	OR NEW.account_id IS NOT OLD.account_id OR NEW.created_by_member_id IS NOT OLD.created_by_member_id
	OR NEW.audience IS NOT OLD.audience OR NEW.created_at <> OLD.created_at
	OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
	OR NEW.last_action_request_id = OLD.last_action_request_id
	OR NEW.status NOT IN ('ACTIVE', 'WITHDRAWN')
	OR (NEW.status = 'ACTIVE' AND (
		NEW.withdrawn_at IS NOT NULL OR NOT EXISTS (
			SELECT 1 FROM `group_buy_campaigns` campaign
			JOIN `commerce_offers` offer ON offer.id = campaign.offer_id
				AND offer.product_id = campaign.product_id
				AND offer.merchant_id = campaign.merchant_id
				AND offer.audience = campaign.audience
				AND offer.runtime_mode = campaign.runtime_mode
				AND offer.status = 'ACTIVE'
				AND offer.starts_at <= NEW.updated_at
				AND (offer.ends_at IS NULL OR offer.ends_at > NEW.updated_at)
			JOIN `purchasing_accounts` account ON account.id = NEW.account_id
			JOIN `purchasing_account_members` membership
				ON membership.account_id = account.id AND membership.member_id = NEW.created_by_member_id
			WHERE campaign.id = NEW.campaign_id AND campaign.audience = NEW.audience
				AND account.account_type = NEW.audience AND account.status = 'ACTIVE'
				AND membership.account_type = NEW.audience AND membership.status = 'ACTIVE'
				AND campaign.status = 'OPEN'
				AND NEW.updated_at >= campaign.opens_at AND NEW.updated_at < campaign.closes_at
				AND NEW.quantity_boxes BETWEEN campaign.minimum_commitment_boxes AND campaign.maximum_commitment_boxes
				AND (NEW.quantity_boxes - campaign.minimum_commitment_boxes) % campaign.commitment_increment_boxes = 0
		)
	))
	OR (NEW.status = 'WITHDRAWN' AND (
		OLD.status <> 'ACTIVE' OR NEW.withdrawn_at <> NEW.updated_at
		OR NOT EXISTS (
			SELECT 1 FROM `group_buy_campaigns` campaign
			JOIN `commerce_offers` offer ON offer.id = campaign.offer_id
				AND offer.product_id = campaign.product_id
				AND offer.merchant_id = campaign.merchant_id
				AND offer.audience = campaign.audience
				AND offer.runtime_mode = campaign.runtime_mode
				AND offer.status = 'ACTIVE'
				AND offer.starts_at <= NEW.updated_at
				AND (offer.ends_at IS NULL OR offer.ends_at > NEW.updated_at)
			WHERE campaign.id = NEW.campaign_id
				AND campaign.audience = NEW.audience
				AND campaign.status = 'OPEN'
				AND NEW.updated_at >= campaign.opens_at AND NEW.updated_at < campaign.closes_at
		)
	))
BEGIN SELECT RAISE(ABORT, 'invalid group commitment transition'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_actions_binding`
BEFORE INSERT ON `group_buy_actions`
WHEN NOT EXISTS (
	SELECT 1 FROM `group_buy_commitments` commitment
	JOIN `purchasing_account_members` membership
		ON membership.account_id = commitment.account_id AND membership.member_id = NEW.actor_member_id
	WHERE commitment.id = NEW.commitment_id
		AND commitment.campaign_id = NEW.campaign_id
		AND commitment.account_id = NEW.account_id
		AND commitment.audience = NEW.audience
		AND commitment.last_action_request_id = NEW.client_request_id
		AND commitment.quantity_boxes = NEW.quantity_boxes
		AND commitment.status = NEW.result_status
		AND membership.account_type = NEW.audience AND membership.status = 'ACTIVE'
		AND ((NEW.action_type IN ('JOIN', 'UPDATE') AND NEW.result_status = 'ACTIVE')
			OR (NEW.action_type = 'WITHDRAW' AND NEW.result_status = 'WITHDRAWN'))
)
BEGIN SELECT RAISE(ABORT, 'group action binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_actions_no_update`
BEFORE UPDATE ON `group_buy_actions`
BEGIN SELECT RAISE(ABORT, 'group actions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_actions_no_delete`
BEFORE DELETE ON `group_buy_actions`
BEGIN SELECT RAISE(ABORT, 'group actions are append-only'); END;
