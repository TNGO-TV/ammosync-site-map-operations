CREATE TABLE `eligibility_authorizations` (
	`id` text PRIMARY KEY NOT NULL,
	`action_key` text NOT NULL,
	`member_id` text NOT NULL,
	`decision_sequence` integer NOT NULL,
	`launch_approval_id` text NOT NULL,
	`policy_version` text NOT NULL,
	`state_code` text NOT NULL,
	`capability` text NOT NULL,
	`product_id` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`request_id` text NOT NULL,
	`inputs_sha256` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`decision_sequence`) REFERENCES `eligibility_case_events`(`sequence`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`launch_approval_id`) REFERENCES `pilot_launch_approvals`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`policy_version`) REFERENCES `jurisdiction_policy_versions`(`version`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "eligibility_authorizations_state" CHECK(length("eligibility_authorizations"."state_code") = 2),
	CONSTRAINT "eligibility_authorizations_capability" CHECK("eligibility_authorizations"."capability" in ('PURCHASE', 'TAKE_POSSESSION', 'EXCHANGE_BUY', 'EXCHANGE_SELL', 'BUYBACK_SELL', 'DEALER_CONSIGNMENT')),
	CONSTRAINT "eligibility_authorizations_identity" CHECK(length("eligibility_authorizations"."action_key") between 8 and 180 and length("eligibility_authorizations"."entity_type") between 2 and 64 and length("eligibility_authorizations"."entity_id") between 1 and 128 and length("eligibility_authorizations"."request_id") between 8 and 128),
	CONSTRAINT "eligibility_authorizations_hash" CHECK(length("eligibility_authorizations"."inputs_sha256") = 64)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `eligibility_authorizations_action_unique` ON `eligibility_authorizations` (`action_key`);--> statement-breakpoint
CREATE INDEX `eligibility_authorizations_member_created_idx` ON `eligibility_authorizations` (`member_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `eligibility_authorizations_entity_idx` ON `eligibility_authorizations` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE TABLE `eligibility_case_events` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`case_id` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`status` text NOT NULL,
	`source_type` text NOT NULL,
	`provider_reference` text,
	`identity_verified` integer,
	`age_requirement_met` integer,
	`verified_state_code` text,
	`reason_code` text NOT NULL,
	`evidence_sha256` text,
	`valid_until` integer,
	`occurred_at` integer NOT NULL,
	`recorded_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`case_id`) REFERENCES `eligibility_cases`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "eligibility_case_events_status" CHECK("eligibility_case_events"."status" in ('REQUESTED', 'SESSION_CREATED', 'PENDING', 'ELIGIBLE', 'INELIGIBLE', 'REVIEW_REQUIRED', 'REVOKED', 'EXPIRED')),
	CONSTRAINT "eligibility_case_events_source" CHECK("eligibility_case_events"."source_type" in ('MEMBER', 'SYSTEM', 'PROVIDER', 'OPERATIONS')),
	CONSTRAINT "eligibility_case_events_provider" CHECK("eligibility_case_events"."provider_reference" is null or length("eligibility_case_events"."provider_reference") between 1 and 255),
	CONSTRAINT "eligibility_case_events_state" CHECK("eligibility_case_events"."verified_state_code" is null or length("eligibility_case_events"."verified_state_code") = 2),
	CONSTRAINT "eligibility_case_events_reason" CHECK(length("eligibility_case_events"."reason_code") between 3 and 80),
	CONSTRAINT "eligibility_case_events_hash" CHECK("eligibility_case_events"."evidence_sha256" is null or length("eligibility_case_events"."evidence_sha256") = 64),
	CONSTRAINT "eligibility_case_events_eligible" CHECK("eligibility_case_events"."status" <> 'ELIGIBLE' or ("eligibility_case_events"."identity_verified" = 1 and "eligibility_case_events"."age_requirement_met" = 1 and length("eligibility_case_events"."verified_state_code") = 2 and length("eligibility_case_events"."provider_reference") >= 1 and length("eligibility_case_events"."evidence_sha256") = 64 and "eligibility_case_events"."valid_until" > "eligibility_case_events"."occurred_at"))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `eligibility_case_events_id_unique` ON `eligibility_case_events` (`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `eligibility_case_events_dedupe_unique` ON `eligibility_case_events` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `eligibility_case_events_case_sequence_idx` ON `eligibility_case_events` (`case_id`,`sequence`);--> statement-breakpoint
CREATE TABLE `eligibility_cases` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`client_request_id` text NOT NULL,
	`policy_version` text NOT NULL,
	`requested_state_code` text NOT NULL,
	`requested_minimum_age_years` integer NOT NULL,
	`provider_key` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`policy_version`) REFERENCES `jurisdiction_policy_versions`(`version`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "eligibility_cases_state" CHECK(length("eligibility_cases"."requested_state_code") = 2),
	CONSTRAINT "eligibility_cases_age" CHECK("eligibility_cases"."requested_minimum_age_years" between 18 and 99),
	CONSTRAINT "eligibility_cases_provider" CHECK(length("eligibility_cases"."provider_key") between 2 and 64),
	CONSTRAINT "eligibility_cases_request" CHECK(length("eligibility_cases"."client_request_id") between 8 and 128)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `eligibility_cases_member_request_unique` ON `eligibility_cases` (`member_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `eligibility_cases_member_policy_idx` ON `eligibility_cases` (`member_id`,`policy_version`,`created_at`);--> statement-breakpoint
CREATE TABLE `eligibility_policy_rules` (
	`policy_version` text NOT NULL,
	`state_code` text NOT NULL,
	`capability` text NOT NULL,
	`product_id` text NOT NULL,
	`minimum_age_years` integer NOT NULL,
	`decision_ttl_seconds` integer NOT NULL,
	`requirements_sha256` text NOT NULL,
	`approved_by_member_id` text NOT NULL,
	`approved_at` integer NOT NULL,
	`effective_at` integer NOT NULL,
	`expires_at` integer,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	PRIMARY KEY(`policy_version`, `state_code`, `capability`, `product_id`),
	FOREIGN KEY (`policy_version`) REFERENCES `jurisdiction_policy_versions`(`version`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "eligibility_policy_rules_state" CHECK(length("eligibility_policy_rules"."state_code") = 2),
	CONSTRAINT "eligibility_policy_rules_capability" CHECK("eligibility_policy_rules"."capability" in ('PURCHASE', 'TAKE_POSSESSION', 'EXCHANGE_BUY', 'EXCHANGE_SELL', 'BUYBACK_SELL', 'DEALER_CONSIGNMENT')),
	CONSTRAINT "eligibility_policy_rules_age" CHECK("eligibility_policy_rules"."minimum_age_years" between 18 and 99),
	CONSTRAINT "eligibility_policy_rules_ttl" CHECK("eligibility_policy_rules"."decision_ttl_seconds" between 60 and 31536000),
	CONSTRAINT "eligibility_policy_rules_hash" CHECK(length("eligibility_policy_rules"."requirements_sha256") = 64),
	CONSTRAINT "eligibility_policy_rules_window" CHECK("eligibility_policy_rules"."approved_at" <= "eligibility_policy_rules"."effective_at" and ("eligibility_policy_rules"."expires_at" is null or "eligibility_policy_rules"."expires_at" > "eligibility_policy_rules"."effective_at"))
);
--> statement-breakpoint
CREATE INDEX `eligibility_policy_rules_product_idx` ON `eligibility_policy_rules` (`product_id`,`capability`,`effective_at`);--> statement-breakpoint
CREATE TABLE `jurisdiction_policy_versions` (
	`version` text PRIMARY KEY NOT NULL,
	`state_code` text NOT NULL,
	`approval_evidence_sha256` text NOT NULL,
	`approved_by_member_id` text NOT NULL,
	`approved_at` integer NOT NULL,
	`effective_at` integer NOT NULL,
	`expires_at` integer,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`approved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "jurisdiction_policy_version_length" CHECK(length("jurisdiction_policy_versions"."version") between 3 and 120),
	CONSTRAINT "jurisdiction_policy_state" CHECK(length("jurisdiction_policy_versions"."state_code") = 2),
	CONSTRAINT "jurisdiction_policy_evidence" CHECK(length("jurisdiction_policy_versions"."approval_evidence_sha256") = 64),
	CONSTRAINT "jurisdiction_policy_window" CHECK("jurisdiction_policy_versions"."approved_at" <= "jurisdiction_policy_versions"."effective_at" and ("jurisdiction_policy_versions"."expires_at" is null or "jurisdiction_policy_versions"."expires_at" > "jurisdiction_policy_versions"."effective_at"))
);
--> statement-breakpoint
CREATE INDEX `jurisdiction_policy_state_effective_idx` ON `jurisdiction_policy_versions` (`state_code`,`effective_at`);--> statement-breakpoint
CREATE TABLE `pilot_launch_approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`dedupe_key` text NOT NULL,
	`scope` text NOT NULL,
	`decision` text NOT NULL,
	`policy_version` text NOT NULL,
	`approved_by_member_id` text NOT NULL,
	`approval_evidence_sha256` text NOT NULL,
	`reason` text NOT NULL,
	`effective_at` integer NOT NULL,
	`expires_at` integer,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`policy_version`) REFERENCES `jurisdiction_policy_versions`(`version`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "pilot_launch_approvals_scope" CHECK("pilot_launch_approvals"."scope" in ('ARIZONA_PILOT', 'ARIZONA_PRODUCTION')),
	CONSTRAINT "pilot_launch_approvals_decision" CHECK("pilot_launch_approvals"."decision" in ('APPROVED', 'REVOKED')),
	CONSTRAINT "pilot_launch_approvals_evidence" CHECK(length("pilot_launch_approvals"."approval_evidence_sha256") = 64),
	CONSTRAINT "pilot_launch_approvals_reason" CHECK(length(trim("pilot_launch_approvals"."reason")) between 3 and 500),
	CONSTRAINT "pilot_launch_approvals_window" CHECK("pilot_launch_approvals"."expires_at" is null or "pilot_launch_approvals"."expires_at" > "pilot_launch_approvals"."effective_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pilot_launch_approvals_dedupe_unique` ON `pilot_launch_approvals` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `pilot_launch_approvals_scope_effective_idx` ON `pilot_launch_approvals` (`scope`,`effective_at`);--> statement-breakpoint
CREATE TABLE `policy_acceptances` (
	`id` text PRIMARY KEY NOT NULL,
	`member_id` text NOT NULL,
	`policy_version` text NOT NULL,
	`client_request_id` text NOT NULL,
	`document_sha256` text NOT NULL,
	`accepted_at` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`policy_version`) REFERENCES `jurisdiction_policy_versions`(`version`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "policy_acceptances_hash" CHECK(length("policy_acceptances"."document_sha256") = 64),
	CONSTRAINT "policy_acceptances_request_length" CHECK(length("policy_acceptances"."client_request_id") between 8 and 128)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `policy_acceptances_member_policy_unique` ON `policy_acceptances` (`member_id`,`policy_version`);--> statement-breakpoint
CREATE UNIQUE INDEX `policy_acceptances_member_request_unique` ON `policy_acceptances` (`member_id`,`client_request_id`);--> statement-breakpoint
CREATE TABLE `regulated_role_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`dedupe_key` text NOT NULL,
	`member_id` text NOT NULL,
	`role_type` text NOT NULL,
	`decision` text NOT NULL,
	`state_code` text NOT NULL,
	`authority_reference_hash` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`recorded_by_member_id` text NOT NULL,
	`effective_at` integer NOT NULL,
	`expires_at` integer,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`recorded_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "regulated_role_grants_role" CHECK("regulated_role_grants"."role_type" = 'DEALER_CONSIGNOR'),
	CONSTRAINT "regulated_role_grants_decision" CHECK("regulated_role_grants"."decision" in ('GRANTED', 'REVOKED')),
	CONSTRAINT "regulated_role_grants_state" CHECK(length("regulated_role_grants"."state_code") = 2),
	CONSTRAINT "regulated_role_grants_hashes" CHECK(length("regulated_role_grants"."authority_reference_hash") = 64 and length("regulated_role_grants"."evidence_sha256") = 64),
	CONSTRAINT "regulated_role_grants_window" CHECK("regulated_role_grants"."expires_at" is null or "regulated_role_grants"."expires_at" > "regulated_role_grants"."effective_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `regulated_role_grants_dedupe_unique` ON `regulated_role_grants` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `regulated_role_grants_member_role_idx` ON `regulated_role_grants` (`member_id`,`role_type`,`effective_at`);--> statement-breakpoint
ALTER TABLE `daily_reconciliations` ADD `evidence_scope` text DEFAULT 'INTERNAL_ONLY' NOT NULL CHECK (`evidence_scope` in ('INTERNAL_ONLY', 'PROVIDER_MATCHED'));--> statement-breakpoint
ALTER TABLE `daily_reconciliations` ADD `close_request_id` text;--> statement-breakpoint
CREATE TRIGGER `jurisdiction_policy_versions_no_update`
BEFORE UPDATE ON `jurisdiction_policy_versions`
BEGIN SELECT RAISE(ABORT, 'jurisdiction policy versions are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `jurisdiction_policy_versions_no_delete`
BEFORE DELETE ON `jurisdiction_policy_versions`
BEGIN SELECT RAISE(ABORT, 'jurisdiction policy versions are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `eligibility_policy_rules_no_update`
BEFORE UPDATE ON `eligibility_policy_rules`
BEGIN SELECT RAISE(ABORT, 'eligibility policy rules are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `eligibility_policy_rules_no_delete`
BEFORE DELETE ON `eligibility_policy_rules`
BEGIN SELECT RAISE(ABORT, 'eligibility policy rules are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `policy_acceptances_no_update`
BEFORE UPDATE ON `policy_acceptances`
BEGIN SELECT RAISE(ABORT, 'policy acceptances are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `policy_acceptances_no_delete`
BEFORE DELETE ON `policy_acceptances`
BEGIN SELECT RAISE(ABORT, 'policy acceptances are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `eligibility_cases_no_update`
BEFORE UPDATE ON `eligibility_cases`
BEGIN SELECT RAISE(ABORT, 'eligibility cases are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `eligibility_cases_no_delete`
BEFORE DELETE ON `eligibility_cases`
BEGIN SELECT RAISE(ABORT, 'eligibility cases are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `eligibility_case_events_no_update`
BEFORE UPDATE ON `eligibility_case_events`
BEGIN SELECT RAISE(ABORT, 'eligibility case events are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `eligibility_case_events_no_delete`
BEFORE DELETE ON `eligibility_case_events`
BEGIN SELECT RAISE(ABORT, 'eligibility case events are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `regulated_role_grants_no_update`
BEFORE UPDATE ON `regulated_role_grants`
BEGIN SELECT RAISE(ABORT, 'regulated role grants are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `regulated_role_grants_no_delete`
BEFORE DELETE ON `regulated_role_grants`
BEGIN SELECT RAISE(ABORT, 'regulated role grants are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `pilot_launch_approvals_no_update`
BEFORE UPDATE ON `pilot_launch_approvals`
BEGIN SELECT RAISE(ABORT, 'pilot launch approvals are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `pilot_launch_approvals_no_delete`
BEFORE DELETE ON `pilot_launch_approvals`
BEGIN SELECT RAISE(ABORT, 'pilot launch approvals are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `eligibility_authorizations_no_update`
BEFORE UPDATE ON `eligibility_authorizations`
BEGIN SELECT RAISE(ABORT, 'eligibility authorizations are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `eligibility_authorizations_no_delete`
BEFORE DELETE ON `eligibility_authorizations`
BEGIN SELECT RAISE(ABORT, 'eligibility authorizations are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `payment_events_no_update`
BEFORE UPDATE ON `payment_events`
BEGIN SELECT RAISE(ABORT, 'payment events are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `payment_events_no_delete`
BEFORE DELETE ON `payment_events`
BEGIN SELECT RAISE(ABORT, 'payment events are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `value_ledger_entries_no_update`
BEFORE UPDATE ON `value_ledger_entries`
BEGIN SELECT RAISE(ABORT, 'value ledger entries are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `value_ledger_entries_no_delete`
BEFORE DELETE ON `value_ledger_entries`
BEGIN SELECT RAISE(ABORT, 'value ledger entries are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `custody_movements_no_update`
BEFORE UPDATE ON `custody_movements`
BEGIN SELECT RAISE(ABORT, 'custody movements are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `custody_movements_no_delete`
BEFORE DELETE ON `custody_movements`
BEGIN SELECT RAISE(ABORT, 'custody movements are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_custody_movements_no_update`
BEFORE UPDATE ON `exchange_custody_movements`
BEGIN SELECT RAISE(ABORT, 'exchange custody movements are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_custody_movements_no_delete`
BEFORE DELETE ON `exchange_custody_movements`
BEGIN SELECT RAISE(ABORT, 'exchange custody movements are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `daily_reconciliations_closed_no_update`
BEFORE UPDATE ON `daily_reconciliations`
WHEN OLD.status <> 'OPEN'
BEGIN SELECT RAISE(ABORT, 'closed daily reconciliations are immutable'); END;--> statement-breakpoint
CREATE TRIGGER `daily_reconciliations_no_delete`
BEFORE DELETE ON `daily_reconciliations`
BEGIN SELECT RAISE(ABORT, 'daily reconciliations cannot be deleted'); END;
