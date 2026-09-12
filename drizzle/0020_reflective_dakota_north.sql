CREATE TABLE `market_research_capture_events` (
	`id` text PRIMARY KEY NOT NULL,
	`submission_id` text NOT NULL,
	`sequence` integer NOT NULL,
	`event_type` text NOT NULL,
	`supersedes_event_id` text,
	`actor_type` text NOT NULL,
	`actor_member_id` text,
	`engine_key_id` text,
	`safe_code` text,
	`evidence_sha256` text NOT NULL,
	`occurred_at` integer NOT NULL,
	`recorded_at` integer NOT NULL,
	FOREIGN KEY (`submission_id`) REFERENCES `market_research_capture_submissions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`supersedes_event_id`) REFERENCES `market_research_capture_events`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`actor_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_research_capture_events_sequence" CHECK("market_research_capture_events"."sequence" >= 1 and (("market_research_capture_events"."sequence" = 1 and "market_research_capture_events"."event_type" = 'RECEIVED' and "market_research_capture_events"."supersedes_event_id" is null) or ("market_research_capture_events"."sequence" > 1 and "market_research_capture_events"."event_type" <> 'RECEIVED' and "market_research_capture_events"."supersedes_event_id" is not null))),
	CONSTRAINT "market_research_capture_events_type" CHECK("market_research_capture_events"."event_type" in ('RECEIVED', 'LEASED', 'IMPORTED', 'NEEDS_OWNER_REVIEW', 'REJECTED', 'DELIVERY_FAILED')),
	CONSTRAINT "market_research_capture_events_actor" CHECK(("market_research_capture_events"."actor_type" = 'OWNER' and "market_research_capture_events"."actor_member_id" is not null and "market_research_capture_events"."engine_key_id" is null) or ("market_research_capture_events"."actor_type" = 'ENGINE' and "market_research_capture_events"."actor_member_id" is null and length("market_research_capture_events"."engine_key_id") = 64 and "market_research_capture_events"."engine_key_id" not glob '*[^0-9a-f]*') or ("market_research_capture_events"."actor_type" = 'SYSTEM' and "market_research_capture_events"."actor_member_id" is null and "market_research_capture_events"."engine_key_id" is null)),
	CONSTRAINT "market_research_capture_events_code" CHECK("market_research_capture_events"."safe_code" is null or (length("market_research_capture_events"."safe_code") between 3 and 80 and "market_research_capture_events"."safe_code" not glob '*[^A-Z0-9_]*')),
	CONSTRAINT "market_research_capture_events_evidence" CHECK(length("market_research_capture_events"."evidence_sha256") = 64 and "market_research_capture_events"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_research_capture_events_time" CHECK("market_research_capture_events"."occurred_at" >= 0 and "market_research_capture_events"."recorded_at" = "market_research_capture_events"."occurred_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_research_capture_events_sequence_unique` ON `market_research_capture_events` (`submission_id`,`sequence`);--> statement-breakpoint
CREATE UNIQUE INDEX `market_research_capture_events_supersedes_unique` ON `market_research_capture_events` (`supersedes_event_id`);--> statement-breakpoint
CREATE INDEX `market_research_capture_events_type_time_idx` ON `market_research_capture_events` (`event_type`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `market_research_capture_submissions` (
	`id` text PRIMARY KEY NOT NULL,
	`client_request_id` text NOT NULL,
	`owner_member_id` text NOT NULL,
	`envelope_schema` text NOT NULL,
	`encryption_key_id` text NOT NULL,
	`wrapped_key` text NOT NULL,
	`iv` text NOT NULL,
	`ciphertext_byte_size` integer NOT NULL,
	`ciphertext_sha256` text NOT NULL,
	`storage_binding` text NOT NULL,
	`storage_object_key` text NOT NULL,
	`storage_etag` text NOT NULL,
	`storage_receipt_sha256` text NOT NULL,
	`queue_receipt_key_id` text NOT NULL,
	`queue_receipt_hmac` text NOT NULL,
	`received_at` integer NOT NULL,
	`recorded_at` integer NOT NULL,
	FOREIGN KEY (`owner_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "market_research_capture_submissions_identity" CHECK(length("market_research_capture_submissions"."id") = 36 and "market_research_capture_submissions"."id" = lower("market_research_capture_submissions"."id") and "market_research_capture_submissions"."id" not glob '*[^0-9a-f-]*' and substr("market_research_capture_submissions"."id", 9, 1) = '-' and substr("market_research_capture_submissions"."id", 14, 1) = '-' and substr("market_research_capture_submissions"."id", 15, 1) = '4' and substr("market_research_capture_submissions"."id", 19, 1) = '-' and substr("market_research_capture_submissions"."id", 20, 1) in ('8', '9', 'a', 'b') and substr("market_research_capture_submissions"."id", 24, 1) = '-' and "market_research_capture_submissions"."client_request_id" = "market_research_capture_submissions"."id"),
	CONSTRAINT "market_research_capture_submissions_schema" CHECK("market_research_capture_submissions"."envelope_schema" = 'ammosync-owner-capture-envelope-v1'),
	CONSTRAINT "market_research_capture_submissions_key" CHECK(length("market_research_capture_submissions"."encryption_key_id") = 64 and "market_research_capture_submissions"."encryption_key_id" not glob '*[^0-9a-f]*' and length("market_research_capture_submissions"."wrapped_key") = 512 and "market_research_capture_submissions"."wrapped_key" not glob '*[^A-Za-z0-9_-]*' and length("market_research_capture_submissions"."iv") = 16 and "market_research_capture_submissions"."iv" not glob '*[^A-Za-z0-9_-]*'),
	CONSTRAINT "market_research_capture_submissions_ciphertext" CHECK("market_research_capture_submissions"."ciphertext_byte_size" between 17 and 16785428 and length("market_research_capture_submissions"."ciphertext_sha256") = 64 and "market_research_capture_submissions"."ciphertext_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_research_capture_submissions_storage" CHECK("market_research_capture_submissions"."storage_binding" = 'RESEARCH_EVIDENCE' and "market_research_capture_submissions"."storage_object_key" = 'research/console/ciphertext/sha256/' || substr("market_research_capture_submissions"."ciphertext_sha256", 1, 2) || '/' || "market_research_capture_submissions"."ciphertext_sha256" and length("market_research_capture_submissions"."storage_etag") between 1 and 256 and length("market_research_capture_submissions"."storage_receipt_sha256") = 64 and "market_research_capture_submissions"."storage_receipt_sha256" not glob '*[^0-9a-f]*' and length("market_research_capture_submissions"."queue_receipt_key_id") = 64 and "market_research_capture_submissions"."queue_receipt_key_id" not glob '*[^0-9a-f]*' and length("market_research_capture_submissions"."queue_receipt_hmac") = 43 and "market_research_capture_submissions"."queue_receipt_hmac" not glob '*[^A-Za-z0-9_-]*'),
	CONSTRAINT "market_research_capture_submissions_time" CHECK("market_research_capture_submissions"."received_at" >= 0 and "market_research_capture_submissions"."recorded_at" = "market_research_capture_submissions"."received_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `market_research_capture_submissions_request_unique` ON `market_research_capture_submissions` (`owner_member_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `market_research_capture_submissions_received_idx` ON `market_research_capture_submissions` (`received_at`,`id`);--> statement-breakpoint
CREATE INDEX `market_research_capture_submissions_ciphertext_idx` ON `market_research_capture_submissions` (`ciphertext_sha256`);--> statement-breakpoint

CREATE TRIGGER market_research_capture_submissions_owner_guard
BEFORE INSERT ON market_research_capture_submissions
WHEN NOT EXISTS (
  SELECT 1
  FROM team_members owner
  WHERE owner.id = NEW.owner_member_id
    AND lower(owner.email) = 'zenas.capetown@gmail.com'
    AND owner.role = 'OPERATIONS'
    AND owner.status = 'ACTIVE'
)
BEGIN
  SELECT RAISE(ABORT, 'private research capture requires the exact active owner');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_submissions_clock_guard
BEFORE INSERT ON market_research_capture_submissions
WHEN NEW.received_at < CAST(strftime('%s', 'now') AS INTEGER) - 5
  OR NEW.received_at > CAST(strftime('%s', 'now') AS INTEGER) + 1
BEGIN
  SELECT RAISE(ABORT, 'private research capture requires the trusted current clock');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_submissions_object_guard
BEFORE INSERT ON market_research_capture_submissions
WHEN EXISTS (
  SELECT 1
  FROM market_research_capture_submissions existing
  WHERE existing.storage_object_key = NEW.storage_object_key
    AND existing.id <> NEW.id
)
BEGIN
  SELECT RAISE(ABORT, 'private research ciphertext object cannot be relabelled');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_submissions_no_update
BEFORE UPDATE ON market_research_capture_submissions
BEGIN
  SELECT RAISE(ABORT, 'private research capture submissions are immutable');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_submissions_no_delete
BEFORE DELETE ON market_research_capture_submissions
BEGIN
  SELECT RAISE(ABORT, 'private research capture submissions are append-only');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_events_owner_guard
BEFORE INSERT ON market_research_capture_events
WHEN NEW.sequence = 1 AND NOT EXISTS (
  SELECT 1
  FROM market_research_capture_submissions submission
  JOIN team_members owner ON owner.id = submission.owner_member_id
  WHERE submission.id = NEW.submission_id
    AND NEW.actor_type = 'OWNER'
    AND NEW.actor_member_id = submission.owner_member_id
    AND lower(owner.email) = 'zenas.capetown@gmail.com'
    AND owner.role = 'OPERATIONS'
    AND owner.status = 'ACTIVE'
)
BEGIN
  SELECT RAISE(ABORT, 'first private research capture event requires the exact submission owner');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_events_clock_guard
BEFORE INSERT ON market_research_capture_events
WHEN NEW.occurred_at < CAST(strftime('%s', 'now') AS INTEGER) - 5
  OR NEW.occurred_at > CAST(strftime('%s', 'now') AS INTEGER) + 1
BEGIN
  SELECT RAISE(ABORT, 'private research capture event requires the trusted current clock');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_events_chain_guard
BEFORE INSERT ON market_research_capture_events
WHEN NEW.sequence > 1 AND NOT EXISTS (
  SELECT 1
  FROM market_research_capture_events previous
  WHERE previous.id = NEW.supersedes_event_id
    AND previous.submission_id = NEW.submission_id
    AND previous.sequence = NEW.sequence - 1
    AND NEW.occurred_at >= previous.occurred_at
    AND NOT EXISTS (
      SELECT 1
      FROM market_research_capture_events later
      WHERE later.submission_id = previous.submission_id
        AND later.sequence > previous.sequence
    )
)
BEGIN
  SELECT RAISE(ABORT, 'private research capture event must extend the exact current head');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_events_transition_guard
BEFORE INSERT ON market_research_capture_events
WHEN NEW.sequence > 1 AND NOT EXISTS (
  SELECT 1
  FROM market_research_capture_events previous
  WHERE previous.id = NEW.supersedes_event_id
    AND previous.submission_id = NEW.submission_id
    AND (
      (
        previous.event_type = 'RECEIVED'
        AND NEW.event_type = 'LEASED'
        AND NEW.actor_type = 'ENGINE'
        AND NEW.safe_code IS NULL
      )
      OR (
        previous.event_type = 'DELIVERY_FAILED'
        AND NEW.event_type = 'LEASED'
        AND NEW.actor_type = 'ENGINE'
        AND NEW.safe_code IS NULL
      )
      OR (
        previous.event_type = 'LEASED'
        AND NEW.event_type = 'LEASED'
        AND NEW.actor_type = 'ENGINE'
        AND NEW.safe_code IS NULL
        AND NEW.occurred_at >= previous.occurred_at + 300
      )
      OR (
        previous.event_type = 'LEASED'
        AND NEW.event_type = 'IMPORTED'
        AND NEW.actor_type = 'ENGINE'
        AND NEW.engine_key_id = previous.engine_key_id
        AND NEW.safe_code IS NULL
      )
      OR (
        previous.event_type = 'LEASED'
        AND NEW.event_type IN ('NEEDS_OWNER_REVIEW', 'REJECTED')
        AND NEW.actor_type = 'ENGINE'
        AND NEW.engine_key_id = previous.engine_key_id
        AND NEW.safe_code IS NOT NULL
      )
      OR (
        previous.event_type = 'LEASED'
        AND NEW.event_type = 'DELIVERY_FAILED'
        AND NEW.safe_code IS NOT NULL
        AND (
          (NEW.actor_type = 'ENGINE' AND NEW.engine_key_id = previous.engine_key_id)
          OR NEW.actor_type = 'SYSTEM'
        )
      )
    )
)
BEGIN
  SELECT RAISE(ABORT, 'private research capture event transition is not permitted');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_events_no_update
BEFORE UPDATE ON market_research_capture_events
BEGIN
  SELECT RAISE(ABORT, 'private research capture events are immutable');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_events_no_delete
BEFORE DELETE ON market_research_capture_events
BEGIN
  SELECT RAISE(ABORT, 'private research capture events are append-only');
END;
