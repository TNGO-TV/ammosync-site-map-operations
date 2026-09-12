CREATE TABLE `dealer_map_claims` (
	`id` text PRIMARY KEY NOT NULL,
	`license_id` text NOT NULL,
	`address_key` text NOT NULL,
	`claimant_id` text NOT NULL,
	`claimant_email` text NOT NULL,
	`contact_name` text NOT NULL,
	`business_role` text NOT NULL,
	`note` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dealer_map_claim_identity` ON `dealer_map_claims` (`license_id`,`claimant_id`);--> statement-breakpoint
CREATE INDEX `dealer_map_claimant` ON `dealer_map_claims` (`claimant_id`);--> statement-breakpoint
CREATE TABLE `dealer_map_events` (
	`id` text PRIMARY KEY NOT NULL,
	`license_id` text NOT NULL,
	`version` integer NOT NULL,
	`actor_id` text NOT NULL,
	`recorded_at` text NOT NULL,
	`note` text NOT NULL,
	`profile_json` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dealer_map_event_version` ON `dealer_map_events` (`license_id`,`version`);--> statement-breakpoint
CREATE TABLE `dealer_map_profiles` (
	`license_id` text PRIMARY KEY NOT NULL,
	`address_key` text NOT NULL,
	`participation` text DEFAULT 'UNJOINED' NOT NULL,
	`latitude_e6` integer,
	`longitude_e6` integer,
	`precision` text,
	`coordinate_source` text,
	`coordinates_public` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text NOT NULL,
	`version` integer NOT NULL,
	CONSTRAINT "dealer_map_participation" CHECK("dealer_map_profiles"."participation" in ('JOINED','UNJOINED','PAUSED')),
	CONSTRAINT "dealer_map_coordinates" CHECK(("dealer_map_profiles"."latitude_e6" is null and "dealer_map_profiles"."longitude_e6" is null and "dealer_map_profiles"."precision" is null and "dealer_map_profiles"."coordinates_public" = 0) or ("dealer_map_profiles"."latitude_e6" is not null and "dealer_map_profiles"."longitude_e6" is not null and "dealer_map_profiles"."precision" is not null and "dealer_map_profiles"."coordinate_source" is not null and "dealer_map_profiles"."latitude_e6" between -90000000 and 90000000 and "dealer_map_profiles"."longitude_e6" between -180000000 and 180000000 and "dealer_map_profiles"."precision" in ('ADDRESS','AREA') and length("dealer_map_profiles"."coordinate_source") >= 8)),
	CONSTRAINT "dealer_map_public" CHECK("dealer_map_profiles"."coordinates_public" in (0,1))
);
--> statement-breakpoint
CREATE TRIGGER dealer_map_events_no_update BEFORE UPDATE ON dealer_map_events BEGIN SELECT RAISE(ABORT, 'MAP_EVENT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER dealer_map_events_no_delete BEFORE DELETE ON dealer_map_events BEGIN SELECT RAISE(ABORT, 'MAP_EVENT_IMMUTABLE'); END;
