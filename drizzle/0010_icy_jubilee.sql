CREATE TABLE `workflow_command_attempt_events` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`command_id` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`event_type` text NOT NULL,
	`from_status` text NOT NULL,
	`to_status` text NOT NULL,
	`claim_count` integer NOT NULL,
	`attempt_count` integer NOT NULL,
	`lease_owner` text,
	`lease_token_sha256` text,
	`provider_reference` text,
	`error_code` text,
	`evidence_sha256` text NOT NULL,
	`detail_json` text DEFAULT '{}' NOT NULL,
	`occurred_at` integer NOT NULL,
	`recorded_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "workflow_command_attempt_events_identity" CHECK(length("workflow_command_attempt_events"."id") between 8 and 255 and length("workflow_command_attempt_events"."dedupe_key") between 8 and 255),
	CONSTRAINT "workflow_command_attempt_events_type" CHECK("workflow_command_attempt_events"."event_type" in ('QUEUED', 'CLAIMED', 'DISPATCH_STARTED', 'LEASE_RENEWED', 'LEASE_RECLAIMED', 'RETRY_SCHEDULED', 'WAITING_PROVIDER', 'RECONCILIATION_REQUIRED', 'SUCCEEDED', 'REJECTED', 'DEAD_LETTER', 'CANCELLED')),
	CONSTRAINT "workflow_command_attempt_events_status" CHECK("workflow_command_attempt_events"."from_status" in ('NONE', 'PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT', 'RECONCILIATION_REQUIRED') and "workflow_command_attempt_events"."to_status" in ('PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT', 'RECONCILIATION_REQUIRED', 'SUCCEEDED', 'REJECTED', 'DEAD_LETTER', 'CANCELLED')),
	CONSTRAINT "workflow_command_attempt_events_counts" CHECK("workflow_command_attempt_events"."claim_count" between 0 and 1000 and "workflow_command_attempt_events"."attempt_count" between 0 and 100 and "workflow_command_attempt_events"."claim_count" >= "workflow_command_attempt_events"."attempt_count"),
	CONSTRAINT "workflow_command_attempt_events_lease" CHECK((("workflow_command_attempt_events"."from_status" = 'IN_FLIGHT' or "workflow_command_attempt_events"."to_status" = 'IN_FLIGHT') and "workflow_command_attempt_events"."lease_owner" is not null and length("workflow_command_attempt_events"."lease_owner") between 3 and 120 and "workflow_command_attempt_events"."lease_token_sha256" is not null and length("workflow_command_attempt_events"."lease_token_sha256") = 64 and "workflow_command_attempt_events"."lease_token_sha256" not glob '*[^0-9a-f]*') or ("workflow_command_attempt_events"."from_status" <> 'IN_FLIGHT' and "workflow_command_attempt_events"."to_status" <> 'IN_FLIGHT' and "workflow_command_attempt_events"."lease_owner" is null and "workflow_command_attempt_events"."lease_token_sha256" is null)),
	CONSTRAINT "workflow_command_attempt_events_provider" CHECK("workflow_command_attempt_events"."provider_reference" is null or length("workflow_command_attempt_events"."provider_reference") between 1 and 255),
	CONSTRAINT "workflow_command_attempt_events_error" CHECK("workflow_command_attempt_events"."error_code" is null or length("workflow_command_attempt_events"."error_code") between 3 and 80),
	CONSTRAINT "workflow_command_attempt_events_evidence" CHECK(length("workflow_command_attempt_events"."evidence_sha256") = 64 and "workflow_command_attempt_events"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "workflow_command_attempt_events_detail" CHECK(json_valid("workflow_command_attempt_events"."detail_json") and json_type("workflow_command_attempt_events"."detail_json") = 'object' and length("workflow_command_attempt_events"."detail_json") between 2 and 16384),
	CONSTRAINT "workflow_command_attempt_events_time" CHECK("workflow_command_attempt_events"."occurred_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_command_attempt_events_id_unique` ON `workflow_command_attempt_events` (`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_command_attempt_events_dedupe_unique` ON `workflow_command_attempt_events` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `workflow_command_attempt_events_command_sequence_idx` ON `workflow_command_attempt_events` (`command_id`,`sequence`);--> statement-breakpoint
CREATE INDEX `workflow_command_attempt_events_type_time_idx` ON `workflow_command_attempt_events` (`event_type`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `workflow_commands` (
	`id` text PRIMARY KEY NOT NULL,
	`workflow_type` text NOT NULL,
	`aggregate_id` text NOT NULL,
	`actor_member_id` text,
	`client_request_id` text,
	`request_id` text NOT NULL,
	`runtime_mode` text NOT NULL,
	`business_date` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`predecessor_command_id` text,
	`compensates_command_id` text,
	`command_type` text NOT NULL,
	`provider_key` text NOT NULL,
	`provider_idempotency_key` text NOT NULL,
	`payload_version` integer DEFAULT 1 NOT NULL,
	`payload_json` text NOT NULL,
	`payload_sha256` text NOT NULL,
	`sensitive_input_ref` text,
	`expected_state` text NOT NULL,
	`success_state` text NOT NULL,
	`rejection_state` text NOT NULL,
	`amount_cents` integer,
	`currency` text,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`claim_count` integer DEFAULT 0 NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`max_attempts` integer DEFAULT 8 NOT NULL,
	`available_at` integer NOT NULL,
	`lease_owner` text,
	`lease_token` text,
	`lease_token_sha256` text,
	`lease_expires_at` integer,
	`dispatch_started_at` integer,
	`provider_reference` text,
	`last_attempt_evidence_sha256` text,
	`result_json` text,
	`result_sha256` text,
	`last_error_code` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`actor_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`predecessor_command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`compensates_command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "workflow_commands_workflow" CHECK("workflow_commands"."workflow_type" in ('ORDER', 'EXCHANGE_TRADE', 'BUYBACK_SETTLEMENT', 'MEMBER_PAYOUT')),
	CONSTRAINT "workflow_commands_runtime" CHECK("workflow_commands"."runtime_mode" in ('DEMO', 'PILOT', 'PRODUCTION')),
	CONSTRAINT "workflow_commands_business_date" CHECK(length("workflow_commands"."business_date") = 10 and date("workflow_commands"."business_date", '+0 days') = "workflow_commands"."business_date"),
	CONSTRAINT "workflow_commands_identity" CHECK(length("workflow_commands"."aggregate_id") between 1 and 128 and length("workflow_commands"."request_id") between 8 and 128 and length("workflow_commands"."dedupe_key") between 8 and 180),
	CONSTRAINT "workflow_commands_command" CHECK("workflow_commands"."command_type" in ('PAYMENT_AUTHORIZE', 'PAYMENT_CAPTURE', 'PAYMENT_VOID', 'PAYMENT_REFUND', 'WAREHOUSE_HOLD_CREATE', 'WAREHOUSE_HOLD_RELEASE', 'WAREHOUSE_CUSTODY_CONFIRM', 'BUYBACK_CASH_RELEASE', 'PAYOUT_CREATE')),
	CONSTRAINT "workflow_commands_provider" CHECK("workflow_commands"."provider_key" in ('INTERNAL', 'PAYMENTS', 'WAREHOUSE', 'PAYOUTS') and length("workflow_commands"."provider_idempotency_key") between 8 and 180),
	CONSTRAINT "workflow_commands_provider_binding" CHECK(("workflow_commands"."command_type" in ('PAYMENT_AUTHORIZE', 'PAYMENT_CAPTURE', 'PAYMENT_VOID', 'PAYMENT_REFUND') and "workflow_commands"."provider_key" = 'PAYMENTS') or ("workflow_commands"."command_type" in ('WAREHOUSE_HOLD_CREATE', 'WAREHOUSE_HOLD_RELEASE', 'WAREHOUSE_CUSTODY_CONFIRM') and "workflow_commands"."provider_key" = 'WAREHOUSE') or ("workflow_commands"."command_type" = 'BUYBACK_CASH_RELEASE' and "workflow_commands"."provider_key" = 'INTERNAL') or ("workflow_commands"."command_type" = 'PAYOUT_CREATE' and "workflow_commands"."provider_key" = 'PAYOUTS')),
	CONSTRAINT "workflow_commands_payload" CHECK("workflow_commands"."payload_version" between 1 and 100 and json_valid("workflow_commands"."payload_json") and json_type("workflow_commands"."payload_json") = 'object' and length("workflow_commands"."payload_json") between 2 and 32768 and length("workflow_commands"."payload_sha256") = 64 and "workflow_commands"."payload_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "workflow_commands_sensitive_ref" CHECK("workflow_commands"."sensitive_input_ref" is null or length("workflow_commands"."sensitive_input_ref") between 8 and 255),
	CONSTRAINT "workflow_commands_states" CHECK(length("workflow_commands"."expected_state") between 2 and 80 and length("workflow_commands"."success_state") between 2 and 80 and length("workflow_commands"."rejection_state") between 2 and 80 and "workflow_commands"."expected_state" <> "workflow_commands"."success_state" and "workflow_commands"."expected_state" <> "workflow_commands"."rejection_state"),
	CONSTRAINT "workflow_commands_money" CHECK(("workflow_commands"."command_type" in ('PAYMENT_AUTHORIZE', 'PAYMENT_CAPTURE', 'PAYMENT_REFUND', 'BUYBACK_CASH_RELEASE', 'PAYOUT_CREATE') and typeof("workflow_commands"."amount_cents") = 'integer' and "workflow_commands"."amount_cents" > 0 and "workflow_commands"."currency" = 'USD') or ("workflow_commands"."command_type" in ('PAYMENT_VOID', 'WAREHOUSE_HOLD_CREATE', 'WAREHOUSE_HOLD_RELEASE', 'WAREHOUSE_CUSTODY_CONFIRM') and "workflow_commands"."amount_cents" is null and "workflow_commands"."currency" is null)),
	CONSTRAINT "workflow_commands_status" CHECK("workflow_commands"."status" in ('PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT', 'RECONCILIATION_REQUIRED', 'SUCCEEDED', 'REJECTED', 'DEAD_LETTER', 'CANCELLED')),
	CONSTRAINT "workflow_commands_attempts" CHECK("workflow_commands"."claim_count" between 0 and 1000 and "workflow_commands"."attempt_count" between 0 and "workflow_commands"."max_attempts" and "workflow_commands"."max_attempts" between 1 and 100 and "workflow_commands"."claim_count" >= "workflow_commands"."attempt_count"),
	CONSTRAINT "workflow_commands_lease" CHECK(("workflow_commands"."status" = 'IN_FLIGHT' and "workflow_commands"."lease_owner" is not null and length("workflow_commands"."lease_owner") between 3 and 120 and "workflow_commands"."lease_token" is not null and length("workflow_commands"."lease_token") between 16 and 128 and "workflow_commands"."lease_token_sha256" is not null and length("workflow_commands"."lease_token_sha256") = 64 and "workflow_commands"."lease_token_sha256" not glob '*[^0-9a-f]*' and "workflow_commands"."lease_expires_at" is not null and "workflow_commands"."lease_expires_at" > "workflow_commands"."updated_at") or ("workflow_commands"."status" <> 'IN_FLIGHT' and "workflow_commands"."lease_owner" is null and "workflow_commands"."lease_token" is null and "workflow_commands"."lease_token_sha256" is null and "workflow_commands"."lease_expires_at" is null and "workflow_commands"."dispatch_started_at" is null)),
	CONSTRAINT "workflow_commands_dispatch" CHECK("workflow_commands"."dispatch_started_at" is null or ("workflow_commands"."status" = 'IN_FLIGHT' and "workflow_commands"."attempt_count" >= 1 and "workflow_commands"."dispatch_started_at" >= "workflow_commands"."created_at" and "workflow_commands"."dispatch_started_at" <= "workflow_commands"."updated_at")),
	CONSTRAINT "workflow_commands_provider_reference" CHECK("workflow_commands"."provider_reference" is null or length("workflow_commands"."provider_reference") between 1 and 255),
	CONSTRAINT "workflow_commands_attempt_evidence" CHECK("workflow_commands"."last_attempt_evidence_sha256" is null or (length("workflow_commands"."last_attempt_evidence_sha256") = 64 and "workflow_commands"."last_attempt_evidence_sha256" not glob '*[^0-9a-f]*')),
	CONSTRAINT "workflow_commands_result" CHECK(("workflow_commands"."result_json" is null and "workflow_commands"."result_sha256" is null) or ("workflow_commands"."result_json" is not null and json_valid("workflow_commands"."result_json") and json_type("workflow_commands"."result_json") = 'object' and length("workflow_commands"."result_json") between 2 and 32768 and "workflow_commands"."result_sha256" is not null and length("workflow_commands"."result_sha256") = 64 and "workflow_commands"."result_sha256" not glob '*[^0-9a-f]*')),
	CONSTRAINT "workflow_commands_error" CHECK("workflow_commands"."last_error_code" is null or length("workflow_commands"."last_error_code") between 3 and 80),
	CONSTRAINT "workflow_commands_status_shape" CHECK(
    ("workflow_commands"."status" = 'PENDING' and "workflow_commands"."claim_count" = 0 and "workflow_commands"."attempt_count" = 0 and "workflow_commands"."provider_reference" is null and "workflow_commands"."last_attempt_evidence_sha256" is null and "workflow_commands"."result_json" is null and "workflow_commands"."last_error_code" is null and "workflow_commands"."completed_at" is null)
    or ("workflow_commands"."status" = 'IN_FLIGHT' and "workflow_commands"."claim_count" >= 1 and "workflow_commands"."provider_reference" is null and "workflow_commands"."last_attempt_evidence_sha256" is null and "workflow_commands"."result_json" is null and "workflow_commands"."last_error_code" is null and "workflow_commands"."completed_at" is null)
    or ("workflow_commands"."status" = 'WAITING_PROVIDER' and "workflow_commands"."claim_count" >= 1 and "workflow_commands"."attempt_count" >= 1 and "workflow_commands"."provider_reference" is not null and "workflow_commands"."last_attempt_evidence_sha256" is not null and "workflow_commands"."result_json" is null and "workflow_commands"."last_error_code" is null and "workflow_commands"."completed_at" is null)
    or ("workflow_commands"."status" = 'RETRY_WAIT' and "workflow_commands"."claim_count" >= 1 and "workflow_commands"."provider_reference" is null and "workflow_commands"."last_attempt_evidence_sha256" is not null and "workflow_commands"."result_json" is null and "workflow_commands"."last_error_code" is not null and "workflow_commands"."completed_at" is null and "workflow_commands"."available_at" > "workflow_commands"."updated_at")
    or ("workflow_commands"."status" = 'RECONCILIATION_REQUIRED' and "workflow_commands"."claim_count" >= 1 and "workflow_commands"."attempt_count" >= 1 and "workflow_commands"."last_attempt_evidence_sha256" is not null and "workflow_commands"."result_json" is null and "workflow_commands"."last_error_code" is not null and "workflow_commands"."completed_at" is null)
    or ("workflow_commands"."status" = 'SUCCEEDED' and "workflow_commands"."claim_count" >= 1 and "workflow_commands"."attempt_count" >= 1 and ("workflow_commands"."provider_key" = 'INTERNAL' or "workflow_commands"."provider_reference" is not null) and "workflow_commands"."last_attempt_evidence_sha256" is not null and "workflow_commands"."last_attempt_evidence_sha256" = "workflow_commands"."result_sha256" and "workflow_commands"."result_json" is not null and "workflow_commands"."last_error_code" is null and "workflow_commands"."completed_at" is not null)
    or ("workflow_commands"."status" = 'REJECTED' and "workflow_commands"."claim_count" >= 1 and "workflow_commands"."attempt_count" >= 1 and ("workflow_commands"."provider_key" = 'INTERNAL' or "workflow_commands"."provider_reference" is not null) and "workflow_commands"."last_attempt_evidence_sha256" is not null and "workflow_commands"."last_attempt_evidence_sha256" = "workflow_commands"."result_sha256" and "workflow_commands"."result_json" is not null and "workflow_commands"."last_error_code" is not null and "workflow_commands"."completed_at" is not null)
    or ("workflow_commands"."status" = 'DEAD_LETTER' and "workflow_commands"."claim_count" >= 1 and "workflow_commands"."attempt_count" >= 1 and "workflow_commands"."last_attempt_evidence_sha256" is not null and "workflow_commands"."last_attempt_evidence_sha256" = "workflow_commands"."result_sha256" and "workflow_commands"."result_json" is not null and "workflow_commands"."last_error_code" is not null and "workflow_commands"."completed_at" is not null)
    or ("workflow_commands"."status" = 'CANCELLED' and "workflow_commands"."attempt_count" = 0 and "workflow_commands"."provider_reference" is null and "workflow_commands"."last_attempt_evidence_sha256" is null and "workflow_commands"."result_json" is null and "workflow_commands"."last_error_code" is not null and "workflow_commands"."completed_at" is not null)
  ),
	CONSTRAINT "workflow_commands_timestamps" CHECK("workflow_commands"."available_at" >= 0 and "workflow_commands"."created_at" >= 0 and "workflow_commands"."updated_at" >= "workflow_commands"."created_at" and ("workflow_commands"."completed_at" is null or "workflow_commands"."completed_at" >= "workflow_commands"."updated_at"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_dedupe_unique` ON `workflow_commands` (`dedupe_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_provider_idempotency_unique` ON `workflow_commands` (`provider_key`,`provider_idempotency_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_active_lease_token_unique` ON `workflow_commands` (`lease_token`) WHERE "workflow_commands"."lease_token" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_compensation_unique` ON `workflow_commands` (`compensates_command_id`) WHERE "workflow_commands"."compensates_command_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_actor_request_unique` ON `workflow_commands` (`actor_member_id`,`client_request_id`) WHERE "workflow_commands"."actor_member_id" is not null and "workflow_commands"."client_request_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_commands_active_aggregate_unique` ON `workflow_commands` (`workflow_type`,`aggregate_id`) WHERE "workflow_commands"."status" in ('PENDING', 'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT', 'RECONCILIATION_REQUIRED');--> statement-breakpoint
CREATE INDEX `workflow_commands_claim_idx` ON `workflow_commands` (`provider_key`,`runtime_mode`,`status`,`available_at`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `workflow_commands_business_date_idx` ON `workflow_commands` (`business_date`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `workflow_commands_lease_idx` ON `workflow_commands` (`status`,`lease_expires_at`);--> statement-breakpoint
CREATE INDEX `workflow_commands_provider_reference_idx` ON `workflow_commands` (`provider_key`,`provider_reference`) WHERE "workflow_commands"."provider_reference" is not null;--> statement-breakpoint
CREATE INDEX `workflow_commands_predecessor_idx` ON `workflow_commands` (`predecessor_command_id`);--> statement-breakpoint
CREATE TABLE `workflow_state_events` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`workflow_type` text NOT NULL,
	`aggregate_id` text NOT NULL,
	`workflow_sequence` integer NOT NULL,
	`dedupe_key` text NOT NULL,
	`command_id` text,
	`webhook_inbox_id` text,
	`actor_member_id` text,
	`event_type` text NOT NULL,
	`from_state` text NOT NULL,
	`to_state` text NOT NULL,
	`source_type` text NOT NULL,
	`request_id` text NOT NULL,
	`reason_code` text NOT NULL,
	`provider_reference` text,
	`evidence_sha256` text NOT NULL,
	`detail_json` text DEFAULT '{}' NOT NULL,
	`occurred_at` integer NOT NULL,
	`recorded_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`webhook_inbox_id`) REFERENCES `integration_webhook_inbox`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`actor_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "workflow_state_events_workflow" CHECK("workflow_state_events"."workflow_type" in ('ORDER', 'EXCHANGE_TRADE', 'BUYBACK_SETTLEMENT', 'MEMBER_PAYOUT')),
	CONSTRAINT "workflow_state_events_identity" CHECK(length("workflow_state_events"."aggregate_id") between 1 and 128 and "workflow_state_events"."workflow_sequence" >= 1 and length("workflow_state_events"."dedupe_key") between 8 and 180),
	CONSTRAINT "workflow_state_events_transition" CHECK("workflow_state_events"."event_type" in ('COMMAND_REQUESTED', 'COMMAND_SUCCEEDED', 'COMMAND_REJECTED', 'COMMAND_CANCELLED', 'MANUAL_REVIEW_REQUIRED') and length("workflow_state_events"."from_state") between 2 and 80 and length("workflow_state_events"."to_state") between 2 and 80 and "workflow_state_events"."from_state" <> "workflow_state_events"."to_state"),
	CONSTRAINT "workflow_state_events_source" CHECK("workflow_state_events"."source_type" in ('MEMBER', 'SYSTEM', 'PROVIDER', 'WEBHOOK', 'OPERATIONS')),
	CONSTRAINT "workflow_state_events_request" CHECK(length("workflow_state_events"."request_id") between 8 and 128 and length("workflow_state_events"."reason_code") between 3 and 80),
	CONSTRAINT "workflow_state_events_provider" CHECK("workflow_state_events"."provider_reference" is null or length("workflow_state_events"."provider_reference") between 1 and 255),
	CONSTRAINT "workflow_state_events_evidence" CHECK(length("workflow_state_events"."evidence_sha256") = 64 and "workflow_state_events"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "workflow_state_events_detail" CHECK(json_valid("workflow_state_events"."detail_json") and json_type("workflow_state_events"."detail_json") = 'object' and length("workflow_state_events"."detail_json") between 2 and 16384),
	CONSTRAINT "workflow_state_events_time" CHECK("workflow_state_events"."occurred_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_state_events_id_unique` ON `workflow_state_events` (`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_state_events_dedupe_unique` ON `workflow_state_events` (`dedupe_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_state_events_workflow_sequence_unique` ON `workflow_state_events` (`workflow_type`,`aggregate_id`,`workflow_sequence`);--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_state_events_command_event_unique` ON `workflow_state_events` (`command_id`,`event_type`) WHERE "workflow_state_events"."command_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_state_events_webhook_unique` ON `workflow_state_events` (`webhook_inbox_id`) WHERE "workflow_state_events"."webhook_inbox_id" is not null;--> statement-breakpoint
CREATE INDEX `workflow_state_events_workflow_idx` ON `workflow_state_events` (`workflow_type`,`aggregate_id`,`workflow_sequence`);--> statement-breakpoint
CREATE INDEX `workflow_state_events_recorded_idx` ON `workflow_state_events` (`recorded_at`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_daily_reconciliations` (
	`business_date` text PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`stock_imbalance_count` integer DEFAULT 0 NOT NULL,
	`custody_imbalance_count` integer DEFAULT 0 NOT NULL,
	`money_imbalance_cents` integer DEFAULT 0 NOT NULL,
	`unresolved_command_count` integer DEFAULT 0 NOT NULL,
	`workflow_integrity_exception_count` integer DEFAULT 0 NOT NULL,
	`provider_evidence_mismatch_count` integer DEFAULT 0 NOT NULL,
	`workflow_evidence_json` text DEFAULT '{}' NOT NULL,
	`evidence_sha256` text,
	`evidence_scope` text DEFAULT 'INTERNAL_ONLY' NOT NULL,
	`provider_cutoff_at` integer,
	`close_request_id` text,
	`closed_by_member_id` text,
	`opened_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`closed_at` text,
	FOREIGN KEY (`closed_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "daily_reconciliations_date" CHECK(length("__new_daily_reconciliations"."business_date") = 10 and date("__new_daily_reconciliations"."business_date", '+0 days') = "__new_daily_reconciliations"."business_date"),
	CONSTRAINT "daily_reconciliations_status" CHECK("__new_daily_reconciliations"."status" in ('OPEN', 'CLEAN', 'EXCEPTION')),
	CONSTRAINT "daily_reconciliations_counts" CHECK("__new_daily_reconciliations"."stock_imbalance_count" >= 0 and "__new_daily_reconciliations"."custody_imbalance_count" >= 0 and "__new_daily_reconciliations"."unresolved_command_count" >= 0 and "__new_daily_reconciliations"."workflow_integrity_exception_count" >= 0 and "__new_daily_reconciliations"."provider_evidence_mismatch_count" >= 0),
	CONSTRAINT "daily_reconciliations_workflow_evidence" CHECK(json_valid("__new_daily_reconciliations"."workflow_evidence_json") and json_type("__new_daily_reconciliations"."workflow_evidence_json") = 'object' and length("__new_daily_reconciliations"."workflow_evidence_json") between 2 and 32768),
	CONSTRAINT "daily_reconciliations_evidence_scope" CHECK("__new_daily_reconciliations"."evidence_scope" in ('INTERNAL_ONLY', 'PROVIDER_MATCHED')),
	CONSTRAINT "daily_reconciliations_provider_cutoff" CHECK(("__new_daily_reconciliations"."evidence_scope" = 'INTERNAL_ONLY' and "__new_daily_reconciliations"."provider_cutoff_at" is null) or ("__new_daily_reconciliations"."evidence_scope" = 'PROVIDER_MATCHED' and "__new_daily_reconciliations"."provider_cutoff_at" is not null and "__new_daily_reconciliations"."provider_cutoff_at" >= 0)),
	CONSTRAINT "daily_reconciliations_close_state" CHECK(("__new_daily_reconciliations"."status" = 'OPEN' and "__new_daily_reconciliations"."closed_at" is null and "__new_daily_reconciliations"."closed_by_member_id" is null) or ("__new_daily_reconciliations"."status" in ('CLEAN', 'EXCEPTION') and "__new_daily_reconciliations"."closed_at" is not null and "__new_daily_reconciliations"."closed_by_member_id" is not null)),
	CONSTRAINT "daily_reconciliations_clean_state" CHECK("__new_daily_reconciliations"."status" <> 'CLEAN' or ("__new_daily_reconciliations"."stock_imbalance_count" = 0 and "__new_daily_reconciliations"."custody_imbalance_count" = 0 and "__new_daily_reconciliations"."money_imbalance_cents" = 0 and "__new_daily_reconciliations"."unresolved_command_count" = 0 and "__new_daily_reconciliations"."workflow_integrity_exception_count" = 0 and "__new_daily_reconciliations"."provider_evidence_mismatch_count" = 0 and length("__new_daily_reconciliations"."evidence_sha256") = 64))
);
--> statement-breakpoint
INSERT INTO `__new_daily_reconciliations`("business_date", "status", "stock_imbalance_count", "custody_imbalance_count", "money_imbalance_cents", "unresolved_command_count", "workflow_integrity_exception_count", "provider_evidence_mismatch_count", "workflow_evidence_json", "evidence_sha256", "evidence_scope", "provider_cutoff_at", "close_request_id", "closed_by_member_id", "opened_at", "closed_at") SELECT "business_date", "status", "stock_imbalance_count", "custody_imbalance_count", "money_imbalance_cents", 0, 0, 0, '{}', "evidence_sha256", "evidence_scope", NULL, "close_request_id", "closed_by_member_id", "opened_at", "closed_at" FROM `daily_reconciliations`;--> statement-breakpoint
DROP TABLE `daily_reconciliations`;--> statement-breakpoint
ALTER TABLE `__new_daily_reconciliations` RENAME TO `daily_reconciliations`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `daily_reconciliations_status_date_idx` ON `daily_reconciliations` (`status`,`business_date`);--> statement-breakpoint
CREATE TABLE `__new_integration_webhook_inbox` (
	`id` text PRIMARY KEY NOT NULL,
	`provider_key` text NOT NULL,
	`external_event_id` text NOT NULL,
	`event_type` text NOT NULL,
	`correlation_key` text,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`payload_sha256` text NOT NULL,
	`verification_evidence_sha256` text,
	`signature_verified_at` integer,
	`status` text DEFAULT 'RECEIVED' NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`last_error_code` text,
	`received_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`processed_at` text,
	CONSTRAINT "integration_webhook_provider" CHECK("__new_integration_webhook_inbox"."provider_key" in ('IDENTITY', 'PAYMENTS', 'WAREHOUSE', 'CARRIER', 'NOTIFICATIONS', 'PAYOUTS')),
	CONSTRAINT "integration_webhook_event_length" CHECK(length("__new_integration_webhook_inbox"."external_event_id") between 1 and 255 and length("__new_integration_webhook_inbox"."event_type") between 1 and 120),
	CONSTRAINT "integration_webhook_correlation" CHECK("__new_integration_webhook_inbox"."correlation_key" is null or length("__new_integration_webhook_inbox"."correlation_key") between 3 and 180),
	CONSTRAINT "integration_webhook_payload" CHECK(json_valid("__new_integration_webhook_inbox"."payload_json") and json_type("__new_integration_webhook_inbox"."payload_json") = 'object' and length("__new_integration_webhook_inbox"."payload_json") between 2 and 32768),
	CONSTRAINT "integration_webhook_hash" CHECK(length("__new_integration_webhook_inbox"."payload_sha256") = 64 and "__new_integration_webhook_inbox"."payload_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "integration_webhook_verification" CHECK(("__new_integration_webhook_inbox"."verification_evidence_sha256" is null and "__new_integration_webhook_inbox"."signature_verified_at" is null) or ("__new_integration_webhook_inbox"."verification_evidence_sha256" is not null and length("__new_integration_webhook_inbox"."verification_evidence_sha256") = 64 and "__new_integration_webhook_inbox"."verification_evidence_sha256" not glob '*[^0-9a-f]*' and "__new_integration_webhook_inbox"."signature_verified_at" is not null and "__new_integration_webhook_inbox"."signature_verified_at" >= 0)),
	CONSTRAINT "integration_webhook_status" CHECK("__new_integration_webhook_inbox"."status" in ('RECEIVED', 'PROCESSING', 'PROCESSED', 'REJECTED', 'FAILED')),
	CONSTRAINT "integration_webhook_attempts" CHECK("__new_integration_webhook_inbox"."attempt_count" between 0 and 100)
);
--> statement-breakpoint
INSERT INTO `__new_integration_webhook_inbox`("id", "provider_key", "external_event_id", "event_type", "correlation_key", "payload_json", "payload_sha256", "verification_evidence_sha256", "signature_verified_at", "status", "attempt_count", "last_error_code", "received_at", "processed_at") SELECT "id", "provider_key", "external_event_id", "event_type", NULL, '{}', "payload_sha256", NULL, NULL, "status", "attempt_count", "last_error_code", "received_at", "processed_at" FROM `integration_webhook_inbox`;--> statement-breakpoint
DROP TABLE `integration_webhook_inbox`;--> statement-breakpoint
ALTER TABLE `__new_integration_webhook_inbox` RENAME TO `integration_webhook_inbox`;--> statement-breakpoint
CREATE UNIQUE INDEX `integration_webhook_provider_event_unique` ON `integration_webhook_inbox` (`provider_key`,`external_event_id`);--> statement-breakpoint
CREATE INDEX `integration_webhook_status_received_idx` ON `integration_webhook_inbox` (`status`,`received_at`);
--> statement-breakpoint
CREATE TRIGGER workflow_commands_sensitive_insert
BEFORE INSERT ON workflow_commands
WHEN EXISTS (
  SELECT 1 FROM json_tree(NEW.payload_json)
  WHERE key IS NOT NULL
    AND lower(replace(replace(replace(key, '_', ''), '-', ''), ' ', '')) IN (
      'pan', 'primaryaccountnumber', 'cardnumber', 'cvv', 'cvc', 'securitycode',
      'ssn', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate',
      'document', 'documentnumber', 'documentimage', 'identitydocument',
      'biometric', 'biometrics', 'address', 'streetaddress',
      'rawbody', 'rawpayload', 'rawwebhook', 'apikey', 'secret',
      'webhooksecret', 'password', 'token', 'paymentmethodtoken',
      'bankaccount', 'routingnumber'
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow command payload contains forbidden sensitive data'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_sensitive_update
BEFORE UPDATE ON workflow_commands
WHEN EXISTS (
  SELECT 1 FROM json_tree(NEW.payload_json)
  WHERE key IS NOT NULL
    AND lower(replace(replace(replace(key, '_', ''), '-', ''), ' ', '')) IN (
      'pan', 'primaryaccountnumber', 'cardnumber', 'cvv', 'cvc', 'securitycode',
      'ssn', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate',
      'document', 'documentnumber', 'documentimage', 'identitydocument',
      'biometric', 'biometrics', 'address', 'streetaddress',
      'rawbody', 'rawpayload', 'rawwebhook', 'apikey', 'secret',
      'webhooksecret', 'password', 'token', 'paymentmethodtoken',
      'bankaccount', 'routingnumber'
    )
) OR (
  NEW.result_json IS NOT NULL AND EXISTS (
    SELECT 1 FROM json_tree(NEW.result_json)
    WHERE key IS NOT NULL
      AND lower(replace(replace(replace(key, '_', ''), '-', ''), ' ', '')) IN (
        'pan', 'primaryaccountnumber', 'cardnumber', 'cvv', 'cvc', 'securitycode',
        'ssn', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate',
        'document', 'documentnumber', 'documentimage', 'identitydocument',
        'biometric', 'biometrics', 'address', 'streetaddress',
        'rawbody', 'rawpayload', 'rawwebhook', 'apikey', 'secret',
        'webhooksecret', 'password', 'token', 'paymentmethodtoken',
        'bankaccount', 'routingnumber'
      )
  )
)
BEGIN SELECT RAISE(ABORT, 'workflow command result contains forbidden sensitive data'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_predecessor_binding
BEFORE INSERT ON workflow_commands
WHEN NEW.predecessor_command_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM workflow_commands predecessor
  WHERE predecessor.id = NEW.predecessor_command_id
    AND predecessor.id <> NEW.id
    AND predecessor.workflow_type = NEW.workflow_type
    AND predecessor.aggregate_id = NEW.aggregate_id
    AND predecessor.runtime_mode = NEW.runtime_mode
    AND predecessor.status = 'SUCCEEDED'
)
BEGIN SELECT RAISE(ABORT, 'workflow command predecessor binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_compensation_binding
BEFORE INSERT ON workflow_commands
WHEN
  (NEW.command_type IN ('PAYMENT_VOID', 'PAYMENT_REFUND', 'WAREHOUSE_HOLD_RELEASE')
    AND NEW.compensates_command_id IS NULL)
  OR (NEW.command_type NOT IN (
      'PAYMENT_VOID', 'PAYMENT_REFUND', 'WAREHOUSE_HOLD_RELEASE',
      'WAREHOUSE_CUSTODY_CONFIRM'
    ) AND NEW.compensates_command_id IS NOT NULL)
  OR (NEW.compensates_command_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM workflow_commands original
    WHERE original.id = NEW.compensates_command_id
      AND original.id <> NEW.id
      AND original.workflow_type = NEW.workflow_type
      AND original.aggregate_id = NEW.aggregate_id
      AND original.runtime_mode = NEW.runtime_mode
      AND original.status = 'SUCCEEDED'
      AND original.compensates_command_id IS NULL
      AND (
        (NEW.command_type = 'PAYMENT_VOID'
          AND original.command_type = 'PAYMENT_AUTHORIZE')
        OR (NEW.command_type = 'PAYMENT_REFUND'
          AND original.command_type = 'PAYMENT_CAPTURE')
        OR (NEW.command_type = 'WAREHOUSE_HOLD_RELEASE'
          AND original.command_type = 'WAREHOUSE_HOLD_CREATE')
        OR (NEW.command_type = 'WAREHOUSE_CUSTODY_CONFIRM'
          AND original.command_type = 'WAREHOUSE_CUSTODY_CONFIRM')
      )
  ))
BEGIN SELECT RAISE(ABORT, 'workflow command compensation binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_immutable_identity
BEFORE UPDATE ON workflow_commands
WHEN
  NEW.id IS NOT OLD.id
  OR NEW.workflow_type IS NOT OLD.workflow_type
  OR NEW.aggregate_id IS NOT OLD.aggregate_id
  OR NEW.actor_member_id IS NOT OLD.actor_member_id
  OR NEW.client_request_id IS NOT OLD.client_request_id
  OR NEW.request_id IS NOT OLD.request_id
  OR NEW.runtime_mode IS NOT OLD.runtime_mode
  OR NEW.business_date IS NOT OLD.business_date
  OR NEW.dedupe_key IS NOT OLD.dedupe_key
  OR NEW.predecessor_command_id IS NOT OLD.predecessor_command_id
  OR NEW.compensates_command_id IS NOT OLD.compensates_command_id
  OR NEW.command_type IS NOT OLD.command_type
  OR NEW.provider_key IS NOT OLD.provider_key
  OR NEW.provider_idempotency_key IS NOT OLD.provider_idempotency_key
  OR NEW.payload_version IS NOT OLD.payload_version
  OR NEW.payload_json IS NOT OLD.payload_json
  OR NEW.payload_sha256 IS NOT OLD.payload_sha256
  OR NEW.sensitive_input_ref IS NOT OLD.sensitive_input_ref
  OR NEW.expected_state IS NOT OLD.expected_state
  OR NEW.success_state IS NOT OLD.success_state
  OR NEW.rejection_state IS NOT OLD.rejection_state
  OR NEW.amount_cents IS NOT OLD.amount_cents
  OR NEW.currency IS NOT OLD.currency
  OR NEW.max_attempts IS NOT OLD.max_attempts
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'workflow command identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_provider_result_set_once
BEFORE UPDATE ON workflow_commands
WHEN
  (OLD.provider_reference IS NOT NULL
    AND NEW.provider_reference IS NOT OLD.provider_reference)
  OR (OLD.result_json IS NOT NULL AND NEW.result_json IS NOT OLD.result_json)
  OR (OLD.result_sha256 IS NOT NULL
    AND NEW.result_sha256 IS NOT OLD.result_sha256)
BEGIN SELECT RAISE(ABORT, 'workflow command provider result is set-once'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_terminal_immutable
BEFORE UPDATE ON workflow_commands
WHEN OLD.status IN ('SUCCEEDED', 'REJECTED', 'DEAD_LETTER', 'CANCELLED')
BEGIN SELECT RAISE(ABORT, 'terminal workflow commands are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_no_delete
BEFORE DELETE ON workflow_commands
BEGIN SELECT RAISE(ABORT, 'workflow commands cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_status_transition
BEFORE UPDATE ON workflow_commands
WHEN NOT (
  (OLD.status = 'PENDING' AND NEW.status IN ('IN_FLIGHT', 'CANCELLED'))
  OR (OLD.status = 'RETRY_WAIT' AND NEW.status IN ('IN_FLIGHT', 'CANCELLED'))
  OR (OLD.status = 'IN_FLIGHT' AND NEW.status IN (
    'IN_FLIGHT', 'WAITING_PROVIDER', 'RETRY_WAIT',
    'RECONCILIATION_REQUIRED', 'SUCCEEDED', 'REJECTED', 'DEAD_LETTER'
  ))
  OR (OLD.status = 'WAITING_PROVIDER' AND NEW.status IN (
    'SUCCEEDED', 'REJECTED', 'RECONCILIATION_REQUIRED', 'DEAD_LETTER'
  ))
  OR (OLD.status = 'RECONCILIATION_REQUIRED' AND NEW.status IN (
    'RETRY_WAIT', 'SUCCEEDED', 'REJECTED', 'DEAD_LETTER'
  ))
)
BEGIN SELECT RAISE(ABORT, 'illegal workflow command status transition'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_transition_shape
BEFORE UPDATE ON workflow_commands
WHEN
  NEW.updated_at < OLD.updated_at
  OR (
    OLD.status IN ('PENDING', 'RETRY_WAIT') AND NEW.status = 'IN_FLIGHT'
    AND NOT (
      NEW.claim_count = OLD.claim_count + 1
      AND NEW.attempt_count = OLD.attempt_count
      AND OLD.attempt_count < OLD.max_attempts
      AND OLD.available_at <= NEW.updated_at
      AND NEW.dispatch_started_at IS NULL
    )
  )
  OR (
    OLD.status IN ('PENDING', 'RETRY_WAIT') AND NEW.status = 'CANCELLED'
    AND NOT (
      NEW.claim_count = OLD.claim_count
      AND NEW.attempt_count = OLD.attempt_count
    )
  )
  OR (
    OLD.status = 'IN_FLIGHT' AND NEW.status = 'IN_FLIGHT'
    AND NOT (
      (
        OLD.lease_expires_at <= NEW.updated_at
        AND OLD.dispatch_started_at IS NULL
        AND NEW.claim_count = OLD.claim_count + 1
        AND NEW.attempt_count = OLD.attempt_count
        AND NEW.lease_token <> OLD.lease_token
        AND NEW.dispatch_started_at IS NULL
      )
      OR (
        NEW.claim_count = OLD.claim_count
        AND NEW.attempt_count = OLD.attempt_count + 1
        AND OLD.attempt_count < OLD.max_attempts
        AND OLD.dispatch_started_at IS NULL
        AND NEW.dispatch_started_at = NEW.updated_at
        AND NEW.lease_owner = OLD.lease_owner
        AND NEW.lease_token = OLD.lease_token
        AND NEW.lease_token_sha256 = OLD.lease_token_sha256
        AND NEW.lease_expires_at >= OLD.lease_expires_at
      )
      OR (
        NEW.claim_count = OLD.claim_count
        AND NEW.attempt_count = OLD.attempt_count
        AND NEW.dispatch_started_at IS OLD.dispatch_started_at
        AND NEW.lease_owner = OLD.lease_owner
        AND NEW.lease_token = OLD.lease_token
        AND NEW.lease_token_sha256 = OLD.lease_token_sha256
        AND NEW.lease_expires_at > OLD.lease_expires_at
      )
    )
  )
  OR (
    OLD.status = 'IN_FLIGHT' AND NEW.status <> 'IN_FLIGHT'
    AND NOT (
      NEW.claim_count = OLD.claim_count
      AND NEW.attempt_count = OLD.attempt_count
      AND (
        (OLD.lease_expires_at > NEW.updated_at
          AND (OLD.dispatch_started_at IS NOT NULL OR NEW.status = 'RETRY_WAIT'))
        OR (OLD.lease_expires_at <= NEW.updated_at
          AND OLD.dispatch_started_at IS NULL
          AND NEW.status = 'RETRY_WAIT')
        OR (OLD.lease_expires_at <= NEW.updated_at
          AND OLD.dispatch_started_at IS NOT NULL
          AND NEW.status = 'RECONCILIATION_REQUIRED')
      )
    )
  )
  OR (
    OLD.status IN ('WAITING_PROVIDER', 'RECONCILIATION_REQUIRED')
    AND NOT (
      NEW.claim_count = OLD.claim_count
      AND NEW.attempt_count = OLD.attempt_count
    )
  )
BEGIN SELECT RAISE(ABORT, 'workflow command transition counters or lease fence mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_retry_exhaustion
BEFORE UPDATE ON workflow_commands
WHEN NEW.status = 'RETRY_WAIT' AND NEW.attempt_count >= NEW.max_attempts
BEGIN SELECT RAISE(ABORT, 'exhausted workflow command must dead-letter'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_command_attempt_events_no_update
BEFORE UPDATE ON workflow_command_attempt_events
BEGIN SELECT RAISE(ABORT, 'workflow command attempt events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_command_attempt_events_no_delete
BEFORE DELETE ON workflow_command_attempt_events
BEGIN SELECT RAISE(ABORT, 'workflow command attempt events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_command_attempt_events_sensitive
BEFORE INSERT ON workflow_command_attempt_events
WHEN EXISTS (
  SELECT 1 FROM json_tree(NEW.detail_json)
  WHERE key IS NOT NULL
    AND lower(replace(replace(replace(key, '_', ''), '-', ''), ' ', '')) IN (
      'pan', 'primaryaccountnumber', 'cardnumber', 'cvv', 'cvc', 'securitycode',
      'ssn', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate',
      'document', 'documentnumber', 'documentimage', 'identitydocument',
      'biometric', 'biometrics', 'address', 'streetaddress',
      'rawbody', 'rawpayload', 'rawwebhook', 'apikey', 'secret',
      'webhooksecret', 'password', 'token', 'paymentmethodtoken',
      'bankaccount', 'routingnumber'
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow attempt detail contains forbidden sensitive data'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_command_attempt_events_binding
BEFORE INSERT ON workflow_command_attempt_events
WHEN NOT EXISTS (
  SELECT 1 FROM workflow_commands command
  WHERE command.id = NEW.command_id
    AND command.status = NEW.to_status
    AND command.claim_count = NEW.claim_count
    AND command.attempt_count = NEW.attempt_count
    AND command.updated_at = NEW.occurred_at
    AND NEW.evidence_sha256 = COALESCE(
      command.last_attempt_evidence_sha256,
      command.result_sha256,
      command.payload_sha256
    )
    AND (
      (NEW.event_type = 'QUEUED'
        AND NEW.from_status = 'NONE' AND NEW.to_status = 'PENDING'
        AND NEW.claim_count = 0 AND NEW.attempt_count = 0)
      OR (NEW.event_type = 'CLAIMED'
        AND NEW.from_status IN ('PENDING', 'RETRY_WAIT')
        AND NEW.to_status = 'IN_FLIGHT')
      OR (NEW.event_type = 'LEASE_RECLAIMED'
        AND NEW.from_status = 'IN_FLIGHT' AND NEW.to_status = 'IN_FLIGHT')
      OR (NEW.event_type = 'DISPATCH_STARTED'
        AND NEW.from_status = 'IN_FLIGHT' AND NEW.to_status = 'IN_FLIGHT'
        AND NEW.attempt_count >= 1)
      OR (NEW.event_type = 'LEASE_RENEWED'
        AND NEW.from_status = 'IN_FLIGHT' AND NEW.to_status = 'IN_FLIGHT')
      OR (NEW.event_type = 'RETRY_SCHEDULED'
        AND NEW.from_status IN ('IN_FLIGHT', 'RECONCILIATION_REQUIRED')
        AND NEW.to_status = 'RETRY_WAIT')
      OR (NEW.event_type = 'WAITING_PROVIDER'
        AND NEW.from_status = 'IN_FLIGHT'
        AND NEW.to_status = 'WAITING_PROVIDER')
      OR (NEW.event_type = 'RECONCILIATION_REQUIRED'
        AND NEW.from_status IN ('IN_FLIGHT', 'WAITING_PROVIDER')
        AND NEW.to_status = 'RECONCILIATION_REQUIRED')
      OR (NEW.event_type = 'SUCCEEDED'
        AND NEW.from_status IN (
          'IN_FLIGHT', 'WAITING_PROVIDER', 'RECONCILIATION_REQUIRED'
        ) AND NEW.to_status = 'SUCCEEDED')
      OR (NEW.event_type = 'REJECTED'
        AND NEW.from_status IN (
          'IN_FLIGHT', 'WAITING_PROVIDER', 'RECONCILIATION_REQUIRED'
        ) AND NEW.to_status = 'REJECTED')
      OR (NEW.event_type = 'DEAD_LETTER'
        AND NEW.from_status IN (
          'IN_FLIGHT', 'WAITING_PROVIDER', 'RECONCILIATION_REQUIRED'
        ) AND NEW.to_status = 'DEAD_LETTER')
      OR (NEW.event_type = 'CANCELLED'
        AND NEW.from_status IN ('PENDING', 'RETRY_WAIT')
        AND NEW.to_status = 'CANCELLED')
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow attempt event does not match command transition'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_command_attempt_events_monotonic
BEFORE INSERT ON workflow_command_attempt_events
WHEN
  NEW.claim_count < COALESCE((
    SELECT MAX(claim_count) FROM workflow_command_attempt_events
    WHERE command_id = NEW.command_id
  ), 0)
  OR NEW.attempt_count < COALESCE((
    SELECT MAX(attempt_count) FROM workflow_command_attempt_events
    WHERE command_id = NEW.command_id
  ), 0)
  OR NEW.occurred_at < COALESCE((
    SELECT MAX(occurred_at) FROM workflow_command_attempt_events
    WHERE command_id = NEW.command_id
  ), 0)
BEGIN SELECT RAISE(ABORT, 'workflow attempt evidence is not monotonic'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_attempt_queued
AFTER INSERT ON workflow_commands
BEGIN
  INSERT INTO workflow_command_attempt_events (
    id, command_id, dedupe_key, event_type, from_status, to_status,
    claim_count, attempt_count, lease_owner, lease_token_sha256,
    provider_reference, error_code, evidence_sha256, detail_json, occurred_at
  ) VALUES (
    'workflow-attempt:' || NEW.id || ':queued',
    NEW.id,
    'workflow-attempt:' || NEW.id || ':queued',
    'QUEUED', 'NONE', 'PENDING', 0, 0, NULL, NULL, NULL, NULL,
    NEW.payload_sha256,
    json_object(
      'commandType', NEW.command_type,
      'providerKey', NEW.provider_key,
      'providerIdempotencyKey', NEW.provider_idempotency_key,
      'runtimeMode', NEW.runtime_mode,
      'payloadSha256', NEW.payload_sha256
    ),
    NEW.updated_at
  );
END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_no_update
BEFORE UPDATE ON workflow_state_events
BEGIN SELECT RAISE(ABORT, 'workflow state events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_no_delete
BEFORE DELETE ON workflow_state_events
BEGIN SELECT RAISE(ABORT, 'workflow state events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_sensitive
BEFORE INSERT ON workflow_state_events
WHEN EXISTS (
  SELECT 1 FROM json_tree(NEW.detail_json)
  WHERE key IS NOT NULL
    AND lower(replace(replace(replace(key, '_', ''), '-', ''), ' ', '')) IN (
      'pan', 'primaryaccountnumber', 'cardnumber', 'cvv', 'cvc', 'securitycode',
      'ssn', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate',
      'document', 'documentnumber', 'documentimage', 'identitydocument',
      'biometric', 'biometrics', 'address', 'streetaddress',
      'rawbody', 'rawpayload', 'rawwebhook', 'apikey', 'secret',
      'webhooksecret', 'password', 'token', 'paymentmethodtoken',
      'bankaccount', 'routingnumber'
    )
)
BEGIN SELECT RAISE(ABORT, 'workflow state detail contains forbidden sensitive data'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_predecessor
BEFORE INSERT ON workflow_state_events
WHEN
  NEW.workflow_sequence <> COALESCE((
    SELECT MAX(workflow_sequence) + 1
    FROM workflow_state_events
    WHERE workflow_type = NEW.workflow_type
      AND aggregate_id = NEW.aggregate_id
  ), 1)
  OR NEW.from_state <> COALESCE((
    SELECT to_state
    FROM workflow_state_events
    WHERE workflow_type = NEW.workflow_type
      AND aggregate_id = NEW.aggregate_id
    ORDER BY workflow_sequence DESC
    LIMIT 1
  ), 'NONE')
  OR NEW.occurred_at < COALESCE((
    SELECT occurred_at
    FROM workflow_state_events
    WHERE workflow_type = NEW.workflow_type
      AND aggregate_id = NEW.aggregate_id
    ORDER BY workflow_sequence DESC
    LIMIT 1
  ), 0)
BEGIN SELECT RAISE(ABORT, 'workflow state predecessor or time mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_command_binding
BEFORE INSERT ON workflow_state_events
WHEN NEW.command_id IS NULL OR NOT EXISTS (
  SELECT 1 FROM workflow_commands command
  WHERE command.id = NEW.command_id
    AND command.workflow_type = NEW.workflow_type
    AND command.aggregate_id = NEW.aggregate_id
    AND command.created_at <= NEW.occurred_at
)
BEGIN SELECT RAISE(ABORT, 'workflow state command binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_source_binding
BEFORE INSERT ON workflow_state_events
WHEN NOT (
  (NEW.source_type = 'MEMBER'
    AND NEW.actor_member_id IS NOT NULL
    AND NEW.webhook_inbox_id IS NULL
    AND NEW.provider_reference IS NULL)
  OR (NEW.source_type = 'OPERATIONS'
    AND NEW.actor_member_id IS NOT NULL
    AND NEW.webhook_inbox_id IS NULL)
  OR (NEW.source_type = 'SYSTEM'
    AND NEW.actor_member_id IS NULL
    AND NEW.webhook_inbox_id IS NULL)
  OR (NEW.source_type = 'PROVIDER'
    AND NEW.actor_member_id IS NULL
    AND NEW.webhook_inbox_id IS NULL
    AND NEW.command_id IS NOT NULL
    AND NEW.provider_reference IS NOT NULL)
  OR (NEW.source_type = 'WEBHOOK'
    AND NEW.actor_member_id IS NULL
    AND NEW.webhook_inbox_id IS NOT NULL
    AND NEW.command_id IS NOT NULL
    AND NEW.provider_reference IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM integration_webhook_inbox webhook
      JOIN workflow_commands command ON command.id = NEW.command_id
      WHERE webhook.id = NEW.webhook_inbox_id
        AND webhook.provider_key = command.provider_key
        AND webhook.verification_evidence_sha256 IS NOT NULL
        AND webhook.signature_verified_at IS NOT NULL
    ))
)
BEGIN SELECT RAISE(ABORT, 'workflow state source binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_state_events_result_binding
BEFORE INSERT ON workflow_state_events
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
        AND NEW.from_state = command.expected_state
        AND NEW.to_state = command.success_state
        AND NEW.evidence_sha256 = command.result_sha256
        AND NEW.provider_reference IS command.provider_reference)
      OR (NEW.event_type = 'COMMAND_REJECTED'
        AND command.status = 'REJECTED'
        AND NEW.from_state = command.expected_state
        AND NEW.to_state = command.rejection_state
        AND NEW.evidence_sha256 = command.result_sha256
        AND NEW.provider_reference IS command.provider_reference)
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
CREATE TRIGGER integration_webhook_inbox_sensitive_insert
BEFORE INSERT ON integration_webhook_inbox
WHEN EXISTS (
  SELECT 1 FROM json_tree(NEW.payload_json)
  WHERE key IS NOT NULL
    AND lower(replace(replace(replace(key, '_', ''), '-', ''), ' ', '')) IN (
      'pan', 'primaryaccountnumber', 'cardnumber', 'cvv', 'cvc', 'securitycode',
      'ssn', 'socialsecuritynumber', 'dob', 'dateofbirth', 'birthdate',
      'document', 'documentnumber', 'documentimage', 'identitydocument',
      'biometric', 'biometrics', 'address', 'streetaddress',
      'rawbody', 'rawpayload', 'rawwebhook', 'apikey', 'secret',
      'webhooksecret', 'password', 'token', 'paymentmethodtoken',
      'bankaccount', 'routingnumber'
    )
)
BEGIN SELECT RAISE(ABORT, 'webhook payload contains forbidden sensitive data'); END;
--> statement-breakpoint
CREATE TRIGGER integration_webhook_inbox_verified_insert
BEFORE INSERT ON integration_webhook_inbox
WHEN NEW.verification_evidence_sha256 IS NULL
  OR NEW.signature_verified_at IS NULL
BEGIN SELECT RAISE(ABORT, 'webhook signature must be verified before insertion'); END;
--> statement-breakpoint
CREATE TRIGGER integration_webhook_inbox_immutable_identity
BEFORE UPDATE ON integration_webhook_inbox
WHEN
  NEW.id IS NOT OLD.id
  OR NEW.provider_key IS NOT OLD.provider_key
  OR NEW.external_event_id IS NOT OLD.external_event_id
  OR NEW.event_type IS NOT OLD.event_type
  OR NEW.correlation_key IS NOT OLD.correlation_key
  OR NEW.payload_json IS NOT OLD.payload_json
  OR NEW.payload_sha256 IS NOT OLD.payload_sha256
  OR NEW.verification_evidence_sha256 IS NOT OLD.verification_evidence_sha256
  OR NEW.signature_verified_at IS NOT OLD.signature_verified_at
  OR NEW.received_at IS NOT OLD.received_at
BEGIN SELECT RAISE(ABORT, 'webhook evidence identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER integration_webhook_inbox_status_transition
BEFORE UPDATE ON integration_webhook_inbox
WHEN NOT (
  (OLD.status = 'RECEIVED'
    AND NEW.status IN ('PROCESSING', 'REJECTED', 'FAILED'))
  OR (OLD.status = 'PROCESSING'
    AND NEW.status IN ('PROCESSED', 'REJECTED', 'FAILED'))
  OR (OLD.status = 'FAILED'
    AND NEW.status IN ('PROCESSING', 'REJECTED'))
)
BEGIN SELECT RAISE(ABORT, 'illegal webhook status transition'); END;
--> statement-breakpoint
CREATE TRIGGER integration_webhook_inbox_transition_shape
BEFORE UPDATE ON integration_webhook_inbox
WHEN
  (NEW.status = 'PROCESSING'
    AND NEW.attempt_count <> OLD.attempt_count + 1)
  OR (NEW.status <> 'PROCESSING'
    AND NEW.attempt_count <> OLD.attempt_count)
  OR (NEW.status = 'PROCESSED' AND NEW.processed_at IS NULL)
  OR (NEW.status <> 'PROCESSED' AND NEW.processed_at IS NOT OLD.processed_at)
BEGIN SELECT RAISE(ABORT, 'webhook attempt or completion evidence mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER integration_webhook_inbox_no_delete
BEFORE DELETE ON integration_webhook_inbox
BEGIN SELECT RAISE(ABORT, 'webhook evidence cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER daily_reconciliations_closed_no_update
BEFORE UPDATE ON daily_reconciliations
WHEN OLD.status <> 'OPEN'
BEGIN SELECT RAISE(ABORT, 'closed daily reconciliations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER daily_reconciliations_no_delete
BEFORE DELETE ON daily_reconciliations
BEGIN SELECT RAISE(ABORT, 'daily reconciliations cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER workflow_commands_attempt_transition
AFTER UPDATE ON workflow_commands
WHEN
  OLD.status IS NOT NEW.status
  OR OLD.claim_count IS NOT NEW.claim_count
  OR OLD.attempt_count IS NOT NEW.attempt_count
  OR OLD.lease_expires_at IS NOT NEW.lease_expires_at
BEGIN
  INSERT INTO workflow_command_attempt_events (
    id, command_id, dedupe_key, event_type, from_status, to_status,
    claim_count, attempt_count, lease_owner, lease_token_sha256,
    provider_reference, error_code, evidence_sha256, detail_json, occurred_at
  ) VALUES (
    'workflow-attempt:' || NEW.id || ':' ||
      lower(CASE
        WHEN NEW.status = 'IN_FLIGHT'
          AND OLD.status IN ('PENDING', 'RETRY_WAIT') THEN 'CLAIMED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          AND NEW.claim_count = OLD.claim_count + 1 THEN 'LEASE_RECLAIMED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          AND NEW.attempt_count = OLD.attempt_count + 1 THEN 'DISPATCH_STARTED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          THEN 'LEASE_RENEWED'
        WHEN NEW.status = 'RETRY_WAIT' THEN 'RETRY_SCHEDULED'
        WHEN NEW.status = 'WAITING_PROVIDER' THEN 'WAITING_PROVIDER'
        WHEN NEW.status = 'RECONCILIATION_REQUIRED'
          THEN 'RECONCILIATION_REQUIRED'
        WHEN NEW.status = 'SUCCEEDED' THEN 'SUCCEEDED'
        WHEN NEW.status = 'REJECTED' THEN 'REJECTED'
        WHEN NEW.status = 'DEAD_LETTER' THEN 'DEAD_LETTER'
        WHEN NEW.status = 'CANCELLED' THEN 'CANCELLED'
      END) ||
      ':c' || NEW.claim_count || ':a' || NEW.attempt_count ||
      ':t' || NEW.updated_at ||
      CASE WHEN NEW.status = 'IN_FLIGHT'
        THEN ':e' || NEW.lease_expires_at ELSE '' END,
    NEW.id,
    'workflow-attempt:' || NEW.id || ':' ||
      lower(CASE
        WHEN NEW.status = 'IN_FLIGHT'
          AND OLD.status IN ('PENDING', 'RETRY_WAIT') THEN 'CLAIMED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          AND NEW.claim_count = OLD.claim_count + 1 THEN 'LEASE_RECLAIMED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          AND NEW.attempt_count = OLD.attempt_count + 1 THEN 'DISPATCH_STARTED'
        WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
          THEN 'LEASE_RENEWED'
        WHEN NEW.status = 'RETRY_WAIT' THEN 'RETRY_SCHEDULED'
        WHEN NEW.status = 'WAITING_PROVIDER' THEN 'WAITING_PROVIDER'
        WHEN NEW.status = 'RECONCILIATION_REQUIRED'
          THEN 'RECONCILIATION_REQUIRED'
        WHEN NEW.status = 'SUCCEEDED' THEN 'SUCCEEDED'
        WHEN NEW.status = 'REJECTED' THEN 'REJECTED'
        WHEN NEW.status = 'DEAD_LETTER' THEN 'DEAD_LETTER'
        WHEN NEW.status = 'CANCELLED' THEN 'CANCELLED'
      END) ||
      ':c' || NEW.claim_count || ':a' || NEW.attempt_count ||
      ':t' || NEW.updated_at ||
      CASE WHEN NEW.status = 'IN_FLIGHT'
        THEN ':e' || NEW.lease_expires_at ELSE '' END,
    CASE
      WHEN NEW.status = 'IN_FLIGHT'
        AND OLD.status IN ('PENDING', 'RETRY_WAIT') THEN 'CLAIMED'
      WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
        AND NEW.claim_count = OLD.claim_count + 1 THEN 'LEASE_RECLAIMED'
      WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
        AND NEW.attempt_count = OLD.attempt_count + 1 THEN 'DISPATCH_STARTED'
      WHEN NEW.status = 'IN_FLIGHT' AND OLD.status = 'IN_FLIGHT'
        THEN 'LEASE_RENEWED'
      WHEN NEW.status = 'RETRY_WAIT' THEN 'RETRY_SCHEDULED'
      WHEN NEW.status = 'WAITING_PROVIDER' THEN 'WAITING_PROVIDER'
      WHEN NEW.status = 'RECONCILIATION_REQUIRED'
        THEN 'RECONCILIATION_REQUIRED'
      WHEN NEW.status = 'SUCCEEDED' THEN 'SUCCEEDED'
      WHEN NEW.status = 'REJECTED' THEN 'REJECTED'
      WHEN NEW.status = 'DEAD_LETTER' THEN 'DEAD_LETTER'
      WHEN NEW.status = 'CANCELLED' THEN 'CANCELLED'
    END,
    OLD.status,
    NEW.status,
    NEW.claim_count,
    NEW.attempt_count,
    CASE WHEN OLD.status = 'IN_FLIGHT'
      THEN OLD.lease_owner ELSE NEW.lease_owner END,
    CASE WHEN OLD.status = 'IN_FLIGHT'
      THEN OLD.lease_token_sha256 ELSE NEW.lease_token_sha256 END,
    NEW.provider_reference,
    NEW.last_error_code,
    COALESCE(
      NEW.last_attempt_evidence_sha256,
      NEW.result_sha256,
      NEW.payload_sha256
    ),
    json_object(
      'commandType', NEW.command_type,
      'providerKey', NEW.provider_key,
      'providerIdempotencyKey', NEW.provider_idempotency_key,
      'runtimeMode', NEW.runtime_mode,
      'claimCount', NEW.claim_count,
      'attemptCount', NEW.attempt_count,
      'payloadSha256', NEW.payload_sha256,
      'resultSha256', NEW.result_sha256,
      'previousDispatchStartedAt', OLD.dispatch_started_at,
      'providerReference', NEW.provider_reference,
      'errorCode', NEW.last_error_code
    ),
    NEW.updated_at
  );
END;
