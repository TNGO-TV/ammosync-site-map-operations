CREATE TABLE `exchange_trade_sandbox_exceptions` (
	`id` text PRIMARY KEY NOT NULL,
	`trade_id` text NOT NULL,
	`failure_code` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`safe_summary` text NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`detected_at` integer NOT NULL,
	`resolved_by_member_id` text,
	`resolved_at` integer,
	FOREIGN KEY (`trade_id`) REFERENCES `exchange_trades`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`resolved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "exchange_trade_sandbox_exceptions_failure" CHECK(length("exchange_trade_sandbox_exceptions"."failure_code") between 3 and 80),
	CONSTRAINT "exchange_trade_sandbox_exceptions_evidence" CHECK(length("exchange_trade_sandbox_exceptions"."evidence_sha256") = 64 and "exchange_trade_sandbox_exceptions"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "exchange_trade_sandbox_exceptions_summary" CHECK(length("exchange_trade_sandbox_exceptions"."safe_summary") between 3 and 500),
	CONSTRAINT "exchange_trade_sandbox_exceptions_status" CHECK("exchange_trade_sandbox_exceptions"."status" in ('OPEN', 'RESOLVED')),
	CONSTRAINT "exchange_trade_sandbox_exceptions_time" CHECK("exchange_trade_sandbox_exceptions"."detected_at" >= 0 and ("exchange_trade_sandbox_exceptions"."resolved_at" is null or "exchange_trade_sandbox_exceptions"."resolved_at" >= "exchange_trade_sandbox_exceptions"."detected_at")),
	CONSTRAINT "exchange_trade_sandbox_exceptions_shape" CHECK(
    ("exchange_trade_sandbox_exceptions"."status" = 'OPEN' and "exchange_trade_sandbox_exceptions"."resolved_by_member_id" is null and "exchange_trade_sandbox_exceptions"."resolved_at" is null)
    or ("exchange_trade_sandbox_exceptions"."status" = 'RESOLVED' and "exchange_trade_sandbox_exceptions"."resolved_by_member_id" is not null and "exchange_trade_sandbox_exceptions"."resolved_at" is not null)
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_trade_sandbox_exceptions_trade_unique` ON `exchange_trade_sandbox_exceptions` (`trade_id`);--> statement-breakpoint
CREATE INDEX `exchange_trade_sandbox_exceptions_status_idx` ON `exchange_trade_sandbox_exceptions` (`status`,`detected_at`);--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_exceptions_insert_binding`
BEFORE INSERT ON `exchange_trade_sandbox_exceptions`
WHEN NOT EXISTS (
  SELECT 1 FROM exchange_trades trade
  JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
  WHERE trade.id = NEW.trade_id AND trade.runtime_mode = 'DEMO'
    AND trade.status = 'PROCESSING'
    AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
    AND NEW.status = 'OPEN'
    AND NEW.detected_at >= sandbox.created_at
    AND NOT EXISTS (
      SELECT 1 FROM exchange_trade_sandbox_actions action
      WHERE action.trade_id = trade.id
    )
)
BEGIN SELECT RAISE(ABORT, 'private exchange exception binding mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_exceptions_no_delete`
BEFORE DELETE ON `exchange_trade_sandbox_exceptions`
BEGIN SELECT RAISE(ABORT, 'private exchange exceptions cannot be deleted'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_exceptions_resolution`
BEFORE UPDATE ON `exchange_trade_sandbox_exceptions`
WHEN NEW.id IS NOT OLD.id
  OR NEW.trade_id IS NOT OLD.trade_id
  OR NEW.failure_code IS NOT OLD.failure_code
  OR NEW.evidence_sha256 IS NOT OLD.evidence_sha256
  OR NEW.safe_summary IS NOT OLD.safe_summary
  OR NEW.detected_at <> OLD.detected_at
  OR OLD.status <> 'OPEN'
  OR NEW.status <> 'RESOLVED'
  OR NEW.resolved_by_member_id IS NULL
  OR NEW.resolved_at IS NULL
  OR NOT EXISTS (
    SELECT 1 FROM exchange_trade_sandbox_actions action
    JOIN team_members operator ON operator.id = action.actor_member_id
    WHERE action.trade_id = OLD.trade_id
      AND action.action_type = 'OPERATIONS_REJECT'
      AND action.result_state = 'FAILED_RELEASED'
      AND action.actor_member_id = NEW.resolved_by_member_id
      AND operator.role = 'OPERATIONS' AND operator.status = 'ACTIVE'
  )
BEGIN SELECT RAISE(ABORT, 'invalid private exchange exception resolution'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_actions_exception_gate`
BEFORE INSERT ON `exchange_trade_sandbox_actions`
WHEN (NEW.action_type = 'OPERATIONS_REJECT' AND NOT EXISTS (
    SELECT 1 FROM exchange_trade_sandbox_exceptions exception
    WHERE exception.trade_id = NEW.trade_id AND exception.status = 'OPEN'
  ))
  OR (NEW.action_type IN ('AUTOMATED_VERIFY', 'BUYER_CANCEL') AND EXISTS (
    SELECT 1 FROM exchange_trade_sandbox_exceptions exception
    WHERE exception.trade_id = NEW.trade_id AND exception.status = 'OPEN'
  ))
BEGIN SELECT RAISE(ABORT, 'private exchange action requires the correct exception state'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_failure_requires_resolution`
BEFORE UPDATE ON `exchange_trade_sandbox_states`
WHEN NEW.state = 'FAILED_RELEASED' AND NOT EXISTS (
  SELECT 1 FROM exchange_trade_sandbox_exceptions exception
  WHERE exception.trade_id = NEW.trade_id AND exception.status = 'RESOLVED'
    AND exception.resolved_by_member_id = NEW.resolved_by_member_id
)
BEGIN SELECT RAISE(ABORT, 'private exchange exception must be resolved before release'); END;
