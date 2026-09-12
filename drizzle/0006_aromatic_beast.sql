CREATE TABLE `audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`actor_member_id` text,
	`actor_type` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`outcome` text NOT NULL,
	`detail_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`actor_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "audit_events_actor_type" CHECK("audit_events"."actor_type" in ('MEMBER', 'SYSTEM', 'PROVIDER')),
	CONSTRAINT "audit_events_outcome" CHECK("audit_events"."outcome" in ('SUCCEEDED', 'REJECTED', 'FAILED')),
	CONSTRAINT "audit_events_lengths" CHECK(length("audit_events"."request_id") between 8 and 128 and length("audit_events"."action") between 3 and 120 and length("audit_events"."entity_type") between 2 and 64 and length("audit_events"."entity_id") between 1 and 128),
	CONSTRAINT "audit_events_detail_length" CHECK(length("audit_events"."detail_json") between 2 and 16384)
);
--> statement-breakpoint
CREATE INDEX `audit_events_entity_created_idx` ON `audit_events` (`entity_type`,`entity_id`,`created_at`);
--> statement-breakpoint
CREATE INDEX `audit_events_actor_created_idx` ON `audit_events` (`actor_member_id`,`created_at`);
--> statement-breakpoint
CREATE INDEX `audit_events_request_idx` ON `audit_events` (`request_id`);
--> statement-breakpoint
CREATE TRIGGER `audit_events_no_update`
BEFORE UPDATE ON `audit_events`
BEGIN
	SELECT RAISE(ABORT, 'audit_events_append_only');
END;
--> statement-breakpoint
CREATE TRIGGER `audit_events_no_delete`
BEFORE DELETE ON `audit_events`
BEGIN
	SELECT RAISE(ABORT, 'audit_events_append_only');
END;
--> statement-breakpoint
CREATE TABLE `daily_reconciliations` (
	`business_date` text PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`stock_imbalance_count` integer DEFAULT 0 NOT NULL,
	`custody_imbalance_count` integer DEFAULT 0 NOT NULL,
	`money_imbalance_cents` integer DEFAULT 0 NOT NULL,
	`evidence_sha256` text,
	`closed_by_member_id` text,
	`opened_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`closed_at` text,
	FOREIGN KEY (`closed_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "daily_reconciliations_date" CHECK(length("daily_reconciliations"."business_date") = 10),
	CONSTRAINT "daily_reconciliations_status" CHECK("daily_reconciliations"."status" in ('OPEN', 'CLEAN', 'EXCEPTION')),
	CONSTRAINT "daily_reconciliations_counts" CHECK("daily_reconciliations"."stock_imbalance_count" >= 0 and "daily_reconciliations"."custody_imbalance_count" >= 0),
	CONSTRAINT "daily_reconciliations_close_state" CHECK(("daily_reconciliations"."status" = 'OPEN' and "daily_reconciliations"."closed_at" is null and "daily_reconciliations"."closed_by_member_id" is null) or ("daily_reconciliations"."status" in ('CLEAN', 'EXCEPTION') and "daily_reconciliations"."closed_at" is not null and "daily_reconciliations"."closed_by_member_id" is not null)),
	CONSTRAINT "daily_reconciliations_clean_state" CHECK("daily_reconciliations"."status" <> 'CLEAN' or ("daily_reconciliations"."stock_imbalance_count" = 0 and "daily_reconciliations"."custody_imbalance_count" = 0 and "daily_reconciliations"."money_imbalance_cents" = 0 and length("daily_reconciliations"."evidence_sha256") = 64))
);
--> statement-breakpoint
CREATE INDEX `daily_reconciliations_status_date_idx` ON `daily_reconciliations` (`status`,`business_date`);
--> statement-breakpoint
CREATE TABLE `integration_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`dedupe_key` text NOT NULL,
	`aggregate_type` text NOT NULL,
	`aggregate_id` text NOT NULL,
	`event_type` text NOT NULL,
	`payload_json` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`available_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`published_at` text,
	`last_error_code` text,
	CONSTRAINT "integration_outbox_identity_length" CHECK(length("integration_outbox"."dedupe_key") between 3 and 180 and length("integration_outbox"."aggregate_type") between 2 and 64 and length("integration_outbox"."aggregate_id") between 1 and 128),
	CONSTRAINT "integration_outbox_event_length" CHECK(length("integration_outbox"."event_type") between 3 and 120),
	CONSTRAINT "integration_outbox_payload_length" CHECK(length("integration_outbox"."payload_json") between 2 and 32768),
	CONSTRAINT "integration_outbox_status" CHECK("integration_outbox"."status" in ('PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED', 'DEAD_LETTER')),
	CONSTRAINT "integration_outbox_attempts" CHECK("integration_outbox"."attempt_count" between 0 and 100)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `integration_outbox_dedupe_unique` ON `integration_outbox` (`dedupe_key`);
--> statement-breakpoint
CREATE INDEX `integration_outbox_dispatch_idx` ON `integration_outbox` (`status`,`available_at`,`created_at`);
--> statement-breakpoint
CREATE INDEX `integration_outbox_aggregate_idx` ON `integration_outbox` (`aggregate_type`,`aggregate_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `integration_webhook_inbox` (
	`id` text PRIMARY KEY NOT NULL,
	`provider_key` text NOT NULL,
	`external_event_id` text NOT NULL,
	`event_type` text NOT NULL,
	`payload_sha256` text NOT NULL,
	`status` text DEFAULT 'RECEIVED' NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`last_error_code` text,
	`received_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`processed_at` text,
	CONSTRAINT "integration_webhook_provider_length" CHECK(length("integration_webhook_inbox"."provider_key") between 2 and 64),
	CONSTRAINT "integration_webhook_event_length" CHECK(length("integration_webhook_inbox"."external_event_id") between 1 and 255 and length("integration_webhook_inbox"."event_type") between 1 and 120),
	CONSTRAINT "integration_webhook_hash" CHECK(length("integration_webhook_inbox"."payload_sha256") = 64),
	CONSTRAINT "integration_webhook_status" CHECK("integration_webhook_inbox"."status" in ('RECEIVED', 'PROCESSING', 'PROCESSED', 'REJECTED', 'FAILED')),
	CONSTRAINT "integration_webhook_attempts" CHECK("integration_webhook_inbox"."attempt_count" between 0 and 100)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `integration_webhook_provider_event_unique` ON `integration_webhook_inbox` (`provider_key`,`external_event_id`);
--> statement-breakpoint
CREATE INDEX `integration_webhook_status_received_idx` ON `integration_webhook_inbox` (`status`,`received_at`);
