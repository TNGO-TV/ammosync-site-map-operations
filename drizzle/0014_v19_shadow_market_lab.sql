CREATE TABLE `market_feature_snapshot_inputs` (
	`feature_snapshot_id` text NOT NULL,
	`offer_id` text NOT NULL,
	`rights_record_id` text NOT NULL,
	`source_use_grant_id` text,
	`identity_decision_id` text NOT NULL,
	`independence_assignment_id` text NOT NULL,
	`input_order` integer NOT NULL,
	`included` integer NOT NULL,
	`price_eligible` integer NOT NULL,
	`availability_eligible` integer NOT NULL,
	`contribution_weight_bps` integer NOT NULL,
	`exclusion_reason` text,
	`evidence_sha256` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`feature_snapshot_id`, `offer_id`),
	FOREIGN KEY (`feature_snapshot_id`) REFERENCES `market_feature_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`offer_id`) REFERENCES `market_normalized_offers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`rights_record_id`) REFERENCES `market_source_rights`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`source_use_grant_id`) REFERENCES `market_source_use_grants`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`identity_decision_id`) REFERENCES `market_sku_identity_decisions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`independence_assignment_id`) REFERENCES `market_source_independence_assignments`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_feature_snapshot_inputs_order" CHECK("market_feature_snapshot_inputs"."input_order" >= 1),
	CONSTRAINT "market_feature_snapshot_inputs_flags" CHECK("market_feature_snapshot_inputs"."included" in (0, 1) and "market_feature_snapshot_inputs"."price_eligible" in (0, 1) and "market_feature_snapshot_inputs"."availability_eligible" in (0, 1) and (("market_feature_snapshot_inputs"."included" = 1 and ("market_feature_snapshot_inputs"."price_eligible" = 1 or "market_feature_snapshot_inputs"."availability_eligible" = 1) and "market_feature_snapshot_inputs"."exclusion_reason" is null and "market_feature_snapshot_inputs"."contribution_weight_bps" between 1 and 10000) or ("market_feature_snapshot_inputs"."included" = 0 and "market_feature_snapshot_inputs"."price_eligible" = 0 and "market_feature_snapshot_inputs"."availability_eligible" = 0 and length("market_feature_snapshot_inputs"."exclusion_reason") between 3 and 80 and "market_feature_snapshot_inputs"."contribution_weight_bps" = 0))),
	CONSTRAINT "market_feature_snapshot_inputs_hash" CHECK(length("market_feature_snapshot_inputs"."evidence_sha256") = 64 and "market_feature_snapshot_inputs"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_feature_snapshot_inputs_time" CHECK("market_feature_snapshot_inputs"."created_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_feature_snapshot_inputs_order_unique` ON `market_feature_snapshot_inputs` (`feature_snapshot_id`,`input_order`);--> statement-breakpoint
CREATE INDEX `market_feature_snapshot_inputs_offer_idx` ON `market_feature_snapshot_inputs` (`offer_id`);--> statement-breakpoint
CREATE TABLE `market_feature_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`methodology_id` text NOT NULL,
	`purpose` text NOT NULL,
	`scope` text NOT NULL,
	`data_mode` text NOT NULL,
	`feature_schema_version` text NOT NULL,
	`data_cutoff_at` integer NOT NULL,
	`built_at` integer NOT NULL,
	`features_json` text NOT NULL,
	`features_sha256` text NOT NULL,
	`input_manifest_sha256` text NOT NULL,
	`input_count` integer NOT NULL,
	`included_input_count` integer NOT NULL,
	`independent_group_count` integer NOT NULL,
	`maximum_group_share_bps` integer NOT NULL,
	`status` text DEFAULT 'BUILDING' NOT NULL,
	`failure_code` text,
	`terminal_evidence_sha256` text,
	`completed_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `intelligence_products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`methodology_id`) REFERENCES `market_methodology_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_feature_snapshots_purpose" CHECK("market_feature_snapshots"."purpose" in ('BENCHMARK', 'MODEL_TRAINING', 'MODEL_EVALUATION')),
	CONSTRAINT "market_feature_snapshots_scope" CHECK("market_feature_snapshots"."scope" = 'US_AZ_DELIVERED_BEFORE_TAX_V1' and "market_feature_snapshots"."data_mode" = 'SHADOW'),
	CONSTRAINT "market_feature_snapshots_schema" CHECK(length("market_feature_snapshots"."feature_schema_version") between 3 and 80),
	CONSTRAINT "market_feature_snapshots_features" CHECK(json_valid("market_feature_snapshots"."features_json") and json_type("market_feature_snapshots"."features_json") = 'object' and length("market_feature_snapshots"."features_json") between 2 and 131072),
	CONSTRAINT "market_feature_snapshots_hashes" CHECK(length("market_feature_snapshots"."features_sha256") = 64 and "market_feature_snapshots"."features_sha256" not glob '*[^0-9a-f]*' and length("market_feature_snapshots"."input_manifest_sha256") = 64 and "market_feature_snapshots"."input_manifest_sha256" not glob '*[^0-9a-f]*' and ("market_feature_snapshots"."terminal_evidence_sha256" is null or (length("market_feature_snapshots"."terminal_evidence_sha256") = 64 and "market_feature_snapshots"."terminal_evidence_sha256" not glob '*[^0-9a-f]*'))),
	CONSTRAINT "market_feature_snapshots_counts" CHECK("market_feature_snapshots"."input_count" >= 0 and "market_feature_snapshots"."included_input_count" between 0 and "market_feature_snapshots"."input_count" and "market_feature_snapshots"."independent_group_count" between 0 and "market_feature_snapshots"."included_input_count" and "market_feature_snapshots"."maximum_group_share_bps" between 0 and 10000),
	CONSTRAINT "market_feature_snapshots_time" CHECK("market_feature_snapshots"."data_cutoff_at" >= 0 and "market_feature_snapshots"."built_at" >= "market_feature_snapshots"."data_cutoff_at" and "market_feature_snapshots"."created_at" >= "market_feature_snapshots"."built_at" and ("market_feature_snapshots"."completed_at" is null or "market_feature_snapshots"."completed_at" >= "market_feature_snapshots"."built_at")),
	CONSTRAINT "market_feature_snapshots_status" CHECK("market_feature_snapshots"."status" in ('BUILDING', 'SEALED', 'QUARANTINED') and (("market_feature_snapshots"."status" = 'BUILDING' and "market_feature_snapshots"."completed_at" is null and "market_feature_snapshots"."terminal_evidence_sha256" is null and "market_feature_snapshots"."failure_code" is null) or ("market_feature_snapshots"."status" = 'SEALED' and "market_feature_snapshots"."completed_at" is not null and "market_feature_snapshots"."terminal_evidence_sha256" is not null and "market_feature_snapshots"."failure_code" is null) or ("market_feature_snapshots"."status" = 'QUARANTINED' and "market_feature_snapshots"."completed_at" is not null and "market_feature_snapshots"."terminal_evidence_sha256" is not null and length("market_feature_snapshots"."failure_code") between 3 and 80)))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_feature_snapshots_identity_unique` ON `market_feature_snapshots` (`product_id`,`purpose`,`scope`,`data_cutoff_at`,`methodology_id`,`feature_schema_version`);--> statement-breakpoint
CREATE INDEX `market_feature_snapshots_product_cutoff_idx` ON `market_feature_snapshots` (`product_id`,`scope`,`data_cutoff_at`);--> statement-breakpoint
CREATE INDEX `market_feature_snapshots_status_idx` ON `market_feature_snapshots` (`status`,`purpose`,`built_at`);--> statement-breakpoint
CREATE TABLE `market_methodology_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`version` text NOT NULL,
	`scope` text NOT NULL,
	`feature_schema_version` text NOT NULL,
	`rules_json` text NOT NULL,
	`rules_sha256` text NOT NULL,
	`document_sha256` text NOT NULL,
	`minimum_observations` integer NOT NULL,
	`minimum_independent_groups` integer NOT NULL,
	`minimum_completeness_bps` integer NOT NULL,
	`maximum_group_share_bps` integer NOT NULL,
	`minimum_savings_bps` integer NOT NULL,
	`reference_stale_after_seconds` integer NOT NULL,
	`supersedes_id` text,
	`approved_by_member_id` text NOT NULL,
	`approval_evidence_sha256` text NOT NULL,
	`approved_at` integer NOT NULL,
	`effective_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`supersedes_id`) REFERENCES `market_methodology_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_methodology_versions_scope" CHECK("market_methodology_versions"."scope" = 'US_AZ_DELIVERED_BEFORE_TAX_V1'),
	CONSTRAINT "market_methodology_versions_identity" CHECK(length("market_methodology_versions"."version") between 3 and 80 and length("market_methodology_versions"."feature_schema_version") between 3 and 80),
	CONSTRAINT "market_methodology_versions_rules" CHECK(json_valid("market_methodology_versions"."rules_json") and json_type("market_methodology_versions"."rules_json") = 'object' and length("market_methodology_versions"."rules_json") between 2 and 32768),
	CONSTRAINT "market_methodology_versions_hashes" CHECK(length("market_methodology_versions"."rules_sha256") = 64 and "market_methodology_versions"."rules_sha256" not glob '*[^0-9a-f]*' and length("market_methodology_versions"."document_sha256") = 64 and "market_methodology_versions"."document_sha256" not glob '*[^0-9a-f]*' and length("market_methodology_versions"."approval_evidence_sha256") = 64 and "market_methodology_versions"."approval_evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_methodology_versions_thresholds" CHECK("market_methodology_versions"."minimum_observations" between 1 and 100000 and "market_methodology_versions"."minimum_independent_groups" between 1 and 10000 and "market_methodology_versions"."minimum_completeness_bps" between 1 and 10000 and "market_methodology_versions"."maximum_group_share_bps" between 1 and 10000 and "market_methodology_versions"."minimum_savings_bps" between 1 and 10000 and "market_methodology_versions"."reference_stale_after_seconds" between 60 and 2592000),
	CONSTRAINT "market_methodology_versions_time" CHECK("market_methodology_versions"."approved_at" >= 0 and "market_methodology_versions"."effective_at" >= "market_methodology_versions"."approved_at" and "market_methodology_versions"."created_at" >= 0),
	CONSTRAINT "market_methodology_versions_supersedes" CHECK("market_methodology_versions"."supersedes_id" is null or "market_methodology_versions"."supersedes_id" <> "market_methodology_versions"."id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_methodology_versions_version_unique` ON `market_methodology_versions` (`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `market_methodology_versions_scope_effective_unique` ON `market_methodology_versions` (`scope`,`effective_at`);--> statement-breakpoint
CREATE INDEX `market_methodology_versions_scope_effective_idx` ON `market_methodology_versions` (`scope`,`effective_at`);--> statement-breakpoint
CREATE TABLE `market_model_evaluation_inputs` (
	`evaluation_id` text NOT NULL,
	`prediction_id` text NOT NULL,
	`outcome_id` text NOT NULL,
	`input_order` integer NOT NULL,
	`included` integer NOT NULL,
	`exclusion_reason` text,
	`evidence_sha256` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`evaluation_id`, `prediction_id`),
	FOREIGN KEY (`evaluation_id`) REFERENCES `market_model_evaluations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`prediction_id`) REFERENCES `market_predictions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`outcome_id`) REFERENCES `market_prediction_outcomes`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_model_evaluation_inputs_order" CHECK("market_model_evaluation_inputs"."input_order" >= 1),
	CONSTRAINT "market_model_evaluation_inputs_inclusion" CHECK("market_model_evaluation_inputs"."included" in (0, 1) and (("market_model_evaluation_inputs"."included" = 1 and "market_model_evaluation_inputs"."exclusion_reason" is null) or ("market_model_evaluation_inputs"."included" = 0 and length("market_model_evaluation_inputs"."exclusion_reason") between 3 and 80))),
	CONSTRAINT "market_model_evaluation_inputs_hash" CHECK(length("market_model_evaluation_inputs"."evidence_sha256") = 64 and "market_model_evaluation_inputs"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_model_evaluation_inputs_order_unique` ON `market_model_evaluation_inputs` (`evaluation_id`,`input_order`);--> statement-breakpoint
CREATE UNIQUE INDEX `market_model_evaluation_inputs_outcome_unique` ON `market_model_evaluation_inputs` (`evaluation_id`,`outcome_id`);--> statement-breakpoint
CREATE TABLE `market_model_evaluations` (
	`id` text PRIMARY KEY NOT NULL,
	`model_version_id` text NOT NULL,
	`baseline_model_version_id` text,
	`methodology_id` text NOT NULL,
	`target_type` text NOT NULL,
	`horizon_days` integer NOT NULL,
	`window_start_at` integer NOT NULL,
	`window_end_at` integer NOT NULL,
	`sample_count` integer NOT NULL,
	`included_outcome_count` integer NOT NULL,
	`metrics_json` text NOT NULL,
	`metrics_sha256` text NOT NULL,
	`input_manifest_sha256` text NOT NULL,
	`status` text DEFAULT 'BUILDING' NOT NULL,
	`verdict` text DEFAULT 'PENDING' NOT NULL,
	`failure_code` text,
	`terminal_evidence_sha256` text,
	`created_by_member_id` text NOT NULL,
	`started_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`model_version_id`) REFERENCES `market_model_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`baseline_model_version_id`) REFERENCES `market_model_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`methodology_id`) REFERENCES `market_methodology_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_model_evaluations_target" CHECK("market_model_evaluations"."target_type" in ('PRICE_PER_ROUND', 'SHORTAGE_PROBABILITY', 'AVAILABILITY_RATE', 'SUPPLY_PRESSURE') and "market_model_evaluations"."horizon_days" in (7, 30, 90)),
	CONSTRAINT "market_model_evaluations_window" CHECK("market_model_evaluations"."window_start_at" >= 0 and "market_model_evaluations"."window_end_at" >= "market_model_evaluations"."window_start_at"),
	CONSTRAINT "market_model_evaluations_counts" CHECK("market_model_evaluations"."sample_count" >= 0 and "market_model_evaluations"."included_outcome_count" between 0 and "market_model_evaluations"."sample_count"),
	CONSTRAINT "market_model_evaluations_metrics" CHECK(json_valid("market_model_evaluations"."metrics_json") and json_type("market_model_evaluations"."metrics_json") = 'object' and length("market_model_evaluations"."metrics_json") between 2 and 65536),
	CONSTRAINT "market_model_evaluations_hashes" CHECK(length("market_model_evaluations"."metrics_sha256") = 64 and "market_model_evaluations"."metrics_sha256" not glob '*[^0-9a-f]*' and length("market_model_evaluations"."input_manifest_sha256") = 64 and "market_model_evaluations"."input_manifest_sha256" not glob '*[^0-9a-f]*' and ("market_model_evaluations"."terminal_evidence_sha256" is null or (length("market_model_evaluations"."terminal_evidence_sha256") = 64 and "market_model_evaluations"."terminal_evidence_sha256" not glob '*[^0-9a-f]*'))),
	CONSTRAINT "market_model_evaluations_status" CHECK("market_model_evaluations"."status" in ('BUILDING', 'COMPLETED', 'FAILED') and "market_model_evaluations"."verdict" in ('PENDING', 'PASS', 'FAIL', 'INSUFFICIENT_EVIDENCE') and (("market_model_evaluations"."status" = 'BUILDING' and "market_model_evaluations"."verdict" = 'PENDING' and "market_model_evaluations"."failure_code" is null and "market_model_evaluations"."terminal_evidence_sha256" is null and "market_model_evaluations"."completed_at" is null) or ("market_model_evaluations"."status" = 'COMPLETED' and "market_model_evaluations"."verdict" in ('PASS', 'FAIL', 'INSUFFICIENT_EVIDENCE') and "market_model_evaluations"."failure_code" is null and "market_model_evaluations"."terminal_evidence_sha256" is not null and "market_model_evaluations"."completed_at" is not null) or ("market_model_evaluations"."status" = 'FAILED' and "market_model_evaluations"."verdict" = 'PENDING' and length("market_model_evaluations"."failure_code") between 3 and 80 and "market_model_evaluations"."terminal_evidence_sha256" is not null and "market_model_evaluations"."completed_at" is not null)))
);
--> statement-breakpoint
CREATE INDEX `market_model_evaluations_model_window_idx` ON `market_model_evaluations` (`model_version_id`,`target_type`,`horizon_days`,`window_end_at`);--> statement-breakpoint
CREATE INDEX `market_model_evaluations_status_idx` ON `market_model_evaluations` (`status`,`verdict`,`completed_at`);--> statement-breakpoint
CREATE TABLE `market_model_promotion_events` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`target_type` text NOT NULL,
	`sequence` integer NOT NULL,
	`event_type` text NOT NULL,
	`from_model_version_id` text,
	`to_model_version_id` text,
	`evaluation_id` text,
	`actor_type` text NOT NULL,
	`decided_by_member_id` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`effective_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`from_model_version_id`) REFERENCES `market_model_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`to_model_version_id`) REFERENCES `market_model_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`evaluation_id`) REFERENCES `market_model_evaluations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`decided_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_model_promotion_events_scope" CHECK("market_model_promotion_events"."scope" = 'US_AZ_DELIVERED_BEFORE_TAX_V1'),
	CONSTRAINT "market_model_promotion_events_target" CHECK("market_model_promotion_events"."target_type" in ('PRICE_PER_ROUND', 'SHORTAGE_PROBABILITY', 'AVAILABILITY_RATE', 'SUPPLY_PRESSURE')),
	CONSTRAINT "market_model_promotion_events_sequence" CHECK("market_model_promotion_events"."sequence" >= 1),
	CONSTRAINT "market_model_promotion_events_event" CHECK("market_model_promotion_events"."event_type" in ('PROMOTED', 'RETIRED', 'ROLLED_BACK') and "market_model_promotion_events"."actor_type" = 'HUMAN'),
	CONSTRAINT "market_model_promotion_events_shape" CHECK(("market_model_promotion_events"."event_type" = 'PROMOTED' and "market_model_promotion_events"."to_model_version_id" is not null and "market_model_promotion_events"."evaluation_id" is not null) or ("market_model_promotion_events"."event_type" = 'RETIRED' and "market_model_promotion_events"."from_model_version_id" is not null and "market_model_promotion_events"."to_model_version_id" is null and "market_model_promotion_events"."evaluation_id" is null) or ("market_model_promotion_events"."event_type" = 'ROLLED_BACK' and "market_model_promotion_events"."from_model_version_id" is not null and "market_model_promotion_events"."to_model_version_id" is not null and "market_model_promotion_events"."evaluation_id" is null)),
	CONSTRAINT "market_model_promotion_events_hash" CHECK(length("market_model_promotion_events"."evidence_sha256") = 64 and "market_model_promotion_events"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_model_promotion_events_time" CHECK("market_model_promotion_events"."effective_at" >= 0 and "market_model_promotion_events"."created_at" >= "market_model_promotion_events"."effective_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_model_promotion_events_scope_sequence_unique` ON `market_model_promotion_events` (`scope`,`target_type`,`sequence`);--> statement-breakpoint
CREATE INDEX `market_model_promotion_events_effective_idx` ON `market_model_promotion_events` (`scope`,`target_type`,`effective_at`);--> statement-breakpoint
CREATE TABLE `market_model_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`role` text NOT NULL,
	`model_class` text NOT NULL,
	`provider_key` text NOT NULL,
	`model_name` text NOT NULL,
	`model_version` text NOT NULL,
	`methodology_id` text NOT NULL,
	`feature_schema_version` text NOT NULL,
	`targets_json` text NOT NULL,
	`code_sha256` text NOT NULL,
	`artifact_sha256` text NOT NULL,
	`training_manifest_sha256` text NOT NULL,
	`training_cutoff_at` integer NOT NULL,
	`hyperparameters_json` text NOT NULL,
	`hyperparameters_sha256` text NOT NULL,
	`registered_by_member_id` text NOT NULL,
	`registration_evidence_sha256` text NOT NULL,
	`registered_at` integer NOT NULL,
	FOREIGN KEY (`methodology_id`) REFERENCES `market_methodology_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`registered_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_model_versions_role" CHECK("market_model_versions"."role" in ('BASELINE', 'CHALLENGER')),
	CONSTRAINT "market_model_versions_class" CHECK("market_model_versions"."model_class" in ('DETERMINISTIC', 'STATISTICAL', 'MACHINE_LEARNING', 'LANGUAGE_MODEL_EXPLAINER')),
	CONSTRAINT "market_model_versions_identity" CHECK(length("market_model_versions"."provider_key") between 2 and 80 and length("market_model_versions"."model_name") between 2 and 120 and length("market_model_versions"."model_version") between 1 and 120 and length("market_model_versions"."feature_schema_version") between 3 and 80),
	CONSTRAINT "market_model_versions_json" CHECK(json_valid("market_model_versions"."targets_json") and json_type("market_model_versions"."targets_json") = 'array' and json_array_length("market_model_versions"."targets_json") between 1 and 4 and json_valid("market_model_versions"."hyperparameters_json") and json_type("market_model_versions"."hyperparameters_json") = 'object' and length("market_model_versions"."hyperparameters_json") between 2 and 32768),
	CONSTRAINT "market_model_versions_hashes" CHECK(length("market_model_versions"."code_sha256") = 64 and "market_model_versions"."code_sha256" not glob '*[^0-9a-f]*' and length("market_model_versions"."artifact_sha256") = 64 and "market_model_versions"."artifact_sha256" not glob '*[^0-9a-f]*' and length("market_model_versions"."training_manifest_sha256") = 64 and "market_model_versions"."training_manifest_sha256" not glob '*[^0-9a-f]*' and length("market_model_versions"."hyperparameters_sha256") = 64 and "market_model_versions"."hyperparameters_sha256" not glob '*[^0-9a-f]*' and length("market_model_versions"."registration_evidence_sha256") = 64 and "market_model_versions"."registration_evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_model_versions_time" CHECK("market_model_versions"."training_cutoff_at" >= 0 and "market_model_versions"."registered_at" >= "market_model_versions"."training_cutoff_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_model_versions_identity_unique` ON `market_model_versions` (`provider_key`,`model_name`,`model_version`);--> statement-breakpoint
CREATE INDEX `market_model_versions_role_idx` ON `market_model_versions` (`role`,`model_class`,`registered_at`);--> statement-breakpoint
CREATE TABLE `market_prediction_outcomes` (
	`id` text PRIMARY KEY NOT NULL,
	`prediction_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`event_type` text NOT NULL,
	`supersedes_outcome_id` text,
	`basis_feature_snapshot_id` text NOT NULL,
	`realized_value` integer,
	`unit` text NOT NULL,
	`reason_code` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`recorded_at` integer NOT NULL,
	FOREIGN KEY (`prediction_id`) REFERENCES `market_predictions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`supersedes_outcome_id`) REFERENCES `market_prediction_outcomes`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`basis_feature_snapshot_id`) REFERENCES `market_feature_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_prediction_outcomes_sequence" CHECK("market_prediction_outcomes"."sequence" >= 1),
	CONSTRAINT "market_prediction_outcomes_event" CHECK("market_prediction_outcomes"."event_type" in ('RECORDED', 'CORRECTED', 'INVALIDATED')),
	CONSTRAINT "market_prediction_outcomes_chain_shape" CHECK(("market_prediction_outcomes"."sequence" = 1 and "market_prediction_outcomes"."event_type" = 'RECORDED' and "market_prediction_outcomes"."supersedes_outcome_id" is null) or ("market_prediction_outcomes"."sequence" > 1 and "market_prediction_outcomes"."event_type" in ('CORRECTED', 'INVALIDATED') and "market_prediction_outcomes"."supersedes_outcome_id" is not null)),
	CONSTRAINT "market_prediction_outcomes_value" CHECK(("market_prediction_outcomes"."event_type" = 'INVALIDATED' and "market_prediction_outcomes"."realized_value" is null) or ("market_prediction_outcomes"."event_type" <> 'INVALIDATED' and typeof("market_prediction_outcomes"."realized_value") = 'integer' and "market_prediction_outcomes"."realized_value" >= 0 and ("market_prediction_outcomes"."unit" <> 'BASIS_POINTS' or "market_prediction_outcomes"."realized_value" <= 10000))),
	CONSTRAINT "market_prediction_outcomes_unit" CHECK("market_prediction_outcomes"."unit" in ('MICROCENTS_PER_ROUND', 'BASIS_POINTS')),
	CONSTRAINT "market_prediction_outcomes_reason" CHECK(length("market_prediction_outcomes"."reason_code") between 3 and 80),
	CONSTRAINT "market_prediction_outcomes_evidence" CHECK(length("market_prediction_outcomes"."evidence_sha256") = 64 and "market_prediction_outcomes"."evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_prediction_outcomes_sequence_unique` ON `market_prediction_outcomes` (`prediction_id`,`sequence`);--> statement-breakpoint
CREATE UNIQUE INDEX `market_prediction_outcomes_supersedes_unique` ON `market_prediction_outcomes` (`supersedes_outcome_id`);--> statement-breakpoint
CREATE INDEX `market_prediction_outcomes_recorded_idx` ON `market_prediction_outcomes` (`recorded_at`,`event_type`);--> statement-breakpoint
CREATE TABLE `market_prediction_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`request_id` text NOT NULL,
	`model_version_id` text NOT NULL,
	`feature_snapshot_id` text NOT NULL,
	`purpose` text NOT NULL,
	`data_mode` text NOT NULL,
	`request_payload_sha256` text NOT NULL,
	`status` text DEFAULT 'RUNNING' NOT NULL,
	`result_manifest_sha256` text,
	`failure_code` text,
	`terminal_evidence_sha256` text,
	`started_at` integer NOT NULL,
	`completed_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`model_version_id`) REFERENCES `market_model_versions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`feature_snapshot_id`) REFERENCES `market_feature_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_prediction_runs_purpose" CHECK("market_prediction_runs"."purpose" in ('BASELINE', 'CHALLENGER', 'CHAMPION_REPLAY')),
	CONSTRAINT "market_prediction_runs_scope" CHECK("market_prediction_runs"."data_mode" = 'SHADOW'),
	CONSTRAINT "market_prediction_runs_request" CHECK(length("market_prediction_runs"."request_id") between 8 and 128 and length("market_prediction_runs"."request_payload_sha256") = 64 and "market_prediction_runs"."request_payload_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_prediction_runs_hashes" CHECK(("market_prediction_runs"."result_manifest_sha256" is null or (length("market_prediction_runs"."result_manifest_sha256") = 64 and "market_prediction_runs"."result_manifest_sha256" not glob '*[^0-9a-f]*')) and ("market_prediction_runs"."terminal_evidence_sha256" is null or (length("market_prediction_runs"."terminal_evidence_sha256") = 64 and "market_prediction_runs"."terminal_evidence_sha256" not glob '*[^0-9a-f]*'))),
	CONSTRAINT "market_prediction_runs_time" CHECK("market_prediction_runs"."started_at" >= 0 and "market_prediction_runs"."created_at" >= "market_prediction_runs"."started_at" and ("market_prediction_runs"."completed_at" is null or "market_prediction_runs"."completed_at" >= "market_prediction_runs"."started_at")),
	CONSTRAINT "market_prediction_runs_status" CHECK("market_prediction_runs"."status" in ('RUNNING', 'SUCCEEDED', 'FAILED', 'QUARANTINED') and (("market_prediction_runs"."status" = 'RUNNING' and "market_prediction_runs"."result_manifest_sha256" is null and "market_prediction_runs"."failure_code" is null and "market_prediction_runs"."terminal_evidence_sha256" is null and "market_prediction_runs"."completed_at" is null) or ("market_prediction_runs"."status" = 'SUCCEEDED' and "market_prediction_runs"."result_manifest_sha256" is not null and "market_prediction_runs"."failure_code" is null and "market_prediction_runs"."terminal_evidence_sha256" is not null and "market_prediction_runs"."completed_at" is not null) or ("market_prediction_runs"."status" in ('FAILED', 'QUARANTINED') and "market_prediction_runs"."result_manifest_sha256" is null and length("market_prediction_runs"."failure_code") between 3 and 80 and "market_prediction_runs"."terminal_evidence_sha256" is not null and "market_prediction_runs"."completed_at" is not null)))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_prediction_runs_request_unique` ON `market_prediction_runs` (`request_id`);--> statement-breakpoint
CREATE INDEX `market_prediction_runs_model_status_idx` ON `market_prediction_runs` (`model_version_id`,`status`,`started_at`);--> statement-breakpoint
CREATE INDEX `market_prediction_runs_feature_idx` ON `market_prediction_runs` (`feature_snapshot_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `market_predictions` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`target_type` text NOT NULL,
	`horizon_days` integer NOT NULL,
	`target_at` integer NOT NULL,
	`unit` text NOT NULL,
	`point_value` integer NOT NULL,
	`lower_value` integer NOT NULL,
	`upper_value` integer NOT NULL,
	`interval_level_bps` integer NOT NULL,
	`evidence_sha256` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `market_prediction_runs`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_predictions_target" CHECK("market_predictions"."target_type" in ('PRICE_PER_ROUND', 'SHORTAGE_PROBABILITY', 'AVAILABILITY_RATE', 'SUPPLY_PRESSURE')),
	CONSTRAINT "market_predictions_horizon" CHECK("market_predictions"."horizon_days" in (7, 30, 90)),
	CONSTRAINT "market_predictions_unit" CHECK(("market_predictions"."target_type" = 'PRICE_PER_ROUND' and "market_predictions"."unit" = 'MICROCENTS_PER_ROUND') or ("market_predictions"."target_type" <> 'PRICE_PER_ROUND' and "market_predictions"."unit" = 'BASIS_POINTS')),
	CONSTRAINT "market_predictions_range" CHECK(typeof("market_predictions"."lower_value") = 'integer' and typeof("market_predictions"."point_value") = 'integer' and typeof("market_predictions"."upper_value") = 'integer' and "market_predictions"."lower_value" >= 0 and "market_predictions"."lower_value" <= "market_predictions"."point_value" and "market_predictions"."point_value" <= "market_predictions"."upper_value" and ("market_predictions"."unit" <> 'BASIS_POINTS' or "market_predictions"."upper_value" <= 10000) and "market_predictions"."interval_level_bps" between 1 and 10000),
	CONSTRAINT "market_predictions_evidence" CHECK(length("market_predictions"."evidence_sha256") = 64 and "market_predictions"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_predictions_time" CHECK("market_predictions"."target_at" >= 0 and "market_predictions"."created_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_predictions_run_target_horizon_unique` ON `market_predictions` (`run_id`,`target_type`,`horizon_days`);--> statement-breakpoint
CREATE INDEX `market_predictions_target_maturity_idx` ON `market_predictions` (`target_type`,`target_at`);--> statement-breakpoint
CREATE TABLE `market_source_independence_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`group_key` text NOT NULL,
	`decision` text NOT NULL,
	`effective_at` integer NOT NULL,
	`evidence_sha256` text NOT NULL,
	`approved_by_member_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `market_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_source_independence_assignments_group" CHECK(length("market_source_independence_assignments"."group_key") between 3 and 120),
	CONSTRAINT "market_source_independence_assignments_decision" CHECK("market_source_independence_assignments"."decision" in ('ASSIGNED', 'REVOKED')),
	CONSTRAINT "market_source_independence_assignments_hash" CHECK(length("market_source_independence_assignments"."evidence_sha256") = 64 and "market_source_independence_assignments"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_source_independence_assignments_time" CHECK("market_source_independence_assignments"."effective_at" >= 0 and "market_source_independence_assignments"."created_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_source_independence_assignments_source_effective_unique` ON `market_source_independence_assignments` (`source_id`,`effective_at`);--> statement-breakpoint
CREATE INDEX `market_source_independence_assignments_group_effective_idx` ON `market_source_independence_assignments` (`group_key`,`effective_at`);--> statement-breakpoint
CREATE TABLE `market_source_use_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`source_id` text NOT NULL,
	`rights_record_id` text NOT NULL,
	`use_type` text NOT NULL,
	`decision` text NOT NULL,
	`effective_at` integer NOT NULL,
	`expires_at` integer,
	`terms_evidence_sha256` text NOT NULL,
	`approved_by_member_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`source_id`) REFERENCES `market_sources`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`rights_record_id`) REFERENCES `market_source_rights`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_source_use_grants_type" CHECK("market_source_use_grants"."use_type" in ('MODEL_TRAINING', 'MODEL_EVALUATION', 'DERIVED_PUBLICATION', 'NEUTRAL_RECOMMENDATION')),
	CONSTRAINT "market_source_use_grants_decision" CHECK("market_source_use_grants"."decision" in ('APPROVED', 'REVOKED')),
	CONSTRAINT "market_source_use_grants_window" CHECK("market_source_use_grants"."effective_at" >= 0 and ("market_source_use_grants"."expires_at" is null or "market_source_use_grants"."expires_at" > "market_source_use_grants"."effective_at")),
	CONSTRAINT "market_source_use_grants_evidence" CHECK(length("market_source_use_grants"."terms_evidence_sha256") = 64 and "market_source_use_grants"."terms_evidence_sha256" not glob '*[^0-9a-f]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_source_use_grants_source_type_effective_unique` ON `market_source_use_grants` (`source_id`,`use_type`,`effective_at`);--> statement-breakpoint
CREATE INDEX `market_source_use_grants_effective_idx` ON `market_source_use_grants` (`source_id`,`use_type`,`effective_at`,`expires_at`);
--> statement-breakpoint
CREATE TRIGGER `market_methodology_versions_human_approval`
BEFORE INSERT ON `market_methodology_versions`
WHEN NOT EXISTS (
  SELECT 1 FROM team_members member
  WHERE member.id = NEW.approved_by_member_id
    AND member.role = 'OPERATIONS'
    AND member.status = 'ACTIVE'
) OR (
  (SELECT COUNT(*) FROM market_methodology_versions existing WHERE existing.scope = NEW.scope) = 0
  AND NEW.supersedes_id IS NOT NULL
) OR (
  (SELECT COUNT(*) FROM market_methodology_versions existing WHERE existing.scope = NEW.scope) > 0
  AND NEW.supersedes_id IS NOT (
    SELECT existing.id FROM market_methodology_versions existing
    WHERE existing.scope = NEW.scope
    ORDER BY existing.effective_at DESC, existing.created_at DESC, existing.id DESC
    LIMIT 1
  )
) OR json_type(NEW.rules_json, '$.minimumEvaluationOutcomes') IS NOT 'integer'
  OR CAST(json_extract(NEW.rules_json, '$.minimumEvaluationOutcomes') AS INTEGER) NOT BETWEEN 1 AND 1000000
  OR json_type(NEW.rules_json, '$.minimumEvaluationWindowSeconds') IS NOT 'integer'
  OR CAST(json_extract(NEW.rules_json, '$.minimumEvaluationWindowSeconds') AS INTEGER) NOT BETWEEN 86400 AND 31536000
BEGIN SELECT RAISE(ABORT, 'market methodology requires Operations approval, an unbroken chain and explicit evaluation gates'); END;
--> statement-breakpoint
CREATE TRIGGER `market_methodology_versions_no_update`
BEFORE UPDATE ON `market_methodology_versions`
BEGIN SELECT RAISE(ABORT, 'market methodology versions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_methodology_versions_no_delete`
BEFORE DELETE ON `market_methodology_versions`
BEGIN SELECT RAISE(ABORT, 'market methodology versions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_use_grants_binding`
BEFORE INSERT ON `market_source_use_grants`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_source_rights rights
  JOIN team_members member ON member.id = NEW.approved_by_member_id
  WHERE rights.id = NEW.rights_record_id
    AND rights.source_id = NEW.source_id
    AND rights.decision = 'APPROVED'
    AND rights.effective_at <= NEW.effective_at
    AND (rights.expires_at IS NULL OR rights.expires_at > NEW.effective_at)
    AND member.role = 'OPERATIONS'
    AND member.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'market source use grant lacks matching rights or Operations approval'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_use_grants_no_update`
BEFORE UPDATE ON `market_source_use_grants`
BEGIN SELECT RAISE(ABORT, 'market source use grants are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_use_grants_no_delete`
BEFORE DELETE ON `market_source_use_grants`
BEGIN SELECT RAISE(ABORT, 'market source use grants are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_independence_assignments_approval`
BEFORE INSERT ON `market_source_independence_assignments`
WHEN NOT EXISTS (
  SELECT 1 FROM team_members member
  WHERE member.id = NEW.approved_by_member_id
    AND member.role = 'OPERATIONS'
    AND member.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'source independence assignment requires an active Operations approver'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_independence_assignments_no_update`
BEFORE UPDATE ON `market_source_independence_assignments`
BEGIN SELECT RAISE(ABORT, 'source independence assignments are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_source_independence_assignments_no_delete`
BEFORE DELETE ON `market_source_independence_assignments`
BEGIN SELECT RAISE(ABORT, 'source independence assignments are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_feature_snapshots_initial_binding`
BEFORE INSERT ON `market_feature_snapshots`
WHEN NEW.status <> 'BUILDING' OR NOT EXISTS (
  SELECT 1
  FROM market_methodology_versions methodology
  WHERE methodology.id = NEW.methodology_id
    AND methodology.scope = NEW.scope
    AND methodology.feature_schema_version = NEW.feature_schema_version
    AND methodology.effective_at <= NEW.data_cutoff_at
    AND methodology.created_at <= NEW.data_cutoff_at
)
BEGIN SELECT RAISE(ABORT, 'feature snapshot must start BUILDING under an effective matching methodology'); END;
--> statement-breakpoint
CREATE TRIGGER `market_feature_snapshot_inputs_binding`
BEFORE INSERT ON `market_feature_snapshot_inputs`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_feature_snapshots feature
  JOIN market_normalized_offers offer ON offer.id = NEW.offer_id
  JOIN market_raw_evidence raw ON raw.id = offer.raw_evidence_id
  JOIN market_ingestion_runs run ON run.id = offer.run_id
  JOIN market_source_rights rights ON rights.id = NEW.rights_record_id
  JOIN market_sku_identity_decisions identity ON identity.id = NEW.identity_decision_id
  JOIN market_source_independence_assignments independence ON independence.id = NEW.independence_assignment_id
  JOIN market_source_use_grants use_grant ON use_grant.id = NEW.source_use_grant_id
  WHERE feature.id = NEW.feature_snapshot_id
    AND feature.status = 'BUILDING'
    AND feature.data_mode = 'SHADOW'
    AND offer.data_mode = 'SHADOW'
    AND offer.disposition = 'NORMALIZED'
    AND offer.prompt_injection_status = 'CLEAR'
    AND run.status = 'SUCCEEDED'
    AND run.completed_at IS NOT NULL
    AND run.completed_at <= feature.data_cutoff_at
    AND offer.observed_at <= feature.data_cutoff_at
    AND offer.created_at <= feature.data_cutoff_at
    AND raw.retrieved_at <= feature.data_cutoff_at
    AND raw.source_id = offer.source_id
    AND run.id = offer.run_id
    AND run.rights_record_id = rights.id
    AND rights.source_id = offer.source_id
    AND rights.decision = 'APPROVED'
    AND rights.permitted_use = 'INDEX_ELIGIBLE'
    AND rights.effective_at <= feature.data_cutoff_at
    AND rights.created_at <= feature.data_cutoff_at
    AND (rights.expires_at IS NULL OR rights.expires_at > feature.data_cutoff_at)
    AND rights.effective_at = (
      SELECT MAX(latest.effective_at)
      FROM market_source_rights latest
      WHERE latest.source_id = offer.source_id
        AND latest.effective_at <= feature.data_cutoff_at
        AND latest.created_at <= feature.data_cutoff_at
    )
    AND identity.offer_id = offer.id
    AND identity.decision = 'APPROVED'
    AND identity.product_id = feature.product_id
    AND identity.occurred_at <= feature.data_cutoff_at
    AND identity.recorded_at IS NOT NULL
    AND identity.recorded_at <= feature.data_cutoff_at
    AND identity.decision_sequence = (
      SELECT MAX(latest.decision_sequence)
      FROM market_sku_identity_decisions latest
      WHERE latest.offer_id = offer.id
        AND latest.occurred_at <= feature.data_cutoff_at
        AND latest.recorded_at IS NOT NULL
        AND latest.recorded_at <= feature.data_cutoff_at
    )
    AND independence.source_id = offer.source_id
    AND independence.decision = 'ASSIGNED'
    AND independence.effective_at <= feature.data_cutoff_at
    AND independence.created_at <= feature.data_cutoff_at
    AND independence.effective_at = (
      SELECT MAX(latest.effective_at)
      FROM market_source_independence_assignments latest
      WHERE latest.source_id = offer.source_id
        AND latest.effective_at <= feature.data_cutoff_at
        AND latest.created_at <= feature.data_cutoff_at
    )
    AND use_grant.source_id = offer.source_id
    AND use_grant.rights_record_id = rights.id
    AND use_grant.decision = 'APPROVED'
    AND use_grant.use_type = CASE feature.purpose
      WHEN 'MODEL_TRAINING' THEN 'MODEL_TRAINING'
      WHEN 'MODEL_EVALUATION' THEN 'MODEL_EVALUATION'
      ELSE 'NEUTRAL_RECOMMENDATION'
    END
    AND use_grant.effective_at <= feature.data_cutoff_at
    AND use_grant.created_at <= feature.data_cutoff_at
    AND (use_grant.expires_at IS NULL OR use_grant.expires_at > feature.data_cutoff_at)
    AND use_grant.effective_at = (
      SELECT MAX(latest.effective_at)
      FROM market_source_use_grants latest
      WHERE latest.source_id = offer.source_id
        AND latest.use_type = use_grant.use_type
        AND latest.effective_at <= feature.data_cutoff_at
        AND latest.created_at <= feature.data_cutoff_at
    )
    AND (NEW.price_eligible = 0 OR offer.availability = 'IN_STOCK')
    AND (NEW.availability_eligible = 0 OR offer.availability IN ('IN_STOCK', 'OUT_OF_STOCK'))
)
BEGIN SELECT RAISE(ABORT, 'feature input is not an as-of exact rights-cleared shadow offer'); END;
--> statement-breakpoint
CREATE TRIGGER `market_feature_snapshot_inputs_no_update`
BEFORE UPDATE ON `market_feature_snapshot_inputs`
BEGIN SELECT RAISE(ABORT, 'feature snapshot inputs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_feature_snapshot_inputs_no_delete`
BEFORE DELETE ON `market_feature_snapshot_inputs`
BEGIN SELECT RAISE(ABORT, 'feature snapshot inputs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_feature_snapshots_status_transition`
BEFORE UPDATE ON `market_feature_snapshots`
WHEN NOT (
  OLD.status = 'BUILDING'
  AND NEW.status IN ('SEALED', 'QUARANTINED')
  AND OLD.id IS NEW.id
  AND OLD.product_id IS NEW.product_id
  AND OLD.methodology_id IS NEW.methodology_id
  AND OLD.purpose IS NEW.purpose
  AND OLD.scope IS NEW.scope
  AND OLD.data_mode IS NEW.data_mode
  AND OLD.feature_schema_version IS NEW.feature_schema_version
  AND OLD.data_cutoff_at IS NEW.data_cutoff_at
  AND OLD.built_at IS NEW.built_at
  AND OLD.features_json IS NEW.features_json
  AND OLD.features_sha256 IS NEW.features_sha256
  AND OLD.input_manifest_sha256 IS NEW.input_manifest_sha256
  AND OLD.input_count IS NEW.input_count
  AND OLD.included_input_count IS NEW.included_input_count
  AND OLD.independent_group_count IS NEW.independent_group_count
  AND OLD.maximum_group_share_bps IS NEW.maximum_group_share_bps
  AND OLD.created_at IS NEW.created_at
  AND (
    NEW.status = 'QUARANTINED'
    OR (
      NEW.input_count > 0
      AND NEW.included_input_count > 0
      AND NEW.input_count = (
        SELECT COUNT(*) FROM market_feature_snapshot_inputs input
        WHERE input.feature_snapshot_id = NEW.id
      )
      AND NEW.included_input_count = (
        SELECT COUNT(*) FROM market_feature_snapshot_inputs input
        WHERE input.feature_snapshot_id = NEW.id AND input.included = 1
      )
      AND NEW.input_count = (
        SELECT COALESCE(MAX(input.input_order), 0) FROM market_feature_snapshot_inputs input
        WHERE input.feature_snapshot_id = NEW.id
      )
      AND 10000 = (
        SELECT COALESCE(SUM(input.contribution_weight_bps), 0)
        FROM market_feature_snapshot_inputs input
        WHERE input.feature_snapshot_id = NEW.id AND input.included = 1
      )
      AND NEW.independent_group_count = (
        SELECT COUNT(DISTINCT assignment.group_key)
        FROM market_feature_snapshot_inputs input
        JOIN market_source_independence_assignments assignment
          ON assignment.id = input.independence_assignment_id
        WHERE input.feature_snapshot_id = NEW.id AND input.included = 1
      )
      AND NEW.maximum_group_share_bps = (
        SELECT COALESCE(MAX(group_weight), 0)
        FROM (
          SELECT SUM(input.contribution_weight_bps) AS group_weight
          FROM market_feature_snapshot_inputs input
          JOIN market_source_independence_assignments assignment
            ON assignment.id = input.independence_assignment_id
          WHERE input.feature_snapshot_id = NEW.id AND input.included = 1
          GROUP BY assignment.group_key
        ) grouped_weights
      )
      AND EXISTS (
        SELECT 1
        FROM market_methodology_versions methodology
        WHERE methodology.id = NEW.methodology_id
          AND NEW.included_input_count >= methodology.minimum_observations
          AND NEW.independent_group_count >= methodology.minimum_independent_groups
          AND NEW.maximum_group_share_bps <= methodology.maximum_group_share_bps
          AND NEW.included_input_count * 10000 >= NEW.input_count * methodology.minimum_completeness_bps
      )
    )
  )
)
BEGIN SELECT RAISE(ABORT, 'invalid feature snapshot terminal transition or manifest counts'); END;
--> statement-breakpoint
CREATE TRIGGER `market_feature_snapshots_no_delete`
BEFORE DELETE ON `market_feature_snapshots`
BEGIN SELECT RAISE(ABORT, 'market feature snapshots are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_versions_registration`
BEFORE INSERT ON `market_model_versions`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_methodology_versions methodology
  JOIN team_members member ON member.id = NEW.registered_by_member_id
  WHERE methodology.id = NEW.methodology_id
    AND methodology.feature_schema_version = NEW.feature_schema_version
    AND methodology.effective_at <= NEW.training_cutoff_at
    AND methodology.created_at <= NEW.training_cutoff_at
    AND member.role = 'OPERATIONS'
    AND member.status = 'ACTIVE'
) OR (
  NEW.model_class <> 'DETERMINISTIC'
  AND NOT EXISTS (
    SELECT 1 FROM market_feature_snapshots feature
    WHERE feature.methodology_id = NEW.methodology_id
      AND feature.feature_schema_version = NEW.feature_schema_version
      AND feature.purpose = 'MODEL_TRAINING'
      AND feature.status = 'SEALED'
      AND feature.data_cutoff_at <= NEW.training_cutoff_at
  )
)
BEGIN SELECT RAISE(ABORT, 'model registration lacks approved methodology, training evidence or Operations authority'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_versions_targets`
BEFORE INSERT ON `market_model_versions`
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.targets_json) target
  WHERE target.type <> 'text'
    OR target.value NOT IN ('PRICE_PER_ROUND', 'SHORTAGE_PROBABILITY', 'AVAILABILITY_RATE', 'SUPPLY_PRESSURE')
) OR (
  SELECT COUNT(*) FROM json_each(NEW.targets_json)
) <> (
  SELECT COUNT(DISTINCT target.value) FROM json_each(NEW.targets_json) target
)
BEGIN SELECT RAISE(ABORT, 'model targets must be unique supported shadow-market targets'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_versions_no_update`
BEFORE UPDATE ON `market_model_versions`
BEGIN SELECT RAISE(ABORT, 'market model versions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_versions_no_delete`
BEFORE DELETE ON `market_model_versions`
BEGIN SELECT RAISE(ABORT, 'market model versions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_runs_initial_binding`
BEFORE INSERT ON `market_prediction_runs`
WHEN NEW.status <> 'RUNNING' OR NOT EXISTS (
  SELECT 1
  FROM market_model_versions model
  JOIN market_feature_snapshots feature ON feature.id = NEW.feature_snapshot_id
  WHERE model.id = NEW.model_version_id
    AND feature.status = 'SEALED'
    AND feature.data_mode = 'SHADOW'
    AND feature.purpose = 'MODEL_EVALUATION'
    AND feature.methodology_id = model.methodology_id
    AND feature.feature_schema_version = model.feature_schema_version
    AND feature.data_cutoff_at >= model.training_cutoff_at
    AND NEW.started_at >= feature.built_at
    AND ((NEW.purpose = 'BASELINE' AND model.role = 'BASELINE')
      OR (NEW.purpose IN ('CHALLENGER', 'CHAMPION_REPLAY') AND model.role = 'CHALLENGER'))
)
BEGIN SELECT RAISE(ABORT, 'prediction run is not bound to a compatible sealed evaluation feature'); END;
--> statement-breakpoint
CREATE TRIGGER `market_predictions_run_binding`
BEFORE INSERT ON `market_predictions`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_prediction_runs run
  JOIN market_feature_snapshots feature ON feature.id = run.feature_snapshot_id
  JOIN market_model_versions model ON model.id = run.model_version_id
  WHERE run.id = NEW.run_id
    AND run.status = 'RUNNING'
    AND NEW.target_at = feature.data_cutoff_at + NEW.horizon_days * 86400
    AND NEW.created_at >= run.started_at
    AND NEW.created_at <= NEW.target_at
    AND EXISTS (
      SELECT 1 FROM json_each(model.targets_json) target
      WHERE target.type = 'text' AND target.value = NEW.target_type
    )
)
BEGIN SELECT RAISE(ABORT, 'prediction is not bound to an active run and exact horizon'); END;
--> statement-breakpoint
CREATE TRIGGER `market_predictions_no_update`
BEFORE UPDATE ON `market_predictions`
BEGIN SELECT RAISE(ABORT, 'market predictions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_predictions_no_delete`
BEFORE DELETE ON `market_predictions`
BEGIN SELECT RAISE(ABORT, 'market predictions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_runs_status_transition`
BEFORE UPDATE ON `market_prediction_runs`
WHEN NOT (
  OLD.status = 'RUNNING'
  AND NEW.status IN ('SUCCEEDED', 'FAILED', 'QUARANTINED')
  AND OLD.id IS NEW.id
  AND OLD.request_id IS NEW.request_id
  AND OLD.model_version_id IS NEW.model_version_id
  AND OLD.feature_snapshot_id IS NEW.feature_snapshot_id
  AND OLD.purpose IS NEW.purpose
  AND OLD.data_mode IS NEW.data_mode
  AND OLD.request_payload_sha256 IS NEW.request_payload_sha256
  AND OLD.started_at IS NEW.started_at
  AND OLD.created_at IS NEW.created_at
  AND (
    NEW.status <> 'SUCCEEDED'
    OR (
      (SELECT COUNT(*) FROM market_predictions prediction WHERE prediction.run_id = NEW.id) >= 3
      AND NEW.completed_at <= (
        SELECT MIN(prediction.target_at)
        FROM market_predictions prediction
        WHERE prediction.run_id = NEW.id
      )
      AND NEW.completed_at >= (
        SELECT MAX(prediction.created_at)
        FROM market_predictions prediction
        WHERE prediction.run_id = NEW.id
      )
      AND NOT EXISTS (
        SELECT prediction.target_type
        FROM market_predictions prediction
        WHERE prediction.run_id = NEW.id
        GROUP BY prediction.target_type
        HAVING COUNT(*) <> 3
          OR SUM(CASE WHEN prediction.horizon_days = 7 THEN 1 ELSE 0 END) <> 1
          OR SUM(CASE WHEN prediction.horizon_days = 30 THEN 1 ELSE 0 END) <> 1
          OR SUM(CASE WHEN prediction.horizon_days = 90 THEN 1 ELSE 0 END) <> 1
      )
    )
  )
)
BEGIN SELECT RAISE(ABORT, 'invalid prediction run terminal transition or incomplete horizons'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_runs_no_delete`
BEFORE DELETE ON `market_prediction_runs`
BEGIN SELECT RAISE(ABORT, 'market prediction runs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_outcomes_binding`
BEFORE INSERT ON `market_prediction_outcomes`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_predictions prediction
  JOIN market_prediction_runs run ON run.id = prediction.run_id
  JOIN market_feature_snapshots original_feature ON original_feature.id = run.feature_snapshot_id
  JOIN market_feature_snapshots outcome_feature ON outcome_feature.id = NEW.basis_feature_snapshot_id
  WHERE prediction.id = NEW.prediction_id
    AND run.status = 'SUCCEEDED'
    AND outcome_feature.status = 'SEALED'
    AND outcome_feature.purpose = 'MODEL_EVALUATION'
    AND outcome_feature.product_id = original_feature.product_id
    AND outcome_feature.scope = original_feature.scope
    AND outcome_feature.methodology_id = original_feature.methodology_id
    AND outcome_feature.data_cutoff_at = prediction.target_at
    AND NEW.recorded_at >= prediction.target_at
    AND outcome_feature.completed_at IS NOT NULL
    AND NEW.recorded_at >= outcome_feature.completed_at
    AND NEW.unit = prediction.unit
    AND (
      (NEW.sequence = 1 AND NEW.supersedes_outcome_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM market_prediction_outcomes prior WHERE prior.prediction_id = prediction.id))
      OR (NEW.sequence > 1 AND EXISTS (
        SELECT 1 FROM market_prediction_outcomes prior
        WHERE prior.id = NEW.supersedes_outcome_id
          AND prior.prediction_id = prediction.id
          AND prior.sequence = NEW.sequence - 1
          AND NOT EXISTS (
            SELECT 1 FROM market_prediction_outcomes later
            WHERE later.prediction_id = prediction.id AND later.sequence > prior.sequence
          )
      ))
    )
)
BEGIN SELECT RAISE(ABORT, 'prediction outcome is premature, mismatched or breaks the correction chain'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_outcomes_no_update`
BEFORE UPDATE ON `market_prediction_outcomes`
BEGIN SELECT RAISE(ABORT, 'market prediction outcomes are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_prediction_outcomes_no_delete`
BEFORE DELETE ON `market_prediction_outcomes`
BEGIN SELECT RAISE(ABORT, 'market prediction outcomes are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_evaluations_initial_binding`
BEFORE INSERT ON `market_model_evaluations`
WHEN NEW.status <> 'BUILDING' OR NOT EXISTS (
  SELECT 1
  FROM market_model_versions model
  JOIN market_methodology_versions methodology ON methodology.id = NEW.methodology_id
  JOIN team_members member ON member.id = NEW.created_by_member_id
  WHERE model.id = NEW.model_version_id
    AND model.methodology_id = methodology.id
    AND NEW.started_at >= NEW.window_end_at
    AND EXISTS (
      SELECT 1 FROM json_each(model.targets_json) target
      WHERE target.type = 'text' AND target.value = NEW.target_type
    )
    AND member.role = 'OPERATIONS'
    AND member.status = 'ACTIVE'
    AND (NEW.baseline_model_version_id IS NULL OR EXISTS (
      SELECT 1 FROM market_model_versions baseline
      WHERE baseline.id = NEW.baseline_model_version_id
        AND baseline.role = 'BASELINE'
        AND baseline.methodology_id = methodology.id
        AND baseline.id <> model.id
        AND EXISTS (
          SELECT 1 FROM json_each(baseline.targets_json) target
          WHERE target.type = 'text' AND target.value = NEW.target_type
        )
    ))
)
BEGIN SELECT RAISE(ABORT, 'evaluation must start BUILDING under compatible models and Operations authority'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_evaluation_inputs_binding`
BEFORE INSERT ON `market_model_evaluation_inputs`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_model_evaluations evaluation
  JOIN market_predictions prediction ON prediction.id = NEW.prediction_id
  JOIN market_prediction_runs run ON run.id = prediction.run_id
  JOIN market_prediction_outcomes outcome ON outcome.id = NEW.outcome_id
  WHERE evaluation.id = NEW.evaluation_id
    AND evaluation.status = 'BUILDING'
    AND run.model_version_id = evaluation.model_version_id
    AND run.status = 'SUCCEEDED'
    AND prediction.target_type = evaluation.target_type
    AND prediction.horizon_days = evaluation.horizon_days
    AND prediction.target_at BETWEEN evaluation.window_start_at AND evaluation.window_end_at
    AND outcome.prediction_id = prediction.id
    AND outcome.event_type <> 'INVALIDATED'
    AND outcome.recorded_at <= evaluation.started_at
    AND NEW.created_at >= evaluation.started_at
    AND NOT EXISTS (
      SELECT 1 FROM market_prediction_outcomes later
      WHERE later.prediction_id = prediction.id AND later.sequence > outcome.sequence
    )
)
BEGIN SELECT RAISE(ABORT, 'evaluation input is not the current matured outcome for the declared model window'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_evaluation_inputs_no_update`
BEFORE UPDATE ON `market_model_evaluation_inputs`
BEGIN SELECT RAISE(ABORT, 'market model evaluation inputs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_evaluation_inputs_no_delete`
BEFORE DELETE ON `market_model_evaluation_inputs`
BEGIN SELECT RAISE(ABORT, 'market model evaluation inputs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_evaluations_status_transition`
BEFORE UPDATE ON `market_model_evaluations`
WHEN NOT (
  OLD.status = 'BUILDING'
  AND NEW.status IN ('COMPLETED', 'FAILED')
  AND OLD.id IS NEW.id
  AND OLD.model_version_id IS NEW.model_version_id
  AND OLD.baseline_model_version_id IS NEW.baseline_model_version_id
  AND OLD.methodology_id IS NEW.methodology_id
  AND OLD.target_type IS NEW.target_type
  AND OLD.horizon_days IS NEW.horizon_days
  AND OLD.window_start_at IS NEW.window_start_at
  AND OLD.window_end_at IS NEW.window_end_at
  AND OLD.sample_count IS NEW.sample_count
  AND OLD.included_outcome_count IS NEW.included_outcome_count
  AND OLD.metrics_json IS NEW.metrics_json
  AND OLD.metrics_sha256 IS NEW.metrics_sha256
  AND OLD.input_manifest_sha256 IS NEW.input_manifest_sha256
  AND OLD.created_by_member_id IS NEW.created_by_member_id
  AND OLD.started_at IS NEW.started_at
  AND (
    NEW.status = 'FAILED'
    OR (
      NEW.completed_at >= NEW.window_end_at
      AND NEW.completed_at >= NEW.started_at
      AND NEW.completed_at >= COALESCE((
        SELECT MAX(input.created_at)
        FROM market_model_evaluation_inputs input
        WHERE input.evaluation_id = NEW.id
      ), NEW.started_at)
      AND NEW.sample_count > 0
      AND NEW.sample_count = (
        SELECT COUNT(*) FROM market_model_evaluation_inputs input
        WHERE input.evaluation_id = NEW.id
      )
      AND NEW.included_outcome_count = (
        SELECT COUNT(*) FROM market_model_evaluation_inputs input
        WHERE input.evaluation_id = NEW.id AND input.included = 1
      )
      AND NEW.sample_count = (
        SELECT COALESCE(MAX(input.input_order), 0) FROM market_model_evaluation_inputs input
        WHERE input.evaluation_id = NEW.id
      )
      AND (NEW.verdict <> 'PASS' OR (
        NEW.baseline_model_version_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM market_methodology_versions methodology
          WHERE methodology.id = NEW.methodology_id
            AND NEW.included_outcome_count >= CAST(json_extract(methodology.rules_json, '$.minimumEvaluationOutcomes') AS INTEGER)
            AND NEW.window_end_at - NEW.window_start_at >= CAST(json_extract(methodology.rules_json, '$.minimumEvaluationWindowSeconds') AS INTEGER)
            AND COALESCE((
              SELECT MAX(prediction.target_at) - MIN(prediction.target_at)
              FROM market_model_evaluation_inputs input
              JOIN market_predictions prediction ON prediction.id = input.prediction_id
              WHERE input.evaluation_id = NEW.id AND input.included = 1
            ), 0) >= CAST(json_extract(methodology.rules_json, '$.minimumEvaluationWindowSeconds') AS INTEGER)
        )
      ))
    )
  )
)
BEGIN SELECT RAISE(ABORT, 'invalid evaluation terminal transition, manifest counts or pass window'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_evaluations_no_delete`
BEFORE DELETE ON `market_model_evaluations`
BEGIN SELECT RAISE(ABORT, 'market model evaluations are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_promotion_events_binding`
BEFORE INSERT ON `market_model_promotion_events`
WHEN NOT EXISTS (
  SELECT 1 FROM team_members member
  WHERE member.id = NEW.decided_by_member_id
    AND member.role = 'OPERATIONS'
    AND member.status = 'ACTIVE'
) OR NEW.sequence <> COALESCE((
  SELECT MAX(prior.sequence) + 1
  FROM market_model_promotion_events prior
  WHERE prior.scope = NEW.scope AND prior.target_type = NEW.target_type
), 1) OR (
  NEW.sequence = 1 AND NEW.from_model_version_id IS NOT NULL
) OR (
  NEW.sequence > 1 AND NEW.from_model_version_id IS NOT (
    SELECT prior.to_model_version_id
    FROM market_model_promotion_events prior
    WHERE prior.scope = NEW.scope AND prior.target_type = NEW.target_type
    ORDER BY prior.sequence DESC LIMIT 1
  )
) OR (
  NEW.event_type = 'PROMOTED' AND NOT EXISTS (
    SELECT 1
    FROM market_model_evaluations evaluation
    JOIN market_model_versions model ON model.id = NEW.to_model_version_id
    JOIN market_methodology_versions methodology ON methodology.id = evaluation.methodology_id
    WHERE evaluation.id = NEW.evaluation_id
      AND evaluation.status = 'COMPLETED'
      AND evaluation.verdict = 'PASS'
      AND evaluation.model_version_id = model.id
      AND evaluation.target_type = NEW.target_type
      AND methodology.scope = NEW.scope
      AND evaluation.completed_at IS NOT NULL
      AND NEW.effective_at >= evaluation.completed_at
      AND evaluation.included_outcome_count >= CAST(json_extract(methodology.rules_json, '$.minimumEvaluationOutcomes') AS INTEGER)
      AND evaluation.window_end_at - evaluation.window_start_at >= CAST(json_extract(methodology.rules_json, '$.minimumEvaluationWindowSeconds') AS INTEGER)
      AND COALESCE((
        SELECT MAX(prediction.target_at) - MIN(prediction.target_at)
        FROM market_model_evaluation_inputs input
        JOIN market_predictions prediction ON prediction.id = input.prediction_id
        WHERE input.evaluation_id = evaluation.id AND input.included = 1
      ), 0) >= CAST(json_extract(methodology.rules_json, '$.minimumEvaluationWindowSeconds') AS INTEGER)
      AND NOT EXISTS (
        SELECT 1
        FROM market_model_evaluation_inputs input
        JOIN market_prediction_outcomes outcome ON outcome.id = input.outcome_id
        WHERE input.evaluation_id = evaluation.id
          AND EXISTS (
            SELECT 1 FROM market_prediction_outcomes later
            WHERE later.prediction_id = outcome.prediction_id AND later.sequence > outcome.sequence
          )
      )
  )
) OR (
  NEW.event_type = 'ROLLED_BACK' AND NOT EXISTS (
    SELECT 1 FROM market_model_promotion_events prior
    WHERE prior.scope = NEW.scope
      AND prior.target_type = NEW.target_type
      AND prior.event_type = 'PROMOTED'
      AND prior.to_model_version_id = NEW.to_model_version_id
      AND prior.sequence < NEW.sequence
  )
)
BEGIN SELECT RAISE(ABORT, 'model promotion lacks Operations authority, chain continuity or a current passing evaluation'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_promotion_events_no_update`
BEFORE UPDATE ON `market_model_promotion_events`
BEGIN SELECT RAISE(ABORT, 'market model promotion events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_promotion_events_no_delete`
BEFORE DELETE ON `market_model_promotion_events`
BEGIN SELECT RAISE(ABORT, 'market model promotion events are immutable'); END;
