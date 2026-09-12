CREATE TABLE `dealer_claim_events` (
	`id` text PRIMARY KEY NOT NULL,
	`claim_id` text NOT NULL,
	`version` integer NOT NULL,
	`status` text NOT NULL,
	`actor_id` text NOT NULL,
	`recorded_at` text NOT NULL,
	`note` text NOT NULL,
	FOREIGN KEY (`claim_id`) REFERENCES `dealer_map_claims`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "dealer_claim_event_status" CHECK("dealer_claim_events"."status" in ('PENDING','NEEDS_INFO','VERIFIED','REJECTED'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dealer_claim_event_version` ON `dealer_claim_events` (`claim_id`,`version`);--> statement-breakpoint
ALTER TABLE `dealer_map_claims` ADD `status` text DEFAULT 'PENDING' NOT NULL;--> statement-breakpoint
ALTER TABLE `dealer_map_claims` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `dealer_map_claims` ADD `license_number` text;--> statement-breakpoint
ALTER TABLE `dealer_map_claims` ADD `state_code` text;--> statement-breakpoint
ALTER TABLE `dealer_map_claims` ADD `business_name` text;--> statement-breakpoint
ALTER TABLE `dealer_map_claims` ADD `reviewed_at` text;--> statement-breakpoint
CREATE INDEX `dealer_claim_inbox` ON `dealer_map_claims` (`status`,`created_at`,`id`);
--> statement-breakpoint
CREATE TRIGGER dealer_claim_events_no_update BEFORE UPDATE ON dealer_claim_events BEGIN SELECT RAISE(ABORT, 'CLAIM_EVENT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER dealer_claim_events_no_delete BEFORE DELETE ON dealer_claim_events BEGIN SELECT RAISE(ABORT, 'CLAIM_EVENT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER dealer_claim_status_insert BEFORE INSERT ON dealer_map_claims WHEN NEW.status NOT IN ('PENDING','NEEDS_INFO','VERIFIED','REJECTED') BEGIN SELECT RAISE(ABORT, 'INVALID_CLAIM_STATUS'); END;
--> statement-breakpoint
CREATE TRIGGER dealer_claim_status_update BEFORE UPDATE OF status ON dealer_map_claims WHEN NEW.status NOT IN ('PENDING','NEEDS_INFO','VERIFIED','REJECTED') BEGIN SELECT RAISE(ABORT, 'INVALID_CLAIM_STATUS'); END;
