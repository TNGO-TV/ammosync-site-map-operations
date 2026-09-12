CREATE TABLE `feature_votes` (
	`feature_id` text NOT NULL,
	`member_id` text NOT NULL,
	`active` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`feature_id`, `member_id`),
	FOREIGN KEY (`feature_id`) REFERENCES `review_features`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "feature_votes_active" CHECK("feature_votes"."active" in (0, 1))
);
--> statement-breakpoint
CREATE INDEX `feature_votes_feature_active_idx` ON `feature_votes` (`feature_id`,`active`);--> statement-breakpoint
CREATE TABLE `review_features` (
	`id` text PRIMARY KEY NOT NULL,
	`area` text NOT NULL,
	`title` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'CONCEPT' NOT NULL,
	`voting_open` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "review_features_area_length" CHECK(length("review_features"."area") between 2 and 32),
	CONSTRAINT "review_features_title_length" CHECK(length("review_features"."title") between 2 and 100),
	CONSTRAINT "review_features_summary_length" CHECK(length("review_features"."summary") <= 500),
	CONSTRAINT "review_features_sort_order" CHECK("review_features"."sort_order" between 0 and 10000),
	CONSTRAINT "review_features_status" CHECK("review_features"."status" in ('CONCEPT', 'PRIORITY', 'BUILDING', 'VALIDATING', 'SHIPPED', 'PARKED')),
	CONSTRAINT "review_features_voting_open" CHECK("review_features"."voting_open" in (0, 1))
);
--> statement-breakpoint
CREATE TABLE `team_feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`client_request_id` text NOT NULL,
	`author_member_id` text NOT NULL,
	`feature_id` text,
	`context_key` text NOT NULL,
	`kind` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`author_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`feature_id`) REFERENCES `review_features`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "team_feedback_context_length" CHECK(length("team_feedback"."context_key") between 1 and 64),
	CONSTRAINT "team_feedback_body_length" CHECK(length(trim("team_feedback"."body")) between 3 and 2000),
	CONSTRAINT "team_feedback_kind" CHECK("team_feedback"."kind" in ('COMMENT', 'IDEA', 'QUESTION', 'ISSUE')),
	CONSTRAINT "team_feedback_status" CHECK("team_feedback"."status" in ('OPEN', 'ACKNOWLEDGED', 'PLANNED', 'RESOLVED', 'DECLINED', 'WITHDRAWN'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_feedback_idempotency_unique` ON `team_feedback` (`author_member_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `team_feedback_context_created_idx` ON `team_feedback` (`context_key`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `team_feedback_feature_created_idx` ON `team_feedback` (`feature_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `team_feedback_status_created_idx` ON `team_feedback` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `team_members` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`display_name` text NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`last_seen_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "team_members_status" CHECK("team_members"."status" in ('ACTIVE', 'DISABLED')),
	CONSTRAINT "team_members_email_length" CHECK(length("team_members"."email") between 3 and 254),
	CONSTRAINT "team_members_name_length" CHECK(length("team_members"."display_name") between 1 and 120)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_members_email_unique` ON `team_members` (`email`);
--> statement-breakpoint
INSERT INTO `review_features` (`id`, `area`, `title`, `summary`, `status`, `voting_open`, `sort_order`) VALUES
	('market-index', 'Market', 'AmmoSync Market Index', 'Exact-SKU reference price, range, confidence, source count and freshness.', 'VALIDATING', 1, 10),
	('exact-sku-pricing', 'Market', 'Exact-SKU catalogue and pricing', 'Manufacturer part number, sealed-pack identity and executable AmmoSync quote.', 'VALIDATING', 1, 20),
	('checkout-flow', 'Commerce', 'Purchase and storage flow', 'Quote, fulfilment choice, order confirmation and inventory allocation.', 'BUILDING', 1, 30),
	('custody-positions', 'Custody', 'Stored positions', 'Whole sealed units, acquisition value and informational market reference.', 'BUILDING', 1, 40),
	('buyback', 'Liquidity', 'Platform buyback', 'AmmoSync-issued offer for verified sealed inventory held in custody.', 'CONCEPT', 1, 50),
	('range-redemption', 'Utility', 'Range redemption', 'Controlled use of stored ammunition through an approved partner range.', 'CONCEPT', 1, 60),
	('paymentco', 'Payments', 'PaymentCo boundary', 'Provider-neutral hosted payment experience for Four Peaks as Merchant 0001.', 'BUILDING', 1, 70),
	('market-alerts', 'Market', 'Market and availability alerts', 'Personal alerts for exact-SKU price, confidence and inventory changes.', 'CONCEPT', 1, 80);
