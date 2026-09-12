CREATE TABLE `exchange_trade_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`trade_id` text NOT NULL,
	`audience` text NOT NULL,
	`receipt_type` text NOT NULL,
	`receipt_code` text NOT NULL,
	`status` text NOT NULL,
	`merchandise_subtotal_cents` integer NOT NULL,
	`commission_cents` integer NOT NULL,
	`seller_proceeds_cents` integer NOT NULL,
	`buyer_total_cents` integer NOT NULL,
	`issued_at` integer NOT NULL,
	FOREIGN KEY (`trade_id`) REFERENCES `exchange_trades`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "exchange_trade_receipts_audience" CHECK("exchange_trade_receipts"."audience" in ('BUYER', 'SELLER')),
	CONSTRAINT "exchange_trade_receipts_type" CHECK("exchange_trade_receipts"."receipt_type" in ('PAYMENT_HOLD', 'SETTLEMENT', 'HOLD_RELEASE')),
	CONSTRAINT "exchange_trade_receipts_status" CHECK("exchange_trade_receipts"."status" in ('HELD', 'SETTLED', 'RELEASED')),
	CONSTRAINT "exchange_trade_receipts_code" CHECK(length("exchange_trade_receipts"."receipt_code") between 12 and 80),
	CONSTRAINT "exchange_trade_receipts_money" CHECK("exchange_trade_receipts"."merchandise_subtotal_cents" > 0 and "exchange_trade_receipts"."commission_cents" = CAST(("exchange_trade_receipts"."merchandise_subtotal_cents" * 300 + 5000) / 10000 AS INTEGER) and "exchange_trade_receipts"."seller_proceeds_cents" = "exchange_trade_receipts"."merchandise_subtotal_cents" - "exchange_trade_receipts"."commission_cents" and "exchange_trade_receipts"."buyer_total_cents" >= "exchange_trade_receipts"."merchandise_subtotal_cents"),
	CONSTRAINT "exchange_trade_receipts_time" CHECK("exchange_trade_receipts"."issued_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_trade_receipts_code_unique` ON `exchange_trade_receipts` (`receipt_code`);--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_trade_receipts_trade_audience_type_unique` ON `exchange_trade_receipts` (`trade_id`,`audience`,`receipt_type`);--> statement-breakpoint
CREATE INDEX `exchange_trade_receipts_trade_issued_idx` ON `exchange_trade_receipts` (`trade_id`,`issued_at`);--> statement-breakpoint
CREATE TABLE `exchange_trade_sandbox_actions` (
	`id` text PRIMARY KEY NOT NULL,
	`trade_id` text NOT NULL,
	`actor_member_id` text NOT NULL,
	`client_request_id` text NOT NULL,
	`action_type` text NOT NULL,
	`payload_sha256` text NOT NULL,
	`result_state` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`trade_id`) REFERENCES `exchange_trades`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`actor_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "exchange_trade_sandbox_actions_type" CHECK("exchange_trade_sandbox_actions"."action_type" in ('AUTOMATED_VERIFY', 'OPERATIONS_REJECT', 'BUYER_CANCEL')),
	CONSTRAINT "exchange_trade_sandbox_actions_state" CHECK("exchange_trade_sandbox_actions"."result_state" in ('SETTLED', 'FAILED_RELEASED', 'CANCELLED')),
	CONSTRAINT "exchange_trade_sandbox_actions_request" CHECK(length("exchange_trade_sandbox_actions"."client_request_id") between 8 and 128),
	CONSTRAINT "exchange_trade_sandbox_actions_hash" CHECK(length("exchange_trade_sandbox_actions"."payload_sha256") = 64 and "exchange_trade_sandbox_actions"."payload_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "exchange_trade_sandbox_actions_time" CHECK("exchange_trade_sandbox_actions"."created_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_trade_sandbox_actions_actor_request_unique` ON `exchange_trade_sandbox_actions` (`actor_member_id`,`client_request_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_trade_sandbox_actions_trade_terminal_unique` ON `exchange_trade_sandbox_actions` (`trade_id`);--> statement-breakpoint
CREATE INDEX `exchange_trade_sandbox_actions_trade_created_idx` ON `exchange_trade_sandbox_actions` (`trade_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `exchange_trade_sandbox_states` (
	`trade_id` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`payment_hold_reference` text NOT NULL,
	`eligibility_evidence_sha256` text NOT NULL,
	`payment_capture_reference` text,
	`payment_release_reference` text,
	`verification_outcome` text NOT NULL,
	`exception_note` text,
	`resolved_by_member_id` text,
	`failure_code` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`verified_at` integer,
	`settled_at` integer,
	`closed_at` integer,
	FOREIGN KEY (`trade_id`) REFERENCES `exchange_trades`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`resolved_by_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "exchange_trade_sandbox_state" CHECK("exchange_trade_sandbox_states"."state" in ('FUNDS_HELD_VERIFICATION_PENDING', 'SETTLED', 'FAILED_RELEASED', 'CANCELLED')),
	CONSTRAINT "exchange_trade_sandbox_verification" CHECK("exchange_trade_sandbox_states"."verification_outcome" in ('PENDING', 'PASSED', 'FAILED')),
	CONSTRAINT "exchange_trade_sandbox_refs" CHECK(length("exchange_trade_sandbox_states"."payment_hold_reference") between 8 and 255 and ("exchange_trade_sandbox_states"."payment_capture_reference" is null or length("exchange_trade_sandbox_states"."payment_capture_reference") between 8 and 255) and ("exchange_trade_sandbox_states"."payment_release_reference" is null or length("exchange_trade_sandbox_states"."payment_release_reference") between 8 and 255)),
	CONSTRAINT "exchange_trade_sandbox_eligibility_evidence" CHECK(length("exchange_trade_sandbox_states"."eligibility_evidence_sha256") = 64 and "exchange_trade_sandbox_states"."eligibility_evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "exchange_trade_sandbox_note" CHECK("exchange_trade_sandbox_states"."exception_note" is null or length("exchange_trade_sandbox_states"."exception_note") <= 500),
	CONSTRAINT "exchange_trade_sandbox_failure" CHECK("exchange_trade_sandbox_states"."failure_code" is null or length("exchange_trade_sandbox_states"."failure_code") between 3 and 80),
	CONSTRAINT "exchange_trade_sandbox_version" CHECK("exchange_trade_sandbox_states"."version" >= 1),
	CONSTRAINT "exchange_trade_sandbox_time" CHECK("exchange_trade_sandbox_states"."created_at" >= 0 and "exchange_trade_sandbox_states"."updated_at" >= "exchange_trade_sandbox_states"."created_at" and ("exchange_trade_sandbox_states"."verified_at" is null or "exchange_trade_sandbox_states"."verified_at" between "exchange_trade_sandbox_states"."created_at" and "exchange_trade_sandbox_states"."updated_at") and ("exchange_trade_sandbox_states"."settled_at" is null or "exchange_trade_sandbox_states"."settled_at" between "exchange_trade_sandbox_states"."created_at" and "exchange_trade_sandbox_states"."updated_at") and ("exchange_trade_sandbox_states"."closed_at" is null or "exchange_trade_sandbox_states"."closed_at" between "exchange_trade_sandbox_states"."created_at" and "exchange_trade_sandbox_states"."updated_at")),
	CONSTRAINT "exchange_trade_sandbox_shape" CHECK(
    ("exchange_trade_sandbox_states"."state" = 'FUNDS_HELD_VERIFICATION_PENDING' and "exchange_trade_sandbox_states"."verification_outcome" = 'PENDING' and "exchange_trade_sandbox_states"."payment_capture_reference" is null and "exchange_trade_sandbox_states"."payment_release_reference" is null and "exchange_trade_sandbox_states"."resolved_by_member_id" is null and "exchange_trade_sandbox_states"."exception_note" is null and "exchange_trade_sandbox_states"."failure_code" is null and "exchange_trade_sandbox_states"."verified_at" is null and "exchange_trade_sandbox_states"."settled_at" is null and "exchange_trade_sandbox_states"."closed_at" is null)
    or ("exchange_trade_sandbox_states"."state" = 'SETTLED' and "exchange_trade_sandbox_states"."verification_outcome" = 'PASSED' and "exchange_trade_sandbox_states"."payment_capture_reference" is not null and "exchange_trade_sandbox_states"."payment_release_reference" is null and "exchange_trade_sandbox_states"."resolved_by_member_id" is null and "exchange_trade_sandbox_states"."exception_note" is null and "exchange_trade_sandbox_states"."failure_code" is null and "exchange_trade_sandbox_states"."verified_at" is not null and "exchange_trade_sandbox_states"."settled_at" is not null and "exchange_trade_sandbox_states"."closed_at" = "exchange_trade_sandbox_states"."settled_at")
    or ("exchange_trade_sandbox_states"."state" = 'FAILED_RELEASED' and "exchange_trade_sandbox_states"."verification_outcome" = 'FAILED' and "exchange_trade_sandbox_states"."payment_capture_reference" is null and "exchange_trade_sandbox_states"."payment_release_reference" is not null and "exchange_trade_sandbox_states"."resolved_by_member_id" is not null and "exchange_trade_sandbox_states"."failure_code" is not null and "exchange_trade_sandbox_states"."verified_at" is not null and "exchange_trade_sandbox_states"."settled_at" is null and "exchange_trade_sandbox_states"."closed_at" is not null)
    or ("exchange_trade_sandbox_states"."state" = 'CANCELLED' and "exchange_trade_sandbox_states"."verification_outcome" = 'PENDING' and "exchange_trade_sandbox_states"."payment_capture_reference" is null and "exchange_trade_sandbox_states"."payment_release_reference" is not null and "exchange_trade_sandbox_states"."resolved_by_member_id" is null and "exchange_trade_sandbox_states"."exception_note" is null and "exchange_trade_sandbox_states"."failure_code" is not null and "exchange_trade_sandbox_states"."verified_at" is null and "exchange_trade_sandbox_states"."settled_at" is null and "exchange_trade_sandbox_states"."closed_at" is not null)
  )
);
--> statement-breakpoint
CREATE INDEX `exchange_trade_sandbox_state_idx` ON `exchange_trade_sandbox_states` (`state`,`updated_at`);--> statement-breakpoint
CREATE TABLE `exchange_trade_timeline_events` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`trade_id` text NOT NULL,
	`dedupe_key` text NOT NULL,
	`visibility` text NOT NULL,
	`event_type` text NOT NULL,
	`state` text NOT NULL,
	`summary` text NOT NULL,
	`actor_type` text NOT NULL,
	`actor_member_id` text,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`trade_id`) REFERENCES `exchange_trades`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`actor_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "exchange_trade_timeline_events_visibility" CHECK("exchange_trade_timeline_events"."visibility" in ('PARTICIPANTS', 'OPERATIONS')),
	CONSTRAINT "exchange_trade_timeline_events_type" CHECK("exchange_trade_timeline_events"."event_type" in ('MATCH_CREATED', 'FUNDS_HELD', 'VERIFICATION_PASSED', 'VERIFICATION_FAILED', 'CUSTODY_TRANSFERRED', 'SETTLEMENT_RECORDED', 'HOLD_RELEASED', 'CANCELLED')),
	CONSTRAINT "exchange_trade_timeline_events_text" CHECK(length("exchange_trade_timeline_events"."state") between 3 and 80 and length("exchange_trade_timeline_events"."summary") between 3 and 500),
	CONSTRAINT "exchange_trade_timeline_events_actor" CHECK("exchange_trade_timeline_events"."actor_type" in ('MEMBER', 'OPERATIONS', 'SYSTEM') and (("exchange_trade_timeline_events"."actor_type" = 'SYSTEM' and "exchange_trade_timeline_events"."actor_member_id" is null) or ("exchange_trade_timeline_events"."actor_type" <> 'SYSTEM' and "exchange_trade_timeline_events"."actor_member_id" is not null))),
	CONSTRAINT "exchange_trade_timeline_events_time" CHECK("exchange_trade_timeline_events"."occurred_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_trade_timeline_events_id_unique` ON `exchange_trade_timeline_events` (`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `exchange_trade_timeline_events_dedupe_unique` ON `exchange_trade_timeline_events` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `exchange_trade_timeline_events_trade_sequence_idx` ON `exchange_trade_timeline_events` (`trade_id`,`sequence`);--> statement-breakpoint
ALTER TABLE `team_members` ADD `platform_user_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `team_members_platform_user_unique` ON `team_members` (`platform_user_id`);--> statement-breakpoint
CREATE TRIGGER `team_members_platform_user_length_insert`
BEFORE INSERT ON `team_members`
WHEN NEW.platform_user_id IS NOT NULL
  AND length(NEW.platform_user_id) NOT BETWEEN 1 AND 255
BEGIN SELECT RAISE(ABORT, 'platform user id length is invalid'); END;--> statement-breakpoint
CREATE TRIGGER `team_members_platform_user_length_update`
BEFORE UPDATE OF `platform_user_id` ON `team_members`
WHEN NEW.platform_user_id IS NOT NULL
  AND length(NEW.platform_user_id) NOT BETWEEN 1 AND 255
BEGIN SELECT RAISE(ABORT, 'platform user id length is invalid'); END;--> statement-breakpoint
DROP TRIGGER `custody_accounts_entity_binding`;--> statement-breakpoint
CREATE TRIGGER `custody_accounts_entity_binding`
BEFORE INSERT ON `custody_accounts`
WHEN
  (NEW.account_type = 'PICKUP_RESERVED' AND NOT EXISTS (
    SELECT 1 FROM commerce_orders o
    JOIN order_allocations allocation ON allocation.order_id = o.id
    WHERE o.id = NEW.entity_id AND NEW.entity_type = 'order'
      AND o.member_id = NEW.member_id AND allocation.warehouse_code = NEW.warehouse_code
      AND o.fulfillment = 'PICKUP'
  ))
  OR (NEW.account_type = 'ORDER_ESCROW' AND NOT EXISTS (
    SELECT 1 FROM commerce_orders o
    JOIN order_allocations allocation ON allocation.order_id = o.id
    WHERE o.id = NEW.entity_id AND NEW.entity_type = 'order'
      AND NEW.member_id IS NULL AND NEW.merchant_id IS NULL
      AND allocation.warehouse_code = NEW.warehouse_code
      AND allocation.state = 'ESCROWED'
      AND o.runtime_mode <> 'DEMO'
      AND o.status = 'PAYMENT_AUTHORIZATION_PENDING'
  ))
  OR (NEW.account_type = 'EXCHANGE_RESERVED' AND NOT EXISTS (
    SELECT 1 FROM exchange_listings l
    WHERE l.id = NEW.entity_id AND NEW.entity_type = 'exchange_listing'
      AND l.seller_member_id = NEW.member_id AND l.warehouse_code = NEW.warehouse_code
      AND l.seller_kind = 'MEMBER'
  ))
  OR (NEW.account_type = 'EXCHANGE_TRADE_ESCROW' AND NOT EXISTS (
    SELECT 1 FROM exchange_trades t
    WHERE t.id = NEW.entity_id AND NEW.entity_type = 'exchange_trade'
      AND NEW.member_id IS NULL AND NEW.merchant_id IS NULL
      AND t.warehouse_code = NEW.warehouse_code AND t.status = 'PROCESSING'
      AND (
        t.runtime_mode <> 'DEMO'
        OR (t.runtime_mode = 'DEMO' AND EXISTS (
          SELECT 1 FROM exchange_trade_sandbox_states sandbox
          WHERE sandbox.trade_id = t.id
            AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
        ))
      )
  ))
  OR (NEW.account_type IN ('BUYBACK_RESERVED', 'BUYBACK_QUARANTINE') AND NOT EXISTS (
    SELECT 1 FROM buyback_requests b
    WHERE b.id = NEW.entity_id AND NEW.entity_type = 'buyback'
      AND b.member_id = NEW.member_id
  ))
  OR (NEW.account_type = 'DEALER_CONSIGNMENT' AND NOT EXISTS (
    SELECT 1 FROM dealer_consignments c
    WHERE c.id = NEW.entity_id AND NEW.entity_type = 'dealer_consignment'
      AND c.submitted_by_member_id = NEW.member_id AND c.warehouse_code = NEW.warehouse_code
  ))
BEGIN SELECT RAISE(ABORT, 'custody account entity binding mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_actions_no_update`
BEFORE UPDATE ON `exchange_trade_sandbox_actions`
BEGIN SELECT RAISE(ABORT, 'private exchange actions are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_states_insert_binding`
BEFORE INSERT ON `exchange_trade_sandbox_states`
WHEN NOT EXISTS (
  SELECT 1 FROM exchange_trades trade
  JOIN exchange_listings listing ON listing.id = trade.listing_id
  WHERE trade.id = NEW.trade_id AND trade.runtime_mode = 'DEMO'
    AND trade.status = 'PROCESSING'
    AND listing.seller_kind = 'MEMBER' AND listing.seller_member_id IS NOT NULL
    AND listing.seller_member_id <> trade.buyer_member_id
    AND listing.status = 'ACTIVE' AND listing.quantity_available >= trade.quantity
    AND trade.payment_provider = 'SIMULATION'
    AND trade.payment_reference = NEW.payment_hold_reference
    AND NEW.state = 'FUNDS_HELD_VERIFICATION_PENDING'
)
BEGIN SELECT RAISE(ABORT, 'private exchange initial state binding mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_actions_no_delete`
BEFORE DELETE ON `exchange_trade_sandbox_actions`
BEGIN SELECT RAISE(ABORT, 'private exchange actions are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_actions_binding`
BEFORE INSERT ON `exchange_trade_sandbox_actions`
WHEN NOT EXISTS (
  SELECT 1 FROM exchange_trades trade
  JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
  JOIN team_members actor ON actor.id = NEW.actor_member_id
  WHERE trade.id = NEW.trade_id AND trade.runtime_mode = 'DEMO'
    AND trade.status = 'PROCESSING'
    AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
    AND NEW.created_at >= sandbox.created_at
    AND (
      (NEW.action_type = 'AUTOMATED_VERIFY' AND NEW.result_state = 'SETTLED'
        AND NEW.actor_member_id = trade.buyer_member_id)
      OR (NEW.action_type = 'BUYER_CANCEL' AND NEW.result_state = 'CANCELLED'
        AND NEW.actor_member_id = trade.buyer_member_id)
      OR (NEW.action_type = 'OPERATIONS_REJECT' AND NEW.result_state = 'FAILED_RELEASED'
        AND actor.role = 'OPERATIONS' AND actor.status = 'ACTIVE')
    )
)
BEGIN SELECT RAISE(ABORT, 'private exchange action binding mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_timeline_events_no_update`
BEFORE UPDATE ON `exchange_trade_timeline_events`
BEGIN SELECT RAISE(ABORT, 'private exchange timeline is append-only'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_timeline_events_binding`
BEFORE INSERT ON `exchange_trade_timeline_events`
WHEN NOT EXISTS (
  SELECT 1 FROM exchange_trades trade
  JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
  WHERE trade.id = NEW.trade_id AND trade.runtime_mode = 'DEMO'
    AND NEW.occurred_at >= sandbox.created_at
    AND (
      (NEW.event_type = 'MATCH_CREATED'
        AND NEW.state = 'FUNDS_HELD_VERIFICATION_PENDING'
        AND NEW.actor_type = 'MEMBER' AND NEW.actor_member_id = trade.buyer_member_id)
      OR (NEW.event_type = 'FUNDS_HELD'
        AND NEW.state = 'FUNDS_HELD_VERIFICATION_PENDING'
        AND NEW.actor_type = 'SYSTEM' AND NEW.actor_member_id IS NULL)
      OR (NEW.event_type IN ('VERIFICATION_PASSED', 'CUSTODY_TRANSFERRED', 'SETTLEMENT_RECORDED')
        AND NEW.state = 'SETTLED' AND NEW.actor_type = 'SYSTEM'
        AND NEW.actor_member_id IS NULL AND EXISTS (
          SELECT 1 FROM exchange_trade_sandbox_actions action
          WHERE action.trade_id = trade.id AND action.action_type = 'AUTOMATED_VERIFY'
            AND action.result_state = 'SETTLED'
        ))
      OR (NEW.event_type = 'VERIFICATION_FAILED'
        AND NEW.state = 'FAILED_RELEASED' AND NEW.actor_type = 'OPERATIONS'
        AND EXISTS (
          SELECT 1 FROM exchange_trade_sandbox_actions action
          WHERE action.trade_id = trade.id AND action.action_type = 'OPERATIONS_REJECT'
            AND action.result_state = 'FAILED_RELEASED'
            AND action.actor_member_id = NEW.actor_member_id
        ))
      OR (NEW.event_type = 'CANCELLED'
        AND NEW.state = 'CANCELLED' AND NEW.actor_type = 'MEMBER'
        AND NEW.actor_member_id = trade.buyer_member_id AND EXISTS (
          SELECT 1 FROM exchange_trade_sandbox_actions action
          WHERE action.trade_id = trade.id AND action.action_type = 'BUYER_CANCEL'
            AND action.result_state = 'CANCELLED'
            AND action.actor_member_id = NEW.actor_member_id
        ))
      OR (NEW.event_type = 'HOLD_RELEASED'
        AND NEW.state IN ('FAILED_RELEASED', 'CANCELLED')
        AND NEW.actor_type = 'SYSTEM' AND NEW.actor_member_id IS NULL
        AND EXISTS (
          SELECT 1 FROM exchange_trade_sandbox_actions action
          WHERE action.trade_id = trade.id
            AND action.action_type IN ('OPERATIONS_REJECT', 'BUYER_CANCEL')
            AND action.result_state = NEW.state
        ))
    )
)
BEGIN SELECT RAISE(ABORT, 'private exchange timeline binding mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_timeline_events_no_delete`
BEFORE DELETE ON `exchange_trade_timeline_events`
BEGIN SELECT RAISE(ABORT, 'private exchange timeline is append-only'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_receipts_no_update`
BEFORE UPDATE ON `exchange_trade_receipts`
BEGIN SELECT RAISE(ABORT, 'private exchange receipts are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_receipts_no_delete`
BEFORE DELETE ON `exchange_trade_receipts`
BEGIN SELECT RAISE(ABORT, 'private exchange receipts are append-only'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_receipts_binding`
BEFORE INSERT ON `exchange_trade_receipts`
WHEN NOT EXISTS (
  SELECT 1 FROM exchange_trades trade
  JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
  WHERE trade.id = NEW.trade_id AND trade.runtime_mode = 'DEMO'
    AND NEW.merchandise_subtotal_cents = trade.merchandise_subtotal_cents
    AND NEW.commission_cents = trade.commission_cents
    AND NEW.seller_proceeds_cents = trade.seller_proceeds_cents
    AND NEW.buyer_total_cents = trade.total_cents
    AND NEW.issued_at >= sandbox.created_at
    AND (
      (NEW.receipt_type = 'PAYMENT_HOLD' AND NEW.status = 'HELD'
        AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING')
      OR (NEW.receipt_type = 'SETTLEMENT' AND NEW.status = 'SETTLED'
        AND EXISTS (
          SELECT 1 FROM exchange_trade_sandbox_actions action
          WHERE action.trade_id = trade.id AND action.action_type = 'AUTOMATED_VERIFY'
            AND action.result_state = 'SETTLED'
        ))
      OR (NEW.receipt_type = 'HOLD_RELEASE' AND NEW.status = 'RELEASED'
        AND EXISTS (
          SELECT 1 FROM exchange_trade_sandbox_actions action
          WHERE action.trade_id = trade.id
            AND action.action_type IN ('OPERATIONS_REJECT', 'BUYER_CANCEL')
            AND action.result_state IN ('FAILED_RELEASED', 'CANCELLED')
        ))
    )
)
BEGIN SELECT RAISE(ABORT, 'private exchange receipt binding mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_exchange_sandbox_binding`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.correlation_type = 'ADJUSTMENT'
  AND NEW.correlation_id LIKE 'exchange-sandbox:%'
  AND NOT EXISTS (
    SELECT 1 FROM exchange_trades trade
    JOIN exchange_listings listing ON listing.id = trade.listing_id
    JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE trade.runtime_mode = 'DEMO' AND trade.status = 'PROCESSING'
      AND listing.seller_kind = 'MEMBER' AND listing.seller_member_id IS NOT NULL
      AND lot.product_id = trade.product_id AND lot.warehouse_code = trade.warehouse_code
      AND COALESCE((
        SELECT event.verification_status FROM sealed_inventory_lot_events event
        WHERE event.lot_id = lot.id ORDER BY event.sequence DESC LIMIT 1
      ), lot.verification_status) = 'VERIFIED'
      AND COALESCE((
        SELECT SUM(existing.quantity) FROM custody_lot_transfers existing
        WHERE existing.correlation_type = 'ADJUSTMENT'
          AND existing.correlation_id = NEW.correlation_id
      ), 0) + NEW.quantity <= trade.quantity
      AND (
        (NEW.correlation_id = 'exchange-sandbox:' || trade.id || ':escrow'
          AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
          AND source.account_type = 'EXCHANGE_RESERVED'
          AND source.entity_type = 'exchange_listing' AND source.entity_id = listing.id
          AND source.member_id = listing.seller_member_id
          AND destination.account_type = 'EXCHANGE_TRADE_ESCROW'
          AND destination.entity_type = 'exchange_trade' AND destination.entity_id = trade.id)
        OR (NEW.correlation_id = 'exchange-sandbox:' || trade.id || ':settle'
          AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
          AND source.account_type = 'EXCHANGE_TRADE_ESCROW'
          AND source.entity_type = 'exchange_trade' AND source.entity_id = trade.id
          AND destination.account_type = 'MEMBER_AVAILABLE'
          AND destination.member_id = trade.buyer_member_id
          AND EXISTS (
            SELECT 1 FROM exchange_trade_sandbox_actions action
            WHERE action.trade_id = trade.id AND action.action_type = 'AUTOMATED_VERIFY'
              AND action.result_state = 'SETTLED'
          ))
        OR (NEW.correlation_id = 'exchange-sandbox:' || trade.id || ':release'
          AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
          AND source.account_type = 'EXCHANGE_TRADE_ESCROW'
          AND source.entity_type = 'exchange_trade' AND source.entity_id = trade.id
          AND destination.account_type = 'EXCHANGE_RESERVED'
          AND destination.entity_type = 'exchange_listing' AND destination.entity_id = listing.id
          AND destination.member_id = listing.seller_member_id
          AND EXISTS (
            SELECT 1 FROM exchange_trade_sandbox_actions action
            WHERE action.trade_id = trade.id
              AND action.action_type IN ('OPERATIONS_REJECT', 'BUYER_CANCEL')
              AND action.result_state IN ('FAILED_RELEASED', 'CANCELLED')
          ))
      )
  )
BEGIN SELECT RAISE(ABORT, 'private exchange custody binding mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_match_projection`
BEFORE INSERT ON `exchange_trade_timeline_events`
WHEN NEW.event_type = 'FUNDS_HELD' AND NOT EXISTS (
  SELECT 1 FROM exchange_trades trade
  JOIN exchange_listings listing ON listing.id = trade.listing_id
  JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
  WHERE trade.id = NEW.trade_id AND trade.runtime_mode = 'DEMO'
    AND trade.status = 'PROCESSING'
    AND sandbox.state = 'FUNDS_HELD_VERIFICATION_PENDING'
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts account ON account.id = balance.account_id
      WHERE account.account_type = 'EXCHANGE_TRADE_ESCROW'
        AND account.entity_type = 'exchange_trade' AND account.entity_id = trade.id
        AND balance.sealed_boxes > 0
    ), 0) = trade.quantity
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts account ON account.id = balance.account_id
      WHERE account.account_type = 'EXCHANGE_RESERVED'
        AND account.entity_type = 'exchange_listing' AND account.entity_id = listing.id
        AND balance.sealed_boxes > 0
    ), 0) = listing.quantity_available
)
BEGIN SELECT RAISE(ABORT, 'private exchange match projection mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_states_no_delete`
BEFORE DELETE ON `exchange_trade_sandbox_states`
BEGIN SELECT RAISE(ABORT, 'private exchange state history cannot be deleted'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_states_transition`
BEFORE UPDATE ON `exchange_trade_sandbox_states`
WHEN NEW.trade_id IS NOT OLD.trade_id
  OR NEW.payment_hold_reference IS NOT OLD.payment_hold_reference
  OR NEW.eligibility_evidence_sha256 IS NOT OLD.eligibility_evidence_sha256
  OR NEW.created_at <> OLD.created_at
  OR OLD.state <> 'FUNDS_HELD_VERIFICATION_PENDING'
  OR NEW.state NOT IN ('SETTLED', 'FAILED_RELEASED', 'CANCELLED')
  OR NEW.version <> OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'invalid private exchange state transition'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_terminal_projection`
BEFORE UPDATE ON `exchange_trade_sandbox_states`
WHEN NEW.state IN ('SETTLED', 'FAILED_RELEASED', 'CANCELLED') AND NOT EXISTS (
  SELECT 1 FROM exchange_trades trade
  JOIN exchange_listings listing ON listing.id = trade.listing_id
  JOIN exchange_trade_sandbox_actions action ON action.trade_id = trade.id
  WHERE trade.id = NEW.trade_id AND trade.runtime_mode = 'DEMO'
    AND action.result_state = NEW.state
    AND ((NEW.state = 'SETTLED' AND action.action_type = 'AUTOMATED_VERIFY'
          AND trade.status = 'ALLOCATED')
      OR (NEW.state = 'FAILED_RELEASED' AND action.action_type = 'OPERATIONS_REJECT'
          AND trade.status = 'FAILED_RELEASED')
      OR (NEW.state = 'CANCELLED' AND action.action_type = 'BUYER_CANCEL'
          AND trade.status = 'CANCELLED'))
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts account ON account.id = balance.account_id
      WHERE account.account_type = 'EXCHANGE_TRADE_ESCROW'
        AND account.entity_type = 'exchange_trade' AND account.entity_id = trade.id
        AND balance.sealed_boxes > 0
    ), 0) = 0
    AND COALESCE((
      SELECT SUM(transfer.quantity) FROM custody_lot_transfers transfer
      WHERE transfer.correlation_type = 'ADJUSTMENT'
        AND transfer.correlation_id = 'exchange-sandbox:' || trade.id ||
          CASE WHEN NEW.state = 'SETTLED' THEN ':settle' ELSE ':release' END
    ), 0) = trade.quantity
    AND COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts account ON account.id = balance.account_id
      WHERE account.account_type = 'EXCHANGE_RESERVED'
        AND account.entity_type = 'exchange_listing' AND account.entity_id = listing.id
        AND balance.sealed_boxes > 0
    ), 0) = listing.quantity_available
    AND COALESCE((
      SELECT position.sealed_boxes FROM custody_positions position
      WHERE position.member_id = listing.seller_member_id
        AND position.product_id = trade.product_id
    ), 0) = COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts account ON account.id = balance.account_id
      JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
      WHERE account.member_id = listing.seller_member_id
        AND account.account_type IN ('MEMBER_AVAILABLE', 'EXCHANGE_RESERVED', 'BUYBACK_RESERVED')
        AND lot.product_id = trade.product_id
    ), 0)
    AND COALESCE((
      SELECT position.total_cost_cents FROM custody_positions position
      WHERE position.member_id = listing.seller_member_id
        AND position.product_id = trade.product_id
    ), 0) = COALESCE((
      SELECT SUM(balance.cost_basis_cents)
      FROM custody_lot_balances balance
      JOIN custody_accounts account ON account.id = balance.account_id
      JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
      WHERE account.member_id = listing.seller_member_id
        AND account.account_type IN ('MEMBER_AVAILABLE', 'EXCHANGE_RESERVED', 'BUYBACK_RESERVED')
        AND lot.product_id = trade.product_id
    ), 0)
    AND COALESCE((
      SELECT position.sealed_boxes FROM custody_positions position
      WHERE position.member_id = trade.buyer_member_id
        AND position.product_id = trade.product_id
    ), 0) = COALESCE((
      SELECT SUM(balance.sealed_boxes)
      FROM custody_lot_balances balance
      JOIN custody_accounts account ON account.id = balance.account_id
      JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
      WHERE account.member_id = trade.buyer_member_id
        AND account.account_type IN ('MEMBER_AVAILABLE', 'EXCHANGE_RESERVED', 'BUYBACK_RESERVED')
        AND lot.product_id = trade.product_id
    ), 0)
    AND COALESCE((
      SELECT position.total_cost_cents FROM custody_positions position
      WHERE position.member_id = trade.buyer_member_id
        AND position.product_id = trade.product_id
    ), 0) = COALESCE((
      SELECT SUM(balance.cost_basis_cents)
      FROM custody_lot_balances balance
      JOIN custody_accounts account ON account.id = balance.account_id
      JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
      WHERE account.member_id = trade.buyer_member_id
        AND account.account_type IN ('MEMBER_AVAILABLE', 'EXCHANGE_RESERVED', 'BUYBACK_RESERVED')
        AND lot.product_id = trade.product_id
    ), 0)
    AND (SELECT COUNT(*) FROM exchange_trade_receipts receipt
      WHERE receipt.trade_id = trade.id AND receipt.receipt_type = 'PAYMENT_HOLD') = 2
    AND (SELECT COUNT(*) FROM exchange_trade_receipts receipt
      WHERE receipt.trade_id = trade.id
        AND receipt.receipt_type = CASE WHEN NEW.state = 'SETTLED'
          THEN 'SETTLEMENT' ELSE 'HOLD_RELEASE' END) = 2
)
BEGIN SELECT RAISE(ABORT, 'private exchange terminal projection mismatch'); END;
