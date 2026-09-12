CREATE TABLE `market_comparable_classes` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`class_key` text NOT NULL,
	`version` integer NOT NULL,
	`criteria_json` text NOT NULL,
	`criteria_sha256` text NOT NULL,
	`supersedes_id` text,
	`approved_by_member_id` text NOT NULL,
	`approval_evidence_sha256` text NOT NULL,
	`approved_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`supersedes_id`) REFERENCES `market_comparable_classes`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`approved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_comparable_classes_scope" CHECK("market_comparable_classes"."scope" = 'US_AZ_DELIVERED_BEFORE_TAX_V1'),
	CONSTRAINT "market_comparable_classes_identity" CHECK(length("market_comparable_classes"."class_key") between 3 and 120 and "market_comparable_classes"."version" >= 1),
	CONSTRAINT "market_comparable_classes_criteria" CHECK(json_valid("market_comparable_classes"."criteria_json") and json_type("market_comparable_classes"."criteria_json") = 'object' and length("market_comparable_classes"."criteria_json") between 2 and 32768),
	CONSTRAINT "market_comparable_classes_hashes" CHECK(length("market_comparable_classes"."criteria_sha256") = 64 and "market_comparable_classes"."criteria_sha256" not glob '*[^0-9a-f]*' and length("market_comparable_classes"."approval_evidence_sha256") = 64 and "market_comparable_classes"."approval_evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_comparable_classes_chain" CHECK(("market_comparable_classes"."version" = 1 and "market_comparable_classes"."supersedes_id" is null) or ("market_comparable_classes"."version" > 1 and "market_comparable_classes"."supersedes_id" is not null and "market_comparable_classes"."supersedes_id" <> "market_comparable_classes"."id")),
	CONSTRAINT "market_comparable_classes_time" CHECK("market_comparable_classes"."approved_at" >= 0 and "market_comparable_classes"."created_at" >= "market_comparable_classes"."approved_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_comparable_classes_key_version_unique` ON `market_comparable_classes` (`class_key`,`version`);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_comparable_classes_supersedes_unique` ON `market_comparable_classes` (`supersedes_id`);
--> statement-breakpoint
CREATE INDEX `market_comparable_classes_scope_key_idx` ON `market_comparable_classes` (`scope`,`class_key`,`version`);
--> statement-breakpoint
CREATE TABLE `market_comparable_class_decisions` (
	`id` text PRIMARY KEY NOT NULL,
	`comparable_class_id` text NOT NULL,
	`product_id` text NOT NULL,
	`decision_sequence` integer NOT NULL,
	`decision` text NOT NULL,
	`supersedes_decision_id` text,
	`decision_basis_json` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`decided_by_member_id` text NOT NULL,
	`occurred_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`comparable_class_id`) REFERENCES `market_comparable_classes`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `intelligence_products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`supersedes_decision_id`) REFERENCES `market_comparable_class_decisions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`decided_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_comparable_class_decisions_sequence" CHECK("market_comparable_class_decisions"."decision_sequence" >= 1),
	CONSTRAINT "market_comparable_class_decisions_decision" CHECK("market_comparable_class_decisions"."decision" in ('APPROVED', 'REVOKED')),
	CONSTRAINT "market_comparable_class_decisions_chain" CHECK(("market_comparable_class_decisions"."decision_sequence" = 1 and "market_comparable_class_decisions"."decision" = 'APPROVED' and "market_comparable_class_decisions"."supersedes_decision_id" is null) or ("market_comparable_class_decisions"."decision_sequence" > 1 and "market_comparable_class_decisions"."supersedes_decision_id" is not null and "market_comparable_class_decisions"."supersedes_decision_id" <> "market_comparable_class_decisions"."id")),
	CONSTRAINT "market_comparable_class_decisions_basis" CHECK(json_valid("market_comparable_class_decisions"."decision_basis_json") and json_type("market_comparable_class_decisions"."decision_basis_json") = 'object' and length("market_comparable_class_decisions"."decision_basis_json") between 2 and 32768),
	CONSTRAINT "market_comparable_class_decisions_hash" CHECK(length("market_comparable_class_decisions"."evidence_sha256") = 64 and "market_comparable_class_decisions"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_comparable_class_decisions_time" CHECK("market_comparable_class_decisions"."occurred_at" >= 0 and "market_comparable_class_decisions"."created_at" >= "market_comparable_class_decisions"."occurred_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_comparable_class_decisions_sequence_unique` ON `market_comparable_class_decisions` (`comparable_class_id`,`product_id`,`decision_sequence`);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_comparable_class_decisions_supersedes_unique` ON `market_comparable_class_decisions` (`supersedes_decision_id`);
--> statement-breakpoint
CREATE INDEX `market_comparable_class_decisions_product_idx` ON `market_comparable_class_decisions` (`product_id`,`occurred_at`);
--> statement-breakpoint
ALTER TABLE `market_normalized_offers`
ADD COLUMN `destination_postal_code` text DEFAULT 'LEGACY_UNSPECIFIED' NOT NULL
CHECK (`destination_postal_code` IN ('85004', 'LEGACY_UNSPECIFIED'));
--> statement-breakpoint
ALTER TABLE `market_sku_identity_decisions`
ADD COLUMN `recorded_at` integer
CONSTRAINT `market_sku_identity_decisions_recorded_time`
CHECK (`recorded_at` IS NULL OR `recorded_at` >= `occurred_at`);
--> statement-breakpoint
CREATE TRIGGER `market_sku_identity_decisions_recorded_time_required`
BEFORE INSERT ON `market_sku_identity_decisions`
WHEN NEW.recorded_at IS NULL OR NEW.recorded_at < NEW.occurred_at
BEGIN SELECT RAISE(ABORT, 'new identity decisions require an immutable recorded-at time'); END;
--> statement-breakpoint
CREATE TRIGGER `market_normalized_offers_destination_postal_guard`
BEFORE INSERT ON `market_normalized_offers`
WHEN NEW.destination_postal_code <> '85004'
BEGIN SELECT RAISE(ABORT, 'new market offers require the fixed 85004 destination basis'); END;
--> statement-breakpoint
CREATE TRIGGER `market_feature_snapshot_inputs_destination_binding`
BEFORE INSERT ON `market_feature_snapshot_inputs`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_feature_snapshots feature
  JOIN market_normalized_offers offer ON offer.id = NEW.offer_id
  WHERE feature.id = NEW.feature_snapshot_id
    AND feature.scope = 'US_AZ_DELIVERED_BEFORE_TAX_V1'
    AND offer.destination_state_code = 'AZ'
    AND offer.destination_postal_code = '85004'
)
BEGIN SELECT RAISE(ABORT, 'feature inputs require the fixed 85004 delivered-price basis'); END;
--> statement-breakpoint
CREATE TRIGGER `market_feature_snapshot_inputs_identity_recording_binding`
BEFORE INSERT ON `market_feature_snapshot_inputs`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_feature_snapshots feature
  JOIN market_sku_identity_decisions identity ON identity.id = NEW.identity_decision_id
  WHERE feature.id = NEW.feature_snapshot_id
    AND identity.recorded_at IS NOT NULL
    AND identity.recorded_at <= feature.data_cutoff_at
)
BEGIN SELECT RAISE(ABORT, 'feature inputs require an identity decision recorded by the data cutoff'); END;
--> statement-breakpoint
CREATE TRIGGER `market_comparable_classes_human_approval`
BEFORE INSERT ON `market_comparable_classes`
WHEN NOT EXISTS (
  SELECT 1 FROM team_members member
  WHERE member.id = NEW.approved_by_member_id
    AND member.role = 'OPERATIONS'
    AND member.status = 'ACTIVE'
) OR NEW.version <> COALESCE((
  SELECT MAX(prior.version) + 1
  FROM market_comparable_classes prior
  WHERE prior.class_key = NEW.class_key
), 1) OR (
  NEW.version = 1 AND NEW.supersedes_id IS NOT NULL
) OR (
  NEW.version > 1 AND NOT EXISTS (
    SELECT 1 FROM market_comparable_classes prior
    WHERE prior.id = NEW.supersedes_id
      AND prior.class_key = NEW.class_key
      AND prior.scope = NEW.scope
      AND prior.version = NEW.version - 1
  )
)
BEGIN SELECT RAISE(ABORT, 'comparable class requires Operations approval and an unbroken version chain'); END;
--> statement-breakpoint
CREATE TRIGGER `market_comparable_classes_no_update`
BEFORE UPDATE ON `market_comparable_classes`
BEGIN SELECT RAISE(ABORT, 'market comparable classes are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_comparable_classes_no_delete`
BEFORE DELETE ON `market_comparable_classes`
BEGIN SELECT RAISE(ABORT, 'market comparable classes are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_comparable_class_decisions_binding`
BEFORE INSERT ON `market_comparable_class_decisions`
WHEN NOT EXISTS (
  SELECT 1
  FROM team_members member
  JOIN market_comparable_classes comparable ON comparable.id = NEW.comparable_class_id
  JOIN intelligence_products product ON product.id = NEW.product_id
  WHERE member.id = NEW.decided_by_member_id
    AND member.role = 'OPERATIONS'
    AND member.status = 'ACTIVE'
    AND product.status = 'ACTIVE'
    AND NEW.occurred_at >= comparable.approved_at
    AND comparable.version = (
      SELECT MAX(latest.version)
      FROM market_comparable_classes latest
      WHERE latest.class_key = comparable.class_key
        AND latest.scope = comparable.scope
    )
) OR NEW.decision_sequence <> COALESCE((
  SELECT MAX(prior.decision_sequence) + 1
  FROM market_comparable_class_decisions prior
  WHERE prior.comparable_class_id = NEW.comparable_class_id
    AND prior.product_id = NEW.product_id
), 1) OR (
  NEW.decision_sequence = 1
  AND (NEW.decision <> 'APPROVED' OR NEW.supersedes_decision_id IS NOT NULL)
) OR (
  NEW.decision_sequence > 1 AND NOT EXISTS (
    SELECT 1
    FROM market_comparable_class_decisions prior
    WHERE prior.id = NEW.supersedes_decision_id
      AND prior.comparable_class_id = NEW.comparable_class_id
      AND prior.product_id = NEW.product_id
      AND prior.decision_sequence = NEW.decision_sequence - 1
      AND NEW.occurred_at >= prior.occurred_at
      AND NOT EXISTS (
        SELECT 1 FROM market_comparable_class_decisions later
        WHERE later.comparable_class_id = prior.comparable_class_id
          AND later.product_id = prior.product_id
          AND later.decision_sequence > prior.decision_sequence
      )
  )
)
BEGIN SELECT RAISE(ABORT, 'comparability decision requires current-class Operations approval and an unbroken decision chain'); END;
--> statement-breakpoint
CREATE TRIGGER `market_comparable_class_decisions_no_update`
BEFORE UPDATE ON `market_comparable_class_decisions`
BEGIN SELECT RAISE(ABORT, 'market comparability decisions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_comparable_class_decisions_no_delete`
BEFORE DELETE ON `market_comparable_class_decisions`
BEGIN SELECT RAISE(ABORT, 'market comparability decisions are immutable'); END;
