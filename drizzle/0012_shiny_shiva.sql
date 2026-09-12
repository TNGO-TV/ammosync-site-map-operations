CREATE TABLE `workflow_domain_projections` (
	`command_id` text PRIMARY KEY NOT NULL,
	`workflow_type` text NOT NULL,
	`aggregate_id` text NOT NULL,
	`command_status` text NOT NULL,
	`evidence_sha256` text NOT NULL,
	`projection_token` text NOT NULL,
	`projected_at` integer NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`command_id`) REFERENCES `workflow_commands`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "workflow_domain_projections_workflow" CHECK("workflow_domain_projections"."workflow_type" in ('ORDER', 'EXCHANGE_TRADE', 'BUYBACK_SETTLEMENT', 'MEMBER_PAYOUT')),
	CONSTRAINT "workflow_domain_projections_identity" CHECK(length("workflow_domain_projections"."aggregate_id") between 1 and 128 and length("workflow_domain_projections"."projection_token") between 16 and 128),
	CONSTRAINT "workflow_domain_projections_status" CHECK("workflow_domain_projections"."command_status" in ('SUCCEEDED', 'REJECTED', 'RECONCILIATION_REQUIRED', 'DEAD_LETTER')),
	CONSTRAINT "workflow_domain_projections_evidence" CHECK(length("workflow_domain_projections"."evidence_sha256") = 64 and "workflow_domain_projections"."evidence_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "workflow_domain_projections_time" CHECK("workflow_domain_projections"."projected_at" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `workflow_domain_projections_token_unique` ON `workflow_domain_projections` (`projection_token`);--> statement-breakpoint
CREATE INDEX `workflow_domain_projections_aggregate_idx` ON `workflow_domain_projections` (`workflow_type`,`aggregate_id`,`projected_at`);--> statement-breakpoint
CREATE TRIGGER `workflow_domain_projections_binding`
BEFORE INSERT ON `workflow_domain_projections`
WHEN NOT EXISTS (
  SELECT 1 FROM workflow_commands command
  WHERE command.id = NEW.command_id
    AND command.runtime_mode <> 'DEMO'
    AND command.workflow_type = NEW.workflow_type
    AND command.aggregate_id = NEW.aggregate_id
    AND command.status = NEW.command_status
    AND command.status IN ('SUCCEEDED', 'REJECTED', 'RECONCILIATION_REQUIRED', 'DEAD_LETTER')
    AND command.last_attempt_evidence_sha256 = NEW.evidence_sha256
    AND command.updated_at = NEW.projected_at
)
BEGIN SELECT RAISE(ABORT, 'workflow domain projection does not match its terminal command'); END;--> statement-breakpoint
CREATE TRIGGER `workflow_domain_projections_no_update`
BEFORE UPDATE ON `workflow_domain_projections`
BEGIN SELECT RAISE(ABORT, 'workflow domain projections are immutable'); END;--> statement-breakpoint
CREATE TRIGGER `workflow_domain_projections_no_delete`
BEFORE DELETE ON `workflow_domain_projections`
BEGIN SELECT RAISE(ABORT, 'workflow domain projections cannot be deleted'); END;--> statement-breakpoint
CREATE TRIGGER `payment_events_non_demo_authorization_binding`
BEFORE INSERT ON `payment_events`
WHEN NEW.event_type = 'AUTHORIZED'
  AND (SELECT runtime_mode FROM commerce_orders WHERE id = NEW.order_id) <> 'DEMO'
  AND NOT EXISTS (
    SELECT 1 FROM commerce_orders orders
    JOIN workflow_commands command
      ON command.workflow_type = 'ORDER' AND command.aggregate_id = orders.id
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE orders.id = NEW.order_id
      AND orders.status = 'PAYMENT_AUTHORIZATION_PENDING'
      AND command.command_type = 'PAYMENT_AUTHORIZE'
      AND command.status = 'SUCCEEDED'
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
      AND command.provider_reference = NEW.provider_reference
      AND orders.member_id = NEW.member_id
      AND orders.merchant_id = NEW.merchant_id
      AND orders.amount_cents = NEW.amount_cents
      AND length(trim(NEW.provider)) BETWEEN 2 AND 120
  )
BEGIN SELECT RAISE(ABORT, 'non-Demo authorization event lacks a projected workflow outcome'); END;--> statement-breakpoint
CREATE TRIGGER `commerce_orders_non_demo_authorization_outcome_binding`
BEFORE UPDATE ON `commerce_orders`
WHEN OLD.runtime_mode <> 'DEMO'
  AND OLD.status = 'PAYMENT_AUTHORIZATION_PENDING'
  AND NEW.status IN ('AUTHORIZED', 'DECLINED', 'MANUAL_REVIEW')
  AND NOT (
    (NEW.status = 'AUTHORIZED' AND EXISTS (
      SELECT 1 FROM workflow_commands command
      JOIN workflow_domain_projections projection ON projection.command_id = command.id
      JOIN payment_events event ON event.order_id = OLD.id AND event.event_type = 'AUTHORIZED'
      JOIN order_allocations allocation ON allocation.order_id = OLD.id
      WHERE command.workflow_type = 'ORDER' AND command.aggregate_id = OLD.id
        AND command.command_type = 'PAYMENT_AUTHORIZE'
        AND command.status = 'SUCCEEDED'
        AND projection.command_status = 'SUCCEEDED'
        AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
        AND command.provider_reference = NEW.payment_authorization_ref
        AND event.provider_reference = command.provider_reference
        AND event.member_id = OLD.member_id AND event.merchant_id = OLD.merchant_id
        AND event.amount_cents = OLD.amount_cents
        AND NEW.payment_authorization_expires_at > command.updated_at
        AND NEW.failure_code IS NULL AND allocation.state = 'ESCROWED'
        AND COALESCE((
          SELECT SUM(balance.sealed_boxes)
          FROM custody_lot_balances balance
          JOIN custody_accounts escrow ON escrow.id = balance.account_id
          WHERE escrow.account_type = 'ORDER_ESCROW'
            AND escrow.entity_type = 'order' AND escrow.entity_id = OLD.id
        ), 0) = OLD.quantity
    ))
    OR (NEW.status = 'DECLINED' AND EXISTS (
      SELECT 1 FROM workflow_commands command
      JOIN workflow_domain_projections projection ON projection.command_id = command.id
      JOIN order_allocations allocation ON allocation.order_id = OLD.id
      WHERE command.workflow_type = 'ORDER' AND command.aggregate_id = OLD.id
        AND command.command_type = 'PAYMENT_AUTHORIZE'
        AND command.status = 'REJECTED'
        AND projection.command_status = 'REJECTED'
        AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
        AND NEW.payment_authorization_ref IS NULL
        AND NEW.failure_code = command.last_error_code
        AND allocation.state = 'RELEASED'
        AND COALESCE((
          SELECT SUM(balance.sealed_boxes)
          FROM custody_lot_balances balance
          JOIN custody_accounts escrow ON escrow.id = balance.account_id
          WHERE escrow.account_type = 'ORDER_ESCROW'
            AND escrow.entity_type = 'order' AND escrow.entity_id = OLD.id
        ), 0) = 0
        AND COALESCE((
          SELECT SUM(original.quantity)
          FROM custody_lot_transfers original
          WHERE original.correlation_type = 'ORDER_ESCROW'
            AND original.correlation_id = OLD.id AND original.reversal_of_id IS NULL
        ), 0) = OLD.quantity
        AND NOT EXISTS (
          SELECT 1 FROM custody_lot_transfers original
          WHERE original.correlation_type = 'ORDER_ESCROW'
            AND original.correlation_id = OLD.id AND original.reversal_of_id IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM custody_lot_transfers reversal
              WHERE reversal.reversal_of_id = original.id
            )
        )
    ))
    OR (NEW.status = 'MANUAL_REVIEW' AND EXISTS (
      SELECT 1 FROM workflow_commands command
      JOIN workflow_domain_projections projection ON projection.command_id = command.id
      JOIN order_allocations allocation ON allocation.order_id = OLD.id
      WHERE command.workflow_type = 'ORDER' AND command.aggregate_id = OLD.id
        AND command.command_type = 'PAYMENT_AUTHORIZE'
        AND command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
        AND projection.command_status = command.status
        AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
        AND NEW.failure_code = command.last_error_code
        AND allocation.state = 'ESCROWED'
        AND COALESCE((
          SELECT SUM(balance.sealed_boxes)
          FROM custody_lot_balances balance
          JOIN custody_accounts escrow ON escrow.id = balance.account_id
          WHERE escrow.account_type = 'ORDER_ESCROW'
            AND escrow.entity_type = 'order' AND escrow.entity_id = OLD.id
        ), 0) = OLD.quantity
    ))
  )
BEGIN SELECT RAISE(ABORT, 'non-Demo order authorization outcome is not atomically projected'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trades_non_demo_authorization_outcome_binding`
BEFORE UPDATE ON `exchange_trades`
WHEN OLD.runtime_mode <> 'DEMO'
  AND OLD.status = 'PROCESSING'
  AND NEW.status IN ('ALLOCATED', 'FAILED_RELEASED', 'MANUAL_REVIEW')
  AND NOT EXISTS (
    SELECT 1 FROM workflow_commands command
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE command.workflow_type = 'EXCHANGE_TRADE'
      AND command.aggregate_id = OLD.id
      AND command.command_type = 'PAYMENT_AUTHORIZE'
      AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
      AND (
        (NEW.status = 'ALLOCATED'
          AND command.status = 'SUCCEEDED'
          AND projection.command_status = 'SUCCEEDED'
          AND NEW.payment_reference = command.provider_reference
          AND NEW.payment_provider IS NOT NULL
          AND NEW.failure_code IS NULL)
        OR (NEW.status = 'FAILED_RELEASED'
          AND command.status = 'REJECTED'
          AND projection.command_status = 'REJECTED'
          AND NEW.payment_reference = command.provider_reference
          AND NEW.payment_provider IS NOT NULL
          AND NEW.failure_code = command.last_error_code)
        OR (NEW.status = 'MANUAL_REVIEW'
          AND command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
          AND projection.command_status = command.status
          AND NEW.payment_reference IS command.provider_reference
          AND ((NEW.payment_reference IS NULL AND NEW.payment_provider IS NULL)
            OR (NEW.payment_reference IS NOT NULL AND NEW.payment_provider IS NOT NULL))
          AND NEW.failure_code = command.last_error_code)
      )
  )
BEGIN SELECT RAISE(ABORT, 'non-Demo Exchange authorization outcome is not atomically projected'); END;--> statement-breakpoint
CREATE TRIGGER `custody_lot_reversal_workflow_binding`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.correlation_type = 'REVERSAL'
  AND EXISTS (
    SELECT 1 FROM custody_lot_transfers original
    WHERE original.id = NEW.reversal_of_id
      AND original.correlation_type IN ('ORDER_ESCROW', 'EXCHANGE_TRADE_ESCROW')
  )
  AND NOT EXISTS (
    SELECT 1 FROM custody_lot_transfers original
    JOIN workflow_commands command
      ON command.aggregate_id = original.correlation_id
      AND command.command_type = 'PAYMENT_AUTHORIZE'
      AND command.status = 'REJECTED'
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    WHERE original.id = NEW.reversal_of_id
      AND command.workflow_type = CASE original.correlation_type
        WHEN 'ORDER_ESCROW' THEN 'ORDER' ELSE 'EXCHANGE_TRADE' END
      AND command.runtime_mode <> 'DEMO'
      AND command.request_id = NEW.request_id
      AND projection.command_status = 'REJECTED'
      AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
      AND NEW.correlation_id = original.correlation_id
  )
BEGIN SELECT RAISE(ABORT, 'escrow reversal lacks a rejected projected workflow outcome'); END;--> statement-breakpoint
CREATE TRIGGER `exchange_trade_transfer_workflow_binding`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.correlation_type = 'EXCHANGE_TRADE'
  AND (SELECT runtime_mode FROM exchange_trades WHERE id = NEW.correlation_id) <> 'DEMO'
  AND NOT EXISTS (
    SELECT 1 FROM exchange_trades trade
    JOIN workflow_commands command
      ON command.workflow_type = 'EXCHANGE_TRADE'
      AND command.aggregate_id = trade.id
      AND command.command_type = 'PAYMENT_AUTHORIZE'
      AND command.status = 'SUCCEEDED'
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE trade.id = NEW.correlation_id
      AND trade.status = 'PROCESSING'
      AND command.request_id = NEW.request_id
      AND projection.command_status = 'SUCCEEDED'
      AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
      AND NEW.actor_member_id = trade.buyer_member_id
      AND source.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND source.entity_type = 'exchange_trade' AND source.entity_id = trade.id
      AND destination.account_type = 'MEMBER_AVAILABLE'
      AND destination.member_id = trade.buyer_member_id
  )
BEGIN SELECT RAISE(ABORT, 'Exchange allocation transfer lacks a successful projected workflow outcome'); END;--> statement-breakpoint
DROP TRIGGER IF EXISTS `workflow_commands_order_aggregate_binding`;--> statement-breakpoint
CREATE TRIGGER `workflow_commands_order_aggregate_binding`
BEFORE INSERT ON `workflow_commands`
WHEN NEW.runtime_mode <> 'DEMO' AND NEW.workflow_type = 'ORDER' AND NOT (
  EXISTS (
    SELECT 1 FROM commerce_orders orders
    WHERE orders.id = NEW.aggregate_id
      AND orders.member_id IS NEW.actor_member_id
      AND orders.runtime_mode = NEW.runtime_mode
      AND orders.business_date = NEW.business_date
      AND orders.status = 'PAYMENT_AUTHORIZATION_PENDING'
      AND NEW.command_type = 'PAYMENT_AUTHORIZE'
      AND NEW.predecessor_command_id IS NULL
      AND NEW.compensates_command_id IS NULL
      AND NEW.expected_state = 'PAYMENT_AUTHORIZATION_PENDING'
      AND NEW.success_state = 'AUTHORIZED'
      AND NEW.rejection_state = 'DECLINED'
      AND NEW.provider_key = 'PAYMENTS'
      AND NEW.client_request_id = orders.client_request_id
      AND NEW.sensitive_input_ref IS NOT NULL
      AND NEW.amount_cents = orders.amount_cents AND NEW.currency = 'USD'
      AND json_extract(NEW.payload_json, '$.orderId') = orders.id
      AND json_extract(NEW.payload_json, '$.quoteId') = orders.quote_id
      AND json_extract(NEW.payload_json, '$.merchantAccountId') = orders.merchant_id
      AND json_extract(NEW.payload_json, '$.customerReference') = orders.member_id
      AND json_extract(NEW.payload_json, '$.amountCents') = orders.amount_cents
      AND json_extract(NEW.payload_json, '$.currency') = 'USD'
      AND COALESCE((
        SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance
        JOIN custody_accounts escrow ON escrow.id = balance.account_id
        WHERE escrow.account_type = 'ORDER_ESCROW'
          AND escrow.entity_type = 'order' AND escrow.entity_id = orders.id
      ), 0) = orders.quantity
  )
  OR EXISTS (
    SELECT 1 FROM commerce_orders orders
    JOIN order_allocations allocation ON allocation.order_id = orders.id
    JOIN custody_accounts escrow ON escrow.account_type = 'ORDER_ESCROW'
      AND escrow.entity_type = 'order' AND escrow.entity_id = orders.id
      AND escrow.warehouse_code = allocation.warehouse_code
    JOIN workflow_commands predecessor ON predecessor.id = NEW.predecessor_command_id
    WHERE orders.id = NEW.aggregate_id
      AND orders.member_id IS NEW.actor_member_id
      AND orders.runtime_mode = NEW.runtime_mode
      AND orders.business_date = NEW.business_date
      AND orders.status = 'AUTHORIZED'
      AND orders.payment_authorization_ref = predecessor.provider_reference
      AND orders.payment_authorization_expires_at > NEW.created_at
      AND predecessor.workflow_type = 'ORDER'
      AND predecessor.aggregate_id = orders.id
      AND predecessor.command_type = 'PAYMENT_AUTHORIZE'
      AND predecessor.status = 'SUCCEEDED'
      AND NEW.command_type = 'WAREHOUSE_HOLD_CREATE'
      AND NEW.compensates_command_id IS NULL
      AND NEW.expected_state = 'WAREHOUSE_HOLD_PENDING'
      AND NEW.success_state = 'WAREHOUSE_HELD'
      AND NEW.rejection_state = 'VOID_REQUIRED'
      AND NEW.provider_key = 'WAREHOUSE'
      AND NEW.sensitive_input_ref IS NULL
      AND NEW.amount_cents IS NULL AND NEW.currency IS NULL
      AND json_extract(NEW.payload_json, '$.orderId') = orders.id
      AND json_extract(NEW.payload_json, '$.productId') = orders.product_id
      AND json_extract(NEW.payload_json, '$.warehouseCode') = allocation.warehouse_code
      AND json_extract(NEW.payload_json, '$.escrowAccountId') = escrow.id
      AND json_extract(NEW.payload_json, '$.quantity') = orders.quantity
      AND allocation.state = 'ESCROWED'
      AND COALESCE((
        SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance WHERE balance.account_id = escrow.id
      ), 0) = orders.quantity
      AND (SELECT event.to_state FROM workflow_state_events event
        WHERE event.workflow_type = 'ORDER' AND event.aggregate_id = orders.id
        ORDER BY event.workflow_sequence DESC LIMIT 1) = 'AUTHORIZED'
  )
)
BEGIN SELECT RAISE(ABORT, 'workflow command order binding mismatch'); END;--> statement-breakpoint
CREATE TRIGGER `commerce_orders_non_demo_hold_requested_binding`
BEFORE UPDATE ON `commerce_orders`
WHEN OLD.runtime_mode <> 'DEMO'
  AND OLD.status = 'AUTHORIZED' AND NEW.status = 'WAREHOUSE_HOLD_PENDING'
  AND NOT EXISTS (
    SELECT 1 FROM workflow_commands command
    JOIN workflow_commands predecessor ON predecessor.id = command.predecessor_command_id
    JOIN workflow_state_events event ON event.command_id = command.id
      AND event.event_type = 'COMMAND_REQUESTED'
    JOIN order_allocations allocation ON allocation.order_id = OLD.id
    WHERE command.workflow_type = 'ORDER' AND command.aggregate_id = OLD.id
      AND command.command_type = 'WAREHOUSE_HOLD_CREATE'
      AND command.status = 'PENDING'
      AND command.expected_state = 'WAREHOUSE_HOLD_PENDING'
      AND event.from_state = 'AUTHORIZED'
      AND event.to_state = 'WAREHOUSE_HOLD_PENDING'
      AND predecessor.workflow_type = 'ORDER'
      AND predecessor.aggregate_id = OLD.id
      AND predecessor.command_type = 'PAYMENT_AUTHORIZE'
      AND predecessor.status = 'SUCCEEDED'
      AND predecessor.provider_reference = OLD.payment_authorization_ref
      AND OLD.payment_authorization_expires_at > command.created_at
      AND allocation.state = 'ESCROWED'
      AND COALESCE((
        SELECT SUM(balance.sealed_boxes)
        FROM custody_lot_balances balance
        JOIN custody_accounts escrow ON escrow.id = balance.account_id
        WHERE escrow.account_type = 'ORDER_ESCROW'
          AND escrow.entity_type = 'order' AND escrow.entity_id = OLD.id
      ), 0) = OLD.quantity
  )
BEGIN SELECT RAISE(ABORT, 'non-Demo warehouse hold request lacks an exact workflow command'); END;--> statement-breakpoint
CREATE TRIGGER `order_allocations_non_demo_projection_binding`
BEFORE UPDATE ON `order_allocations`
WHEN OLD.state = 'ESCROWED' AND NEW.state <> OLD.state
  AND (SELECT runtime_mode FROM commerce_orders WHERE id = OLD.order_id) <> 'DEMO'
  AND NOT (
    NEW.state = 'RELEASED' AND EXISTS (
      SELECT 1
      FROM commerce_orders orders
      JOIN workflow_commands command
        ON command.workflow_type = 'ORDER' AND command.aggregate_id = orders.id
      JOIN workflow_domain_projections projection ON projection.command_id = command.id
      WHERE orders.id = OLD.order_id
        AND command.command_type = 'PAYMENT_AUTHORIZE'
        AND command.status = 'REJECTED'
        AND projection.command_status = 'REJECTED'
        AND projection.evidence_sha256 = command.last_attempt_evidence_sha256
        AND COALESCE((
          SELECT SUM(original.quantity)
          FROM custody_lot_transfers original
          WHERE original.correlation_type = 'ORDER_ESCROW'
            AND original.correlation_id = orders.id
            AND original.reversal_of_id IS NULL
        ), 0) = orders.quantity
        AND NOT EXISTS (
          SELECT 1 FROM custody_lot_transfers original
          WHERE original.correlation_type = 'ORDER_ESCROW'
            AND original.correlation_id = orders.id
            AND original.reversal_of_id IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM custody_lot_transfers reversal
              WHERE reversal.reversal_of_id = original.id
            )
        )
    )
  )
BEGIN SELECT RAISE(ABORT, 'non-Demo order allocation change lacks a projected workflow outcome'); END;--> statement-breakpoint
CREATE TRIGGER `workflow_state_events_order_authorization_projection_binding`
BEFORE INSERT ON `workflow_state_events`
WHEN NEW.workflow_type = 'ORDER'
  AND NEW.event_type IN ('COMMAND_SUCCEEDED', 'COMMAND_REJECTED', 'MANUAL_REVIEW_REQUIRED')
  AND EXISTS (
    SELECT 1 FROM workflow_commands command
    WHERE command.id = NEW.command_id
      AND command.runtime_mode <> 'DEMO'
      AND command.command_type = 'PAYMENT_AUTHORIZE'
  )
  AND NOT EXISTS (
    SELECT 1 FROM workflow_commands command
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    JOIN commerce_orders orders ON orders.id = command.aggregate_id
    JOIN order_allocations allocation ON allocation.order_id = orders.id
    WHERE command.id = NEW.command_id
      AND projection.command_status = command.status
      AND projection.evidence_sha256 = NEW.evidence_sha256
      AND (
        (NEW.event_type = 'COMMAND_SUCCEEDED'
          AND command.status = 'SUCCEEDED' AND orders.status = 'AUTHORIZED'
          AND orders.payment_authorization_ref = command.provider_reference
          AND allocation.state = 'ESCROWED')
        OR (NEW.event_type = 'COMMAND_REJECTED'
          AND command.status = 'REJECTED' AND orders.status = 'DECLINED'
          AND orders.failure_code = command.last_error_code
          AND allocation.state = 'RELEASED')
        OR (NEW.event_type = 'MANUAL_REVIEW_REQUIRED'
          AND command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
          AND orders.status = 'MANUAL_REVIEW'
          AND orders.failure_code = command.last_error_code
          AND allocation.state = 'ESCROWED')
      )
  )
BEGIN SELECT RAISE(ABORT, 'order state event lacks its canonical domain projection'); END;--> statement-breakpoint
CREATE TRIGGER `workflow_state_events_exchange_authorization_projection_binding`
BEFORE INSERT ON `workflow_state_events`
WHEN NEW.workflow_type = 'EXCHANGE_TRADE'
  AND NEW.event_type IN ('COMMAND_SUCCEEDED', 'COMMAND_REJECTED', 'MANUAL_REVIEW_REQUIRED')
  AND EXISTS (
    SELECT 1 FROM workflow_commands command
    WHERE command.id = NEW.command_id
      AND command.runtime_mode <> 'DEMO'
      AND command.command_type = 'PAYMENT_AUTHORIZE'
  )
  AND NOT EXISTS (
    SELECT 1 FROM workflow_commands command
    JOIN workflow_domain_projections projection ON projection.command_id = command.id
    JOIN exchange_trades trade ON trade.id = command.aggregate_id
    WHERE command.id = NEW.command_id
      AND projection.command_status = command.status
      AND projection.evidence_sha256 = NEW.evidence_sha256
      AND (
        (NEW.event_type = 'COMMAND_SUCCEEDED'
          AND command.status = 'SUCCEEDED' AND trade.status = 'ALLOCATED'
          AND trade.payment_reference = command.provider_reference)
        OR (NEW.event_type = 'COMMAND_REJECTED'
          AND command.status = 'REJECTED' AND trade.status = 'FAILED_RELEASED'
          AND trade.payment_reference = command.provider_reference
          AND trade.failure_code = command.last_error_code)
        OR (NEW.event_type = 'MANUAL_REVIEW_REQUIRED'
          AND command.status IN ('RECONCILIATION_REQUIRED', 'DEAD_LETTER')
          AND trade.status = 'MANUAL_REVIEW'
          AND trade.payment_reference IS command.provider_reference
          AND trade.failure_code = command.last_error_code)
      )
  )
BEGIN SELECT RAISE(ABORT, 'Exchange state event lacks its canonical domain projection'); END;
