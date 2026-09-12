CREATE TABLE `exchange_payment_events` (
	`id` text PRIMARY KEY NOT NULL,
	`trade_id` text NOT NULL,
	`command_id` text NOT NULL,
	`event_type` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`provider` text NOT NULL,
	`provider_reference` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`trade_id`) REFERENCES `exchange_trades`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "exchange_payment_events_type" CHECK("exchange_payment_events"."event_type" in ('AUTHORIZED', 'CAPTURED', 'VOIDED', 'REFUNDED')),
	CONSTRAINT "exchange_payment_events_amount" CHECK("exchange_payment_events"."amount_cents" > 0),
	CONSTRAINT "exchange_payment_events_provider" CHECK(length(trim("exchange_payment_events"."provider")) between 2 and 120 and length("exchange_payment_events"."provider_reference") between 1 and 255),
	CONSTRAINT "exchange_payment_events_evidence" CHECK(length("exchange_payment_events"."evidence_sha256") = 64 and "exchange_payment_events"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_payment_events_command_unique` ON `exchange_payment_events` (`command_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_payment_events_trade_type_unique` ON `exchange_payment_events` (`trade_id`,`event_type`);--> statement-breakpoint
CREATE INDEX `exchange_payment_events_reference_idx` ON `exchange_payment_events` (`provider`,`provider_reference`);--> statement-breakpoint
CREATE TABLE `workflow_provider_outcomes` (
	`id` text PRIMARY KEY NOT NULL,
	`command_id` text NOT NULL,
	`source_type` text DEFAULT 'DISPATCH' NOT NULL,
	`webhook_delivery_id` text,
	`claim_count` integer NOT NULL,
	`attempt_count` integer NOT NULL,
	`provider_key` text NOT NULL,
	`provider_reference` text,
	`outcome_kind` text NOT NULL,
	`result_json` text NOT NULL,
	`result_sha256` text NOT NULL,
	`error_code` text,
	`reason_code` text,
	`lease_token_sha256` text NOT NULL,
	`outcome_evidence_sha256` text NOT NULL,
	`received_at` integer NOT NULL,
	`recorded_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`webhook_delivery_id`) REFERENCES `workflow_webhook_deliveries`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "workflow_provider_outcomes_source" CHECK(`source_type` in ('DISPATCH', 'WEBHOOK') and ((`source_type` = 'DISPATCH' and `webhook_delivery_id` is null) or (`source_type` = 'WEBHOOK' and `webhook_delivery_id` is not null))),
	CONSTRAINT "workflow_provider_outcomes_attempt" CHECK("workflow_provider_outcomes"."claim_count" >= 1 and "workflow_provider_outcomes"."attempt_count" >= 1 and "workflow_provider_outcomes"."claim_count" >= "workflow_provider_outcomes"."attempt_count"),
	CONSTRAINT "workflow_provider_outcomes_provider" CHECK("workflow_provider_outcomes"."provider_key" in ('PAYMENTS', 'WAREHOUSE', 'PAYOUTS')),
	CONSTRAINT "workflow_provider_outcomes_kind" CHECK("workflow_provider_outcomes"."outcome_kind" in ('SUCCEEDED', 'REJECTED', 'PENDING', 'RETRYABLE_FAILURE', 'UNKNOWN')),
	CONSTRAINT "workflow_provider_outcomes_result" CHECK(json_valid("workflow_provider_outcomes"."result_json") and json_type("workflow_provider_outcomes"."result_json") = 'object' and length("workflow_provider_outcomes"."result_json") between 2 and 32768 and length("workflow_provider_outcomes"."result_sha256") = 64 and "workflow_provider_outcomes"."result_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "workflow_provider_outcomes_reference" CHECK("workflow_provider_outcomes"."provider_reference" is null or length("workflow_provider_outcomes"."provider_reference") between 1 and 255),
	CONSTRAINT "workflow_provider_outcomes_codes" CHECK(("workflow_provider_outcomes"."error_code" is null or length("workflow_provider_outcomes"."error_code") between 3 and 80) and ("workflow_provider_outcomes"."reason_code" is null or length("workflow_provider_outcomes"."reason_code") between 3 and 80)),
	CONSTRAINT "workflow_provider_outcomes_lease" CHECK(length("workflow_provider_outcomes"."lease_token_sha256") = 64 and "workflow_provider_outcomes"."lease_token_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "workflow_provider_outcomes_evidence" CHECK(length(`outcome_evidence_sha256`) = 64 and `outcome_evidence_sha256` not glob '*[^0-9a-f]*'),
	CONSTRAINT "workflow_provider_outcomes_time" CHECK("workflow_provider_outcomes"."received_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_provider_outcomes_attempt_unique` ON `workflow_provider_outcomes` (`command_id`,`claim_count`,`attempt_count`) WHERE `source_type` = 'DISPATCH';--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_provider_outcomes_webhook_unique` ON `workflow_provider_outcomes` (`webhook_delivery_id`) WHERE `source_type` = 'WEBHOOK';--> statement-breakpoint
CREATE INDEX `workflow_provider_outcomes_reference_idx` ON `workflow_provider_outcomes` (`provider_key`,`provider_reference`);--> statement-breakpoint
CREATE INDEX `workflow_provider_outcomes_received_idx` ON `workflow_provider_outcomes` (`received_at`);--> statement-breakpoint
CREATE TABLE `exchange_settlement_states` (
	`trade_id` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`authorization_command_id` text,
	`capture_command_id` text,
	`compensation_command_id` text,
	`authorization_reference` text,
	`capture_reference` text,
	`failure_code` text,
	`captured_at` integer,
	`settled_at` integer,
	`legacy_imported` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`trade_id`) REFERENCES `exchange_trades`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`authorization_command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`capture_command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`compensation_command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "exchange_settlement_states_state" CHECK("exchange_settlement_states"."state" in ('AUTHORIZATION_PENDING', 'AUTHORIZED', 'CAPTURE_PENDING', 'CAPTURED', 'SETTLED', 'VOID_PENDING', 'REFUND_PENDING', 'FAILED_RELEASED', 'MANUAL_REVIEW', 'LEGACY_PRE_V18')),
	CONSTRAINT "exchange_settlement_states_refs" CHECK(("exchange_settlement_states"."authorization_reference" is null or length("exchange_settlement_states"."authorization_reference") between 1 and 255) and ("exchange_settlement_states"."capture_reference" is null or length("exchange_settlement_states"."capture_reference") between 1 and 255)),
	CONSTRAINT "exchange_settlement_states_failure" CHECK("exchange_settlement_states"."failure_code" is null or length("exchange_settlement_states"."failure_code") between 3 and 80),
	CONSTRAINT "exchange_settlement_states_time" CHECK("exchange_settlement_states"."updated_at" >= 0 and ("exchange_settlement_states"."captured_at" is null or "exchange_settlement_states"."captured_at" <= "exchange_settlement_states"."updated_at") and ("exchange_settlement_states"."settled_at" is null or ("exchange_settlement_states"."captured_at" is not null and "exchange_settlement_states"."settled_at" >= "exchange_settlement_states"."captured_at" and "exchange_settlement_states"."settled_at" <= "exchange_settlement_states"."updated_at"))),
	CONSTRAINT "exchange_settlement_states_shape" CHECK(
    ("exchange_settlement_states"."state" = 'AUTHORIZATION_PENDING' and "exchange_settlement_states"."legacy_imported" = 0 and "exchange_settlement_states"."authorization_command_id" is not null and "exchange_settlement_states"."capture_command_id" is null and "exchange_settlement_states"."compensation_command_id" is null and "exchange_settlement_states"."authorization_reference" is null and "exchange_settlement_states"."capture_reference" is null and "exchange_settlement_states"."failure_code" is null and "exchange_settlement_states"."captured_at" is null and "exchange_settlement_states"."settled_at" is null)
    or ("exchange_settlement_states"."state" = 'AUTHORIZED' and "exchange_settlement_states"."legacy_imported" = 0 and "exchange_settlement_states"."authorization_command_id" is not null and "exchange_settlement_states"."capture_command_id" is null and "exchange_settlement_states"."compensation_command_id" is null and "exchange_settlement_states"."authorization_reference" is not null and "exchange_settlement_states"."capture_reference" is null and "exchange_settlement_states"."failure_code" is null and "exchange_settlement_states"."captured_at" is null and "exchange_settlement_states"."settled_at" is null)
    or ("exchange_settlement_states"."state" = 'CAPTURE_PENDING' and "exchange_settlement_states"."legacy_imported" = 0 and "exchange_settlement_states"."authorization_command_id" is not null and "exchange_settlement_states"."capture_command_id" is not null and "exchange_settlement_states"."compensation_command_id" is null and "exchange_settlement_states"."authorization_reference" is not null and "exchange_settlement_states"."capture_reference" is null and "exchange_settlement_states"."captured_at" is null and "exchange_settlement_states"."settled_at" is null)
    or ("exchange_settlement_states"."state" = 'VOID_PENDING' and "exchange_settlement_states"."legacy_imported" = 0 and "exchange_settlement_states"."authorization_command_id" is not null and "exchange_settlement_states"."capture_command_id" is not null and "exchange_settlement_states"."compensation_command_id" is not null and "exchange_settlement_states"."authorization_reference" is not null and "exchange_settlement_states"."capture_reference" is null and "exchange_settlement_states"."failure_code" is not null and "exchange_settlement_states"."captured_at" is null and "exchange_settlement_states"."settled_at" is null)
    or ("exchange_settlement_states"."state" = 'CAPTURED' and "exchange_settlement_states"."legacy_imported" = 0 and "exchange_settlement_states"."authorization_command_id" is not null and "exchange_settlement_states"."capture_command_id" is not null and "exchange_settlement_states"."compensation_command_id" is null and "exchange_settlement_states"."authorization_reference" is not null and "exchange_settlement_states"."capture_reference" is not null and "exchange_settlement_states"."failure_code" is null and "exchange_settlement_states"."captured_at" is not null and "exchange_settlement_states"."settled_at" is null)
    or ("exchange_settlement_states"."state" = 'REFUND_PENDING' and "exchange_settlement_states"."legacy_imported" = 0 and "exchange_settlement_states"."authorization_command_id" is not null and "exchange_settlement_states"."capture_command_id" is not null and "exchange_settlement_states"."compensation_command_id" is not null and "exchange_settlement_states"."authorization_reference" is not null and "exchange_settlement_states"."capture_reference" is not null and "exchange_settlement_states"."failure_code" is not null and "exchange_settlement_states"."captured_at" is not null and "exchange_settlement_states"."settled_at" is null)
    or ("exchange_settlement_states"."state" = 'SETTLED' and "exchange_settlement_states"."legacy_imported" = 0 and "exchange_settlement_states"."authorization_command_id" is not null and "exchange_settlement_states"."capture_command_id" is not null and "exchange_settlement_states"."compensation_command_id" is null and "exchange_settlement_states"."authorization_reference" is not null and "exchange_settlement_states"."capture_reference" is not null and "exchange_settlement_states"."failure_code" is null and "exchange_settlement_states"."captured_at" is not null and "exchange_settlement_states"."settled_at" is not null)
    or ("exchange_settlement_states"."state" = 'FAILED_RELEASED' and "exchange_settlement_states"."legacy_imported" = 0 and "exchange_settlement_states"."authorization_command_id" is not null and "exchange_settlement_states"."failure_code" is not null and "exchange_settlement_states"."settled_at" is null and (("exchange_settlement_states"."capture_command_id" is null and "exchange_settlement_states"."compensation_command_id" is null and "exchange_settlement_states"."authorization_reference" is null and "exchange_settlement_states"."capture_reference" is null and "exchange_settlement_states"."captured_at" is null) or ("exchange_settlement_states"."capture_command_id" is not null and "exchange_settlement_states"."compensation_command_id" is not null and "exchange_settlement_states"."authorization_reference" is not null and (("exchange_settlement_states"."capture_reference" is null and "exchange_settlement_states"."captured_at" is null) or ("exchange_settlement_states"."capture_reference" is not null and "exchange_settlement_states"."captured_at" is not null)))))
    or ("exchange_settlement_states"."state" = 'MANUAL_REVIEW' and "exchange_settlement_states"."legacy_imported" = 0 and "exchange_settlement_states"."authorization_command_id" is not null and "exchange_settlement_states"."failure_code" is not null)
    or ("exchange_settlement_states"."state" = 'LEGACY_PRE_V18' and "exchange_settlement_states"."legacy_imported" = 1 and "exchange_settlement_states"."capture_command_id" is null and "exchange_settlement_states"."compensation_command_id" is null and "exchange_settlement_states"."capture_reference" is null and "exchange_settlement_states"."captured_at" is null and "exchange_settlement_states"."settled_at" is null)
  )
);
--> statement-breakpoint
CREATE INDEX `exchange_settlement_states_state_idx` ON `exchange_settlement_states` (`state`,`updated_at`);--> statement-breakpoint
CREATE TABLE `integration_projection_effects` (
	`id` text PRIMARY KEY NOT NULL,
	`outbox_id` text NOT NULL,
	`consumer_key` text NOT NULL,
	`effect_dedupe_key` text NOT NULL,
	`payload_sha256` text NOT NULL,
	`applied_at` integer NOT NULL,
	FOREIGN KEY (`outbox_id`) REFERENCES `integration_outbox`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "integration_projection_effects_identity" CHECK(length("integration_projection_effects"."consumer_key") between 2 and 120 and length("integration_projection_effects"."effect_dedupe_key") between 3 and 180),
	CONSTRAINT "integration_projection_effects_hash" CHECK(length("integration_projection_effects"."payload_sha256") = 64 and "integration_projection_effects"."payload_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "integration_projection_effects_time" CHECK("integration_projection_effects"."applied_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `integration_projection_effects_consumer_unique` ON `integration_projection_effects` (`consumer_key`,`effect_dedupe_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `integration_projection_effects_outbox_consumer_unique` ON `integration_projection_effects` (`outbox_id`,`consumer_key`);--> statement-breakpoint
ALTER TABLE `integration_outbox` ADD COLUMN `payload_sha256` text
  CHECK (`payload_sha256` is null or (length(`payload_sha256`) = 64 and `payload_sha256` not glob '*[^0-9a-f]*'));--> statement-breakpoint
ALTER TABLE `integration_outbox` ADD COLUMN `lease_owner` text;--> statement-breakpoint
ALTER TABLE `integration_outbox` ADD COLUMN `lease_token_sha256` text
  CHECK (`lease_token_sha256` is null or (length(`lease_token_sha256`) = 64 and `lease_token_sha256` not glob '*[^0-9a-f]*'));--> statement-breakpoint
ALTER TABLE `integration_outbox` ADD COLUMN `lease_expires_at` integer
  CHECK (`lease_expires_at` is null or `lease_expires_at` >= 0);--> statement-breakpoint
ALTER TABLE `integration_outbox` ADD COLUMN `state_updated_at` integer
  CHECK (`state_updated_at` is null or `state_updated_at` >= 0);--> statement-breakpoint
INSERT OR IGNORE INTO `audit_events` (
  `id`, `request_id`, `actor_member_id`, `actor_type`, `action`,
  `entity_type`, `entity_id`, `outcome`, `detail_json`
)
SELECT 'v18-outbox-recovery:' || id, 'v18-outbox-migration', NULL, 'SYSTEM',
  'V18_OUTBOX_LEGACY_RECOVERY', 'integration_outbox', id, 'SUCCEEDED',
  json_object(
    'attemptCount', attempt_count,
    'fromStatus', status,
    'toStatus', CASE WHEN attempt_count >= 100 THEN 'DEAD_LETTER' ELSE 'FAILED' END
  )
FROM `integration_outbox`
WHERE status IN ('FAILED', 'PROCESSING');--> statement-breakpoint
UPDATE `integration_outbox`
SET status = CASE WHEN attempt_count >= 100 THEN 'DEAD_LETTER' ELSE 'FAILED' END ,
  available_at = CURRENT_TIMESTAMP,
  published_at = NULL,
  last_error_code = CASE
    WHEN attempt_count >= 100 THEN 'V17_OUTBOX_ATTEMPTS_EXHAUSTED'
    WHEN status = 'PROCESSING' THEN 'V17_OUTBOX_PROCESSING_RECOVERED'
    WHEN length(last_error_code) BETWEEN 3 AND 80 THEN last_error_code
    ELSE 'V17_OUTBOX_FAILURE_RECOVERED'
  END ,
  lease_owner = NULL,
  lease_token_sha256 = NULL,
  lease_expires_at = NULL,
  state_updated_at = CAST(strftime('%s', 'now') AS INTEGER)
WHERE status IN ('FAILED', 'PROCESSING');--> statement-breakpoint
CREATE TABLE `integration_outbox_attempt_events` (
	`id` text PRIMARY KEY NOT NULL,
	`outbox_id` text NOT NULL,
	`event_type` text NOT NULL,
	`attempt_count` integer NOT NULL,
	`lease_owner` text,
	`lease_token_sha256` text,
	`evidence_sha256` text NOT NULL,
	`error_code` text,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`outbox_id`) REFERENCES `integration_outbox`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "integration_outbox_attempt_event_type" CHECK(`event_type` in ('CLAIMED', 'LEASE_RECLAIMED', 'PUBLISHED', 'FAILED', 'DEAD_LETTER')),
	CONSTRAINT "integration_outbox_attempt_count" CHECK(`attempt_count` between 1 and 100),
	CONSTRAINT "integration_outbox_attempt_lease" CHECK((`event_type` in ('CLAIMED', 'LEASE_RECLAIMED') and length(`lease_owner`) between 3 and 120 and length(`lease_token_sha256`) = 64 and `lease_token_sha256` not glob '*[^0-9a-f]*') or (`event_type` not in ('CLAIMED', 'LEASE_RECLAIMED') and `lease_owner` is null and `lease_token_sha256` is null)),
	CONSTRAINT "integration_outbox_attempt_evidence" CHECK(length(`evidence_sha256`) = 64 and `evidence_sha256` not glob '*[^0-9a-f]*'),
	CONSTRAINT "integration_outbox_attempt_error" CHECK(`error_code` is null or length(`error_code`) between 3 and 80),
	CONSTRAINT "integration_outbox_attempt_time" CHECK(`occurred_at` >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `integration_outbox_attempt_event_unique` ON `integration_outbox_attempt_events` (`outbox_id`,`attempt_count`,`event_type`);--> statement-breakpoint
CREATE INDEX `integration_outbox_attempt_event_time_idx` ON `integration_outbox_attempt_events` (`event_type`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `market_checkpoint_events` (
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
	CONSTRAINT "market_checkpoint_events_mode" CHECK("market_checkpoint_events"."data_mode" = 'SHADOW'),
	CONSTRAINT "market_checkpoint_events_versions" CHECK("market_checkpoint_events"."previous_version" >= 0 and "market_checkpoint_events"."next_version" = "market_checkpoint_events"."previous_version" + 1),
	CONSTRAINT "market_checkpoint_events_values" CHECK(("market_checkpoint_events"."checkpoint_before" is null or length("market_checkpoint_events"."checkpoint_before") between 1 and 2048) and ("market_checkpoint_events"."checkpoint_after" is null or length("market_checkpoint_events"."checkpoint_after") between 1 and 2048)),
	CONSTRAINT "market_checkpoint_events_evidence" CHECK(length("market_checkpoint_events"."evidence_sha256") = 64 and "market_checkpoint_events"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_checkpoint_events_time" CHECK("market_checkpoint_events"."occurred_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_checkpoint_events_run_unique` ON `market_checkpoint_events` (`run_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `market_checkpoint_events_source_version_unique` ON `market_checkpoint_events` (`source_id`,`data_mode`,`next_version`);--> statement-breakpoint
CREATE TABLE `market_fetch_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`attempt_number` integer NOT NULL,
	`request_url` text NOT NULL,
	`request_evidence_sha256` text NOT NULL,
	`outcome` text NOT NULL,
	`http_status` integer,
	`error_code` text,
	`occurred_at` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `market_ingestion_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_fetch_attempts_number" CHECK("market_fetch_attempts"."attempt_number" between 1 and 100),
	CONSTRAINT "market_fetch_attempts_url" CHECK(length("market_fetch_attempts"."request_url") between 9 and 2048 and substr("market_fetch_attempts"."request_url", 1, 8) = 'https://'),
	CONSTRAINT "market_fetch_attempts_evidence" CHECK(length("market_fetch_attempts"."request_evidence_sha256") = 64 and "market_fetch_attempts"."request_evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_fetch_attempts_outcome" CHECK("market_fetch_attempts"."outcome" in ('RECEIVED', 'RETRYABLE_FAILURE', 'PERMANENT_FAILURE', 'BLOCKED_BY_POLICY')),
	CONSTRAINT "market_fetch_attempts_http" CHECK("market_fetch_attempts"."http_status" is null or "market_fetch_attempts"."http_status" between 100 and 599),
	CONSTRAINT "market_fetch_attempts_error" CHECK("market_fetch_attempts"."error_code" is null or length("market_fetch_attempts"."error_code") between 3 and 80)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_fetch_attempts_run_number_unique` ON `market_fetch_attempts` (`run_id`,`attempt_number`);--> statement-breakpoint
CREATE INDEX `market_fetch_attempts_outcome_idx` ON `market_fetch_attempts` (`outcome`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `market_ingestion_runs` (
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
	CONSTRAINT "market_ingestion_runs_identity" CHECK(length("market_ingestion_runs"."request_id") between 8 and 128 and length("market_ingestion_runs"."request_payload_sha256") = 64 and "market_ingestion_runs"."request_payload_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_ingestion_runs_mode" CHECK("market_ingestion_runs"."data_mode" = 'SHADOW'),
	CONSTRAINT "market_ingestion_runs_versions" CHECK(length("market_ingestion_runs"."parser_version") between 1 and 80 and length("market_ingestion_runs"."rules_version") between 1 and 80 and ("market_ingestion_runs"."model_version" is null or length("market_ingestion_runs"."model_version") between 1 and 120)),
	CONSTRAINT "market_ingestion_runs_status" CHECK("market_ingestion_runs"."status" in ('RUNNING', 'SUCCEEDED', 'FAILED', 'QUARANTINED')),
	CONSTRAINT "market_ingestion_runs_time" CHECK("market_ingestion_runs"."started_at" >= 0 and ("market_ingestion_runs"."completed_at" is null or "market_ingestion_runs"."completed_at" >= "market_ingestion_runs"."started_at"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_ingestion_runs_request_unique` ON `market_ingestion_runs` (`source_id`,`request_id`);--> statement-breakpoint
CREATE INDEX `market_ingestion_runs_checkpoint_idx` ON `market_ingestion_runs` (`source_id`,`data_mode`,`started_at`);--> statement-breakpoint
CREATE TABLE `market_ingestion_failures` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`error_code` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`detail_json` text DEFAULT '{}' NOT NULL,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `market_ingestion_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `market_ingestion_failures_code` CHECK(length(`error_code`) between 3 and 80),
	CONSTRAINT `market_ingestion_failures_evidence` CHECK(length(`evidence_sha256`) = 64 and `evidence_sha256` not glob '*[^0-9a-f]*'),
	CONSTRAINT `market_ingestion_failures_detail` CHECK(json_valid(`detail_json`) and json_type(`detail_json`) = 'object' and length(`detail_json`) between 2 and 16384),
	CONSTRAINT `market_ingestion_failures_time` CHECK(`occurred_at` >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_ingestion_failures_run_unique` ON `market_ingestion_failures` (`run_id`);--> statement-breakpoint
CREATE INDEX `market_ingestion_failures_code_idx` ON `market_ingestion_failures` (`error_code`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `market_normalized_offers` (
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
	`created_at` integer NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `market_ingestion_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`raw_evidence_id`) REFERENCES `market_raw_evidence`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`source_id`) REFERENCES `market_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_normalized_offers_identity" CHECK(length("market_normalized_offers"."external_offer_id") between 1 and 255 and length("market_normalized_offers"."source_url") between 9 and 2048 and length(trim("market_normalized_offers"."retailer")) between 1 and 160),
	CONSTRAINT "market_normalized_offers_exact_id" CHECK(("market_normalized_offers"."gtin" is not null and length("market_normalized_offers"."gtin") between 8 and 14 and "market_normalized_offers"."gtin" not glob '*[^0-9]*') or ("market_normalized_offers"."manufacturer" is not null and length(trim("market_normalized_offers"."manufacturer")) between 1 and 120 and "market_normalized_offers"."manufacturer_sku" is not null and length("market_normalized_offers"."manufacturer_sku") between 1 and 120)),
	CONSTRAINT "market_normalized_offers_sealed" CHECK("market_normalized_offers"."package_condition" = 'FACTORY_SEALED'),
	CONSTRAINT "market_normalized_offers_pack" CHECK(typeof("market_normalized_offers"."pack_count") = 'integer' and typeof("market_normalized_offers"."rounds_per_pack") = 'integer' and typeof("market_normalized_offers"."total_rounds") = 'integer' and "market_normalized_offers"."pack_count" between 1 and 10000 and "market_normalized_offers"."rounds_per_pack" between 1 and 10000 and "market_normalized_offers"."total_rounds" = "market_normalized_offers"."pack_count" * "market_normalized_offers"."rounds_per_pack"),
	CONSTRAINT "market_normalized_offers_money" CHECK(typeof("market_normalized_offers"."item_price_cents") = 'integer' and typeof("market_normalized_offers"."mandatory_shipping_cents") = 'integer' and typeof("market_normalized_offers"."mandatory_hazmat_cents") = 'integer' and typeof("market_normalized_offers"."mandatory_handling_cents") = 'integer' and typeof("market_normalized_offers"."landed_price_cents") = 'integer' and typeof("market_normalized_offers"."landed_price_per_round_micros") = 'integer' and "market_normalized_offers"."item_price_cents" > 0 and "market_normalized_offers"."mandatory_shipping_cents" >= 0 and "market_normalized_offers"."mandatory_hazmat_cents" >= 0 and "market_normalized_offers"."mandatory_handling_cents" >= 0 and "market_normalized_offers"."landed_price_cents" = "market_normalized_offers"."item_price_cents" + "market_normalized_offers"."mandatory_shipping_cents" + "market_normalized_offers"."mandatory_hazmat_cents" + "market_normalized_offers"."mandatory_handling_cents" and "market_normalized_offers"."landed_price_per_round_micros" = CAST(("market_normalized_offers"."landed_price_cents" * 1000000 + ("market_normalized_offers"."total_rounds" / 2)) / "market_normalized_offers"."total_rounds" AS INTEGER)),
	CONSTRAINT "market_normalized_offers_landed_scope" CHECK("market_normalized_offers"."currency" = 'USD' and "market_normalized_offers"."destination_state_code" = 'AZ' and "market_normalized_offers"."mandatory_fees_confirmed" = 1),
	CONSTRAINT "market_normalized_offers_mode" CHECK("market_normalized_offers"."data_mode" = 'SHADOW'),
	CONSTRAINT "market_normalized_offers_availability" CHECK("market_normalized_offers"."availability" in ('IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN')),
	CONSTRAINT "market_normalized_offers_disposition" CHECK("market_normalized_offers"."disposition" in ('NORMALIZED', 'EXCLUDED', 'QUARANTINED')),
	CONSTRAINT "market_normalized_offers_prompt" CHECK("market_normalized_offers"."prompt_injection_status" in ('CLEAR', 'SUSPECTED', 'CONFIRMED') and ("market_normalized_offers"."prompt_injection_status" = 'CLEAR' or "market_normalized_offers"."disposition" = 'QUARANTINED')),
	CONSTRAINT "market_normalized_offers_dedupe" CHECK(length("market_normalized_offers"."dedupe_sha256") = 64 and "market_normalized_offers"."dedupe_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_normalized_offers_dedupe_unique` ON `market_normalized_offers` (`source_id`,`data_mode`,`dedupe_sha256`);--> statement-breakpoint
CREATE UNIQUE INDEX `market_normalized_offers_natural_unique` ON `market_normalized_offers` (`source_id`,`data_mode`,`external_offer_id`,`observed_at`);--> statement-breakpoint
CREATE INDEX `market_normalized_offers_mode_time_idx` ON `market_normalized_offers` (`data_mode`,`observed_at`);--> statement-breakpoint
CREATE INDEX `market_normalized_offers_review_idx` ON `market_normalized_offers` (`disposition`,`prompt_injection_status`);--> statement-breakpoint
CREATE TABLE `market_offer_exclusions` (
	`id` text PRIMARY KEY NOT NULL,
	`offer_id` text NOT NULL,
	`reason_code` text NOT NULL,
	`actor_type` text NOT NULL,
	`model_provider` text,
	`model_version` text,
	`prompt_sha256` text,
	`decided_by_member_id` text,
	`evidence_sha256` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`offer_id`) REFERENCES `market_normalized_offers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`decided_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_offer_exclusions_reason" CHECK(length("market_offer_exclusions"."reason_code") between 3 and 80),
	CONSTRAINT "market_offer_exclusions_actor" CHECK("market_offer_exclusions"."actor_type" in ('RULES', 'AI', 'HUMAN')),
	CONSTRAINT "market_offer_exclusions_provenance" CHECK(("market_offer_exclusions"."actor_type" = 'RULES' and "market_offer_exclusions"."model_provider" is null and "market_offer_exclusions"."model_version" is null and "market_offer_exclusions"."prompt_sha256" is null and "market_offer_exclusions"."decided_by_member_id" is null) or ("market_offer_exclusions"."actor_type" = 'AI' and length("market_offer_exclusions"."model_provider") between 1 and 120 and length("market_offer_exclusions"."model_version") between 1 and 120 and length("market_offer_exclusions"."prompt_sha256") = 64 and "market_offer_exclusions"."prompt_sha256" not glob '*[^0-9a-f]*' and "market_offer_exclusions"."decided_by_member_id" is null) or ("market_offer_exclusions"."actor_type" = 'HUMAN' and "market_offer_exclusions"."model_provider" is null and "market_offer_exclusions"."model_version" is null and "market_offer_exclusions"."prompt_sha256" is null and "market_offer_exclusions"."decided_by_member_id" is not null)),
	CONSTRAINT "market_offer_exclusions_evidence" CHECK(length("market_offer_exclusions"."evidence_sha256") = 64 and "market_offer_exclusions"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_offer_exclusions_reason_unique` ON `market_offer_exclusions` (`offer_id`,`reason_code`);--> statement-breakpoint
CREATE TABLE `market_product_identity_links` (
	`commerce_product_id` text PRIMARY KEY NOT NULL,
	`intelligence_product_id` text NOT NULL,
	`match_basis` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`verified_by_member_id` text NOT NULL,
	`verified_at` integer NOT NULL,
	FOREIGN KEY (`commerce_product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`intelligence_product_id`) REFERENCES `intelligence_products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`verified_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_product_identity_links_basis" CHECK("market_product_identity_links"."match_basis" = 'MANUFACTURER_SKU_PACK'),
	CONSTRAINT "market_product_identity_links_evidence" CHECK(length("market_product_identity_links"."evidence_sha256") = 64 and "market_product_identity_links"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_product_identity_links_time" CHECK("market_product_identity_links"."verified_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_product_identity_links_intelligence_unique` ON `market_product_identity_links` (`intelligence_product_id`);--> statement-breakpoint
CREATE TABLE `market_raw_evidence` (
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
	CONSTRAINT "market_raw_evidence_mode" CHECK("market_raw_evidence"."data_mode" = 'SHADOW'),
	CONSTRAINT "market_raw_evidence_media" CHECK(length("market_raw_evidence"."media_type") between 3 and 120),
	CONSTRAINT "market_raw_evidence_body" CHECK(length("market_raw_evidence"."raw_body_base64") between 1 and 8388608),
	CONSTRAINT "market_raw_evidence_hash" CHECK(length("market_raw_evidence"."content_sha256") = 64 and "market_raw_evidence"."content_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_raw_evidence_size" CHECK("market_raw_evidence"."byte_length" between 1 and 6291456)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_raw_evidence_attempt_unique` ON `market_raw_evidence` (`fetch_attempt_id`);--> statement-breakpoint
CREATE INDEX `market_raw_evidence_source_hash_idx` ON `market_raw_evidence` (`source_id`,`content_sha256`,`data_mode`);--> statement-breakpoint
CREATE INDEX `market_raw_evidence_run_idx` ON `market_raw_evidence` (`run_id`,`retrieved_at`);--> statement-breakpoint
CREATE TABLE `market_retail_observation_projections` (
	`offer_id` text PRIMARY KEY NOT NULL,
	`observation_id` text NOT NULL,
	`identity_decision_id` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`projected_at` integer NOT NULL,
	FOREIGN KEY (`offer_id`) REFERENCES `market_normalized_offers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`observation_id`) REFERENCES `retail_observations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`identity_decision_id`) REFERENCES `market_sku_identity_decisions`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_retail_observation_projection_evidence" CHECK(length("market_retail_observation_projections"."evidence_sha256") = 64 and "market_retail_observation_projections"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_retail_observation_projection_time" CHECK("market_retail_observation_projections"."projected_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_retail_observation_projection_observation_unique` ON `market_retail_observation_projections` (`observation_id`);--> statement-breakpoint
CREATE TABLE `market_sku_identity_decisions` (
	`id` text PRIMARY KEY NOT NULL,
	`offer_id` text NOT NULL,
	`decision_sequence` integer NOT NULL,
	`decision` text NOT NULL,
	`match_basis` text NOT NULL,
	`product_id` text,
	`actor_type` text NOT NULL,
	`model_provider` text,
	`model_version` text,
	`prompt_sha256` text,
	`evidence_sha256` text NOT NULL,
	`decided_by_member_id` text,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`offer_id`) REFERENCES `market_normalized_offers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `intelligence_products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`decided_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_sku_identity_decisions_sequence" CHECK("market_sku_identity_decisions"."decision_sequence" >= 1),
	CONSTRAINT "market_sku_identity_decisions_decision" CHECK("market_sku_identity_decisions"."decision" in ('PROPOSED', 'APPROVED', 'REJECTED', 'CONFLICT', 'QUARANTINED')),
	CONSTRAINT "market_sku_identity_decisions_basis" CHECK("market_sku_identity_decisions"."match_basis" in ('EXACT_GTIN', 'MANUFACTURER_SKU_PACK', 'NONE')),
	CONSTRAINT "market_sku_identity_decisions_actor" CHECK("market_sku_identity_decisions"."actor_type" in ('RULES', 'AI', 'HUMAN')),
	CONSTRAINT "market_sku_identity_decisions_approval" CHECK("market_sku_identity_decisions"."decision" <> 'APPROVED' or ("market_sku_identity_decisions"."product_id" is not null and (("market_sku_identity_decisions"."match_basis" = 'EXACT_GTIN' and (("market_sku_identity_decisions"."actor_type" = 'RULES' and "market_sku_identity_decisions"."decided_by_member_id" is null) or ("market_sku_identity_decisions"."actor_type" = 'HUMAN' and "market_sku_identity_decisions"."decided_by_member_id" is not null))) or ("market_sku_identity_decisions"."match_basis" = 'MANUFACTURER_SKU_PACK' and "market_sku_identity_decisions"."actor_type" = 'HUMAN' and "market_sku_identity_decisions"."decided_by_member_id" is not null)))),
	CONSTRAINT "market_sku_identity_decisions_ai_provenance" CHECK("market_sku_identity_decisions"."actor_type" <> 'AI' or (length("market_sku_identity_decisions"."model_provider") between 1 and 120 and length("market_sku_identity_decisions"."model_version") between 1 and 120 and length("market_sku_identity_decisions"."prompt_sha256") = 64 and "market_sku_identity_decisions"."prompt_sha256" not glob '*[^0-9a-f]*')),
	CONSTRAINT "market_sku_identity_decisions_evidence" CHECK(length("market_sku_identity_decisions"."evidence_sha256") = 64 and "market_sku_identity_decisions"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_sku_identity_decisions_sequence_unique` ON `market_sku_identity_decisions` (`offer_id`,`decision_sequence`);--> statement-breakpoint
CREATE UNIQUE INDEX `market_sku_identity_decisions_approved_unique` ON `market_sku_identity_decisions` (`offer_id`) WHERE "market_sku_identity_decisions"."decision" = 'APPROVED';--> statement-breakpoint
CREATE INDEX `market_sku_identity_decisions_product_idx` ON `market_sku_identity_decisions` (`product_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `market_snapshot_inputs` (
	`snapshot_id` text NOT NULL,
	`offer_id` text NOT NULL,
	`rights_record_id` text NOT NULL,
	`input_order` integer NOT NULL,
	`included` integer NOT NULL,
	`exclusion_reason` text,
	`rules_version` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`snapshot_id`, `offer_id`),
	FOREIGN KEY (`snapshot_id`) REFERENCES `market_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`offer_id`) REFERENCES `market_normalized_offers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`rights_record_id`) REFERENCES `market_source_rights`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_snapshot_inputs_order" CHECK("market_snapshot_inputs"."input_order" >= 1),
	CONSTRAINT "market_snapshot_inputs_included" CHECK("market_snapshot_inputs"."included" in (0, 1) and (("market_snapshot_inputs"."included" = 1 and "market_snapshot_inputs"."exclusion_reason" is null) or ("market_snapshot_inputs"."included" = 0 and length("market_snapshot_inputs"."exclusion_reason") between 3 and 80))),
	CONSTRAINT "market_snapshot_inputs_evidence" CHECK(length("market_snapshot_inputs"."evidence_sha256") = 64 and "market_snapshot_inputs"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_snapshot_inputs_order_unique` ON `market_snapshot_inputs` (`snapshot_id`,`input_order`);--> statement-breakpoint
CREATE INDEX `market_snapshot_inputs_offer_idx` ON `market_snapshot_inputs` (`offer_id`);--> statement-breakpoint
CREATE TABLE `market_snapshot_publications` (
	`snapshot_id` text PRIMARY KEY NOT NULL,
	`input_manifest_sha256` text NOT NULL,
	`input_count` integer NOT NULL,
	`included_count` integer NOT NULL,
	`source_count` integer NOT NULL,
	`eligible_source_count` integer NOT NULL,
	`rules_version` text NOT NULL,
	`published_by_member_id` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`published_at` integer NOT NULL,
	FOREIGN KEY (`snapshot_id`) REFERENCES `market_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`published_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT `market_snapshot_publications_counts` CHECK(`input_count` >= 1 and `included_count` >= 1 and `input_count` >= `included_count` and `source_count` >= `eligible_source_count` and `eligible_source_count` >= 1),
	CONSTRAINT `market_snapshot_publications_manifest` CHECK(length(`input_manifest_sha256`) = 64 and `input_manifest_sha256` not glob '*[^0-9a-f]*'),
	CONSTRAINT `market_snapshot_publications_rules` CHECK(length(`rules_version`) between 1 and 80),
	CONSTRAINT `market_snapshot_publications_evidence` CHECK(length(`evidence_sha256`) = 64 and `evidence_sha256` not glob '*[^0-9a-f]*'),
	CONSTRAINT `market_snapshot_publications_time` CHECK(`published_at` >= 0)
);
--> statement-breakpoint
CREATE INDEX `market_snapshot_publications_time_idx` ON `market_snapshot_publications` (`published_at`);--> statement-breakpoint
CREATE TABLE `market_source_checkpoints` (
	`source_id` text NOT NULL,
	`data_mode` text NOT NULL,
	`checkpoint_value` text,
	`version` integer DEFAULT 0 NOT NULL,
	`last_run_id` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`source_id`, `data_mode`),
	FOREIGN KEY (`source_id`) REFERENCES `market_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`last_run_id`) REFERENCES `market_ingestion_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_source_checkpoints_mode" CHECK("market_source_checkpoints"."data_mode" = 'SHADOW'),
	CONSTRAINT "market_source_checkpoints_value" CHECK("market_source_checkpoints"."checkpoint_value" is null or length("market_source_checkpoints"."checkpoint_value") between 1 and 2048),
	CONSTRAINT "market_source_checkpoints_version" CHECK("market_source_checkpoints"."version" >= 0 and "market_source_checkpoints"."updated_at" >= 0)
);
--> statement-breakpoint
CREATE TABLE `market_source_rights` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`decision` text NOT NULL,
	`rights_basis` text NOT NULL,
	`permitted_use` text NOT NULL,
	`effective_at` integer NOT NULL,
	`expires_at` integer,
	`terms_evidence_sha256` text NOT NULL,
	`approved_by_member_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `market_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_source_rights_decision" CHECK("market_source_rights"."decision" in ('APPROVED', 'REVOKED')),
	CONSTRAINT "market_source_rights_basis" CHECK("market_source_rights"."rights_basis" in ('LICENSED_API', 'AFFILIATE_FEED', 'DIRECT_MERCHANT', 'PARTNER_EXPORT')),
	CONSTRAINT "market_source_rights_use" CHECK("market_source_rights"."permitted_use" in ('INGEST_ONLY', 'INDEX_ELIGIBLE')),
	CONSTRAINT "market_source_rights_window" CHECK("market_source_rights"."effective_at" >= 0 and ("market_source_rights"."expires_at" is null or "market_source_rights"."expires_at" > "market_source_rights"."effective_at")),
	CONSTRAINT "market_source_rights_evidence" CHECK(length("market_source_rights"."terms_evidence_sha256") = 64 and "market_source_rights"."terms_evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_source_rights_source_effective_unique` ON `market_source_rights` (`source_id`,`effective_at`);--> statement-breakpoint
CREATE INDEX `market_source_rights_window_idx` ON `market_source_rights` (`source_id`,`effective_at`,`expires_at`);--> statement-breakpoint
CREATE TABLE `market_sources` (
	`id` text PRIMARY KEY NOT NULL,
	`display_name` text NOT NULL,
	`base_url` text NOT NULL,
	`access_method` text NOT NULL,
	`approval_status` text NOT NULL,
	`authentication_policy` text NOT NULL,
	`robots_policy` text NOT NULL,
	`rate_limit_per_minute` integer NOT NULL,
	`approved_by_member_id` text NOT NULL,
	`approval_evidence_sha256` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`approved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_sources_name" CHECK(length(trim("market_sources"."display_name")) between 2 and 120),
	CONSTRAINT "market_sources_url" CHECK(length("market_sources"."base_url") between 9 and 2048 and substr("market_sources"."base_url", 1, 8) = 'https://'),
	CONSTRAINT "market_sources_method" CHECK("market_sources"."access_method" in ('LICENSED_API', 'AFFILIATE_FEED', 'DIRECT_MERCHANT', 'PARTNER_EXPORT')),
	CONSTRAINT "market_sources_status" CHECK("market_sources"."approval_status" in ('APPROVED', 'PAUSED', 'REVOKED')),
	CONSTRAINT "market_sources_auth" CHECK("market_sources"."authentication_policy" in ('PUBLIC_ENDPOINT', 'APPROVED_CREDENTIAL')),
	CONSTRAINT "market_sources_robots" CHECK("market_sources"."robots_policy" in ('NOT_APPLICABLE', 'VERIFIED_COMPLIANT')),
	CONSTRAINT "market_sources_robots_scope" CHECK("market_sources"."authentication_policy" <> 'PUBLIC_ENDPOINT' or "market_sources"."robots_policy" = 'VERIFIED_COMPLIANT'),
	CONSTRAINT "market_sources_rate_limit" CHECK("market_sources"."rate_limit_per_minute" between 1 and 10000),
	CONSTRAINT "market_sources_evidence" CHECK(length("market_sources"."approval_evidence_sha256") = 64 and "market_sources"."approval_evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_sources_base_url_unique` ON `market_sources` (`base_url`);--> statement-breakpoint
CREATE INDEX `market_sources_status_idx` ON `market_sources` (`approval_status`,`access_method`);--> statement-breakpoint
CREATE TABLE `payout_liabilities` (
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
	CONSTRAINT "payout_liabilities_source" CHECK("payout_liabilities"."source_type" in ('EXCHANGE_TRADE', 'BUYBACK') and length("payout_liabilities"."source_id") between 1 and 128),
	CONSTRAINT "payout_liabilities_beneficiary" CHECK("payout_liabilities"."beneficiary_kind" in ('MEMBER', 'DEALER') and length("payout_liabilities"."beneficiary_reference") between 1 and 180 and (("payout_liabilities"."beneficiary_kind" = 'MEMBER' and "payout_liabilities"."beneficiary_member_id" is not null) or ("payout_liabilities"."beneficiary_kind" = 'DEALER' and "payout_liabilities"."beneficiary_member_id" is null))),
	CONSTRAINT "payout_liabilities_money" CHECK("payout_liabilities"."gross_amount_cents" > 0 and "payout_liabilities"."commission_cents" >= 0 and "payout_liabilities"."payment_cost_cents" >= 0 and "payout_liabilities"."tax_cents" >= 0 and "payout_liabilities"."handling_cents" >= 0 and "payout_liabilities"."amount_cents" = "payout_liabilities"."gross_amount_cents" - "payout_liabilities"."commission_cents" and "payout_liabilities"."amount_cents" > 0 and ("payout_liabilities"."buyer_amount_cents" is null or "payout_liabilities"."buyer_amount_cents" >= "payout_liabilities"."gross_amount_cents") and "payout_liabilities"."currency" = 'USD'),
	CONSTRAINT "payout_liabilities_exchange_money" CHECK("payout_liabilities"."source_type" <> 'EXCHANGE_TRADE' or ("payout_liabilities"."buyer_amount_cents" = "payout_liabilities"."gross_amount_cents" + "payout_liabilities"."payment_cost_cents" + "payout_liabilities"."tax_cents" + "payout_liabilities"."handling_cents" and "payout_liabilities"."commission_cents" = CAST(("payout_liabilities"."gross_amount_cents" * 300 + 5000) / 10000 AS INTEGER))),
	CONSTRAINT "payout_liabilities_buyback_money" CHECK("payout_liabilities"."source_type" <> 'BUYBACK' or ("payout_liabilities"."buyer_amount_cents" is null and "payout_liabilities"."commission_cents" = 0 and "payout_liabilities"."payment_cost_cents" = 0 and "payout_liabilities"."tax_cents" = 0 and "payout_liabilities"."handling_cents" = 0)),
	CONSTRAINT "payout_liabilities_runtime" CHECK("payout_liabilities"."runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION')),
	CONSTRAINT "payout_liabilities_status" CHECK("payout_liabilities"."status" in ('RECORDED', 'APPROVED', 'RELEASE_PENDING', 'RELEASED', 'CANCELLED', 'MANUAL_REVIEW')),
	CONSTRAINT "payout_liabilities_command_shape" CHECK("payout_liabilities"."status" not in ('RELEASE_PENDING', 'RELEASED') or "payout_liabilities"."payout_command_id" is not null),
	CONSTRAINT "payout_liabilities_evidence" CHECK(length("payout_liabilities"."evidence_sha256") = 64 and "payout_liabilities"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "payout_liabilities_time" CHECK("payout_liabilities"."created_at" >= 0 and "payout_liabilities"."updated_at" >= "payout_liabilities"."created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payout_liabilities_source_unique` ON `payout_liabilities` (`source_type`,`source_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `payout_liabilities_payout_command_unique` ON `payout_liabilities` (`payout_command_id`) WHERE `payout_command_id` IS NOT NULL;--> statement-breakpoint
CREATE INDEX `payout_liabilities_status_idx` ON `payout_liabilities` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `payout_liabilities_beneficiary_idx` ON `payout_liabilities` (`beneficiary_member_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_buyback_cash_release_aggregate_unique` ON `workflow_commands` (`aggregate_id`) WHERE `workflow_type` = 'BUYBACK_SETTLEMENT' AND `command_type` = 'BUYBACK_CASH_RELEASE';--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_payout_create_aggregate_unique` ON `workflow_commands` (`aggregate_id`) WHERE `workflow_type` = 'MEMBER_PAYOUT' AND `command_type` = 'PAYOUT_CREATE';--> statement-breakpoint
CREATE TABLE `provider_webhook_raw_evidence` (
	`id` text PRIMARY KEY NOT NULL,
	`inbox_id` text NOT NULL,
	`provider_key` text NOT NULL,
	`external_event_id` text NOT NULL,
	`raw_body_sha256` text NOT NULL,
	`raw_body_byte_length` integer NOT NULL,
	`signature_header_sha256` text NOT NULL,
	`verifier_version` text NOT NULL,
	`verified_event_sha256` text NOT NULL,
	`received_at` integer NOT NULL,
	FOREIGN KEY (`inbox_id`) REFERENCES `integration_webhook_inbox`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "provider_webhook_provider" CHECK("provider_webhook_raw_evidence"."provider_key" in ('IDENTITY', 'PAYMENTS', 'WAREHOUSE', 'CARRIER', 'NOTIFICATIONS', 'PAYOUTS')),
	CONSTRAINT "provider_webhook_event" CHECK(length("provider_webhook_raw_evidence"."external_event_id") between 1 and 255),
	CONSTRAINT "provider_webhook_raw_body" CHECK("provider_webhook_raw_evidence"."raw_body_byte_length" between 2 and 2097152),
	CONSTRAINT "provider_webhook_hashes" CHECK(length("provider_webhook_raw_evidence"."raw_body_sha256") = 64 and "provider_webhook_raw_evidence"."raw_body_sha256" not glob '*[^0-9a-f]*' and length("provider_webhook_raw_evidence"."signature_header_sha256") = 64 and "provider_webhook_raw_evidence"."signature_header_sha256" not glob '*[^0-9a-f]*' and length("provider_webhook_raw_evidence"."verified_event_sha256") = 64 and "provider_webhook_raw_evidence"."verified_event_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "provider_webhook_verifier" CHECK(length("provider_webhook_raw_evidence"."verifier_version") between 1 and 120),
	CONSTRAINT "provider_webhook_time" CHECK("provider_webhook_raw_evidence"."received_at" >= 0)
);
--> statement-breakpoint
CREATE INDEX `provider_webhook_raw_inbox_idx` ON `provider_webhook_raw_evidence` (`inbox_id`,`received_at`);--> statement-breakpoint
CREATE INDEX `provider_webhook_raw_body_idx` ON `provider_webhook_raw_evidence` (`raw_body_sha256`,`signature_header_sha256`);--> statement-breakpoint
CREATE TABLE `provider_webhook_rejections` (
	`id` text PRIMARY KEY NOT NULL,
	`provider_key` text NOT NULL,
	`raw_body_sha256` text NOT NULL,
	`raw_body_byte_length` integer NOT NULL,
	`signature_header_sha256` text NOT NULL,
	`verifier_version` text NOT NULL,
	`verification_evidence_sha256` text NOT NULL,
	`error_code` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`received_at` integer NOT NULL,
	CONSTRAINT "provider_webhook_rejections_provider" CHECK(`provider_key` in ('IDENTITY', 'PAYMENTS', 'WAREHOUSE', 'CARRIER', 'NOTIFICATIONS', 'PAYOUTS')),
	CONSTRAINT "provider_webhook_rejections_raw" CHECK(`raw_body_byte_length` between 2 and 2097152),
	CONSTRAINT "provider_webhook_rejections_hashes" CHECK(length(`raw_body_sha256`) = 64 and `raw_body_sha256` not glob '*[^0-9a-f]*' and length(`signature_header_sha256`) = 64 and `signature_header_sha256` not glob '*[^0-9a-f]*' and length(`verification_evidence_sha256`) = 64 and `verification_evidence_sha256` not glob '*[^0-9a-f]*' and length(`evidence_sha256`) = 64 and `evidence_sha256` not glob '*[^0-9a-f]*'),
	CONSTRAINT "provider_webhook_rejections_verifier" CHECK(length(`verifier_version`) between 1 and 120),
	CONSTRAINT "provider_webhook_rejections_error" CHECK(length(`error_code`) between 3 and 80),
	CONSTRAINT "provider_webhook_rejections_time" CHECK(`received_at` >= 0)
);
--> statement-breakpoint
CREATE INDEX `provider_webhook_rejections_raw_idx` ON `provider_webhook_rejections` (`provider_key`,`raw_body_sha256`,`received_at`);--> statement-breakpoint
CREATE INDEX `provider_webhook_rejections_error_idx` ON `provider_webhook_rejections` (`error_code`,`received_at`);--> statement-breakpoint
CREATE TABLE `workflow_webhook_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`inbox_id` text NOT NULL,
	`raw_evidence_id` text NOT NULL,
	`command_id` text,
	`delivery_sequence` integer,
	`expected_command_status` text,
	`incoming_event_type` text NOT NULL,
	`incoming_correlation_key` text,
	`incoming_payload_sha256` text NOT NULL,
	`outcome_evidence_sha256` text NOT NULL,
	`resolution` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`inbox_id`) REFERENCES `integration_webhook_inbox`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`raw_evidence_id`) REFERENCES `provider_webhook_raw_evidence`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "workflow_webhook_deliveries_sequence" CHECK("workflow_webhook_deliveries"."delivery_sequence" is null or "workflow_webhook_deliveries"."delivery_sequence" > 0),
	CONSTRAINT "workflow_webhook_deliveries_incoming" CHECK(length(`incoming_event_type`) between 1 and 120 and (`incoming_correlation_key` is null or length(`incoming_correlation_key`) between 3 and 180) and length(`incoming_payload_sha256`) = 64 and `incoming_payload_sha256` not glob '*[^0-9a-f]*' and length(`outcome_evidence_sha256`) = 64 and `outcome_evidence_sha256` not glob '*[^0-9a-f]*'),
	CONSTRAINT "workflow_webhook_deliveries_status" CHECK("workflow_webhook_deliveries"."expected_command_status" is null or "workflow_webhook_deliveries"."expected_command_status" in ('PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT', 'RECONCILIATION_REQUIRED', 'SUCCEEDED', 'REJECTED', 'DEAD_LETTER', 'CANCELLED')),
	CONSTRAINT "workflow_webhook_deliveries_resolution" CHECK("workflow_webhook_deliveries"."resolution" in ('READY', 'WAITING_PREDECESSOR', 'DUPLICATE', 'CONFLICT', 'APPLIED', 'RECONCILIATION_REQUIRED')),
	CONSTRAINT "workflow_webhook_deliveries_evidence" CHECK(length("workflow_webhook_deliveries"."evidence_sha256") = 64 and "workflow_webhook_deliveries"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_webhook_deliveries_raw_unique` ON `workflow_webhook_deliveries` (`raw_evidence_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_webhook_deliveries_primary_unique` ON `workflow_webhook_deliveries` (`inbox_id`) WHERE `resolution` IN ('READY', 'WAITING_PREDECESSOR', 'RECONCILIATION_REQUIRED');--> statement-breakpoint
CREATE INDEX `workflow_webhook_deliveries_inbox_idx` ON `workflow_webhook_deliveries` (`inbox_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `workflow_webhook_deliveries_command_idx` ON `workflow_webhook_deliveries` (`command_id`,`delivery_sequence`);--> statement-breakpoint
CREATE INDEX `workflow_webhook_deliveries_resolution_idx` ON `workflow_webhook_deliveries` (`resolution`,`created_at`);--> statement-breakpoint
CREATE TABLE `workflow_webhook_resolution_events` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`delivery_id` text NOT NULL,
	`inbox_id` text NOT NULL,
	`command_id` text,
	`provider_outcome_id` text,
	`resolution` text NOT NULL,
	`delivery_sequence` integer,
	`outcome_evidence_sha256` text NOT NULL,
	`projection_token` text,
	`evidence_sha256` text NOT NULL,
	`detail_json` text DEFAULT '{}' NOT NULL,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`delivery_id`) REFERENCES `workflow_webhook_deliveries`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`inbox_id`) REFERENCES `integration_webhook_inbox`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`provider_outcome_id`) REFERENCES `workflow_provider_outcomes`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "workflow_webhook_resolution_kind" CHECK(`resolution` in ('OBSERVED', 'APPLIED', 'DUPLICATE', 'CONFLICT', 'RECONCILIATION_REQUIRED')),
	CONSTRAINT "workflow_webhook_resolution_sequence" CHECK(`delivery_sequence` is null or `delivery_sequence` > 0),
	CONSTRAINT "workflow_webhook_resolution_hashes" CHECK(length(`outcome_evidence_sha256`) = 64 and `outcome_evidence_sha256` not glob '*[^0-9a-f]*' and length(`evidence_sha256`) = 64 and `evidence_sha256` not glob '*[^0-9a-f]*'),
	CONSTRAINT "workflow_webhook_resolution_projection" CHECK((`resolution` = 'APPLIED' and length(`projection_token`) between 3 and 255) or (`resolution` <> 'APPLIED' and `projection_token` is null)),
	CONSTRAINT "workflow_webhook_resolution_detail" CHECK(json_valid(`detail_json`) and json_type(`detail_json`) = 'object' and length(`detail_json`) between 2 and 16384),
	CONSTRAINT "workflow_webhook_resolution_time" CHECK(`occurred_at` >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_webhook_resolution_events_id_unique` ON `workflow_webhook_resolution_events` (`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_webhook_resolution_events_terminal_unique` ON `workflow_webhook_resolution_events` (`delivery_id`) WHERE `resolution` IN ('APPLIED', 'DUPLICATE', 'CONFLICT', 'RECONCILIATION_REQUIRED');--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_webhook_resolution_events_observed_unique` ON `workflow_webhook_resolution_events` (`delivery_id`) WHERE `resolution` = 'OBSERVED';--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_webhook_resolution_events_command_sequence_unique` ON `workflow_webhook_resolution_events` (`command_id`,`delivery_sequence`) WHERE `resolution` IN ('OBSERVED', 'APPLIED') AND `delivery_sequence` IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_webhook_resolution_events_command_applied_unique` ON `workflow_webhook_resolution_events` (`command_id`) WHERE `resolution` = 'APPLIED';--> statement-breakpoint
CREATE INDEX `workflow_webhook_resolution_events_status_idx` ON `workflow_webhook_resolution_events` (`resolution`,`occurred_at`);--> statement-breakpoint
DROP INDEX `market_outlooks_product_unique`;--> statement-breakpoint
CREATE UNIQUE INDEX `market_outlooks_product_mode_generated_unique` ON `market_outlooks` (`product_id`,`data_mode`,`generated_at`);--> statement-breakpoint
ALTER TABLE `commerce_quotes` ADD COLUMN `runtime_mode` text NOT NULL DEFAULT 'DEMO'
  CHECK (`runtime_mode` in ('DEMO', 'PILOT', 'PRODUCTION'));--> statement-breakpoint
ALTER TABLE `commerce_quotes` ADD COLUMN `signed_payload_json` text;--> statement-breakpoint
ALTER TABLE `commerce_quotes` ADD COLUMN `signed_payload_sha256` text;--> statement-breakpoint
ALTER TABLE `commerce_quotes` ADD COLUMN `signature_sha256` text;--> statement-breakpoint
ALTER TABLE `commerce_quotes` ADD COLUMN `signing_key_id` text;--> statement-breakpoint
ALTER TABLE `commerce_quotes` ADD COLUMN `signed_at` integer;--> statement-breakpoint
ALTER TABLE `commerce_quotes` ADD COLUMN `eligibility_evidence_sha256` text;--> statement-breakpoint
ALTER TABLE `market_snapshots` ADD COLUMN `input_manifest_sha256` text
  CHECK (`input_manifest_sha256` is null or (length(`input_manifest_sha256`) = 64 and `input_manifest_sha256` not glob '*[^0-9a-f]*'));--> statement-breakpoint
ALTER TABLE `retail_observations` ADD COLUMN `data_mode` text NOT NULL DEFAULT 'SEEDED_DEMO'
  CHECK (`data_mode` in ('SEEDED_DEMO', 'SHADOW', 'LIVE'));
--> statement-breakpoint
INSERT OR IGNORE INTO `audit_events` (
  `id`, `request_id`, `actor_member_id`, `actor_type`, `action`,
  `entity_type`, `entity_id`, `outcome`, `detail_json`
)
SELECT 'v17-unsigned-quote:' || quote.id,
  'v18-migration:' || quote.id,
  NULL, 'SYSTEM', 'V17_UNSIGNED_QUOTE_IMPORTED',
  'commerce_quote', quote.id, 'SUCCEEDED',
  json_object('migration', 'V18', 'preservedWithoutReplay', json('true'))
FROM `commerce_quotes` quote
WHERE quote.runtime_mode = 'DEMO'
  AND quote.signed_payload_json IS NULL
  AND quote.signed_payload_sha256 IS NULL
  AND quote.signature_sha256 IS NULL
  AND quote.signing_key_id IS NULL
  AND quote.signed_at IS NULL
  AND quote.eligibility_evidence_sha256 IS NULL;
--> statement-breakpoint
CREATE TRIGGER `audit_events_v17_unsigned_quote_marker_sealed`
BEFORE INSERT ON `audit_events`
WHEN NEW.action = 'V17_UNSIGNED_QUOTE_IMPORTED'
BEGIN SELECT RAISE(ABORT, 'V17 unsigned quote migration markers are sealed'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_signature_insert`
BEFORE INSERT ON `commerce_quotes`
WHEN COALESCE((
  (NEW.signed_payload_json is null and NEW.signed_payload_sha256 is null
    and NEW.signature_sha256 is null and NEW.signing_key_id is null
    and NEW.signed_at is null and NEW.eligibility_evidence_sha256 is null
    and NEW.runtime_mode = 'DEMO'
    and exists (
      select 1 from audit_events marker
      where marker.action = 'V17_UNSIGNED_QUOTE_IMPORTED'
        and marker.entity_type = 'commerce_quote'
        and marker.entity_id = NEW.id
        and marker.outcome = 'SUCCEEDED'
    ))
  or (json_valid(NEW.signed_payload_json) and json_type(NEW.signed_payload_json) = 'object'
    and length(NEW.signed_payload_json) between 2 and 8192
    and length(NEW.signed_payload_sha256) = 64 and NEW.signed_payload_sha256 not glob '*[^0-9a-f]*'
    and length(NEW.signature_sha256) = 64 and NEW.signature_sha256 not glob '*[^0-9a-f]*'
    and length(NEW.signing_key_id) between 3 and 80
    and NEW.signed_at >= 0
    and length(NEW.eligibility_evidence_sha256) = 64 and NEW.eligibility_evidence_sha256 not glob '*[^0-9a-f]*')
), 0) = 0
BEGIN SELECT RAISE(ABORT, 'quote signature evidence is incomplete'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_signature_update`
BEFORE UPDATE ON `commerce_quotes`
WHEN COALESCE((
  (NEW.signed_payload_json is null and NEW.signed_payload_sha256 is null
    and NEW.signature_sha256 is null and NEW.signing_key_id is null
    and NEW.signed_at is null and NEW.eligibility_evidence_sha256 is null
    and NEW.runtime_mode = 'DEMO'
    and exists (
      select 1 from audit_events marker
      where marker.action = 'V17_UNSIGNED_QUOTE_IMPORTED'
        and marker.entity_type = 'commerce_quote'
        and marker.entity_id = NEW.id
        and marker.outcome = 'SUCCEEDED'
    ))
  or (json_valid(NEW.signed_payload_json) and json_type(NEW.signed_payload_json) = 'object'
    and length(NEW.signed_payload_json) between 2 and 8192
    and length(NEW.signed_payload_sha256) = 64 and NEW.signed_payload_sha256 not glob '*[^0-9a-f]*'
    and length(NEW.signature_sha256) = 64 and NEW.signature_sha256 not glob '*[^0-9a-f]*'
    and length(NEW.signing_key_id) between 3 and 80
    and NEW.signed_at >= 0
    and length(NEW.eligibility_evidence_sha256) = 64 and NEW.eligibility_evidence_sha256 not glob '*[^0-9a-f]*')
), 0) = 0
BEGIN SELECT RAISE(ABORT, 'quote signature evidence is incomplete'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_v17_unsigned_no_delete`
BEFORE DELETE ON `commerce_quotes`
WHEN EXISTS (
  SELECT 1 FROM audit_events marker
  WHERE marker.action = 'V17_UNSIGNED_QUOTE_IMPORTED'
    AND marker.entity_type = 'commerce_quote'
    AND marker.entity_id = OLD.id
    AND marker.outcome = 'SUCCEEDED'
)
BEGIN SELECT RAISE(ABORT, 'V17 unsigned quotes are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_identity_immutable`
BEFORE UPDATE ON `commerce_quotes`
WHEN NEW.id is not OLD.id
  or NEW.member_id is not OLD.member_id
  or NEW.product_id is not OLD.product_id
  or NEW.merchant_id is not OLD.merchant_id
  or NEW.client_request_id is not OLD.client_request_id
  or NEW.quantity is not OLD.quantity
  or NEW.fulfillment is not OLD.fulfillment
  or NEW.unit_price_cents is not OLD.unit_price_cents
  or NEW.subtotal_cents is not OLD.subtotal_cents
  or NEW.market_reference_cents is not OLD.market_reference_cents
  or NEW.expires_at is not OLD.expires_at
  or NEW.runtime_mode is not OLD.runtime_mode
  or NEW.signed_payload_json is not OLD.signed_payload_json
  or NEW.signed_payload_sha256 is not OLD.signed_payload_sha256
  or NEW.signature_sha256 is not OLD.signature_sha256
  or NEW.signing_key_id is not OLD.signing_key_id
  or NEW.signed_at is not OLD.signed_at
  or NEW.eligibility_evidence_sha256 is not OLD.eligibility_evidence_sha256
  or NEW.created_at is not OLD.created_at
BEGIN SELECT RAISE(ABORT, 'quote identity and signed evidence are immutable'); END;
--> statement-breakpoint
INSERT INTO exchange_settlement_states (
  trade_id, state, authorization_command_id, authorization_reference,
  legacy_imported, updated_at
)
SELECT trade.id, 'AUTHORIZATION_PENDING', command.id, NULL, 0,
  MAX(0, command.updated_at)
FROM exchange_trades trade
JOIN workflow_commands command
  ON command.workflow_type = 'EXCHANGE_TRADE'
  AND command.aggregate_id = trade.id
  AND command.command_type = 'PAYMENT_AUTHORIZE'
WHERE trade.runtime_mode <> 'DEMO'
  AND trade.status = 'PROCESSING'
  AND command.status IN ('PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT')
  AND command.id = (
    SELECT candidate.id
    FROM workflow_commands candidate
    WHERE candidate.workflow_type = 'EXCHANGE_TRADE'
      AND candidate.aggregate_id = trade.id
      AND candidate.command_type = 'PAYMENT_AUTHORIZE'
      AND candidate.status IN ('PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT')
    ORDER BY candidate.created_at DESC, candidate.id DESC
    LIMIT 1
  )
  AND NOT EXISTS (
    SELECT 1 FROM exchange_settlement_states settlement
    WHERE settlement.trade_id = trade.id
  );
--> statement-breakpoint
INSERT INTO exchange_settlement_states (
  trade_id, state, authorization_reference, legacy_imported, updated_at
)
SELECT trade.id, 'LEGACY_PRE_V18', NULL, 1,
  MAX(0, CAST(strftime('%s', trade.updated_at) AS INTEGER))
FROM exchange_trades trade
WHERE NOT EXISTS (
  SELECT 1 FROM exchange_settlement_states settlement
  WHERE settlement.trade_id = trade.id
);
--> statement-breakpoint
CREATE TRIGGER `market_sources_approval_binding`
BEFORE INSERT ON `market_sources`
WHEN NOT EXISTS (
  SELECT 1 FROM team_members approver
  WHERE approver.id = NEW.approved_by_member_id
    AND approver.role = 'OPERATIONS'
    AND approver.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'market source approval requires an active operations member'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sources_no_update`
BEFORE UPDATE ON `market_sources`
BEGIN SELECT RAISE(ABORT, 'market sources are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sources_no_delete`
BEFORE DELETE ON `market_sources`
BEGIN SELECT RAISE(ABORT, 'market sources are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_rights_no_update`
BEFORE UPDATE ON `market_source_rights`
BEGIN SELECT RAISE(ABORT, 'market source rights are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_rights_approval_binding`
BEFORE INSERT ON `market_source_rights`
WHEN NOT EXISTS (
  SELECT 1 FROM team_members approver
  WHERE approver.id = NEW.approved_by_member_id
    AND approver.role = 'OPERATIONS'
    AND approver.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'market source rights approval requires an active operations member'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_rights_no_delete`
BEFORE DELETE ON `market_source_rights`
BEGIN SELECT RAISE(ABORT, 'market source rights are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_ingestion_runs_binding`
BEFORE INSERT ON `market_ingestion_runs`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_sources source
  JOIN market_source_rights rights ON rights.id = NEW.rights_record_id
  WHERE source.id = NEW.source_id
    AND source.approval_status = 'APPROVED'
    AND source.access_method = rights.rights_basis
    AND rights.source_id = source.id
    AND rights.decision = 'APPROVED'
    AND rights.effective_at <= NEW.started_at
    AND (rights.expires_at IS NULL OR rights.expires_at > NEW.started_at)
    AND rights.effective_at = (
      SELECT MAX(candidate.effective_at)
      FROM market_source_rights candidate
      WHERE candidate.source_id = source.id
        AND candidate.effective_at <= NEW.started_at
    )
    AND NEW.status = 'RUNNING'
    AND NEW.completed_at IS NULL
    AND NEW.checkpoint_after IS NULL
)
BEGIN SELECT RAISE(ABORT, 'ingestion run lacks the latest effective approved source rights'); END;
--> statement-breakpoint
CREATE TRIGGER `market_ingestion_runs_immutable_identity`
BEFORE UPDATE ON `market_ingestion_runs`
WHEN NEW.id IS NOT OLD.id
  OR NEW.source_id IS NOT OLD.source_id
  OR NEW.rights_record_id IS NOT OLD.rights_record_id
  OR NEW.request_id IS NOT OLD.request_id
  OR NEW.request_payload_sha256 IS NOT OLD.request_payload_sha256
  OR NEW.data_mode IS NOT OLD.data_mode
  OR NEW.checkpoint_before IS NOT OLD.checkpoint_before
  OR NEW.parser_version IS NOT OLD.parser_version
  OR NEW.rules_version IS NOT OLD.rules_version
  OR NEW.model_version IS NOT OLD.model_version
  OR NEW.started_at IS NOT OLD.started_at
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'ingestion run identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_ingestion_runs_status_transition`
BEFORE UPDATE ON `market_ingestion_runs`
WHEN NOT (
  OLD.status = 'RUNNING'
  AND NEW.status IN ('SUCCEEDED', 'FAILED', 'QUARANTINED')
  AND NEW.completed_at IS NOT NULL
  AND NEW.completed_at >= OLD.started_at
  AND ((NEW.status = 'SUCCEEDED') OR NEW.checkpoint_after IS NULL)
)
BEGIN SELECT RAISE(ABORT, 'illegal ingestion run transition'); END;
--> statement-breakpoint
CREATE TRIGGER `market_ingestion_runs_no_delete`
BEFORE DELETE ON `market_ingestion_runs`
BEGIN SELECT RAISE(ABORT, 'ingestion runs cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `market_ingestion_failures_binding`
BEFORE INSERT ON `market_ingestion_failures`
WHEN NOT EXISTS (
  SELECT 1 FROM market_ingestion_runs run
  WHERE run.id = NEW.run_id
    AND run.status IN ('FAILED', 'QUARANTINED')
    AND run.completed_at IS NOT NULL
    AND NEW.occurred_at >= run.completed_at
)
BEGIN SELECT RAISE(ABORT, 'ingestion failure is not bound to a terminal failed run'); END;
--> statement-breakpoint
CREATE TRIGGER `market_ingestion_failures_no_update`
BEFORE UPDATE ON `market_ingestion_failures`
BEGIN SELECT RAISE(ABORT, 'ingestion failures are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_ingestion_failures_no_delete`
BEFORE DELETE ON `market_ingestion_failures`
BEGIN SELECT RAISE(ABORT, 'ingestion failures are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_fetch_attempts_binding`
BEFORE INSERT ON `market_fetch_attempts`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_ingestion_runs run
  JOIN market_sources source ON source.id = run.source_id
  WHERE run.id = NEW.run_id
    AND run.status = 'RUNNING'
    AND NEW.occurred_at >= run.started_at
    AND (
      NEW.request_url = rtrim(source.base_url, '/')
      OR substr(NEW.request_url, 1, length(rtrim(source.base_url, '/')) + 1)
        = rtrim(source.base_url, '/') || '/'
    )
    AND (
      (NEW.outcome = 'RECEIVED' AND NEW.http_status BETWEEN 200 AND 299 AND NEW.error_code IS NULL)
      OR (NEW.outcome <> 'RECEIVED' AND NEW.error_code IS NOT NULL)
    )
)
BEGIN SELECT RAISE(ABORT, 'fetch attempt is outside the approved run or source scope'); END;
--> statement-breakpoint
CREATE TRIGGER `market_fetch_attempts_no_update`
BEFORE UPDATE ON `market_fetch_attempts`
BEGIN SELECT RAISE(ABORT, 'market fetch attempts are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_fetch_attempts_no_delete`
BEFORE DELETE ON `market_fetch_attempts`
BEGIN SELECT RAISE(ABORT, 'market fetch attempts are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_raw_evidence_binding`
BEFORE INSERT ON `market_raw_evidence`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_ingestion_runs run
  JOIN market_fetch_attempts attempt ON attempt.run_id = run.id
  WHERE run.id = NEW.run_id
    AND attempt.id = NEW.fetch_attempt_id
    AND run.status = 'RUNNING'
    AND run.completed_at IS NULL
    AND run.source_id = NEW.source_id
    AND run.data_mode = NEW.data_mode
    AND attempt.outcome = 'RECEIVED'
    AND NEW.retrieved_at >= attempt.occurred_at
)
BEGIN SELECT RAISE(ABORT, 'raw market evidence is not bound to a received fetch attempt'); END;
--> statement-breakpoint
CREATE TRIGGER `market_raw_evidence_no_update`
BEFORE UPDATE ON `market_raw_evidence`
BEGIN SELECT RAISE(ABORT, 'raw market evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_raw_evidence_no_delete`
BEFORE DELETE ON `market_raw_evidence`
BEGIN SELECT RAISE(ABORT, 'raw market evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_normalized_offers_binding`
BEFORE INSERT ON `market_normalized_offers`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_ingestion_runs run
  JOIN market_raw_evidence raw ON raw.run_id = run.id
  JOIN market_sources source ON source.id = run.source_id
  WHERE run.id = NEW.run_id
    AND run.status = 'RUNNING'
    AND run.completed_at IS NULL
    AND raw.id = NEW.raw_evidence_id
    AND raw.source_id = NEW.source_id
    AND raw.data_mode = NEW.data_mode
    AND run.source_id = NEW.source_id
    AND run.data_mode = NEW.data_mode
    AND run.parser_version = NEW.parser_version
    AND run.rules_version = NEW.rules_version
    AND run.model_version IS NEW.model_version
    AND raw.retrieved_at <= NEW.created_at
    AND NEW.observed_at <= NEW.created_at
    AND (
      NEW.source_url = rtrim(source.base_url, '/')
      OR substr(NEW.source_url, 1, length(rtrim(source.base_url, '/')) + 1)
        = rtrim(source.base_url, '/') || '/'
    )
)
BEGIN SELECT RAISE(ABORT, 'normalized offer is not bound to prior raw evidence'); END;
--> statement-breakpoint
CREATE TRIGGER `market_normalized_offers_no_update`
BEFORE UPDATE ON `market_normalized_offers`
BEGIN SELECT RAISE(ABORT, 'normalized market offers are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_normalized_offers_no_delete`
BEFORE DELETE ON `market_normalized_offers`
BEGIN SELECT RAISE(ABORT, 'normalized market offers are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sku_identity_decisions_binding`
BEFORE INSERT ON `market_sku_identity_decisions`
WHEN NEW.decision_sequence <> COALESCE((
    SELECT MAX(prior.decision_sequence) + 1
    FROM market_sku_identity_decisions prior
    WHERE prior.offer_id = NEW.offer_id
  ), 1)
  OR (NEW.decision = 'APPROVED' AND NOT EXISTS (
    SELECT 1
    FROM market_normalized_offers offer
    JOIN intelligence_products product ON product.id = NEW.product_id
    WHERE offer.id = NEW.offer_id
      AND offer.disposition = 'NORMALIZED'
      AND offer.prompt_injection_status = 'CLEAR'
      AND product.status = 'ACTIVE'
      AND offer.rounds_per_pack = product.rounds_per_box
      AND (
        (NEW.match_basis = 'EXACT_GTIN'
          AND offer.gtin = product.gtin
          AND NEW.actor_type IN ('RULES', 'HUMAN'))
        OR (NEW.match_basis = 'MANUFACTURER_SKU_PACK'
          AND lower(trim(offer.manufacturer)) = lower(trim(product.manufacturer))
          AND offer.manufacturer_sku = product.manufacturer_sku
          AND NEW.actor_type = 'HUMAN'
          AND NEW.decided_by_member_id IS NOT NULL)
      )
  ))
BEGIN SELECT RAISE(ABORT, 'SKU decision is not chronological or exact'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sku_identity_decisions_no_update`
BEFORE UPDATE ON `market_sku_identity_decisions`
BEGIN SELECT RAISE(ABORT, 'SKU identity decisions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_sku_identity_decisions_no_delete`
BEFORE DELETE ON `market_sku_identity_decisions`
BEGIN SELECT RAISE(ABORT, 'SKU identity decisions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_offer_exclusions_binding`
BEFORE INSERT ON `market_offer_exclusions`
WHEN NOT EXISTS (
  SELECT 1 FROM market_normalized_offers offer
  WHERE offer.id = NEW.offer_id
    AND offer.disposition IN ('EXCLUDED', 'QUARANTINED')
)
BEGIN SELECT RAISE(ABORT, 'offer exclusion is not bound to an excluded or quarantined offer'); END;
--> statement-breakpoint
CREATE TRIGGER `market_offer_exclusions_no_update`
BEFORE UPDATE ON `market_offer_exclusions`
BEGIN SELECT RAISE(ABORT, 'market offer exclusions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_offer_exclusions_no_delete`
BEFORE DELETE ON `market_offer_exclusions`
BEGIN SELECT RAISE(ABORT, 'market offer exclusions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_product_identity_links_binding`
BEFORE INSERT ON `market_product_identity_links`
WHEN NOT EXISTS (
  SELECT 1
  FROM products commerce
  JOIN intelligence_products intelligence ON intelligence.id = NEW.intelligence_product_id
  WHERE commerce.id = NEW.commerce_product_id
    AND lower(trim(commerce.manufacturer)) = lower(trim(intelligence.manufacturer))
    AND commerce.mpn = intelligence.manufacturer_sku
    AND commerce.pack_size = intelligence.rounds_per_box
    AND commerce.status = 'ACTIVE'
    AND intelligence.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'commerce and intelligence product identities do not match exactly'); END;
--> statement-breakpoint
CREATE TRIGGER `market_product_identity_links_no_update`
BEFORE UPDATE ON `market_product_identity_links`
BEGIN SELECT RAISE(ABORT, 'market product identity links are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_product_identity_links_no_delete`
BEFORE DELETE ON `market_product_identity_links`
BEGIN SELECT RAISE(ABORT, 'market product identity links are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_retail_observation_projections_binding`
BEFORE INSERT ON `market_retail_observation_projections`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_normalized_offers offer
  JOIN market_sku_identity_decisions decision
    ON decision.id = NEW.identity_decision_id
    AND decision.offer_id = offer.id
  JOIN retail_observations observation ON observation.id = NEW.observation_id
  WHERE offer.id = NEW.offer_id
    AND offer.disposition = 'NORMALIZED'
    AND offer.prompt_injection_status = 'CLEAR'
    AND decision.decision = 'APPROVED'
    AND observation.data_mode = 'SHADOW'
    AND observation.product_id = decision.product_id
    AND observation.source_id = offer.source_id
    AND observation.source_url = offer.source_url
    AND observation.retailer = offer.retailer
    AND observation.pack_rounds = offer.total_rounds
    AND observation.capture_hash = offer.dedupe_sha256
    AND observation.listed_price_cents + COALESCE(observation.shipping_price_cents, 0)
      = offer.landed_price_cents
)
BEGIN SELECT RAISE(ABORT, 'retail observation projection lacks exact offer and SKU provenance'); END;
--> statement-breakpoint
CREATE TRIGGER `market_retail_observation_projections_no_update`
BEFORE UPDATE ON `market_retail_observation_projections`
BEGIN SELECT RAISE(ABORT, 'retail observation projections are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_retail_observation_projections_no_delete`
BEFORE DELETE ON `market_retail_observation_projections`
BEGIN SELECT RAISE(ABORT, 'retail observation projections are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshots_scope_insert`
BEFORE INSERT ON `market_snapshots`
WHEN (NEW.data_mode = 'SEEDED_DEMO' AND NEW.input_manifest_sha256 IS NOT NULL)
  OR (NEW.data_mode = 'MONITORED_MARKET' AND (
    NEW.input_manifest_sha256 IS NULL
    OR NEW.eligible_source_count < 1
    OR NEW.source_count < NEW.eligible_source_count
  ))
BEGIN SELECT RAISE(ABORT, 'market snapshot scope or manifest is invalid'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshots_no_update`
BEFORE UPDATE ON `market_snapshots`
BEGIN SELECT RAISE(ABORT, 'market snapshots are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshots_no_delete`
BEFORE DELETE ON `market_snapshots`
BEGIN SELECT RAISE(ABORT, 'market snapshots are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_inputs_binding`
BEFORE INSERT ON `market_snapshot_inputs`
WHEN EXISTS (
  SELECT 1 FROM market_snapshot_publications publication
  WHERE publication.snapshot_id = NEW.snapshot_id
)
OR (NEW.included = 1 AND NOT EXISTS (
  SELECT 1
  FROM market_snapshots snapshot
  JOIN market_normalized_offers offer ON offer.id = NEW.offer_id
  JOIN market_ingestion_runs run ON run.id = offer.run_id
  JOIN market_source_rights rights ON rights.id = NEW.rights_record_id
  JOIN market_product_identity_links bridge
    ON bridge.commerce_product_id = snapshot.product_id
  JOIN market_sku_identity_decisions decision
    ON decision.offer_id = offer.id
    AND decision.product_id = bridge.intelligence_product_id
    AND decision.decision = 'APPROVED'
  WHERE snapshot.id = NEW.snapshot_id
    AND snapshot.data_mode = 'MONITORED_MARKET'
    AND snapshot.input_manifest_sha256 IS NOT NULL
    AND offer.data_mode = 'SHADOW'
    AND offer.disposition = 'NORMALIZED'
    AND offer.prompt_injection_status = 'CLEAR'
    AND offer.availability = 'IN_STOCK'
    AND NEW.rules_version = offer.rules_version
    AND rights.id = run.rights_record_id
    AND rights.source_id = offer.source_id
    AND rights.decision = 'APPROVED'
    AND rights.permitted_use = 'INDEX_ELIGIBLE'
    AND rights.effective_at <= offer.observed_at
    AND (rights.expires_at IS NULL OR rights.expires_at > offer.observed_at)
    AND rights.effective_at = (
      SELECT MAX(latest.effective_at)
      FROM market_source_rights latest
      WHERE latest.source_id = offer.source_id
        AND latest.effective_at <= offer.observed_at
    )
    AND offer.observed_at <= CAST(strftime('%s', snapshot.observed_at) AS INTEGER)
))
BEGIN SELECT RAISE(ABORT, 'snapshot input is not an exact rights-eligible shadow offer'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_inputs_no_update`
BEFORE UPDATE ON `market_snapshot_inputs`
BEGIN SELECT RAISE(ABORT, 'market snapshot inputs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_inputs_no_delete`
BEFORE DELETE ON `market_snapshot_inputs`
BEGIN SELECT RAISE(ABORT, 'market snapshot inputs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_publications_binding`
BEFORE INSERT ON `market_snapshot_publications`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_snapshots snapshot
  JOIN team_members publisher ON publisher.id = NEW.published_by_member_id
  WHERE snapshot.id = NEW.snapshot_id
    AND snapshot.data_mode = 'MONITORED_MARKET'
    AND snapshot.input_manifest_sha256 = NEW.input_manifest_sha256
    AND snapshot.source_count = NEW.source_count
    AND snapshot.eligible_source_count = NEW.eligible_source_count
    AND publisher.role = 'OPERATIONS' AND publisher.status = 'ACTIVE'
    AND NEW.input_count = (
      SELECT COUNT(*) FROM market_snapshot_inputs input
      WHERE input.snapshot_id = snapshot.id
    )
    AND NEW.included_count = (
      SELECT COUNT(*) FROM market_snapshot_inputs input
      WHERE input.snapshot_id = snapshot.id AND input.included = 1
    )
    AND NEW.source_count = (
      SELECT COUNT(DISTINCT offer.source_id)
      FROM market_snapshot_inputs input
      JOIN market_normalized_offers offer ON offer.id = input.offer_id
      WHERE input.snapshot_id = snapshot.id
    )
    AND NEW.eligible_source_count = (
      SELECT COUNT(DISTINCT offer.source_id)
      FROM market_snapshot_inputs input
      JOIN market_normalized_offers offer ON offer.id = input.offer_id
      WHERE input.snapshot_id = snapshot.id AND input.included = 1
    )
    AND NOT EXISTS (
      SELECT 1 FROM market_snapshot_inputs input
      WHERE input.snapshot_id = snapshot.id
        AND input.rules_version <> NEW.rules_version
    )
)
BEGIN SELECT RAISE(ABORT, 'market snapshot publication is not bound to exact approved inputs'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_publications_no_update`
BEFORE UPDATE ON `market_snapshot_publications`
BEGIN SELECT RAISE(ABORT, 'market snapshot publications are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_snapshot_publications_no_delete`
BEFORE DELETE ON `market_snapshot_publications`
BEGIN SELECT RAISE(ABORT, 'market snapshot publications are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_outlooks_no_update`
BEFORE UPDATE ON `market_outlooks`
BEGIN SELECT RAISE(ABORT, 'market outlooks are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_outlooks_no_delete`
BEFORE DELETE ON `market_outlooks`
BEGIN SELECT RAISE(ABORT, 'market outlooks are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `retail_observations_no_update`
BEFORE UPDATE ON `retail_observations`
BEGIN SELECT RAISE(ABORT, 'retail observations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `retail_observations_no_delete`
BEFORE DELETE ON `retail_observations`
BEGIN SELECT RAISE(ABORT, 'retail observations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_checkpoints_initial_shape`
BEFORE INSERT ON `market_source_checkpoints`
WHEN NEW.version <> 0 OR NEW.last_run_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'a source checkpoint must start at version zero without a completed run'); END;
--> statement-breakpoint
CREATE TRIGGER `market_checkpoint_events_binding`
BEFORE INSERT ON `market_checkpoint_events`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_source_checkpoints checkpoint
  JOIN market_ingestion_runs run ON run.id = NEW.run_id
  WHERE checkpoint.source_id = NEW.source_id
    AND checkpoint.data_mode = NEW.data_mode
    AND checkpoint.version = NEW.previous_version
    AND checkpoint.checkpoint_value IS NEW.checkpoint_before
    AND run.source_id = NEW.source_id
    AND run.data_mode = NEW.data_mode
    AND run.status = 'SUCCEEDED'
    AND run.checkpoint_before IS NEW.checkpoint_before
    AND run.checkpoint_after IS NEW.checkpoint_after
    AND run.completed_at IS NOT NULL
    AND NEW.occurred_at >= run.completed_at
)
BEGIN SELECT RAISE(ABORT, 'checkpoint event is stale or not bound to a successful run'); END;
--> statement-breakpoint
CREATE TRIGGER `market_checkpoint_events_no_update`
BEFORE UPDATE ON `market_checkpoint_events`
BEGIN SELECT RAISE(ABORT, 'checkpoint events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_checkpoint_events_no_delete`
BEFORE DELETE ON `market_checkpoint_events`
BEGIN SELECT RAISE(ABORT, 'checkpoint events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_checkpoints_compare_and_swap`
BEFORE UPDATE ON `market_source_checkpoints`
WHEN NEW.source_id IS NOT OLD.source_id
  OR NEW.data_mode IS NOT OLD.data_mode
  OR NEW.version <> OLD.version + 1
  OR NEW.updated_at < OLD.updated_at
  OR NOT EXISTS (
    SELECT 1
    FROM market_checkpoint_events event
    JOIN market_ingestion_runs run ON run.id = event.run_id
    WHERE event.source_id = OLD.source_id
      AND event.data_mode = OLD.data_mode
      AND event.previous_version = OLD.version
      AND event.next_version = NEW.version
      AND event.checkpoint_before IS OLD.checkpoint_value
      AND event.checkpoint_after IS NEW.checkpoint_value
      AND event.run_id = NEW.last_run_id
      AND event.occurred_at = NEW.updated_at
      AND run.status = 'SUCCEEDED'
  )
BEGIN SELECT RAISE(ABORT, 'source checkpoint compare-and-swap failed'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_checkpoints_no_delete`
BEFORE DELETE ON `market_source_checkpoints`
BEGIN SELECT RAISE(ABORT, 'source checkpoints cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `provider_webhook_raw_evidence_binding`
BEFORE INSERT ON `provider_webhook_raw_evidence`
WHEN NOT EXISTS (
  SELECT 1
  FROM integration_webhook_inbox inbox
  WHERE inbox.id = NEW.inbox_id
    AND inbox.provider_key = NEW.provider_key
    AND inbox.external_event_id = NEW.external_event_id
    AND inbox.verification_evidence_sha256 IS NOT NULL
    AND inbox.signature_verified_at IS NOT NULL
    AND NEW.received_at >= inbox.signature_verified_at
)
BEGIN SELECT RAISE(ABORT, 'raw webhook evidence is not bound to its verified canonical inbox event'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_webhook_inbox_insert_shape_v18`
BEFORE INSERT ON `integration_webhook_inbox`
WHEN NEW.status <> 'RECEIVED'
  OR NEW.attempt_count <> 0
  OR NEW.last_error_code IS NOT NULL
  OR NEW.processed_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'webhook inbox insert must begin as an unprocessed receipt'); END;
--> statement-breakpoint
CREATE TRIGGER `provider_webhook_raw_evidence_no_update`
BEFORE UPDATE ON `provider_webhook_raw_evidence`
BEGIN SELECT RAISE(ABORT, 'raw webhook evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `provider_webhook_raw_evidence_no_delete`
BEFORE DELETE ON `provider_webhook_raw_evidence`
BEGIN SELECT RAISE(ABORT, 'raw webhook evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `provider_webhook_rejections_no_update`
BEFORE UPDATE ON `provider_webhook_rejections`
BEGIN SELECT RAISE(ABORT, 'verified webhook rejection evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `provider_webhook_rejections_no_delete`
BEFORE DELETE ON `provider_webhook_rejections`
BEGIN SELECT RAISE(ABORT, 'verified webhook rejection evidence is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_deliveries_binding`
BEFORE INSERT ON `workflow_webhook_deliveries`
WHEN NOT EXISTS (
  SELECT 1
  FROM provider_webhook_raw_evidence raw
  JOIN integration_webhook_inbox inbox ON inbox.id = raw.inbox_id
  LEFT JOIN workflow_commands command ON command.id = NEW.command_id
  WHERE raw.id = NEW.raw_evidence_id
    AND raw.inbox_id = NEW.inbox_id
    AND inbox.id = NEW.inbox_id
    AND raw.provider_key = inbox.provider_key
    AND raw.external_event_id = inbox.external_event_id
    AND NEW.created_at >= raw.received_at
    AND (NEW.command_id IS NULL OR (
      command.id IS NOT NULL
      AND command.provider_key = inbox.provider_key
      AND NEW.incoming_correlation_key = command.provider_idempotency_key
    ))
    AND (
      (NEW.resolution = 'CONFLICT' AND (
        NEW.incoming_event_type <> inbox.event_type
        OR NEW.incoming_correlation_key IS NOT inbox.correlation_key
        OR NEW.incoming_payload_sha256 <> inbox.payload_sha256
        OR EXISTS (
          SELECT 1 FROM workflow_webhook_deliveries prior
          WHERE (
              (prior.command_id = NEW.command_id
                AND prior.delivery_sequence IS NEW.delivery_sequence)
              OR prior.inbox_id = NEW.inbox_id
            )
            AND prior.outcome_evidence_sha256 <> NEW.outcome_evidence_sha256
        )
      ))
      OR (NEW.resolution <> 'CONFLICT'
        AND NEW.incoming_event_type = inbox.event_type
        AND NEW.incoming_correlation_key IS inbox.correlation_key
        AND NEW.incoming_payload_sha256 = inbox.payload_sha256)
    )
    AND (NEW.resolution <> 'DUPLICATE' OR EXISTS (
      SELECT 1 FROM workflow_webhook_deliveries prior
      WHERE prior.id <> NEW.id
        AND (
          (prior.inbox_id = NEW.inbox_id
            AND prior.outcome_evidence_sha256 = NEW.outcome_evidence_sha256)
          OR (prior.command_id = NEW.command_id
            AND prior.delivery_sequence IS NEW.delivery_sequence
            AND prior.outcome_evidence_sha256 = NEW.outcome_evidence_sha256)
        )
    ))
    AND (NEW.resolution NOT IN ('READY', 'WAITING_PREDECESSOR') OR NEW.command_id IS NOT NULL)
)
BEGIN SELECT RAISE(ABORT, 'workflow webhook delivery is not bound to its raw evidence or command'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_deliveries_no_update`
BEFORE UPDATE ON `workflow_webhook_deliveries`
BEGIN SELECT RAISE(ABORT, 'workflow webhook deliveries are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_deliveries_no_delete`
BEFORE DELETE ON `workflow_webhook_deliveries`
BEGIN SELECT RAISE(ABORT, 'workflow webhook deliveries are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_resolution_events_binding`
BEFORE INSERT ON `workflow_webhook_resolution_events`
WHEN NOT EXISTS (
  SELECT 1
  FROM workflow_webhook_deliveries delivery
  JOIN integration_webhook_inbox inbox ON inbox.id = delivery.inbox_id
  LEFT JOIN workflow_provider_outcomes outcome
    ON outcome.id = NEW.provider_outcome_id
    AND outcome.webhook_delivery_id = delivery.id
    AND outcome.source_type = 'WEBHOOK'
  LEFT JOIN workflow_commands command ON command.id = delivery.command_id
  WHERE delivery.id = NEW.delivery_id
    AND delivery.inbox_id = NEW.inbox_id
    AND delivery.command_id IS NEW.command_id
    AND delivery.delivery_sequence IS NEW.delivery_sequence
    AND delivery.outcome_evidence_sha256 = NEW.outcome_evidence_sha256
    AND NEW.occurred_at >= delivery.created_at
    AND (outcome.id IS NULL OR NEW.occurred_at >= outcome.received_at)
    AND (
      (NEW.resolution = 'OBSERVED'
        AND outcome.id IS NOT NULL
        AND outcome.outcome_kind = 'PENDING'
        AND NEW.projection_token IS NULL)
      OR (NEW.resolution = 'APPLIED'
        AND outcome.id IS NOT NULL
        AND outcome.outcome_kind IN ('SUCCEEDED', 'REJECTED')
        AND command.status = outcome.outcome_kind
        AND command.result_sha256 = outcome.result_sha256
        AND command.provider_reference IS outcome.provider_reference
        AND EXISTS (
          SELECT 1 FROM workflow_domain_projections projection
          WHERE projection.command_id = command.id
            AND projection.command_status = command.status
            AND projection.evidence_sha256 = outcome.result_sha256
            AND projection.projection_token = NEW.projection_token
        )
        AND EXISTS (
          SELECT 1 FROM workflow_state_events state_event
          WHERE state_event.command_id = command.id
            AND state_event.webhook_inbox_id = inbox.id
            AND state_event.source_type = 'WEBHOOK'
            AND state_event.evidence_sha256 = outcome.result_sha256
        ))
      OR (NEW.resolution = 'DUPLICATE' AND (
        delivery.resolution = 'DUPLICATE'
        OR EXISTS (
          SELECT 1 FROM workflow_webhook_resolution_events prior
          WHERE prior.command_id = delivery.command_id
            AND prior.outcome_evidence_sha256 = delivery.outcome_evidence_sha256
            AND prior.resolution IN ('OBSERVED', 'APPLIED')
        )
        OR (outcome.id IS NOT NULL
          AND outcome.outcome_kind IN ('SUCCEEDED', 'REJECTED')
          AND command.status = outcome.outcome_kind
          AND command.result_sha256 = outcome.result_sha256
          AND command.provider_reference IS outcome.provider_reference
          AND EXISTS (
            SELECT 1 FROM workflow_domain_projections projection
            WHERE projection.command_id = command.id
              AND projection.command_status = command.status
              AND projection.evidence_sha256 = outcome.result_sha256
          ))
      ))
      OR (NEW.resolution = 'CONFLICT' AND (
        delivery.resolution = 'CONFLICT'
        OR (delivery.resolution = 'WAITING_PREDECESSOR'
          AND outcome.id IS NOT NULL
          AND outcome.outcome_kind IN ('SUCCEEDED', 'REJECTED')
          AND command.status IN ('SUCCEEDED', 'REJECTED')
          AND (command.status <> outcome.outcome_kind
            OR command.result_sha256 IS NOT outcome.result_sha256
            OR command.provider_reference IS NOT outcome.provider_reference))
      ))
      OR (NEW.resolution = 'RECONCILIATION_REQUIRED'
        AND delivery.resolution = 'RECONCILIATION_REQUIRED')
    )
    AND (NEW.resolution NOT IN ('OBSERVED', 'APPLIED')
      OR NEW.delivery_sequence IS NULL
      OR NEW.delivery_sequence = 1
      OR EXISTS (
        SELECT 1 FROM workflow_webhook_resolution_events predecessor
        WHERE predecessor.command_id = NEW.command_id
          AND predecessor.delivery_sequence = NEW.delivery_sequence - 1
          AND predecessor.resolution IN ('OBSERVED', 'APPLIED')
      ))
)
BEGIN SELECT RAISE(ABORT, 'webhook resolution evidence is not bound to its delivery and projection'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_resolution_events_no_update`
BEFORE UPDATE ON `workflow_webhook_resolution_events`
BEGIN SELECT RAISE(ABORT, 'webhook resolution evidence is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_webhook_resolution_events_no_delete`
BEFORE DELETE ON `workflow_webhook_resolution_events`
BEGIN SELECT RAISE(ABORT, 'webhook resolution evidence is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_provider_outcomes_binding`
BEFORE INSERT ON `workflow_provider_outcomes`
WHEN NOT (
  (
    NEW.source_type = 'DISPATCH'
    AND NEW.webhook_delivery_id IS NULL
    AND EXISTS (
      SELECT 1 FROM workflow_commands command
      JOIN workflow_command_attempt_events dispatch
        ON dispatch.command_id = command.id
        AND dispatch.event_type = 'DISPATCH_STARTED'
        AND dispatch.claim_count = NEW.claim_count
        AND dispatch.attempt_count = NEW.attempt_count
        AND dispatch.lease_token_sha256 = NEW.lease_token_sha256
      WHERE command.id = NEW.command_id
        AND command.provider_key = NEW.provider_key
        AND command.provider_key <> 'INTERNAL'
        AND NEW.received_at >= dispatch.occurred_at
    )
  )
  OR (
    NEW.source_type = 'WEBHOOK'
    AND EXISTS (
      SELECT 1
      FROM workflow_webhook_deliveries delivery
      JOIN provider_webhook_raw_evidence raw ON raw.id = delivery.raw_evidence_id
      JOIN integration_webhook_inbox inbox ON inbox.id = delivery.inbox_id
      JOIN workflow_commands command ON command.id = delivery.command_id
      JOIN workflow_command_attempt_events dispatch
        ON dispatch.command_id = command.id
        AND dispatch.event_type = 'DISPATCH_STARTED'
        AND dispatch.claim_count = NEW.claim_count
        AND dispatch.attempt_count = NEW.attempt_count
        AND dispatch.lease_token_sha256 = NEW.lease_token_sha256
      WHERE delivery.id = NEW.webhook_delivery_id
        AND command.id = NEW.command_id
        AND command.provider_key = NEW.provider_key
        AND command.provider_key = inbox.provider_key
        AND delivery.incoming_correlation_key = command.provider_idempotency_key
        AND delivery.outcome_evidence_sha256 = NEW.outcome_evidence_sha256
        AND raw.inbox_id = inbox.id
        AND raw.provider_key = inbox.provider_key
        AND NEW.received_at >= raw.received_at
        AND NEW.received_at >= dispatch.occurred_at
    )
  )
)
OR NOT (
  (NEW.outcome_kind = 'SUCCEEDED'
    AND NEW.provider_reference IS NOT NULL
    AND NEW.error_code IS NULL AND NEW.reason_code IS NOT NULL)
  OR (NEW.outcome_kind = 'REJECTED'
    AND NEW.provider_reference IS NOT NULL
    AND NEW.error_code IS NOT NULL AND NEW.reason_code IS NOT NULL)
  OR (NEW.outcome_kind = 'PENDING'
    AND NEW.provider_reference IS NOT NULL
    AND NEW.error_code IS NULL)
  OR (NEW.outcome_kind = 'RETRYABLE_FAILURE'
    AND NEW.provider_reference IS NULL
    AND NEW.error_code IS NOT NULL)
  OR (NEW.outcome_kind = 'UNKNOWN'
    AND NEW.error_code IS NOT NULL)
)
BEGIN SELECT RAISE(ABORT, 'provider outcome is not bound to its dispatched command fence'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_provider_outcomes_no_update`
BEFORE UPDATE ON `workflow_provider_outcomes`
BEGIN SELECT RAISE(ABORT, 'provider outcomes are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_provider_outcomes_no_delete`
BEFORE DELETE ON `workflow_provider_outcomes`
BEGIN SELECT RAISE(ABORT, 'provider outcomes are append-only'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_result_binding`;
--> statement-breakpoint
CREATE TRIGGER `workflow_state_events_result_binding`
BEFORE INSERT ON `workflow_state_events`
WHEN NOT EXISTS (
  SELECT 1 FROM workflow_commands command
  WHERE command.id = NEW.command_id
    AND NEW.request_id = command.request_id
    AND (
      (NEW.event_type = 'COMMAND_REQUESTED'
        AND command.status = 'PENDING'
        AND NEW.to_state = command.expected_state
        AND NEW.evidence_sha256 = command.payload_sha256
        AND NEW.provider_reference IS NULL)
      OR (NEW.event_type = 'COMMAND_SUCCEEDED'
        AND command.status = 'SUCCEEDED'
        AND (NEW.from_state = command.expected_state
          OR (NEW.from_state = 'MANUAL_REVIEW'
            AND NEW.source_type = 'PROVIDER'
            AND EXISTS (
              SELECT 1 FROM workflow_state_events prior
              WHERE prior.command_id = command.id
                AND prior.event_type = 'MANUAL_REVIEW_REQUIRED'
                AND prior.to_state = 'MANUAL_REVIEW'
            )))
        AND NEW.to_state = command.success_state
        AND NEW.evidence_sha256 = command.result_sha256
        AND NEW.provider_reference IS command.provider_reference
        AND (NEW.source_type <> 'PROVIDER' OR NEW.from_state = command.expected_state OR EXISTS (
          SELECT 1 FROM workflow_provider_outcomes outcome
          WHERE outcome.command_id = command.id
            AND outcome.source_type = 'DISPATCH'
            AND outcome.claim_count = command.claim_count
            AND outcome.attempt_count = command.attempt_count
            AND outcome.outcome_kind = 'SUCCEEDED'
            AND outcome.provider_reference IS command.provider_reference
            AND outcome.result_sha256 = command.result_sha256
        )))
      OR (NEW.event_type = 'COMMAND_REJECTED'
        AND command.status = 'REJECTED'
        AND (NEW.from_state = command.expected_state
          OR (NEW.from_state = 'MANUAL_REVIEW'
            AND NEW.source_type = 'PROVIDER'
            AND EXISTS (
              SELECT 1 FROM workflow_state_events prior
              WHERE prior.command_id = command.id
                AND prior.event_type = 'MANUAL_REVIEW_REQUIRED'
                AND prior.to_state = 'MANUAL_REVIEW'
            )))
        AND NEW.to_state = command.rejection_state
        AND NEW.evidence_sha256 = command.result_sha256
        AND NEW.provider_reference IS command.provider_reference
        AND (NEW.source_type <> 'PROVIDER' OR NEW.from_state = command.expected_state OR EXISTS (
          SELECT 1 FROM workflow_provider_outcomes outcome
          WHERE outcome.command_id = command.id
            AND outcome.source_type = 'DISPATCH'
            AND outcome.claim_count = command.claim_count
            AND outcome.attempt_count = command.attempt_count
            AND outcome.outcome_kind = 'REJECTED'
            AND outcome.provider_reference IS command.provider_reference
            AND outcome.result_sha256 = command.result_sha256
            AND outcome.error_code IS command.last_error_code
        )))
      OR (NEW.event_type = 'COMMAND_CANCELLED'
        AND command.status = 'CANCELLED'
        AND NEW.from_state = command.expected_state
        AND NEW.to_state = command.rejection_state
        AND NEW.evidence_sha256 = command.payload_sha256)
      OR (NEW.event_type = 'MANUAL_REVIEW_REQUIRED'
        AND command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
        AND NEW.from_state = command.expected_state
        AND NEW.to_state = 'MANUAL_REVIEW'
        AND NEW.evidence_sha256 = command.last_attempt_evidence_sha256)
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow state event does not match command result'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_state_events_webhook_v18_binding`
BEFORE INSERT ON `workflow_state_events`
WHEN NEW.source_type = 'WEBHOOK' AND NOT EXISTS (
  SELECT 1
  FROM integration_webhook_inbox inbox
  JOIN workflow_webhook_deliveries delivery ON delivery.inbox_id = inbox.id
  JOIN workflow_provider_outcomes outcome
    ON outcome.webhook_delivery_id = delivery.id
    AND outcome.source_type = 'WEBHOOK'
  JOIN workflow_commands command ON command.id = delivery.command_id
  WHERE inbox.id = NEW.webhook_inbox_id
    AND command.id = NEW.command_id
    AND delivery.incoming_correlation_key = command.provider_idempotency_key
    AND outcome.outcome_kind IN ('SUCCEEDED', 'REJECTED')
    AND outcome.result_sha256 = NEW.evidence_sha256
    AND outcome.provider_reference IS NEW.provider_reference
    AND command.result_sha256 = outcome.result_sha256
)
BEGIN SELECT RAISE(ABORT, 'webhook state event lacks V18 signed outcome evidence'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_outbox_payload_insert`
BEFORE INSERT ON `integration_outbox`
WHEN json_valid(NEW.payload_json) = 0
  OR json_type(NEW.payload_json) <> 'object'
  OR NEW.status <> 'PENDING'
  OR NEW.attempt_count <> 0
  OR NEW.published_at IS NOT NULL
  OR NEW.last_error_code IS NOT NULL
  OR NEW.lease_owner IS NOT NULL
  OR NEW.lease_token_sha256 IS NOT NULL
  OR NEW.lease_expires_at IS NOT NULL
  OR NEW.state_updated_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'outbox insert must be a fresh pending JSON object'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_outbox_identity_immutable`
BEFORE UPDATE ON `integration_outbox`
WHEN NEW.id IS NOT OLD.id
  OR NEW.dedupe_key IS NOT OLD.dedupe_key
  OR NEW.aggregate_type IS NOT OLD.aggregate_type
  OR NEW.aggregate_id IS NOT OLD.aggregate_id
  OR NEW.event_type IS NOT OLD.event_type
  OR NEW.payload_json IS NOT OLD.payload_json
  OR NEW.created_at IS NOT OLD.created_at
  OR (NEW.payload_sha256 IS NOT OLD.payload_sha256 AND NOT (
    OLD.payload_sha256 IS NULL
    AND NEW.payload_sha256 IS NOT NULL
    AND OLD.status = NEW.status
    AND OLD.attempt_count = NEW.attempt_count
    AND OLD.lease_owner IS NEW.lease_owner
    AND OLD.lease_token_sha256 IS NEW.lease_token_sha256
    AND OLD.lease_expires_at IS NEW.lease_expires_at
  ))
BEGIN SELECT RAISE(ABORT, 'outbox event identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_outbox_status_transition`
BEFORE UPDATE ON `integration_outbox`
WHEN NEW.status IS NOT OLD.status OR NEW.attempt_count <> OLD.attempt_count
BEGIN
  SELECT (CASE
    WHEN NOT (
      (OLD.status IN ('PENDING', 'FAILED') AND NEW.status = 'PROCESSING'
        AND NEW.attempt_count = OLD.attempt_count + 1)
      OR (OLD.status = 'PROCESSING' AND NEW.status = 'PROCESSING'
        AND OLD.lease_expires_at <= NEW.state_updated_at
        AND NEW.attempt_count = OLD.attempt_count + 1)
      OR (OLD.status = 'PROCESSING' AND NEW.status IN ('PUBLISHED', 'FAILED', 'DEAD_LETTER')
        AND NEW.attempt_count = OLD.attempt_count)
    ) THEN RAISE(ABORT, 'illegal outbox status transition')
    WHEN NEW.status = 'PROCESSING' AND NOT (
      NEW.payload_sha256 IS NOT NULL
      AND length(NEW.lease_owner) between 3 and 120
      AND length(NEW.lease_token_sha256) = 64
      AND NEW.lease_expires_at > NEW.state_updated_at
      AND NEW.published_at IS NULL
      AND NEW.last_error_code IS NULL
    ) THEN RAISE(ABORT, 'outbox processing lease is incomplete')
    WHEN NEW.status <> 'PROCESSING' AND NOT (
      NEW.lease_owner IS NULL AND NEW.lease_token_sha256 IS NULL
      AND NEW.lease_expires_at IS NULL
    ) THEN RAISE(ABORT, 'terminal or pending outbox event retained a lease')
    WHEN NEW.status = 'PUBLISHED' AND NOT (
      NEW.published_at IS NOT NULL AND NEW.last_error_code IS NULL
    ) THEN RAISE(ABORT, 'published outbox evidence is incomplete')
    WHEN NEW.status IN ('FAILED', 'DEAD_LETTER') AND NOT (
      NEW.published_at IS NULL AND length(NEW.last_error_code) between 3 and 80
    ) THEN RAISE(ABORT, 'failed outbox evidence is incomplete')
  END) ;
END;
--> statement-breakpoint
CREATE TRIGGER `integration_outbox_attempt_event_record`
AFTER UPDATE ON `integration_outbox`
WHEN NEW.status IS NOT OLD.status OR NEW.attempt_count <> OLD.attempt_count
BEGIN
  INSERT INTO integration_outbox_attempt_events (
    id, outbox_id, event_type, attempt_count, lease_owner,
    lease_token_sha256, evidence_sha256, error_code, occurred_at
  ) VALUES (
    'outbox-attempt:' || NEW.id || ':a' || NEW.attempt_count || ':' || lower( CASE
      WHEN NEW.status = 'PROCESSING' AND OLD.status = 'PROCESSING' THEN 'LEASE_RECLAIMED'
      WHEN NEW.status = 'PROCESSING' THEN 'CLAIMED'
      ELSE NEW.status
    END ),
    NEW.id,
    CASE
      WHEN NEW.status = 'PROCESSING' AND OLD.status = 'PROCESSING' THEN 'LEASE_RECLAIMED'
      WHEN NEW.status = 'PROCESSING' THEN 'CLAIMED'
      ELSE NEW.status
    END ,
    NEW.attempt_count,
    CASE WHEN NEW.status = 'PROCESSING' THEN NEW.lease_owner ELSE NULL END ,
    CASE WHEN NEW.status = 'PROCESSING' THEN NEW.lease_token_sha256 ELSE NULL END ,
    NEW.payload_sha256,
    NEW.last_error_code,
    NEW.state_updated_at
  );
END;
--> statement-breakpoint
CREATE TRIGGER `integration_outbox_attempt_events_binding`
BEFORE INSERT ON `integration_outbox_attempt_events`
WHEN NOT EXISTS (
  SELECT 1 FROM integration_outbox outbox
  WHERE outbox.id = NEW.outbox_id
    AND outbox.attempt_count = NEW.attempt_count
    AND outbox.payload_sha256 = NEW.evidence_sha256
    AND outbox.state_updated_at = NEW.occurred_at
    AND (
      (NEW.event_type IN ('CLAIMED', 'LEASE_RECLAIMED')
        AND outbox.status = 'PROCESSING'
        AND outbox.lease_owner = NEW.lease_owner
        AND outbox.lease_token_sha256 = NEW.lease_token_sha256)
      OR (NEW.event_type = 'PUBLISHED' AND outbox.status = 'PUBLISHED')
      OR (NEW.event_type = 'FAILED' AND outbox.status = 'FAILED'
        AND outbox.last_error_code = NEW.error_code)
      OR (NEW.event_type = 'DEAD_LETTER' AND outbox.status = 'DEAD_LETTER'
        AND outbox.last_error_code = NEW.error_code)
    )
)
BEGIN SELECT RAISE(ABORT, 'outbox attempt evidence is not bound to current state'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_outbox_attempt_events_no_update`
BEFORE UPDATE ON `integration_outbox_attempt_events`
BEGIN SELECT RAISE(ABORT, 'outbox attempt evidence is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_outbox_attempt_events_no_delete`
BEFORE DELETE ON `integration_outbox_attempt_events`
BEGIN SELECT RAISE(ABORT, 'outbox attempt evidence is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_outbox_no_delete`
BEFORE DELETE ON `integration_outbox`
BEGIN SELECT RAISE(ABORT, 'outbox events cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_projection_effects_binding`
BEFORE INSERT ON `integration_projection_effects`
WHEN NOT EXISTS (
  SELECT 1 FROM integration_outbox outbox
  WHERE outbox.id = NEW.outbox_id
    AND outbox.status IN ('PROCESSING', 'PUBLISHED')
    AND outbox.payload_sha256 = NEW.payload_sha256
)
BEGIN SELECT RAISE(ABORT, 'projection effect is not bound to the exact active outbox payload'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_projection_effects_no_update`
BEFORE UPDATE ON `integration_projection_effects`
BEGIN SELECT RAISE(ABORT, 'projection effects are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_projection_effects_no_delete`
BEFORE DELETE ON `integration_projection_effects`
BEGIN SELECT RAISE(ABORT, 'projection effects are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_non_demo_verified_lot`
BEFORE INSERT ON `custody_lot_transfers`
WHEN (
    (NEW.correlation_type IN ('ORDER_ESCROW', 'ORDER_STORAGE', 'ORDER_PICKUP')
      AND COALESCE((SELECT runtime_mode FROM commerce_orders WHERE id = NEW.correlation_id), 'DEMO') <> 'DEMO')
    OR (NEW.correlation_type IN ('EXCHANGE_TRADE_ESCROW', 'EXCHANGE_TRADE')
      AND COALESCE((SELECT runtime_mode FROM exchange_trades WHERE id = NEW.correlation_id), 'DEMO') <> 'DEMO')
  )
  AND COALESCE((
    SELECT event.verification_status
    FROM sealed_inventory_lot_events event
    WHERE event.lot_id = NEW.lot_id
    ORDER BY event.sequence DESC LIMIT 1
  ), (SELECT lot.verification_status FROM sealed_inventory_lots lot WHERE lot.id = NEW.lot_id)) <> 'VERIFIED'
BEGIN SELECT RAISE(ABORT, 'non-Demo custody transfer requires the latest lot state to be VERIFIED'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_settlement_states_insert_binding`
BEFORE INSERT ON `exchange_settlement_states`
WHEN NOT (
  NEW.state = 'AUTHORIZATION_PENDING'
    AND NEW.legacy_imported = 0
    AND EXISTS (
      SELECT 1
      FROM exchange_trades trade
      JOIN workflow_commands command ON command.id = NEW.authorization_command_id
      WHERE trade.id = NEW.trade_id
        AND trade.runtime_mode <> 'DEMO'
        AND trade.status = 'PROCESSING'
        AND command.workflow_type = 'EXCHANGE_TRADE'
        AND command.aggregate_id = trade.id
        AND command.command_type = 'PAYMENT_AUTHORIZE'
        AND command.status = 'PENDING'
    )
)
BEGIN SELECT RAISE(ABORT, 'Exchange settlement state lacks its originating trade or authorization'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_settlement_states_immutable_identity`
BEFORE UPDATE ON `exchange_settlement_states`
WHEN NEW.trade_id IS NOT OLD.trade_id
  OR NEW.authorization_command_id IS NOT OLD.authorization_command_id
  OR (OLD.capture_command_id IS NOT NULL AND NEW.capture_command_id IS NOT OLD.capture_command_id)
  OR (OLD.compensation_command_id IS NOT NULL AND NEW.compensation_command_id IS NOT OLD.compensation_command_id)
  OR (OLD.authorization_reference IS NOT NULL AND NEW.authorization_reference IS NOT OLD.authorization_reference)
  OR (OLD.capture_reference IS NOT NULL AND NEW.capture_reference IS NOT OLD.capture_reference)
  OR NEW.legacy_imported IS NOT OLD.legacy_imported
BEGIN SELECT RAISE(ABORT, 'Exchange settlement identity and provider evidence are set-once'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_settlement_states_transition`
BEFORE UPDATE ON `exchange_settlement_states`
WHEN NEW.state <> OLD.state AND NOT (
  (OLD.state = 'AUTHORIZATION_PENDING' AND NEW.state IN ('AUTHORIZED', 'FAILED_RELEASED', 'MANUAL_REVIEW'))
  OR (OLD.state = 'AUTHORIZED' AND NEW.state = 'CAPTURE_PENDING')
  OR (OLD.state = 'CAPTURE_PENDING' AND NEW.state IN ('CAPTURED', 'VOID_PENDING', 'MANUAL_REVIEW'))
  OR (OLD.state = 'CAPTURED' AND NEW.state IN ('SETTLED', 'REFUND_PENDING', 'MANUAL_REVIEW'))
  OR (OLD.state IN ('VOID_PENDING', 'REFUND_PENDING') AND NEW.state IN ('FAILED_RELEASED', 'MANUAL_REVIEW'))
)
BEGIN SELECT RAISE(ABORT, 'illegal Exchange settlement transition'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_settlement_states_refund_binding`
BEFORE UPDATE ON `exchange_settlement_states`
WHEN NEW.state <> OLD.state AND (
  (OLD.state = 'CAPTURE_PENDING' AND NEW.state = 'CAPTURED' AND NOT EXISTS (
    SELECT 1
    FROM exchange_trades trade
    JOIN workflow_commands capture ON capture.id = NEW.capture_command_id
    JOIN workflow_domain_projections projection ON projection.command_id = capture.id
    JOIN exchange_payment_events payment ON payment.command_id = capture.id
    WHERE trade.id = OLD.trade_id
      AND capture.workflow_type = 'EXCHANGE_TRADE'
      AND capture.aggregate_id = trade.id
      AND capture.command_type = 'PAYMENT_CAPTURE'
      AND capture.status = 'SUCCEEDED'
      AND capture.amount_cents = trade.total_cents AND capture.currency = 'USD'
      AND projection.workflow_type = capture.workflow_type
      AND projection.aggregate_id = capture.aggregate_id
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = capture.result_sha256
      AND payment.trade_id = trade.id AND payment.event_type = 'CAPTURED'
      AND payment.provider_reference = capture.provider_reference
      AND payment.evidence_sha256 = capture.result_sha256
      AND NEW.capture_reference = capture.provider_reference
      AND NEW.captured_at = capture.completed_at
      AND NEW.compensation_command_id IS NULL
      AND NEW.failure_code IS NULL AND NEW.settled_at IS NULL
  ))
  OR (OLD.state = 'CAPTURED' AND NEW.state = 'REFUND_PENDING' AND NOT EXISTS (
    SELECT 1
    FROM exchange_trades trade
    JOIN workflow_commands capture ON capture.id = OLD.capture_command_id
    JOIN workflow_commands refund ON refund.id = NEW.compensation_command_id
    JOIN exchange_payment_events payment ON payment.command_id = capture.id
    JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = trade.id
      AND escrow.warehouse_code = trade.warehouse_code
    WHERE trade.id = OLD.trade_id AND trade.status = 'PROCESSING'
      AND capture.status = 'SUCCEEDED'
      AND capture.provider_reference = OLD.capture_reference
      AND payment.trade_id = trade.id AND payment.event_type = 'CAPTURED'
      AND payment.provider_reference = OLD.capture_reference
      AND refund.workflow_type = 'EXCHANGE_TRADE'
      AND refund.aggregate_id = trade.id
      AND refund.actor_member_id = trade.buyer_member_id
      AND refund.runtime_mode = trade.runtime_mode
      AND refund.business_date = trade.business_date
      AND refund.command_type = 'PAYMENT_REFUND'
      AND refund.provider_key = 'PAYMENTS' AND refund.status = 'PENDING'
      AND refund.predecessor_command_id = capture.id
      AND refund.compensates_command_id = capture.id
      AND refund.amount_cents = trade.total_cents AND refund.currency = 'USD'
      AND json_extract(refund.payload_json, '$.tradeId') = trade.id
      AND json_extract(refund.payload_json, '$.captureReference') = OLD.capture_reference
      AND json_extract(refund.payload_json, '$.reasonCode') = NEW.failure_code
      AND NEW.capture_command_id = OLD.capture_command_id
      AND NEW.capture_reference = OLD.capture_reference
      AND NEW.captured_at = OLD.captured_at AND NEW.settled_at IS NULL
      AND COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance WHERE balance.account_id = escrow.id), 0) = trade.quantity
      AND NOT EXISTS (SELECT 1 FROM payout_liabilities liability
        WHERE liability.source_type = 'EXCHANGE_TRADE' AND liability.source_id = trade.id)
      AND NOT EXISTS (SELECT 1 FROM exchange_custody_movements movement
        WHERE movement.trade_id = trade.id)
  ))
  OR (OLD.state = 'REFUND_PENDING' AND NEW.state = 'FAILED_RELEASED' AND NOT EXISTS (
    SELECT 1
    FROM exchange_trades trade
    JOIN workflow_commands refund ON refund.id = OLD.compensation_command_id
    JOIN workflow_domain_projections projection ON projection.command_id = refund.id
    JOIN exchange_payment_events refunded ON refunded.command_id = refund.id
    JOIN exchange_payment_events captured ON captured.command_id = OLD.capture_command_id
    JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = trade.id
      AND escrow.warehouse_code = trade.warehouse_code
    WHERE trade.id = OLD.trade_id AND trade.status = 'FAILED_RELEASED'
      AND refund.workflow_type = 'EXCHANGE_TRADE' AND refund.aggregate_id = trade.id
      AND refund.command_type = 'PAYMENT_REFUND' AND refund.status = 'SUCCEEDED'
      AND refund.predecessor_command_id = OLD.capture_command_id
      AND refund.compensates_command_id = OLD.capture_command_id
      AND refund.amount_cents = trade.total_cents AND refund.currency = 'USD'
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = refund.result_sha256
      AND refunded.trade_id = trade.id AND refunded.event_type = 'REFUNDED'
      AND refunded.provider_reference = refund.provider_reference
      AND refunded.evidence_sha256 = refund.result_sha256
      AND captured.trade_id = trade.id AND captured.event_type = 'CAPTURED'
      AND captured.provider_reference = OLD.capture_reference
      AND NEW.compensation_command_id = OLD.compensation_command_id
      AND NEW.capture_command_id = OLD.capture_command_id
      AND NEW.capture_reference = OLD.capture_reference
      AND NEW.captured_at = OLD.captured_at
      AND NEW.failure_code = OLD.failure_code AND NEW.settled_at IS NULL
      AND COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance WHERE balance.account_id = escrow.id), 0) = 0
      AND NOT EXISTS (
        SELECT 1 FROM custody_lot_transfers original
        LEFT JOIN custody_lot_transfers reversal ON reversal.reversal_of_id = original.id
        WHERE original.correlation_type = 'EXCHANGE_TRADE_ESCROW'
          AND original.correlation_id = trade.id
          AND original.reversal_of_id IS NULL AND reversal.id IS NULL
      )
      AND NOT EXISTS (SELECT 1 FROM payout_liabilities liability
        WHERE liability.source_type = 'EXCHANGE_TRADE' AND liability.source_id = trade.id)
      AND NOT EXISTS (SELECT 1 FROM exchange_custody_movements movement
        WHERE movement.trade_id = trade.id)
  ))
  OR (OLD.state = 'REFUND_PENDING' AND NEW.state = 'MANUAL_REVIEW' AND NOT EXISTS (
    SELECT 1
    FROM exchange_trades trade
    JOIN workflow_commands refund ON refund.id = OLD.compensation_command_id
    JOIN workflow_domain_projections projection ON projection.command_id = refund.id
    JOIN exchange_payment_events captured ON captured.command_id = OLD.capture_command_id
    JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = trade.id
      AND escrow.warehouse_code = trade.warehouse_code
    WHERE trade.id = OLD.trade_id AND trade.status = 'PROCESSING'
      AND refund.workflow_type = 'EXCHANGE_TRADE' AND refund.aggregate_id = trade.id
      AND refund.command_type = 'PAYMENT_REFUND'
      AND refund.status IN ('REJECTED', 'DEAD_LETTER', 'RECONCILIATION_REQUIRED')
      AND projection.command_status = refund.status
      AND projection.evidence_sha256 = refund.last_attempt_evidence_sha256
      AND refund.last_error_code = NEW.failure_code
      AND captured.trade_id = trade.id AND captured.event_type = 'CAPTURED'
      AND captured.provider_reference = OLD.capture_reference
      AND NEW.compensation_command_id = OLD.compensation_command_id
      AND NEW.capture_command_id = OLD.capture_command_id
      AND NEW.capture_reference = OLD.capture_reference
      AND NEW.captured_at = OLD.captured_at AND NEW.settled_at IS NULL
      AND COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance WHERE balance.account_id = escrow.id), 0) = trade.quantity
      AND NOT EXISTS (SELECT 1 FROM payout_liabilities liability
        WHERE liability.source_type = 'EXCHANGE_TRADE' AND liability.source_id = trade.id)
      AND NOT EXISTS (SELECT 1 FROM exchange_custody_movements movement
        WHERE movement.trade_id = trade.id)
  ))
)
BEGIN SELECT RAISE(ABORT, 'Exchange refund settlement evidence mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_settlement_states_terminal_immutable`
BEFORE UPDATE ON `exchange_settlement_states`
WHEN OLD.state IN ('SETTLED', 'FAILED_RELEASED', 'LEGACY_PRE_V18')
BEGIN SELECT RAISE(ABORT, 'terminal or legacy Exchange settlement states are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_settlement_states_no_delete`
BEFORE DELETE ON `exchange_settlement_states`
BEGIN SELECT RAISE(ABORT, 'Exchange settlement states cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_payment_events_binding`
BEFORE INSERT ON `exchange_payment_events`
WHEN NOT EXISTS (
  SELECT 1
  FROM exchange_trades trade
  JOIN workflow_commands command ON command.id = NEW.command_id
  JOIN workflow_domain_projections projection ON projection.command_id = command.id
  WHERE trade.id = NEW.trade_id
    AND trade.runtime_mode <> 'DEMO'
    AND command.workflow_type = 'EXCHANGE_TRADE'
    AND command.aggregate_id = trade.id
    AND command.status = 'SUCCEEDED'
    AND projection.command_status = 'SUCCEEDED'
    AND projection.evidence_sha256 = command.result_sha256
    AND NEW.amount_cents = trade.total_cents
    AND NEW.provider_reference = command.provider_reference
    AND NEW.evidence_sha256 = command.result_sha256
    AND (
      (NEW.event_type = 'AUTHORIZED' AND command.command_type = 'PAYMENT_AUTHORIZE')
      OR (NEW.event_type = 'CAPTURED' AND command.command_type = 'PAYMENT_CAPTURE')
      OR (NEW.event_type = 'VOIDED' AND command.command_type = 'PAYMENT_VOID')
      OR (NEW.event_type = 'REFUNDED' AND command.command_type = 'PAYMENT_REFUND')
    )
)
BEGIN SELECT RAISE(ABORT, 'Exchange payment event lacks a succeeded projected command'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_payment_events_no_update`
BEFORE UPDATE ON `exchange_payment_events`
BEGIN SELECT RAISE(ABORT, 'Exchange payment events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_payment_events_no_delete`
BEFORE DELETE ON `exchange_payment_events`
BEGIN SELECT RAISE(ABORT, 'Exchange payment events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_insert_binding`
BEFORE INSERT ON `payout_liabilities`
WHEN NOT (
  (NEW.source_type = 'EXCHANGE_TRADE' AND EXISTS (
    SELECT 1
    FROM exchange_trades trade
    JOIN exchange_listings listing ON listing.id = trade.listing_id
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    JOIN workflow_commands command ON command.id = NEW.originating_command_id
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    JOIN exchange_payment_events payment
      ON payment.trade_id = trade.id
      AND payment.command_id = command.id
      AND payment.event_type = 'CAPTURED'
    WHERE trade.id = NEW.source_id
      AND trade.runtime_mode = NEW.runtime_mode
      AND settlement.state = 'CAPTURED'
      AND settlement.capture_command_id = command.id
      AND command.workflow_type = 'EXCHANGE_TRADE'
      AND command.aggregate_id = trade.id
      AND command.command_type = 'PAYMENT_CAPTURE'
      AND command.status = 'SUCCEEDED'
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = command.result_sha256
      AND NEW.evidence_sha256 = command.result_sha256
      AND NEW.buyer_amount_cents = trade.total_cents
      AND NEW.gross_amount_cents = trade.merchandise_subtotal_cents
      AND NEW.commission_cents = trade.commission_cents
      AND NEW.payment_cost_cents = trade.payment_cost_cents
      AND NEW.tax_cents = trade.tax_cents
      AND NEW.handling_cents = trade.handling_cents
      AND NEW.amount_cents = trade.seller_proceeds_cents
      AND NEW.beneficiary_kind = listing.seller_kind
      AND NEW.beneficiary_member_id IS listing.seller_member_id
      AND NEW.beneficiary_reference = CASE listing.seller_kind
        WHEN 'MEMBER' THEN listing.seller_member_id
        ELSE 'dealer:' || COALESCE(listing.source_consignment_id, listing.seller_label)
      END
      AND payment.provider_reference = command.provider_reference
      AND payment.evidence_sha256 = command.result_sha256
      AND payment.amount_cents = trade.total_cents
      AND NEW.status = 'RECORDED'
      AND NEW.payout_command_id IS NULL
  ))
  OR (NEW.source_type = 'BUYBACK' AND EXISTS (
    SELECT 1
    FROM buyback_requests buyback
    JOIN buyback_settlements settlement
      ON settlement.buyback_id = buyback.id
      AND settlement.member_id = buyback.member_id
    JOIN member_balances balance ON balance.member_id = buyback.member_id
    JOIN value_ledger_entries scheduled
      ON scheduled.buyback_id = buyback.id
      AND scheduled.settlement_id = settlement.id
      AND scheduled.member_id = buyback.member_id
      AND scheduled.entry_type = 'CASH_SCHEDULED'
      AND scheduled.bucket = 'CASH_PENDING'
    JOIN workflow_commands command ON command.id = NEW.originating_command_id
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE buyback.id = NEW.source_id
      AND buyback.status = 'PAYOUT_SCHEDULED'
      AND buyback.settlement_method = 'CASH_PAYOUT'
      AND buyback.offer_total_cents = settlement.amount_cents
      AND settlement.settlement_method = 'CASH_PAYOUT'
      AND settlement.status = 'CASH_PENDING'
      AND settlement.provider = 'SIMULATION'
      AND settlement.scheduled_release_at IS NOT NULL
      AND settlement.scheduled_release_at <= command.available_at
      AND balance.cash_pending_cents >= settlement.amount_cents
      AND scheduled.amount_delta_cents = settlement.amount_cents
      AND command.workflow_type = 'BUYBACK_SETTLEMENT'
      AND command.aggregate_id = buyback.id
      AND command.command_type = 'BUYBACK_CASH_RELEASE'
      AND command.provider_key = 'INTERNAL'
      AND command.actor_member_id = buyback.member_id
      AND command.status = 'SUCCEEDED'
      AND command.expected_state = 'CASH_PENDING'
      AND command.success_state = 'PAYOUT_LIABILITY_RECORDED'
      AND command.rejection_state = 'MANUAL_REVIEW'
      AND command.amount_cents = settlement.amount_cents
      AND command.currency = 'USD'
      AND json_extract(command.payload_json, '$.buybackId') = buyback.id
      AND json_extract(command.payload_json, '$.settlementId') = settlement.id
      AND json_extract(command.payload_json, '$.beneficiaryMemberId') = buyback.member_id
      AND json_extract(command.payload_json, '$.amountCents') = settlement.amount_cents
      AND json_extract(command.payload_json, '$.currency') = 'USD'
      AND json_extract(command.payload_json, '$.scheduledReleaseAt') = settlement.scheduled_release_at
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = command.result_sha256
      AND NEW.evidence_sha256 = command.result_sha256
      AND NEW.beneficiary_kind = 'MEMBER'
      AND NEW.beneficiary_member_id = buyback.member_id
      AND NEW.beneficiary_reference = buyback.member_id
      AND NEW.buyer_amount_cents IS NULL
      AND NEW.gross_amount_cents = settlement.amount_cents
      AND NEW.commission_cents = 0
      AND NEW.payment_cost_cents = 0
      AND NEW.tax_cents = 0
      AND NEW.handling_cents = 0
      AND NEW.amount_cents = settlement.amount_cents
      AND NEW.currency = 'USD'
      AND NEW.runtime_mode = command.runtime_mode
      AND NEW.status = 'RECORDED'
      AND NEW.payout_command_id IS NULL
      AND NEW.created_at >= command.completed_at
  ))
)
BEGIN SELECT RAISE(ABORT, 'payout liability lacks authoritative captured or buyback evidence'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_immutable_identity`
BEFORE UPDATE ON `payout_liabilities`
WHEN NEW.id IS NOT OLD.id
  OR NEW.source_type IS NOT OLD.source_type
  OR NEW.source_id IS NOT OLD.source_id
  OR NEW.beneficiary_kind IS NOT OLD.beneficiary_kind
  OR NEW.beneficiary_member_id IS NOT OLD.beneficiary_member_id
  OR NEW.beneficiary_reference IS NOT OLD.beneficiary_reference
  OR NEW.buyer_amount_cents IS NOT OLD.buyer_amount_cents
  OR NEW.gross_amount_cents IS NOT OLD.gross_amount_cents
  OR NEW.commission_cents IS NOT OLD.commission_cents
  OR NEW.payment_cost_cents IS NOT OLD.payment_cost_cents
  OR NEW.tax_cents IS NOT OLD.tax_cents
  OR NEW.handling_cents IS NOT OLD.handling_cents
  OR NEW.amount_cents IS NOT OLD.amount_cents
  OR NEW.currency IS NOT OLD.currency
  OR NEW.runtime_mode IS NOT OLD.runtime_mode
  OR NEW.originating_command_id IS NOT OLD.originating_command_id
  OR NEW.evidence_sha256 IS NOT OLD.evidence_sha256
  OR NEW.created_at IS NOT OLD.created_at
  OR (OLD.payout_command_id IS NOT NULL AND NEW.payout_command_id IS NOT OLD.payout_command_id)
BEGIN SELECT RAISE(ABORT, 'payout liability financial identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_status_transition`
BEFORE UPDATE ON `payout_liabilities`
WHEN NEW.status <> OLD.status AND NOT (
  (OLD.status = 'RECORDED' AND NEW.status IN ('APPROVED', 'CANCELLED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'APPROVED' AND NEW.status IN ('RELEASE_PENDING', 'CANCELLED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'RELEASE_PENDING' AND NEW.status IN ('RELEASED', 'MANUAL_REVIEW'))
)
BEGIN SELECT RAISE(ABORT, 'illegal payout liability transition'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_payout_command_assignment_binding`
BEFORE UPDATE ON `payout_liabilities`
WHEN (
  NEW.payout_command_id IS NOT OLD.payout_command_id
  OR (OLD.status = 'APPROVED' AND NEW.status = 'RELEASE_PENDING')
) AND NOT EXISTS (
  SELECT 1
  FROM workflow_commands command
  JOIN workflow_commands origin ON origin.id = OLD.originating_command_id
  JOIN workflow_domain_projections origin_projection
    ON origin_projection.command_id = origin.id
    AND origin_projection.command_status = 'SUCCEEDED'
    AND origin_projection.evidence_sha256 = OLD.evidence_sha256
  WHERE OLD.status = 'APPROVED'
    AND NEW.status = 'RELEASE_PENDING'
    AND OLD.payout_command_id IS NULL
    AND NEW.payout_command_id IS NOT NULL
    AND command.id = NEW.payout_command_id
    AND command.workflow_type = 'MEMBER_PAYOUT'
    AND command.aggregate_id = OLD.id
    AND command.command_type = 'PAYOUT_CREATE'
    AND command.provider_key = 'PAYOUTS'
    AND command.status = 'PENDING'
    AND command.actor_member_id IS OLD.beneficiary_member_id
    AND command.runtime_mode = OLD.runtime_mode
    AND command.business_date = origin.business_date
    AND command.predecessor_command_id IS NULL
    AND command.compensates_command_id IS NULL
    AND command.sensitive_input_ref IS NOT NULL
    AND command.expected_state = 'PAYOUT_APPROVED'
    AND command.success_state = 'RELEASED'
    AND command.rejection_state = 'MANUAL_REVIEW'
    AND command.amount_cents = OLD.amount_cents
    AND command.currency = OLD.currency
    AND json_extract(command.payload_json, '$.liabilityId') = OLD.id
    AND json_extract(command.payload_json, '$.sourceType') = OLD.source_type
    AND json_extract(command.payload_json, '$.sourceId') = OLD.source_id
    AND json_extract(command.payload_json, '$.beneficiaryKind') = OLD.beneficiary_kind
    AND json_extract(command.payload_json, '$.beneficiaryMemberId') IS OLD.beneficiary_member_id
    AND json_extract(command.payload_json, '$.beneficiaryReference') = OLD.beneficiary_reference
    AND json_extract(command.payload_json, '$.amountCents') = OLD.amount_cents
    AND json_extract(command.payload_json, '$.currency') = OLD.currency
    AND json_extract(command.payload_json, '$.liabilityEvidenceSha256') = OLD.evidence_sha256
)
BEGIN SELECT RAISE(ABORT, 'payout liability command assignment mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_release_binding`
BEFORE UPDATE ON `payout_liabilities`
WHEN NEW.status = 'RELEASED' AND NOT EXISTS (
  SELECT 1
  FROM workflow_commands command
  JOIN workflow_commands origin ON origin.id = OLD.originating_command_id
  JOIN workflow_domain_projections projection ON projection.command_id = command.id
  JOIN workflow_provider_outcomes outcome
    ON outcome.command_id = command.id
    AND outcome.provider_key = 'PAYOUTS'
    AND outcome.outcome_kind = 'SUCCEEDED'
    AND outcome.result_sha256 = command.result_sha256
    AND outcome.provider_reference = command.provider_reference
  WHERE command.id = NEW.payout_command_id
    AND command.workflow_type = 'MEMBER_PAYOUT'
    AND command.aggregate_id = OLD.id
    AND command.command_type = 'PAYOUT_CREATE'
    AND command.provider_key = 'PAYOUTS'
    AND command.status = 'SUCCEEDED'
    AND command.actor_member_id IS OLD.beneficiary_member_id
    AND command.amount_cents = OLD.amount_cents
    AND command.currency = OLD.currency
    AND command.runtime_mode = OLD.runtime_mode
    AND command.business_date = origin.business_date
    AND command.expected_state = 'PAYOUT_APPROVED'
    AND command.success_state = 'RELEASED'
    AND command.rejection_state = 'MANUAL_REVIEW'
    AND json_extract(command.payload_json, '$.liabilityId') = OLD.id
    AND json_extract(command.payload_json, '$.sourceType') = OLD.source_type
    AND json_extract(command.payload_json, '$.sourceId') = OLD.source_id
    AND json_extract(command.payload_json, '$.beneficiaryKind') = OLD.beneficiary_kind
    AND json_extract(command.payload_json, '$.beneficiaryMemberId') IS OLD.beneficiary_member_id
    AND json_extract(command.payload_json, '$.beneficiaryReference') = OLD.beneficiary_reference
    AND json_extract(command.payload_json, '$.amountCents') = OLD.amount_cents
    AND json_extract(command.payload_json, '$.currency') = OLD.currency
    AND json_extract(command.payload_json, '$.liabilityEvidenceSha256') = OLD.evidence_sha256
    AND projection.command_status = 'SUCCEEDED'
    AND projection.evidence_sha256 = command.result_sha256
)
BEGIN SELECT RAISE(ABORT, 'released payout liability lacks its exact evidenced payout command'); END;
--> statement-breakpoint
CREATE TRIGGER `payout_liabilities_no_delete`
BEFORE DELETE ON `payout_liabilities`
BEGIN SELECT RAISE(ABORT, 'payout liabilities cannot be deleted'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_predecessor_binding`;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_predecessor_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.predecessor_command_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM workflow_commands predecessor
  WHERE predecessor.id = NEW.predecessor_command_id
    AND predecessor.id <> NEW.id
    AND predecessor.workflow_type = NEW.workflow_type
    AND predecessor.aggregate_id = NEW.aggregate_id
    AND predecessor.runtime_mode = NEW.runtime_mode
    AND predecessor.business_date = NEW.business_date
    AND (
      predecessor.status = 'SUCCEEDED'
      OR (NEW.compensates_command_id IS NOT NULL AND predecessor.status = 'REJECTED')
      OR (NEW.command_type = 'PAYMENT_VOID'
        AND NEW.compensates_command_id IS NOT NULL
        AND predecessor.command_type = 'WAREHOUSE_HOLD_CREATE'
        AND predecessor.status = 'CANCELLED'
        AND predecessor.last_error_code = 'AUTHORIZATION_EXPIRED_BEFORE_HOLD_DISPATCH'
        AND predecessor.attempt_count = 0
        AND predecessor.dispatch_started_at IS NULL)
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow command predecessor binding mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_compensation_binding`;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_compensation_binding`
BEFORE INSERT ON `workflow_commands`
WHEN
  (NEW.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND', 'WAREHOUSE_HOLD_RELEASE')
    AND NEW.compensates_command_id IS NULL)
  OR (NEW.command_type NOT IN ('PAYMENT_VOID', 'PAYMENT_REFUND', 'WAREHOUSE_HOLD_RELEASE')
    AND NEW.compensates_command_id IS NOT NULL)
  OR (NEW.compensates_command_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM workflow_commands original
    WHERE original.id = NEW.compensates_command_id
      AND original.id <> NEW.id
      AND original.workflow_type = NEW.workflow_type
      AND original.aggregate_id = NEW.aggregate_id
      AND original.runtime_mode = NEW.runtime_mode
      AND original.business_date = NEW.business_date
      AND original.status = 'SUCCEEDED'
      AND original.compensates_command_id IS NULL
      AND (
        (NEW.command_type = 'PAYMENT_VOID'
          AND original.command_type = 'PAYMENT_AUTHORIZE'
          AND NEW.amount_cents IS NULL AND NEW.currency IS NULL)
        OR (NEW.command_type = 'PAYMENT_REFUND'
          AND original.command_type = 'PAYMENT_CAPTURE'
          AND NEW.amount_cents = original.amount_cents
          AND NEW.currency = original.currency)
        OR (NEW.command_type = 'WAREHOUSE_HOLD_RELEASE'
          AND original.command_type = 'WAREHOUSE_HOLD_CREATE'
          AND NEW.amount_cents IS NULL AND NEW.currency IS NULL)
      )
  ))
BEGIN SELECT RAISE(ABORT, 'workflow command compensation binding mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_domain_projections_binding`;
--> statement-breakpoint
CREATE TRIGGER `workflow_domain_projections_binding`
BEFORE INSERT ON `workflow_domain_projections`
WHEN NOT EXISTS (
  SELECT 1 FROM workflow_commands command
  WHERE command.id = NEW.command_id
    AND (
      command.runtime_mode <> 'DEMO'
      OR (command.workflow_type = 'BUYBACK_SETTLEMENT'
        AND command.command_type = 'BUYBACK_CASH_RELEASE')
      OR (command.workflow_type = 'MEMBER_PAYOUT'
        AND command.command_type = 'PAYOUT_CREATE')
    )
    AND command.workflow_type = NEW.workflow_type
    AND command.aggregate_id = NEW.aggregate_id
    AND command.status = NEW.command_status
    AND command.status IN ('SUCCEEDED', 'REJECTED', 'RECONCILIATION_REQUIRED', 'DEAD_LETTER')
    AND command.last_attempt_evidence_sha256 = NEW.evidence_sha256
    AND command.updated_at = NEW.projected_at
)
BEGIN SELECT RAISE(ABORT, 'workflow domain projection does not match its terminal command'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_payout_foundation_type_binding`
BEFORE INSERT ON `workflow_commands`
WHEN (
  NEW.workflow_type IN ('BUYBACK_SETTLEMENT', 'MEMBER_PAYOUT')
  OR NEW.command_type IN ('BUYBACK_CASH_RELEASE', 'PAYOUT_CREATE')
) AND NOT (
  (NEW.workflow_type = 'BUYBACK_SETTLEMENT' AND NEW.command_type = 'BUYBACK_CASH_RELEASE')
  OR (NEW.workflow_type = 'MEMBER_PAYOUT' AND NEW.command_type = 'PAYOUT_CREATE')
)
BEGIN SELECT RAISE(ABORT, 'workflow payout foundation type mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_buyback_settlement_aggregate_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.command_type = 'BUYBACK_CASH_RELEASE' AND NOT EXISTS (
  SELECT 1
  FROM buyback_requests buyback
  JOIN buyback_settlements settlement
    ON settlement.buyback_id = buyback.id
    AND settlement.member_id = buyback.member_id
  JOIN member_balances balance ON balance.member_id = buyback.member_id
  JOIN value_ledger_entries scheduled
    ON scheduled.buyback_id = buyback.id
    AND scheduled.settlement_id = settlement.id
    AND scheduled.member_id = buyback.member_id
    AND scheduled.entry_type = 'CASH_SCHEDULED'
    AND scheduled.bucket = 'CASH_PENDING'
  WHERE buyback.id = NEW.aggregate_id
    AND NEW.workflow_type = 'BUYBACK_SETTLEMENT'
    AND buyback.member_id IS NEW.actor_member_id
    AND buyback.status = 'PAYOUT_SCHEDULED'
    AND buyback.settlement_method = 'CASH_PAYOUT'
    AND buyback.offer_total_cents = settlement.amount_cents
    AND settlement.settlement_method = 'CASH_PAYOUT'
    AND settlement.status = 'CASH_PENDING'
    AND settlement.provider = 'SIMULATION'
    AND settlement.scheduled_release_at IS NOT NULL
    AND settlement.scheduled_release_at <= NEW.available_at
    AND balance.cash_pending_cents >= settlement.amount_cents
    AND scheduled.amount_delta_cents = settlement.amount_cents
    AND NEW.runtime_mode = 'DEMO'
    AND NEW.predecessor_command_id IS NULL
    AND NEW.compensates_command_id IS NULL
    AND NEW.payload_version = 1
    AND NEW.sensitive_input_ref IS NULL
    AND NEW.expected_state = 'CASH_PENDING'
    AND NEW.success_state = 'PAYOUT_LIABILITY_RECORDED'
    AND NEW.rejection_state = 'MANUAL_REVIEW'
    AND NEW.amount_cents = settlement.amount_cents
    AND NEW.currency = 'USD'
    AND json_extract(NEW.payload_json, '$.buybackId') = buyback.id
    AND json_extract(NEW.payload_json, '$.settlementId') = settlement.id
    AND json_extract(NEW.payload_json, '$.beneficiaryMemberId') = buyback.member_id
    AND json_extract(NEW.payload_json, '$.amountCents') = settlement.amount_cents
    AND json_extract(NEW.payload_json, '$.currency') = 'USD'
    AND json_extract(NEW.payload_json, '$.scheduledReleaseAt') = settlement.scheduled_release_at
)
BEGIN SELECT RAISE(ABORT, 'workflow buyback settlement binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_member_payout_aggregate_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.command_type = 'PAYOUT_CREATE' AND NOT EXISTS (
  SELECT 1
  FROM payout_liabilities liability
  JOIN workflow_commands origin ON origin.id = liability.originating_command_id
  JOIN workflow_domain_projections origin_projection
    ON origin_projection.command_id = origin.id
    AND origin_projection.command_status = 'SUCCEEDED'
    AND origin_projection.evidence_sha256 = liability.evidence_sha256
  WHERE liability.id = NEW.aggregate_id
    AND NEW.workflow_type = 'MEMBER_PAYOUT'
    AND liability.status = 'APPROVED'
    AND liability.payout_command_id IS NULL
    AND NEW.actor_member_id IS liability.beneficiary_member_id
    AND NEW.runtime_mode = liability.runtime_mode
    AND NEW.business_date = origin.business_date
    AND NEW.predecessor_command_id IS NULL
    AND NEW.compensates_command_id IS NULL
    AND NEW.payload_version = 1
    AND NEW.sensitive_input_ref IS NOT NULL
    AND NEW.expected_state = 'PAYOUT_APPROVED'
    AND NEW.success_state = 'RELEASED'
    AND NEW.rejection_state = 'MANUAL_REVIEW'
    AND NEW.amount_cents = liability.amount_cents
    AND NEW.currency = liability.currency
    AND json_extract(NEW.payload_json, '$.liabilityId') = liability.id
    AND json_extract(NEW.payload_json, '$.sourceType') = liability.source_type
    AND json_extract(NEW.payload_json, '$.sourceId') = liability.source_id
    AND json_extract(NEW.payload_json, '$.beneficiaryKind') = liability.beneficiary_kind
    AND json_extract(NEW.payload_json, '$.beneficiaryMemberId') IS liability.beneficiary_member_id
    AND json_extract(NEW.payload_json, '$.beneficiaryReference') = liability.beneficiary_reference
    AND json_extract(NEW.payload_json, '$.amountCents') = liability.amount_cents
    AND json_extract(NEW.payload_json, '$.currency') = liability.currency
    AND json_extract(NEW.payload_json, '$.liabilityEvidenceSha256') = liability.evidence_sha256
)
BEGIN SELECT RAISE(ABORT, 'workflow member payout binding mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_order_aggregate_binding`;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_order_aggregate_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.runtime_mode <> 'DEMO' AND NEW.workflow_type = 'ORDER' AND NOT EXISTS (
  SELECT 1
  FROM commerce_orders orders
  JOIN order_allocations allocation ON allocation.order_id = orders.id
  JOIN custody_accounts escrow ON escrow.account_type = 'ORDER_ESCROW'
    AND escrow.entity_type = 'order' AND escrow.entity_id = orders.id
    AND escrow.warehouse_code = allocation.warehouse_code
  WHERE orders.id = NEW.aggregate_id
    AND orders.member_id IS NEW.actor_member_id
    AND orders.runtime_mode = NEW.runtime_mode
    AND orders.business_date = NEW.business_date
    AND allocation.state = 'ESCROWED'
    AND json_extract(NEW.payload_json, '$.orderId') = orders.id
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      WHERE balance.account_id = escrow.id
    ), 0) = orders.quantity
    AND (NEW.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND') OR NOT EXISTS (
      SELECT 1
      FROM custody_lot_balances balance
      JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
      WHERE balance.account_id = escrow.id AND balance.sealed_boxes > 0
        AND COALESCE((
          SELECT event.verification_status
          FROM sealed_inventory_lot_events event
          WHERE event.lot_id = lot.id
          ORDER BY event.sequence DESC LIMIT 1
        ), lot.verification_status) <> 'VERIFIED'
    ))
    AND (
      (NEW.command_type = 'PAYMENT_AUTHORIZE'
        AND orders.status = 'PAYMENT_AUTHORIZATION_PENDING'
        AND NEW.predecessor_command_id IS NULL
        AND NEW.compensates_command_id IS NULL
        AND NEW.expected_state = 'PAYMENT_AUTHORIZATION_PENDING'
        AND NEW.success_state = 'AUTHORIZED'
        AND NEW.rejection_state = 'DECLINED'
        AND NEW.amount_cents = orders.amount_cents AND NEW.currency = 'USD'
        AND NEW.client_request_id = orders.client_request_id
        AND NEW.sensitive_input_ref IS NOT NULL)
      OR (NEW.command_type = 'WAREHOUSE_HOLD_CREATE'
        AND orders.status = 'AUTHORIZED'
        AND NEW.compensates_command_id IS NULL
        AND orders.payment_authorization_expires_at IS NOT NULL
        AND orders.payment_authorization_expires_at > NEW.available_at
        AND NEW.expected_state = 'WAREHOUSE_HOLD_PENDING'
        AND NEW.success_state = 'WAREHOUSE_HELD'
        AND NEW.rejection_state = 'VOID_REQUIRED'
        AND NEW.amount_cents IS NULL AND NEW.currency IS NULL
        AND EXISTS (
          SELECT 1 FROM workflow_commands predecessor
          WHERE predecessor.id = NEW.predecessor_command_id
            AND predecessor.command_type = 'PAYMENT_AUTHORIZE'
            AND predecessor.status = 'SUCCEEDED'
            AND predecessor.provider_reference = orders.payment_authorization_ref
        ))
      OR (NEW.command_type = 'PAYMENT_CAPTURE'
        AND orders.status = 'WAREHOUSE_HELD'
        AND NEW.compensates_command_id IS NULL
        AND NEW.expected_state = 'PAYMENT_CAPTURE_PENDING'
        AND NEW.success_state = 'PAYMENT_CAPTURED'
        AND NEW.rejection_state = 'HOLD_RELEASE_REQUIRED'
        AND NEW.amount_cents = orders.amount_cents AND NEW.currency = 'USD'
        AND EXISTS (
          SELECT 1 FROM workflow_commands predecessor
          WHERE predecessor.id = NEW.predecessor_command_id
            AND predecessor.command_type = 'WAREHOUSE_HOLD_CREATE'
            AND predecessor.status = 'SUCCEEDED'
            AND predecessor.provider_reference = orders.warehouse_hold_ref
        ))
      OR (NEW.command_type = 'WAREHOUSE_CUSTODY_CONFIRM'
        AND orders.status = 'PAYMENT_CAPTURED'
        AND NEW.compensates_command_id IS NULL
        AND NEW.expected_state = 'CUSTODY_CONFIRM_PENDING'
        AND NEW.success_state = CASE orders.fulfillment WHEN 'STORAGE' THEN 'ALLOCATED' ELSE 'PICKUP_RESERVED' END
        AND NEW.rejection_state = 'REFUND_REQUIRED'
        AND NEW.amount_cents IS NULL AND NEW.currency IS NULL
        AND EXISTS (
          SELECT 1 FROM workflow_commands predecessor
          WHERE predecessor.id = NEW.predecessor_command_id
            AND predecessor.command_type = 'PAYMENT_CAPTURE'
            AND predecessor.status = 'SUCCEEDED'
            AND predecessor.provider_reference = orders.payment_capture_ref
        ))
      OR (NEW.command_type = 'PAYMENT_VOID'
        AND orders.status = 'VOID_REQUIRED'
        AND NEW.expected_state = 'VOID_PENDING'
        AND NEW.success_state = 'CANCELLED'
        AND NEW.rejection_state = 'MANUAL_REVIEW'
        AND NEW.amount_cents IS NULL AND NEW.currency IS NULL
        AND EXISTS (
          SELECT 1 FROM workflow_commands original
          WHERE original.id = NEW.compensates_command_id
            AND original.command_type = 'PAYMENT_AUTHORIZE'
            AND original.status = 'SUCCEEDED'
            AND original.provider_reference = orders.payment_authorization_ref
        ))
      OR (NEW.command_type = 'WAREHOUSE_HOLD_RELEASE'
        AND orders.status = 'HOLD_RELEASE_REQUIRED'
        AND NEW.expected_state = 'HOLD_RELEASE_PENDING'
        AND NEW.success_state IN ('VOID_REQUIRED', 'CANCELLED')
        AND NEW.rejection_state = 'MANUAL_REVIEW'
        AND NEW.amount_cents IS NULL AND NEW.currency IS NULL
        AND EXISTS (
          SELECT 1 FROM workflow_commands original
          WHERE original.id = NEW.compensates_command_id
            AND original.command_type = 'WAREHOUSE_HOLD_CREATE'
            AND original.status = 'SUCCEEDED'
            AND original.provider_reference = orders.warehouse_hold_ref
        ))
      OR (NEW.command_type = 'PAYMENT_REFUND'
        AND orders.status = 'REFUND_REQUIRED'
        AND NEW.expected_state = 'REFUND_PENDING'
        AND NEW.success_state = 'HOLD_RELEASE_REQUIRED'
        AND NEW.rejection_state = 'MANUAL_REVIEW'
        AND NEW.amount_cents = orders.amount_cents AND NEW.currency = 'USD'
        AND EXISTS (
          SELECT 1 FROM workflow_commands original
          WHERE original.id = NEW.compensates_command_id
            AND original.command_type = 'PAYMENT_CAPTURE'
            AND original.status = 'SUCCEEDED'
            AND original.provider_reference = orders.payment_capture_ref
        ))
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow command order binding mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_exchange_trade_aggregate_binding`;
--> statement-breakpoint
CREATE TRIGGER `workflow_commands_exchange_trade_aggregate_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.runtime_mode <> 'DEMO' AND NEW.workflow_type = 'EXCHANGE_TRADE' AND NOT EXISTS (
  SELECT 1
  FROM exchange_trades trade
  JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
    AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = trade.id
    AND escrow.warehouse_code = trade.warehouse_code
  LEFT JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
  WHERE trade.id = NEW.aggregate_id
    AND trade.buyer_member_id IS NEW.actor_member_id
    AND trade.runtime_mode = NEW.runtime_mode
    AND trade.business_date = NEW.business_date
    AND trade.status = 'PROCESSING'
    AND json_extract(NEW.payload_json, '$.tradeId') = trade.id
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      WHERE balance.account_id = escrow.id
    ), 0) = trade.quantity
    AND (NEW.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND') OR NOT EXISTS (
      SELECT 1
      FROM custody_lot_balances balance
      JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
      WHERE balance.account_id = escrow.id AND balance.sealed_boxes > 0
        AND COALESCE((
          SELECT event.verification_status
          FROM sealed_inventory_lot_events event
          WHERE event.lot_id = lot.id
          ORDER BY event.sequence DESC LIMIT 1
        ), lot.verification_status) <> 'VERIFIED'
    ))
    AND (
      (NEW.command_type = 'PAYMENT_AUTHORIZE'
        AND settlement.trade_id IS NULL
        AND NEW.predecessor_command_id IS NULL
        AND NEW.compensates_command_id IS NULL
        AND NEW.client_request_id = trade.client_request_id
        AND NEW.expected_state = 'PAYMENT_AUTHORIZATION_PENDING'
        AND NEW.success_state = 'PAYMENT_AUTHORIZED'
        AND NEW.rejection_state = 'PAYMENT_AUTHORIZATION_REJECTED'
        AND NEW.amount_cents = trade.total_cents AND NEW.currency = 'USD'
        AND NEW.sensitive_input_ref IS NOT NULL)
      OR (NEW.command_type = 'PAYMENT_CAPTURE'
        AND settlement.state = 'AUTHORIZED'
        AND NEW.compensates_command_id IS NULL
        AND NEW.expected_state = 'PAYMENT_CAPTURE_PENDING'
        AND NEW.success_state = 'PAYMENT_CAPTURED'
        AND NEW.rejection_state = 'PAYMENT_CAPTURE_REJECTED'
        AND NEW.amount_cents = trade.total_cents AND NEW.currency = 'USD'
        AND EXISTS (
          SELECT 1 FROM workflow_commands predecessor
          WHERE predecessor.id = NEW.predecessor_command_id
            AND predecessor.id = settlement.authorization_command_id
            AND predecessor.command_type = 'PAYMENT_AUTHORIZE'
            AND predecessor.status = 'SUCCEEDED'
            AND predecessor.provider_reference = settlement.authorization_reference
        ))
      OR (NEW.command_type = 'PAYMENT_VOID'
        AND settlement.state = 'CAPTURE_PENDING'
        AND NEW.expected_state = 'PAYMENT_VOID_PENDING'
        AND NEW.success_state = 'PAYMENT_VOIDED'
        AND NEW.rejection_state = 'PAYMENT_VOID_REJECTED'
        AND NEW.amount_cents IS NULL AND NEW.currency IS NULL
        AND NEW.compensates_command_id = settlement.authorization_command_id
        AND EXISTS (
          SELECT 1 FROM workflow_commands predecessor
          WHERE predecessor.id = NEW.predecessor_command_id
            AND predecessor.id = settlement.capture_command_id
            AND predecessor.command_type = 'PAYMENT_CAPTURE'
            AND predecessor.status = 'REJECTED'
        ))
      OR (NEW.command_type = 'PAYMENT_REFUND'
        AND settlement.state = 'CAPTURED'
        AND NEW.expected_state = 'PAYMENT_REFUND_PENDING'
        AND NEW.success_state = 'PAYMENT_REFUNDED'
        AND NEW.rejection_state = 'PAYMENT_REFUND_REJECTED'
        AND NEW.amount_cents = trade.total_cents AND NEW.currency = 'USD'
        AND NEW.predecessor_command_id = settlement.capture_command_id
        AND NEW.compensates_command_id = settlement.capture_command_id)
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow command Exchange trade binding mismatch'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `custody_lot_reversal_workflow_binding`;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_reversal_workflow_binding`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.correlation_type = 'REVERSAL'
  AND EXISTS (
    SELECT 1 FROM custody_lot_transfers original
    WHERE original.id = NEW.reversal_of_id
      AND original.correlation_type IN ('ORDER_ESCROW', 'EXCHANGE_TRADE_ESCROW')
  )
  AND NOT EXISTS (
    SELECT 1
    FROM custody_lot_transfers original
    JOIN workflow_commands command
      ON command.aggregate_id = original.correlation_id
      AND command.request_id = NEW.request_id
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE original.id = NEW.reversal_of_id
      AND command.workflow_type = CASE original.correlation_type
        WHEN 'ORDER_ESCROW' THEN 'ORDER' ELSE 'EXCHANGE_TRADE' END
      AND command.runtime_mode <> 'DEMO'
      AND projection.command_status = command.status
      AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
      AND NEW.correlation_id = original.correlation_id
      AND (
        (command.command_type = 'PAYMENT_AUTHORIZE' AND command.status = 'REJECTED')
        OR (command.command_type = 'PAYMENT_VOID' AND command.status = 'SUCCEEDED')
        OR (command.command_type = 'PAYMENT_REFUND' AND command.status = 'SUCCEEDED')
        OR (command.command_type = 'WAREHOUSE_HOLD_RELEASE' AND command.status = 'SUCCEEDED'
          AND EXISTS (
            SELECT 1 FROM workflow_commands refund
            JOIN workflow_domain_projections refund_projection
              ON refund_projection.command_id = refund.id
            WHERE refund.workflow_type = command.workflow_type
              AND refund.aggregate_id = command.aggregate_id
              AND refund.command_type = 'PAYMENT_REFUND'
              AND refund.status = 'SUCCEEDED'
              AND refund_projection.command_status = 'SUCCEEDED'
          ))
      )
  )
BEGIN SELECT RAISE(ABORT, 'escrow reversal lacks a projected rejection or completed compensation'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trade_transfer_workflow_binding`;
--> statement-breakpoint
CREATE TRIGGER `exchange_trade_transfer_workflow_binding`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.correlation_type = 'EXCHANGE_TRADE'
  AND (SELECT runtime_mode FROM exchange_trades WHERE id = NEW.correlation_id) <> 'DEMO'
  AND NOT EXISTS (
    SELECT 1
    FROM exchange_trades trade
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    JOIN workflow_commands command
      ON command.id = settlement.capture_command_id
      AND command.workflow_type = 'EXCHANGE_TRADE'
      AND command.aggregate_id = trade.id
      AND command.command_type = 'PAYMENT_CAPTURE'
      AND command.status = 'SUCCEEDED'
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE trade.id = NEW.correlation_id
      AND trade.status = 'PROCESSING'
      AND settlement.state = 'CAPTURED'
      AND command.request_id = NEW.request_id
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
      AND NEW.actor_member_id = trade.buyer_member_id
      AND source.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND source.entity_type = 'exchange_trade' AND source.entity_id = trade.id
      AND destination.account_type = 'MEMBER_AVAILABLE'
      AND destination.member_id = trade.buyer_member_id
  )
BEGIN SELECT RAISE(ABORT, 'Exchange allocation transfer lacks captured payment evidence'); END;
--> statement-breakpoint
CREATE TRIGGER `order_allocation_transfer_workflow_binding`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.correlation_type IN ('ORDER_STORAGE', 'ORDER_PICKUP')
  AND (SELECT runtime_mode FROM commerce_orders WHERE id = NEW.correlation_id) <> 'DEMO'
  AND NOT EXISTS (
    SELECT 1
    FROM commerce_orders orders
    JOIN order_allocations allocation ON allocation.order_id = orders.id
    JOIN workflow_commands command
      ON command.workflow_type = 'ORDER'
      AND command.aggregate_id = orders.id
      AND command.command_type = 'WAREHOUSE_CUSTODY_CONFIRM'
      AND command.status = 'SUCCEEDED'
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE orders.id = NEW.correlation_id
      AND orders.status = 'CUSTODY_CONFIRM_PENDING'
      AND allocation.state = CASE orders.fulfillment
        WHEN 'STORAGE' THEN 'ALLOCATED' ELSE 'RESERVED' END
      AND command.request_id = NEW.request_id
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
      AND source.account_type = 'ORDER_ESCROW'
      AND source.entity_type = 'order' AND source.entity_id = orders.id
      AND (
        (orders.fulfillment = 'STORAGE'
          AND NEW.correlation_type = 'ORDER_STORAGE'
          AND destination.account_type = 'MEMBER_AVAILABLE'
          AND destination.member_id = orders.member_id)
        OR (orders.fulfillment = 'PICKUP'
          AND NEW.correlation_type = 'ORDER_PICKUP'
          AND destination.account_type = 'PICKUP_RESERVED'
          AND destination.member_id = orders.member_id
          AND destination.entity_type = 'order'
          AND destination.entity_id = orders.id)
      )
  )
BEGIN SELECT RAISE(ABORT, 'order allocation transfer lacks captured payment and custody confirmation'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `order_allocations_non_demo_projection_binding`;
--> statement-breakpoint
CREATE TRIGGER `order_allocations_non_demo_projection_binding`
BEFORE UPDATE ON `order_allocations`
WHEN OLD.state = 'ESCROWED' AND NEW.state <> OLD.state
  AND (SELECT runtime_mode FROM commerce_orders WHERE id = OLD.order_id) <> 'DEMO'
  AND NOT (
    (NEW.state IN ('ALLOCATED', 'RESERVED') AND EXISTS (
      SELECT 1
      FROM commerce_orders orders
      JOIN workflow_commands command
        ON command.workflow_type = 'ORDER' AND command.aggregate_id = orders.id
      JOIN workflow_domain_projections projection ON projection.command_id = command.id
      WHERE orders.id = OLD.order_id
        AND command.command_type = 'WAREHOUSE_CUSTODY_CONFIRM'
        AND command.status = 'SUCCEEDED'
        AND projection.command_status = 'SUCCEEDED'
        AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
        AND NEW.state = CASE orders.fulfillment WHEN 'STORAGE' THEN 'ALLOCATED' ELSE 'RESERVED' END
    ))
    OR (NEW.state = 'RELEASED' AND EXISTS (
      SELECT 1
      FROM commerce_orders orders
      JOIN workflow_commands command
        ON command.workflow_type = 'ORDER' AND command.aggregate_id = orders.id
      JOIN workflow_domain_projections projection ON projection.command_id = command.id
      WHERE orders.id = OLD.order_id
        AND projection.command_status = command.status
        AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
        AND (
          (command.command_type = 'PAYMENT_AUTHORIZE' AND command.status = 'REJECTED')
          OR (command.command_type = 'PAYMENT_VOID' AND command.status = 'SUCCEEDED')
          OR (command.command_type = 'WAREHOUSE_HOLD_RELEASE' AND command.status = 'SUCCEEDED'
            AND EXISTS (
              SELECT 1 FROM workflow_commands refund
              JOIN workflow_domain_projections refund_projection
                ON refund_projection.command_id = refund.id
              WHERE refund.workflow_type = 'ORDER'
                AND refund.aggregate_id = orders.id
                AND refund.command_type = 'PAYMENT_REFUND'
                AND refund.status = 'SUCCEEDED'
                AND refund_projection.command_status = 'SUCCEEDED'
            ))
        )
    ))
  )
BEGIN SELECT RAISE(ABORT, 'non-Demo order allocation change lacks a projected workflow outcome'); END;
--> statement-breakpoint
CREATE TRIGGER `payment_events_non_demo_terminal_binding`
BEFORE INSERT ON `payment_events`
WHEN NEW.event_type IN ('CAPTURED', 'VOIDED', 'REFUNDED')
  AND (SELECT runtime_mode FROM commerce_orders WHERE id = NEW.order_id) <> 'DEMO'
  AND NOT EXISTS (
    SELECT 1
    FROM commerce_orders orders
    JOIN workflow_commands command
      ON command.workflow_type = 'ORDER' AND command.aggregate_id = orders.id
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE orders.id = NEW.order_id
      AND command.status = 'SUCCEEDED'
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = command.result_sha256
      AND command.provider_reference = NEW.provider_reference
      AND orders.member_id = NEW.member_id
      AND orders.merchant_id = NEW.merchant_id
      AND orders.amount_cents = NEW.amount_cents
      AND length(trim(NEW.provider)) BETWEEN 2 AND 120
      AND (
        (NEW.event_type = 'CAPTURED' AND command.command_type = 'PAYMENT_CAPTURE'
          AND orders.status = 'PAYMENT_CAPTURE_PENDING')
        OR (NEW.event_type = 'VOIDED' AND command.command_type = 'PAYMENT_VOID'
          AND orders.status = 'VOID_PENDING')
        OR (NEW.event_type = 'REFUNDED' AND command.command_type = 'PAYMENT_REFUND'
          AND orders.status = 'REFUND_PENDING')
      )
  )
BEGIN SELECT RAISE(ABORT, 'non-Demo payment event lacks its projected terminal command'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_orders_non_demo_phase_outcome_binding`
BEFORE UPDATE ON `commerce_orders`
WHEN OLD.runtime_mode <> 'DEMO'
  AND OLD.status IN (
    'WAREHOUSE_HOLD_PENDING', 'PAYMENT_CAPTURE_PENDING',
    'CUSTODY_CONFIRM_PENDING', 'VOID_PENDING',
    'HOLD_RELEASE_PENDING', 'REFUND_PENDING'
  )
  AND NEW.status <> OLD.status
  AND NOT EXISTS (
    SELECT 1 FROM workflow_commands command
    WHERE command.workflow_type = 'ORDER'
      AND command.aggregate_id = OLD.id
      AND command.command_type = 'WAREHOUSE_HOLD_CREATE'
      AND command.status = 'CANCELLED'
      AND command.expected_state = OLD.status
      AND command.rejection_state = NEW.status
      AND command.last_error_code = 'AUTHORIZATION_EXPIRED_BEFORE_HOLD_DISPATCH'
      AND command.attempt_count = 0
      AND command.dispatch_started_at IS NULL
      AND NEW.failure_code = command.last_error_code
  )
  AND NOT EXISTS (
    SELECT 1
    FROM workflow_commands command
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE command.workflow_type = 'ORDER' AND command.aggregate_id = OLD.id
      AND command.expected_state = OLD.status
      AND projection.command_status = command.status
      AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
      AND (
        (command.status = 'SUCCEEDED' AND NEW.status = command.success_state
          AND (
            (command.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND', 'WAREHOUSE_HOLD_RELEASE')
              AND NEW.failure_code IS OLD.failure_code)
            OR (command.command_type NOT IN ('PAYMENT_VOID', 'PAYMENT_REFUND', 'WAREHOUSE_HOLD_RELEASE')
              AND NEW.failure_code IS NULL)
          )
          AND (command.command_type <> 'WAREHOUSE_HOLD_CREATE'
            OR NEW.warehouse_hold_ref = command.provider_reference)
          AND (command.command_type <> 'PAYMENT_CAPTURE'
            OR NEW.payment_capture_ref = command.provider_reference))
        OR (command.status = 'REJECTED' AND NEW.status = command.rejection_state
          AND NEW.failure_code = command.last_error_code)
        OR (command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
          AND NEW.status = 'MANUAL_REVIEW'
          AND NEW.failure_code = command.last_error_code)
      )
  )
BEGIN SELECT RAISE(ABORT, 'non-Demo order phase outcome is not atomically projected'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_order_authorization_projection_binding`;
--> statement-breakpoint
CREATE TRIGGER `workflow_state_events_order_projection_binding`
BEFORE INSERT ON `workflow_state_events`
WHEN NEW.workflow_type = 'ORDER'
  AND NEW.event_type IN ('COMMAND_SUCCEEDED', 'COMMAND_REJECTED', 'COMMAND_CANCELLED', 'MANUAL_REVIEW_REQUIRED')
  AND EXISTS (
    SELECT 1 FROM workflow_commands command
    WHERE command.id = NEW.command_id AND command.runtime_mode <> 'DEMO'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM workflow_commands command
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    JOIN commerce_orders orders ON orders.id = command.aggregate_id
    JOIN order_allocations allocation ON allocation.order_id = orders.id
    WHERE command.id = NEW.command_id
      AND projection.command_status = command.status
      AND projection.evidence_sha256 = NEW.evidence_sha256
      AND (
        (NEW.event_type = 'COMMAND_SUCCEEDED'
          AND command.status = 'SUCCEEDED' AND orders.status = command.success_state)
        OR (NEW.event_type = 'COMMAND_REJECTED'
          AND command.status = 'REJECTED' AND orders.status = command.rejection_state
          AND orders.failure_code = command.last_error_code)
        OR (NEW.event_type = 'MANUAL_REVIEW_REQUIRED'
          AND command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
          AND orders.status = 'MANUAL_REVIEW'
          AND orders.failure_code = command.last_error_code)
      )
      AND (
        orders.status NOT IN ('DECLINED', 'CANCELLED')
        OR allocation.state = 'RELEASED'
      )
  )
  AND NOT (
    NEW.event_type = 'COMMAND_CANCELLED'
    AND EXISTS (
      SELECT 1
      FROM workflow_commands command
      JOIN commerce_orders orders ON orders.id = command.aggregate_id
      JOIN order_allocations allocation ON allocation.order_id = orders.id
      WHERE command.id = NEW.command_id
        AND command.command_type = 'WAREHOUSE_HOLD_CREATE'
        AND command.status = 'CANCELLED'
        AND command.last_error_code = 'AUTHORIZATION_EXPIRED_BEFORE_HOLD_DISPATCH'
        AND command.attempt_count = 0
        AND command.dispatch_started_at IS NULL
        AND orders.status = command.rejection_state
        AND orders.failure_code = command.last_error_code
        AND allocation.state = 'ESCROWED'
        AND NEW.evidence_sha256 = command.payload_sha256
    )
  )
BEGIN SELECT RAISE(ABORT, 'order state event lacks its canonical phase projection'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trades_non_demo_terminal_evidence`;
--> statement-breakpoint
CREATE TRIGGER `exchange_trades_non_demo_terminal_evidence`
BEFORE UPDATE ON `exchange_trades`
WHEN OLD.runtime_mode <> 'DEMO' AND NEW.status <> OLD.status AND NOT (
  (NEW.status = 'ALLOCATED'
    AND NEW.payment_provider IS NOT NULL AND NEW.payment_reference IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM exchange_settlement_states settlement
      JOIN workflow_commands command ON command.id = settlement.capture_command_id
      JOIN workflow_domain_projections projection ON projection.command_id = command.id
      WHERE settlement.trade_id = OLD.id AND settlement.state = 'CAPTURED'
        AND command.command_type = 'PAYMENT_CAPTURE' AND command.status = 'SUCCEEDED'
        AND command.provider_reference = NEW.payment_reference
        AND projection.command_status = 'SUCCEEDED'
        AND projection.evidence_sha256 = command.result_sha256
    )
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts escrow ON escrow.id = balance.account_id
      WHERE escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
        AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = OLD.id
    ), 0) = 0
    AND COALESCE((
      SELECT SUM(transfer.quantity)
      FROM custody_lot_transfers transfer
      JOIN custody_accounts source ON source.id = transfer.from_account_id
      JOIN custody_accounts destination ON destination.id = transfer.to_account_id
      WHERE transfer.correlation_type = 'EXCHANGE_TRADE'
        AND transfer.correlation_id = OLD.id
        AND source.account_type = 'EXCHANGE_TRADE_ESCROW'
        AND destination.account_type = 'MEMBER_AVAILABLE'
        AND destination.member_id = OLD.buyer_member_id
    ), 0) = OLD.quantity)
  OR (NEW.status IN ('FAILED_RELEASED', 'CANCELLED')
    AND NEW.failure_code IS NOT NULL
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts escrow ON escrow.id = balance.account_id
      WHERE escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
        AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = OLD.id
    ), 0) = 0)
  OR (NEW.status = 'MANUAL_REVIEW' AND NEW.failure_code IS NOT NULL)
)
BEGIN SELECT RAISE(ABORT, 'non-Demo Exchange terminal state lacks capture, compensation, or custody evidence'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trades_refund_terminal_evidence`
BEFORE UPDATE ON `exchange_trades`
WHEN OLD.runtime_mode <> 'DEMO' AND NEW.status = 'FAILED_RELEASED'
  AND EXISTS (
    SELECT 1 FROM exchange_settlement_states settlement
    WHERE settlement.trade_id = OLD.id AND settlement.capture_reference IS NOT NULL
  )
  AND NOT EXISTS (
    SELECT 1
    FROM exchange_settlement_states settlement
    JOIN workflow_commands refund ON refund.id = settlement.compensation_command_id
    JOIN workflow_domain_projections projection ON projection.command_id = refund.id
    JOIN exchange_payment_events refunded ON refunded.command_id = refund.id
    JOIN exchange_payment_events captured ON captured.command_id = settlement.capture_command_id
    JOIN custody_accounts escrow ON escrow.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND escrow.entity_type = 'exchange_trade' AND escrow.entity_id = OLD.id
      AND escrow.warehouse_code = OLD.warehouse_code
    WHERE settlement.trade_id = OLD.id AND settlement.state = 'REFUND_PENDING'
      AND refund.workflow_type = 'EXCHANGE_TRADE' AND refund.aggregate_id = OLD.id
      AND refund.command_type = 'PAYMENT_REFUND' AND refund.status = 'SUCCEEDED'
      AND refund.predecessor_command_id = settlement.capture_command_id
      AND refund.compensates_command_id = settlement.capture_command_id
      AND refund.amount_cents = OLD.total_cents AND refund.currency = 'USD'
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = refund.result_sha256
      AND refunded.trade_id = OLD.id AND refunded.event_type = 'REFUNDED'
      AND refunded.provider_reference = refund.provider_reference
      AND refunded.evidence_sha256 = refund.result_sha256
      AND captured.trade_id = OLD.id AND captured.event_type = 'CAPTURED'
      AND captured.provider_reference = settlement.capture_reference
      AND COALESCE((SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance WHERE balance.account_id = escrow.id), 0) = 0
      AND NOT EXISTS (
        SELECT 1 FROM custody_lot_transfers original
        LEFT JOIN custody_lot_transfers reversal ON reversal.reversal_of_id = original.id
        WHERE original.correlation_type = 'EXCHANGE_TRADE_ESCROW'
          AND original.correlation_id = OLD.id
          AND original.reversal_of_id IS NULL AND reversal.id IS NULL
      )
      AND NOT EXISTS (SELECT 1 FROM payout_liabilities liability
        WHERE liability.source_type = 'EXCHANGE_TRADE' AND liability.source_id = OLD.id)
      AND NOT EXISTS (SELECT 1 FROM exchange_custody_movements movement
        WHERE movement.trade_id = OLD.id)
  )
BEGIN SELECT RAISE(ABORT, 'refunded Exchange terminal state lacks exact capture, refund, or escrow evidence'); END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `exchange_trades_non_demo_authorization_outcome_binding`;
--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_state_events_exchange_authorization_projection_binding`;
--> statement-breakpoint
CREATE TRIGGER `workflow_state_events_exchange_projection_binding`
BEFORE INSERT ON `workflow_state_events`
WHEN NEW.workflow_type = 'EXCHANGE_TRADE'
  AND NEW.event_type IN ('COMMAND_SUCCEEDED', 'COMMAND_REJECTED', 'MANUAL_REVIEW_REQUIRED')
  AND EXISTS (
    SELECT 1 FROM workflow_commands command
    WHERE command.id = NEW.command_id AND command.runtime_mode <> 'DEMO'
  )
  AND NOT EXISTS (
    SELECT 1
    FROM workflow_commands command
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    JOIN exchange_trades trade ON trade.id = command.aggregate_id
    JOIN exchange_settlement_states settlement ON settlement.trade_id = trade.id
    WHERE command.id = NEW.command_id
      AND projection.command_status = command.status
      AND projection.evidence_sha256 = NEW.evidence_sha256
      AND (
        (command.command_type = 'PAYMENT_AUTHORIZE'
          AND NEW.event_type = 'COMMAND_SUCCEEDED'
          AND command.status = 'SUCCEEDED' AND trade.status = 'PROCESSING'
          AND settlement.state = 'AUTHORIZED'
          AND settlement.authorization_command_id = command.id
          AND settlement.authorization_reference = command.provider_reference)
        OR (command.command_type = 'PAYMENT_AUTHORIZE'
          AND NEW.event_type = 'COMMAND_REJECTED'
          AND command.status = 'REJECTED' AND trade.status = 'FAILED_RELEASED'
          AND settlement.state = 'FAILED_RELEASED')
        OR (command.command_type = 'PAYMENT_CAPTURE'
          AND NEW.event_type = 'COMMAND_SUCCEEDED'
          AND command.status = 'SUCCEEDED'
          AND settlement.capture_command_id = command.id
          AND settlement.capture_reference = command.provider_reference
          AND EXISTS (
            SELECT 1 FROM exchange_payment_events payment
            WHERE payment.command_id = command.id
              AND payment.trade_id = trade.id
              AND payment.event_type = 'CAPTURED'
              AND payment.provider_reference = command.provider_reference
          )
          AND (
            (trade.status = 'ALLOCATED' AND settlement.state = 'SETTLED')
            OR (trade.status = 'PROCESSING' AND settlement.state = 'REFUND_PENDING'
              AND EXISTS (
                SELECT 1 FROM workflow_commands refund
                WHERE refund.id = settlement.compensation_command_id
                  AND refund.workflow_type = 'EXCHANGE_TRADE'
                  AND refund.aggregate_id = trade.id
                  AND refund.command_type = 'PAYMENT_REFUND'
                  AND refund.status = 'PENDING'
                  AND refund.predecessor_command_id = command.id
                  AND refund.compensates_command_id = command.id
                  AND json_extract(refund.payload_json, '$.reasonCode') = settlement.failure_code
              ))
          ))
        OR (command.command_type = 'PAYMENT_CAPTURE'
          AND NEW.event_type = 'COMMAND_REJECTED'
          AND command.status = 'REJECTED' AND trade.status = 'PROCESSING'
          AND settlement.state = 'CAPTURE_PENDING'
          AND settlement.capture_command_id = command.id
          AND settlement.failure_code = command.last_error_code)
        OR (command.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND')
          AND NEW.event_type = 'COMMAND_SUCCEEDED'
          AND command.status = 'SUCCEEDED'
          AND trade.status IN ('FAILED_RELEASED', 'CANCELLED')
          AND (
            (command.command_type = 'PAYMENT_VOID'
              AND settlement.state = 'FAILED_RELEASED'
              AND settlement.compensation_command_id = command.id
              AND EXISTS (
                SELECT 1 FROM exchange_payment_events payment
                WHERE payment.command_id = command.id
                  AND payment.trade_id = trade.id
                  AND payment.event_type = 'VOIDED'
                  AND payment.provider_reference = command.provider_reference
              ))
            OR (command.command_type = 'PAYMENT_REFUND'
              AND settlement.state = 'FAILED_RELEASED'
              AND settlement.compensation_command_id = command.id
              AND settlement.capture_reference IS NOT NULL
              AND settlement.captured_at IS NOT NULL
              AND settlement.settled_at IS NULL
              AND EXISTS (
                SELECT 1 FROM exchange_payment_events payment
                WHERE payment.command_id = command.id
                  AND payment.trade_id = trade.id
                  AND payment.event_type = 'REFUNDED'
                  AND payment.provider_reference = command.provider_reference
              ))
          ))
        OR (command.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND')
          AND NEW.event_type = 'COMMAND_REJECTED'
          AND command.status = 'REJECTED'
          AND trade.status = 'MANUAL_REVIEW'
          AND settlement.state = 'MANUAL_REVIEW'
          AND settlement.failure_code = command.last_error_code)
        OR (NEW.event_type = 'MANUAL_REVIEW_REQUIRED'
          AND command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
          AND trade.status = 'MANUAL_REVIEW'
          AND settlement.state = 'MANUAL_REVIEW')
      )
  )
BEGIN SELECT RAISE(ABORT, 'Exchange state event lacks its canonical settlement projection'); END;
