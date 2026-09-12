CREATE TABLE `tervory_enrichment_events` (
	`id` text PRIMARY KEY NOT NULL,
	`fact_id` text NOT NULL,
	`event_type` text NOT NULL,
	`from_status` text,
	`to_status` text NOT NULL,
	`reason` text,
	`evidence_sha256` text NOT NULL,
	`actor_user_id` text NOT NULL,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`fact_id`) REFERENCES `tervory_enrichment_facts`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_enrichment_events_type" CHECK("tervory_enrichment_events"."event_type" in ('CANDIDATE_RECORDED', 'VERIFIED', 'REJECTED', 'MARKED_STALE')),
	CONSTRAINT "tervory_enrichment_events_status" CHECK("tervory_enrichment_events"."to_status" in ('CANDIDATE', 'VERIFIED', 'REJECTED', 'STALE') and ("tervory_enrichment_events"."from_status" is null or "tervory_enrichment_events"."from_status" in ('CANDIDATE', 'VERIFIED', 'REJECTED', 'STALE'))),
	CONSTRAINT "tervory_enrichment_events_hash" CHECK(length("tervory_enrichment_events"."evidence_sha256") = 64 and "tervory_enrichment_events"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE INDEX `tervory_enrichment_events_fact_idx` ON `tervory_enrichment_events` (`fact_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `tervory_enrichment_facts` (
	`id` text PRIMARY KEY NOT NULL,
	`license_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	`state_code` text NOT NULL,
	`field_name` text NOT NULL,
	`normalized_value` text NOT NULL,
	`display_value` text NOT NULL,
	`evidence_url` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`status` text DEFAULT 'CANDIDATE' NOT NULL,
	`confidence_bps` integer DEFAULT 0 NOT NULL,
	`observed_at` integer NOT NULL,
	`submitted_by_user_id` text NOT NULL,
	`reviewed_by_user_id` text,
	`reviewed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`license_id`) REFERENCES `tervory_licenses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`snapshot_id`) REFERENCES `tervory_monthly_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_enrichment_facts_state" CHECK(length("tervory_enrichment_facts"."state_code") = 2 and "tervory_enrichment_facts"."state_code" glob '[A-Z][A-Z]'),
	CONSTRAINT "tervory_enrichment_facts_field" CHECK("tervory_enrichment_facts"."field_name" in ('WEBSITE', 'BUSINESS_EMAIL', 'TELEPHONE', 'CONTACT_NAME')),
	CONSTRAINT "tervory_enrichment_facts_value" CHECK(length("tervory_enrichment_facts"."normalized_value") between 3 and 2048 and length("tervory_enrichment_facts"."display_value") between 3 and 2048),
	CONSTRAINT "tervory_enrichment_facts_evidence" CHECK(length("tervory_enrichment_facts"."evidence_url") between 12 and 2048 and length("tervory_enrichment_facts"."evidence_sha256") = 64 and "tervory_enrichment_facts"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "tervory_enrichment_facts_status" CHECK("tervory_enrichment_facts"."status" in ('CANDIDATE', 'VERIFIED', 'REJECTED', 'STALE')),
	CONSTRAINT "tervory_enrichment_facts_confidence" CHECK("tervory_enrichment_facts"."confidence_bps" between 0 and 10000),
	CONSTRAINT "tervory_enrichment_facts_review" CHECK(("tervory_enrichment_facts"."status" = 'CANDIDATE' and "tervory_enrichment_facts"."reviewed_by_user_id" is null and "tervory_enrichment_facts"."reviewed_at" is null) or ("tervory_enrichment_facts"."status" <> 'CANDIDATE' and "tervory_enrichment_facts"."reviewed_by_user_id" is not null and "tervory_enrichment_facts"."reviewed_at" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_enrichment_facts_value_unique` ON `tervory_enrichment_facts` (`snapshot_id`,`license_id`,`field_name`,`normalized_value`);--> statement-breakpoint
CREATE INDEX `tervory_enrichment_facts_state_status_idx` ON `tervory_enrichment_facts` (`state_code`,`status`,`field_name`);--> statement-breakpoint
CREATE INDEX `tervory_enrichment_facts_license_idx` ON `tervory_enrichment_facts` (`license_id`,`status`);--> statement-breakpoint
CREATE TABLE `tervory_job_events` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`job_id` text NOT NULL,
	`event_type` text NOT NULL,
	`cursor_record` integer NOT NULL,
	`accepted_records` integer NOT NULL,
	`rejected_records` integer NOT NULL,
	`duplicate_records` integer NOT NULL,
	`evidence_sha256` text NOT NULL,
	`detail_json` text DEFAULT '{}' NOT NULL,
	`actor_user_id` text NOT NULL,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `tervory_processing_jobs`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_job_events_type" CHECK("tervory_job_events"."event_type" in ('CREATED', 'BATCH_COMMITTED', 'SUCCEEDED', 'FAILED', 'REVIEW_REQUIRED')),
	CONSTRAINT "tervory_job_events_counts" CHECK("tervory_job_events"."cursor_record" >= 0 and "tervory_job_events"."accepted_records" >= 0 and "tervory_job_events"."rejected_records" >= 0 and "tervory_job_events"."duplicate_records" >= 0),
	CONSTRAINT "tervory_job_events_hash" CHECK(length("tervory_job_events"."evidence_sha256") = 64 and "tervory_job_events"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "tervory_job_events_detail" CHECK(json_valid("tervory_job_events"."detail_json") and json_type("tervory_job_events"."detail_json") = 'object' and length("tervory_job_events"."detail_json") between 2 and 16384)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_job_events_id_unique` ON `tervory_job_events` (`id`);--> statement-breakpoint
CREATE INDEX `tervory_job_events_job_idx` ON `tervory_job_events` (`job_id`,`sequence`);--> statement-breakpoint
CREATE TABLE `tervory_license_observations` (
	`id` text PRIMARY KEY NOT NULL,
	`source_record_id` text NOT NULL,
	`source_file_id` text NOT NULL,
	`license_id` text NOT NULL,
	`license_number` text NOT NULL,
	`organization_id` text NOT NULL,
	`location_id` text NOT NULL,
	`source_period` text NOT NULL,
	`scope_code` text NOT NULL,
	`state_code` text NOT NULL,
	`license_type` text NOT NULL,
	`canonical_sha256` text NOT NULL,
	`identity_json` text NOT NULL,
	`observed_at` integer NOT NULL,
	FOREIGN KEY (`source_record_id`) REFERENCES `tervory_source_records`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`source_file_id`) REFERENCES `tervory_source_files`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`license_id`) REFERENCES `tervory_licenses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`organization_id`) REFERENCES `tervory_organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`location_id`) REFERENCES `tervory_locations`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_license_observations_scope" CHECK(("tervory_license_observations"."scope_code" = 'US' or length("tervory_license_observations"."scope_code") = 2) and length("tervory_license_observations"."state_code") = 2),
	CONSTRAINT "tervory_license_observations_number" CHECK(length("tervory_license_observations"."license_number") between 17 and 21),
	CONSTRAINT "tervory_license_observations_hash" CHECK(length("tervory_license_observations"."canonical_sha256") = 64 and "tervory_license_observations"."canonical_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "tervory_license_observations_identity" CHECK(json_valid("tervory_license_observations"."identity_json") and json_type("tervory_license_observations"."identity_json") = 'object' and length("tervory_license_observations"."identity_json") between 2 and 16384)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_license_observations_record_unique` ON `tervory_license_observations` (`source_record_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_license_observations_file_license_unique` ON `tervory_license_observations` (`source_file_id`,`license_id`);--> statement-breakpoint
CREATE INDEX `tervory_license_observations_period_state_type_idx` ON `tervory_license_observations` (`source_period`,`state_code`,`license_type`);--> statement-breakpoint
CREATE INDEX `tervory_license_observations_license_period_idx` ON `tervory_license_observations` (`license_id`,`source_period`);--> statement-breakpoint
CREATE TABLE `tervory_licenses` (
	`id` text PRIMARY KEY NOT NULL,
	`license_number` text NOT NULL,
	`region` text NOT NULL,
	`district` text NOT NULL,
	`county_code` text NOT NULL,
	`license_type` text NOT NULL,
	`expiration_code` text NOT NULL,
	`sequence_number` text NOT NULL,
	`organization_id` text NOT NULL,
	`location_id` text NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`first_seen_period` text NOT NULL,
	`last_seen_period` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `tervory_organizations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`location_id`) REFERENCES `tervory_locations`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_licenses_number" CHECK("tervory_licenses"."license_number" = "tervory_licenses"."region" || '-' || "tervory_licenses"."district" || '-' || "tervory_licenses"."county_code" || '-' || "tervory_licenses"."license_type" || '-' || "tervory_licenses"."expiration_code" || '-' || "tervory_licenses"."sequence_number"),
	CONSTRAINT "tervory_licenses_components" CHECK(length("tervory_licenses"."region") = 1 and length("tervory_licenses"."district") = 2 and length("tervory_licenses"."county_code") = 3 and length("tervory_licenses"."license_type") = 2 and length("tervory_licenses"."expiration_code") between 1 and 3 and length("tervory_licenses"."sequence_number") = 5),
	CONSTRAINT "tervory_licenses_status" CHECK("tervory_licenses"."status" in ('ACTIVE', 'NOT_PRESENT'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_licenses_number_unique` ON `tervory_licenses` (`license_number`);--> statement-breakpoint
CREATE INDEX `tervory_licenses_state_type_idx` ON `tervory_licenses` (`license_type`,`status`);--> statement-breakpoint
CREATE INDEX `tervory_licenses_organization_idx` ON `tervory_licenses` (`organization_id`,`status`);--> statement-breakpoint
CREATE INDEX `tervory_licenses_location_idx` ON `tervory_licenses` (`location_id`,`status`);--> statement-breakpoint
CREATE TABLE `tervory_locations` (
	`id` text PRIMARY KEY NOT NULL,
	`address_sha256` text NOT NULL,
	`premise_street` text NOT NULL,
	`premise_city` text NOT NULL,
	`premise_state` text NOT NULL,
	`premise_zip` text NOT NULL,
	`mailing_street` text,
	`mailing_city` text,
	`mailing_state` text,
	`mailing_zip` text,
	`first_seen_period` text NOT NULL,
	`last_seen_period` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "tervory_locations_hash" CHECK(length("tervory_locations"."address_sha256") = 64 and "tervory_locations"."address_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "tervory_locations_state" CHECK("tervory_locations"."premise_state" glob '[A-Z][A-Z]' and length("tervory_locations"."premise_state") = 2),
	CONSTRAINT "tervory_locations_identity" CHECK(length("tervory_locations"."premise_street") between 1 and 240 and length("tervory_locations"."premise_city") between 1 and 120 and length("tervory_locations"."premise_zip") between 5 and 16)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_locations_address_unique` ON `tervory_locations` (`address_sha256`);--> statement-breakpoint
CREATE INDEX `tervory_locations_state_city_idx` ON `tervory_locations` (`premise_state`,`premise_city`,`premise_zip`);--> statement-breakpoint
CREATE TABLE `tervory_monthly_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`source_period` text NOT NULL,
	`state_code` text NOT NULL,
	`national_source_file_id` text NOT NULL,
	`state_source_file_id` text NOT NULL,
	`reconciliation_id` text NOT NULL,
	`record_count` integer NOT NULL,
	`evidence_sha256` text NOT NULL,
	`published_by_user_id` text NOT NULL,
	`published_at` integer NOT NULL,
	FOREIGN KEY (`national_source_file_id`) REFERENCES `tervory_source_files`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`state_source_file_id`) REFERENCES `tervory_source_files`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`reconciliation_id`) REFERENCES `tervory_reconciliations`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_monthly_snapshots_state" CHECK(length("tervory_monthly_snapshots"."state_code") = 2 and "tervory_monthly_snapshots"."record_count" > 0),
	CONSTRAINT "tervory_monthly_snapshots_hash" CHECK(length("tervory_monthly_snapshots"."evidence_sha256") = 64 and "tervory_monthly_snapshots"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_monthly_snapshots_reconciliation_unique` ON `tervory_monthly_snapshots` (`reconciliation_id`);--> statement-breakpoint
CREATE INDEX `tervory_monthly_snapshots_period_state_idx` ON `tervory_monthly_snapshots` (`source_period`,`state_code`,`published_at`);--> statement-breakpoint
CREATE TABLE `tervory_organizations` (
	`id` text PRIMARY KEY NOT NULL,
	`source_identity_sha256` text NOT NULL,
	`license_name` text NOT NULL,
	`business_name` text,
	`normalized_name` text NOT NULL,
	`first_seen_period` text NOT NULL,
	`last_seen_period` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "tervory_organizations_hash" CHECK(length("tervory_organizations"."source_identity_sha256") = 64 and "tervory_organizations"."source_identity_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "tervory_organizations_names" CHECK(length("tervory_organizations"."license_name") between 1 and 240 and ("tervory_organizations"."business_name" is null or length("tervory_organizations"."business_name") between 1 and 240) and length("tervory_organizations"."normalized_name") between 1 and 481)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_organizations_identity_unique` ON `tervory_organizations` (`source_identity_sha256`);--> statement-breakpoint
CREATE INDEX `tervory_organizations_name_idx` ON `tervory_organizations` (`normalized_name`);--> statement-breakpoint
CREATE TABLE `tervory_processing_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`source_file_id` text NOT NULL,
	`job_type` text DEFAULT 'ATF_INGEST' NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`cursor_record` integer DEFAULT 0 NOT NULL,
	`total_records` integer DEFAULT 0 NOT NULL,
	`accepted_records` integer DEFAULT 0 NOT NULL,
	`rejected_records` integer DEFAULT 0 NOT NULL,
	`duplicate_records` integer DEFAULT 0 NOT NULL,
	`warning_records` integer DEFAULT 0 NOT NULL,
	`lease_token` text,
	`lease_expires_at` integer,
	`last_error_code` text,
	`created_by_user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`source_file_id`) REFERENCES `tervory_source_files`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_processing_jobs_type" CHECK("tervory_processing_jobs"."job_type" = 'ATF_INGEST'),
	CONSTRAINT "tervory_processing_jobs_status" CHECK("tervory_processing_jobs"."status" in ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'REVIEW_REQUIRED')),
	CONSTRAINT "tervory_processing_jobs_counts" CHECK("tervory_processing_jobs"."cursor_record" >= 0 and "tervory_processing_jobs"."total_records" >= 0 and "tervory_processing_jobs"."accepted_records" >= 0 and "tervory_processing_jobs"."rejected_records" >= 0 and "tervory_processing_jobs"."duplicate_records" >= 0 and "tervory_processing_jobs"."warning_records" between 0 and "tervory_processing_jobs"."total_records" and "tervory_processing_jobs"."accepted_records" + "tervory_processing_jobs"."rejected_records" + "tervory_processing_jobs"."duplicate_records" <= "tervory_processing_jobs"."total_records" and ("tervory_processing_jobs"."status" not in ('SUCCEEDED', 'REVIEW_REQUIRED') or ("tervory_processing_jobs"."total_records" > 0 and "tervory_processing_jobs"."cursor_record" = "tervory_processing_jobs"."total_records" and "tervory_processing_jobs"."accepted_records" + "tervory_processing_jobs"."rejected_records" + "tervory_processing_jobs"."duplicate_records" = "tervory_processing_jobs"."total_records")) and ("tervory_processing_jobs"."status" <> 'SUCCEEDED' or ("tervory_processing_jobs"."accepted_records" = "tervory_processing_jobs"."total_records" and "tervory_processing_jobs"."rejected_records" = 0 and "tervory_processing_jobs"."duplicate_records" = 0)) and ("tervory_processing_jobs"."status" <> 'REVIEW_REQUIRED' or "tervory_processing_jobs"."rejected_records" + "tervory_processing_jobs"."duplicate_records" > 0)),
	CONSTRAINT "tervory_processing_jobs_lease" CHECK(("tervory_processing_jobs"."lease_token" is null and "tervory_processing_jobs"."lease_expires_at" is null) or (length("tervory_processing_jobs"."lease_token") between 16 and 128 and "tervory_processing_jobs"."lease_expires_at" >= 0)),
	CONSTRAINT "tervory_processing_jobs_error" CHECK("tervory_processing_jobs"."last_error_code" is null or length("tervory_processing_jobs"."last_error_code") between 3 and 80),
	CONSTRAINT "tervory_processing_jobs_time" CHECK("tervory_processing_jobs"."created_at" >= 0 and "tervory_processing_jobs"."updated_at" >= "tervory_processing_jobs"."created_at" and ("tervory_processing_jobs"."completed_at" is null or "tervory_processing_jobs"."completed_at" >= "tervory_processing_jobs"."created_at"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_processing_jobs_source_unique` ON `tervory_processing_jobs` (`source_file_id`,`job_type`);--> statement-breakpoint
CREATE INDEX `tervory_processing_jobs_status_idx` ON `tervory_processing_jobs` (`status`,`updated_at`);--> statement-breakpoint
CREATE TABLE `tervory_reconciliation_exceptions` (
	`id` text PRIMARY KEY NOT NULL,
	`reconciliation_id` text NOT NULL,
	`license_id` text NOT NULL,
	`license_number` text NOT NULL,
	`license_type` text NOT NULL,
	`exception_kind` text NOT NULL,
	`national_sha256` text,
	`state_sha256` text,
	FOREIGN KEY (`reconciliation_id`) REFERENCES `tervory_reconciliations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`license_id`) REFERENCES `tervory_licenses`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_reconciliation_exceptions_kind" CHECK("tervory_reconciliation_exceptions"."exception_kind" in ('MISSING_FROM_STATE', 'EXTRA_IN_STATE', 'FIELD_MISMATCH')),
	CONSTRAINT "tervory_reconciliation_exceptions_hashes" CHECK(("tervory_reconciliation_exceptions"."national_sha256" is null or length("tervory_reconciliation_exceptions"."national_sha256") = 64) and ("tervory_reconciliation_exceptions"."state_sha256" is null or length("tervory_reconciliation_exceptions"."state_sha256") = 64))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_reconciliation_exceptions_unique` ON `tervory_reconciliation_exceptions` (`reconciliation_id`,`license_id`,`exception_kind`);--> statement-breakpoint
CREATE INDEX `tervory_reconciliation_exceptions_run_idx` ON `tervory_reconciliation_exceptions` (`reconciliation_id`,`exception_kind`);--> statement-breakpoint
CREATE TABLE `tervory_reconciliation_type_totals` (
	`reconciliation_id` text NOT NULL,
	`license_type` text NOT NULL,
	`national_count` integer NOT NULL,
	`state_count` integer NOT NULL,
	`delta` integer NOT NULL,
	`status` text NOT NULL,
	PRIMARY KEY(`reconciliation_id`, `license_type`),
	FOREIGN KEY (`reconciliation_id`) REFERENCES `tervory_reconciliations`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_reconciliation_type_totals_type" CHECK(length("tervory_reconciliation_type_totals"."license_type") = 2),
	CONSTRAINT "tervory_reconciliation_type_totals_counts" CHECK("tervory_reconciliation_type_totals"."national_count" >= 0 and "tervory_reconciliation_type_totals"."state_count" >= 0 and "tervory_reconciliation_type_totals"."delta" = "tervory_reconciliation_type_totals"."state_count" - "tervory_reconciliation_type_totals"."national_count"),
	CONSTRAINT "tervory_reconciliation_type_totals_status" CHECK(("tervory_reconciliation_type_totals"."status" = 'MATCH' and "tervory_reconciliation_type_totals"."delta" = 0) or ("tervory_reconciliation_type_totals"."status" = 'MISMATCH' and "tervory_reconciliation_type_totals"."delta" <> 0))
);
--> statement-breakpoint
CREATE TABLE `tervory_reconciliations` (
	`id` text PRIMARY KEY NOT NULL,
	`source_period` text NOT NULL,
	`state_code` text NOT NULL,
	`national_source_file_id` text NOT NULL,
	`state_source_file_id` text NOT NULL,
	`status` text NOT NULL,
	`national_record_count` integer NOT NULL,
	`state_record_count` integer NOT NULL,
	`matched_record_count` integer NOT NULL,
	`exception_count` integer NOT NULL,
	`type_mismatch_count` integer NOT NULL,
	`accounting_imbalance_count` integer NOT NULL,
	`evidence_sha256` text NOT NULL,
	`completed_by_user_id` text NOT NULL,
	`completed_at` integer NOT NULL,
	FOREIGN KEY (`national_source_file_id`) REFERENCES `tervory_source_files`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`state_source_file_id`) REFERENCES `tervory_source_files`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_reconciliations_state" CHECK(length("tervory_reconciliations"."state_code") = 2 and "tervory_reconciliations"."state_code" glob '[A-Z][A-Z]'),
	CONSTRAINT "tervory_reconciliations_status" CHECK("tervory_reconciliations"."status" in ('CLEAN', 'EXCEPTIONS')),
	CONSTRAINT "tervory_reconciliations_counts" CHECK("tervory_reconciliations"."national_record_count" >= 0 and "tervory_reconciliations"."state_record_count" >= 0 and "tervory_reconciliations"."matched_record_count" >= 0 and "tervory_reconciliations"."exception_count" >= 0 and "tervory_reconciliations"."type_mismatch_count" >= 0 and "tervory_reconciliations"."accounting_imbalance_count" >= 0),
	CONSTRAINT "tervory_reconciliations_clean" CHECK("tervory_reconciliations"."status" = 'EXCEPTIONS' or ("tervory_reconciliations"."national_record_count" > 0 and "tervory_reconciliations"."national_record_count" = "tervory_reconciliations"."state_record_count" and "tervory_reconciliations"."matched_record_count" = "tervory_reconciliations"."national_record_count" and "tervory_reconciliations"."exception_count" = 0 and "tervory_reconciliations"."type_mismatch_count" = 0 and "tervory_reconciliations"."accounting_imbalance_count" = 0)),
	CONSTRAINT "tervory_reconciliations_hash" CHECK(length("tervory_reconciliations"."evidence_sha256") = 64 and "tervory_reconciliations"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_reconciliations_sources_unique` ON `tervory_reconciliations` (`national_source_file_id`,`state_source_file_id`);--> statement-breakpoint
CREATE INDEX `tervory_reconciliations_period_state_idx` ON `tervory_reconciliations` (`source_period`,`state_code`,`completed_at`);--> statement-breakpoint
CREATE TABLE `tervory_source_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`source_file_id` text NOT NULL,
	`evidence_kind` text NOT NULL,
	`locator` text NOT NULL,
	`sha256` text NOT NULL,
	`detail_json` text DEFAULT '{}' NOT NULL,
	`recorded_by_user_id` text NOT NULL,
	`recorded_at` integer NOT NULL,
	FOREIGN KEY (`source_file_id`) REFERENCES `tervory_source_files`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_source_evidence_kind" CHECK("tervory_source_evidence"."evidence_kind" in ('SOURCE_FILE', 'HEADER', 'INGESTION_SUMMARY', 'RECONCILIATION')),
	CONSTRAINT "tervory_source_evidence_locator" CHECK(length("tervory_source_evidence"."locator") between 1 and 2048),
	CONSTRAINT "tervory_source_evidence_hash" CHECK(length("tervory_source_evidence"."sha256") = 64 and "tervory_source_evidence"."sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "tervory_source_evidence_detail" CHECK(json_valid("tervory_source_evidence"."detail_json") and json_type("tervory_source_evidence"."detail_json") = 'object' and length("tervory_source_evidence"."detail_json") between 2 and 16384),
	CONSTRAINT "tervory_source_evidence_time" CHECK("tervory_source_evidence"."recorded_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_source_evidence_identity_unique` ON `tervory_source_evidence` (`source_file_id`,`evidence_kind`,`sha256`);--> statement-breakpoint
CREATE INDEX `tervory_source_evidence_file_idx` ON `tervory_source_evidence` (`source_file_id`,`recorded_at`);--> statement-breakpoint
CREATE TABLE `tervory_source_files` (
	`id` text PRIMARY KEY NOT NULL,
	`authority` text DEFAULT 'ATF' NOT NULL,
	`dataset_kind` text NOT NULL,
	`source_period` text NOT NULL,
	`scope_code` text NOT NULL,
	`state_code` text,
	`source_url` text NOT NULL,
	`original_filename` text NOT NULL,
	`media_type` text NOT NULL,
	`object_key` text NOT NULL,
	`sha256` text NOT NULL,
	`byte_size` integer NOT NULL,
	`status` text DEFAULT 'RECEIVED' NOT NULL,
	`total_records` integer DEFAULT 0 NOT NULL,
	`accepted_records` integer DEFAULT 0 NOT NULL,
	`rejected_records` integer DEFAULT 0 NOT NULL,
	`duplicate_records` integer DEFAULT 0 NOT NULL,
	`warning_records` integer DEFAULT 0 NOT NULL,
	`header_json` text,
	`error_code` text,
	`received_by_user_id` text NOT NULL,
	`received_at` integer NOT NULL,
	`finalized_at` integer,
	CONSTRAINT "tervory_source_files_authority" CHECK("tervory_source_files"."authority" = 'ATF'),
	CONSTRAINT "tervory_source_files_dataset" CHECK("tervory_source_files"."dataset_kind" in ('ATF_FFL_COMPLETE', 'ATF_FFL_STATE')),
	CONSTRAINT "tervory_source_files_period" CHECK("tervory_source_files"."source_period" glob '[12][0-9][0-9][0-9]-[01][0-9]' and substr("tervory_source_files"."source_period", 6, 2) between '01' and '12'),
	CONSTRAINT "tervory_source_files_scope" CHECK(("tervory_source_files"."dataset_kind" = 'ATF_FFL_COMPLETE' and "tervory_source_files"."scope_code" = 'US' and "tervory_source_files"."state_code" is null) or ("tervory_source_files"."dataset_kind" = 'ATF_FFL_STATE' and length("tervory_source_files"."scope_code") = 2 and "tervory_source_files"."state_code" = "tervory_source_files"."scope_code")),
	CONSTRAINT "tervory_source_files_state" CHECK("tervory_source_files"."state_code" is null or ("tervory_source_files"."state_code" glob '[A-Z][A-Z]' and length("tervory_source_files"."state_code") = 2)),
	CONSTRAINT "tervory_source_files_url" CHECK(length("tervory_source_files"."source_url") between 12 and 2048 and ("tervory_source_files"."source_url" like 'https://%.atf.gov/%' or "tervory_source_files"."source_url" like 'https://atf.gov/%')),
	CONSTRAINT "tervory_source_files_filename" CHECK(length("tervory_source_files"."original_filename") between 1 and 160),
	CONSTRAINT "tervory_source_files_media" CHECK("tervory_source_files"."media_type" in ('text/csv', 'text/plain', 'application/csv', 'application/vnd.ms-excel')),
	CONSTRAINT "tervory_source_files_hash" CHECK(length("tervory_source_files"."sha256") = 64 and "tervory_source_files"."sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "tervory_source_files_bytes" CHECK("tervory_source_files"."byte_size" between 1 and 33554432),
	CONSTRAINT "tervory_source_files_status" CHECK("tervory_source_files"."status" in ('RECEIVED', 'PROCESSING', 'INGESTED', 'REJECTED')),
	CONSTRAINT "tervory_source_files_counts" CHECK("tervory_source_files"."total_records" >= 0 and "tervory_source_files"."accepted_records" >= 0 and "tervory_source_files"."rejected_records" >= 0 and "tervory_source_files"."duplicate_records" >= 0 and "tervory_source_files"."warning_records" between 0 and "tervory_source_files"."total_records" and "tervory_source_files"."accepted_records" + "tervory_source_files"."rejected_records" + "tervory_source_files"."duplicate_records" <= "tervory_source_files"."total_records" and ("tervory_source_files"."status" <> 'INGESTED' or ("tervory_source_files"."total_records" > 0 and "tervory_source_files"."accepted_records" = "tervory_source_files"."total_records" and "tervory_source_files"."rejected_records" = 0 and "tervory_source_files"."duplicate_records" = 0))),
	CONSTRAINT "tervory_source_files_header" CHECK("tervory_source_files"."header_json" is null or (json_valid("tervory_source_files"."header_json") and json_type("tervory_source_files"."header_json") = 'array' and length("tervory_source_files"."header_json") between 2 and 8192)),
	CONSTRAINT "tervory_source_files_error" CHECK("tervory_source_files"."error_code" is null or length("tervory_source_files"."error_code") between 3 and 80),
	CONSTRAINT "tervory_source_files_time" CHECK("tervory_source_files"."received_at" >= 0 and ("tervory_source_files"."finalized_at" is null or "tervory_source_files"."finalized_at" >= "tervory_source_files"."received_at"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_source_files_identity_unique` ON `tervory_source_files` (`dataset_kind`,`source_period`,`scope_code`,`sha256`);--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_source_files_object_key_unique` ON `tervory_source_files` (`object_key`);--> statement-breakpoint
CREATE INDEX `tervory_source_files_period_scope_idx` ON `tervory_source_files` (`source_period`,`scope_code`,`received_at`);--> statement-breakpoint
CREATE INDEX `tervory_source_files_status_idx` ON `tervory_source_files` (`status`,`received_at`);--> statement-breakpoint
CREATE TABLE `tervory_source_records` (
	`id` text PRIMARY KEY NOT NULL,
	`source_file_id` text NOT NULL,
	`record_number` integer NOT NULL,
	`license_id` text,
	`raw_sha256` text NOT NULL,
	`canonical_sha256` text,
	`disposition` text NOT NULL,
	`rejection_code` text,
	`warning_json` text DEFAULT '[]' NOT NULL,
	`normalized_json` text,
	`recorded_at` integer NOT NULL,
	FOREIGN KEY (`source_file_id`) REFERENCES `tervory_source_files`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`license_id`) REFERENCES `tervory_licenses`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "tervory_source_records_number" CHECK("tervory_source_records"."record_number" >= 1),
	CONSTRAINT "tervory_source_records_raw_hash" CHECK(length("tervory_source_records"."raw_sha256") = 64 and "tervory_source_records"."raw_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "tervory_source_records_canonical_hash" CHECK("tervory_source_records"."canonical_sha256" is null or (length("tervory_source_records"."canonical_sha256") = 64 and "tervory_source_records"."canonical_sha256" not glob '*[^0-9a-f]*')),
	CONSTRAINT "tervory_source_records_disposition" CHECK("tervory_source_records"."disposition" in ('ACCEPTED', 'REJECTED', 'DUPLICATE')),
	CONSTRAINT "tervory_source_records_shape" CHECK(("tervory_source_records"."disposition" = 'ACCEPTED' and "tervory_source_records"."license_id" is not null and "tervory_source_records"."canonical_sha256" is not null and "tervory_source_records"."rejection_code" is null and "tervory_source_records"."normalized_json" is not null) or ("tervory_source_records"."disposition" = 'DUPLICATE' and "tervory_source_records"."license_id" is not null and "tervory_source_records"."canonical_sha256" is not null and "tervory_source_records"."rejection_code" = 'DUPLICATE_LICENSE_IN_SOURCE' and "tervory_source_records"."normalized_json" is not null) or ("tervory_source_records"."disposition" = 'REJECTED' and "tervory_source_records"."license_id" is null and "tervory_source_records"."rejection_code" is not null)),
	CONSTRAINT "tervory_source_records_warnings" CHECK(json_valid("tervory_source_records"."warning_json") and json_type("tervory_source_records"."warning_json") = 'array' and length("tervory_source_records"."warning_json") between 2 and 4096),
	CONSTRAINT "tervory_source_records_normalized" CHECK("tervory_source_records"."normalized_json" is null or (json_valid("tervory_source_records"."normalized_json") and json_type("tervory_source_records"."normalized_json") = 'object' and length("tervory_source_records"."normalized_json") between 2 and 16384))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tervory_source_records_number_unique` ON `tervory_source_records` (`source_file_id`,`record_number`);--> statement-breakpoint
CREATE INDEX `tervory_source_records_disposition_idx` ON `tervory_source_records` (`source_file_id`,`disposition`,`record_number`);--> statement-breakpoint
CREATE INDEX `tervory_source_records_license_idx` ON `tervory_source_records` (`license_id`,`source_file_id`);
--> statement-breakpoint
CREATE TRIGGER `tervory_source_files_immutable_identity_update`
BEFORE UPDATE OF authority, dataset_kind, source_period, scope_code, state_code,
  source_url, original_filename, media_type, object_key, sha256, byte_size,
  received_by_user_id, received_at ON `tervory_source_files`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SOURCE_IDENTITY_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_files_status_guard`
BEFORE UPDATE OF status ON `tervory_source_files`
WHEN OLD.status <> NEW.status AND NOT (
  (OLD.status = 'RECEIVED' AND NEW.status IN ('PROCESSING', 'INGESTED', 'REJECTED'))
  OR (OLD.status = 'PROCESSING' AND NEW.status IN ('INGESTED', 'REJECTED'))
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_SOURCE_STATUS_TRANSITION_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_files_no_delete`
BEFORE DELETE ON `tervory_source_files`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SOURCE_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_jobs_status_guard`
BEFORE UPDATE OF status ON `tervory_processing_jobs`
WHEN OLD.status <> NEW.status AND NOT (
  (OLD.status = 'PENDING' AND NEW.status IN ('RUNNING', 'FAILED'))
  OR (OLD.status = 'RUNNING' AND NEW.status IN ('SUCCEEDED', 'FAILED', 'REVIEW_REQUIRED'))
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_JOB_STATUS_TRANSITION_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_observation_source_guard`
BEFORE INSERT ON `tervory_license_observations`
WHEN NOT EXISTS (
  SELECT 1
  FROM `tervory_source_files` source
  JOIN `tervory_source_records` source_record ON source_record.id = NEW.source_record_id
  WHERE source.id = NEW.source_file_id
    AND source.status IN ('RECEIVED', 'PROCESSING', 'INGESTED')
    AND source.source_period = NEW.source_period
    AND source_record.source_file_id = NEW.source_file_id
    AND source_record.license_id = NEW.license_id
    AND source_record.disposition = 'ACCEPTED'
    AND source_record.canonical_sha256 = NEW.canonical_sha256
    AND json_extract(NEW.identity_json, '$.licenseNumber') = NEW.license_number
    AND json_extract(NEW.identity_json, '$.licenseType') = NEW.license_type
    AND json_extract(NEW.identity_json, '$.premiseState') = NEW.state_code
    AND EXISTS (
      SELECT 1 FROM `tervory_processing_jobs` job
      WHERE job.source_file_id = source.id AND job.status = 'RUNNING'
    )
    AND (
      (source.dataset_kind = 'ATF_FFL_COMPLETE' AND source.scope_code = 'US' AND source.state_code IS NULL AND NEW.scope_code = 'US')
      OR (source.dataset_kind = 'ATF_FFL_STATE' AND source.scope_code = NEW.state_code AND source.state_code = NEW.state_code AND NEW.scope_code = NEW.state_code)
    )
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_OBSERVATION_SOURCE_GUARD'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliation_source_guard`
BEFORE INSERT ON `tervory_reconciliations`
WHEN NEW.state_code NOT IN ('AZ', 'NV', 'TX', 'GA', 'FL', 'CA') OR NOT EXISTS (
  SELECT 1
  FROM `tervory_source_files` national
  JOIN `tervory_source_files` state_control ON state_control.id = NEW.state_source_file_id
  WHERE national.id = NEW.national_source_file_id
    AND national.dataset_kind = 'ATF_FFL_COMPLETE'
    AND national.scope_code = 'US'
    AND national.state_code IS NULL
    AND national.status = 'INGESTED'
    AND state_control.dataset_kind = 'ATF_FFL_STATE'
    AND state_control.scope_code = NEW.state_code
    AND state_control.state_code = NEW.state_code
    AND state_control.status = 'INGESTED'
    AND national.source_period = NEW.source_period
    AND state_control.source_period = NEW.source_period
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_SOURCE_GUARD'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_snapshot_clean_guard`
BEFORE INSERT ON `tervory_monthly_snapshots`
WHEN NOT EXISTS (
  SELECT 1 FROM `tervory_reconciliations` reconciliation
  WHERE reconciliation.id = NEW.reconciliation_id
    AND reconciliation.status = 'CLEAN'
    AND reconciliation.source_period = NEW.source_period
    AND reconciliation.state_code = NEW.state_code
    AND reconciliation.national_source_file_id = NEW.national_source_file_id
    AND reconciliation.state_source_file_id = NEW.state_source_file_id
    AND reconciliation.state_record_count = NEW.record_count
    AND reconciliation.evidence_sha256 = NEW.evidence_sha256
    AND reconciliation.exception_count = 0
    AND reconciliation.type_mismatch_count = 0
    AND reconciliation.accounting_imbalance_count = 0
    AND NOT EXISTS (
      SELECT 1 FROM `tervory_reconciliation_type_totals` total
      WHERE total.reconciliation_id = reconciliation.id AND total.status <> 'MATCH'
    )
    AND NOT EXISTS (
      SELECT 1 FROM `tervory_reconciliation_exceptions` exception
      WHERE exception.reconciliation_id = reconciliation.id
    )
    AND COALESCE((
      SELECT SUM(total.state_count) FROM `tervory_reconciliation_type_totals` total
      WHERE total.reconciliation_id = reconciliation.id
    ), 0) = NEW.record_count
    AND (SELECT COUNT(*) FROM `tervory_license_observations` observation
      WHERE observation.source_file_id = NEW.national_source_file_id
        AND observation.state_code = NEW.state_code) = NEW.record_count
    AND (SELECT COUNT(*) FROM `tervory_license_observations` observation
      WHERE observation.source_file_id = NEW.state_source_file_id) = NEW.record_count
    AND NOT EXISTS (
      SELECT 1
      FROM `tervory_license_observations` national_observation
      LEFT JOIN `tervory_license_observations` state_observation
        ON state_observation.source_file_id = NEW.state_source_file_id
        AND state_observation.license_id = national_observation.license_id
        AND state_observation.license_number = national_observation.license_number
        AND state_observation.license_type = national_observation.license_type
        AND state_observation.canonical_sha256 = national_observation.canonical_sha256
      WHERE national_observation.source_file_id = NEW.national_source_file_id
        AND national_observation.state_code = NEW.state_code
        AND state_observation.id IS NULL
    )
    AND NOT EXISTS (
      SELECT 1
      FROM `tervory_license_observations` state_observation
      LEFT JOIN `tervory_license_observations` national_observation
        ON national_observation.source_file_id = NEW.national_source_file_id
        AND national_observation.state_code = NEW.state_code
        AND national_observation.license_id = state_observation.license_id
        AND national_observation.license_number = state_observation.license_number
        AND national_observation.license_type = state_observation.license_type
        AND national_observation.canonical_sha256 = state_observation.canonical_sha256
      WHERE state_observation.source_file_id = NEW.state_source_file_id
        AND national_observation.id IS NULL
    )
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_UNCLEAN_SNAPSHOT_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_enrichment_fact_evidence_immutable`
BEFORE UPDATE OF license_id, snapshot_id, state_code, field_name, normalized_value,
  display_value, evidence_url, evidence_sha256, confidence_bps, observed_at,
  submitted_by_user_id, created_at ON `tervory_enrichment_facts`
BEGIN SELECT RAISE(ABORT, 'TERVORY_ENRICHMENT_EVIDENCE_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_enrichment_status_guard`
BEFORE UPDATE OF status ON `tervory_enrichment_facts`
WHEN NOT (
  (OLD.status = 'CANDIDATE' AND NEW.status IN ('VERIFIED', 'REJECTED'))
  OR (OLD.status = 'VERIFIED' AND NEW.status = 'STALE')
)
BEGIN SELECT RAISE(ABORT, 'TERVORY_ENRICHMENT_TRANSITION_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_evidence_no_update`
BEFORE UPDATE ON `tervory_source_evidence`
BEGIN SELECT RAISE(ABORT, 'TERVORY_EVIDENCE_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_evidence_no_delete`
BEFORE DELETE ON `tervory_source_evidence`
BEGIN SELECT RAISE(ABORT, 'TERVORY_EVIDENCE_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_job_events_no_update`
BEFORE UPDATE ON `tervory_job_events`
BEGIN SELECT RAISE(ABORT, 'TERVORY_JOB_EVENT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_job_events_no_delete`
BEFORE DELETE ON `tervory_job_events`
BEGIN SELECT RAISE(ABORT, 'TERVORY_JOB_EVENT_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_records_no_update`
BEFORE UPDATE ON `tervory_source_records`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SOURCE_RECORD_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_source_records_no_delete`
BEFORE DELETE ON `tervory_source_records`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SOURCE_RECORD_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_observations_no_update`
BEFORE UPDATE ON `tervory_license_observations`
BEGIN SELECT RAISE(ABORT, 'TERVORY_OBSERVATION_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_observations_no_delete`
BEFORE DELETE ON `tervory_license_observations`
BEGIN SELECT RAISE(ABORT, 'TERVORY_OBSERVATION_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliations_no_update`
BEFORE UPDATE ON `tervory_reconciliations`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliations_no_delete`
BEFORE DELETE ON `tervory_reconciliations`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliation_totals_no_update`
BEFORE UPDATE ON `tervory_reconciliation_type_totals`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_TOTAL_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliation_totals_no_delete`
BEFORE DELETE ON `tervory_reconciliation_type_totals`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_TOTAL_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliation_exceptions_no_update`
BEFORE UPDATE ON `tervory_reconciliation_exceptions`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_EXCEPTION_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_reconciliation_exceptions_no_delete`
BEFORE DELETE ON `tervory_reconciliation_exceptions`
BEGIN SELECT RAISE(ABORT, 'TERVORY_RECONCILIATION_EXCEPTION_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_snapshots_no_update`
BEFORE UPDATE ON `tervory_monthly_snapshots`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SNAPSHOT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_snapshots_no_delete`
BEFORE DELETE ON `tervory_monthly_snapshots`
BEGIN SELECT RAISE(ABORT, 'TERVORY_SNAPSHOT_DELETE_BLOCKED'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_enrichment_events_no_update`
BEFORE UPDATE ON `tervory_enrichment_events`
BEGIN SELECT RAISE(ABORT, 'TERVORY_ENRICHMENT_EVENT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `tervory_enrichment_events_no_delete`
BEFORE DELETE ON `tervory_enrichment_events`
BEGIN SELECT RAISE(ABORT, 'TERVORY_ENRICHMENT_EVENT_DELETE_BLOCKED'); END;
