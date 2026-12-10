CREATE VIEW `custody_lot_balances` AS
  SELECT account_id, lot_id,
    SUM(quantity_delta) AS sealed_boxes,
    SUM(cost_delta_cents) AS cost_basis_cents
  FROM (
    SELECT to_account_id AS account_id, lot_id, quantity AS quantity_delta,
      received_cost_cents AS cost_delta_cents
    FROM custody_lot_transfers
    UNION ALL
    SELECT from_account_id AS account_id, lot_id, -quantity AS quantity_delta,
      -released_cost_cents AS cost_delta_cents
    FROM custody_lot_transfers
  ) entries
  GROUP BY account_id, lot_id
  HAVING SUM(quantity_delta) <> 0 OR SUM(cost_delta_cents) <> 0;
--> statement-breakpoint
CREATE TRIGGER `audit_events_no_delete`
BEFORE DELETE ON `audit_events`
BEGIN
	SELECT RAISE(ABORT, 'audit_events_append_only');
END;
--> statement-breakpoint
CREATE TRIGGER `audit_events_no_update`
BEFORE UPDATE ON `audit_events`
BEGIN
	SELECT RAISE(ABORT, 'audit_events_append_only');
END;
--> statement-breakpoint
CREATE TRIGGER `audit_events_v17_unsigned_quote_marker_sealed`
BEFORE INSERT ON `audit_events`
WHEN NEW.action = 'V17_UNSIGNED_QUOTE_IMPORTED'
BEGIN SELECT RAISE(ABORT, 'V17 unsigned quote migration markers are sealed'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_orders_consume_quote_after_insert`
AFTER INSERT ON `commerce_orders`
BEGIN UPDATE `commerce_quotes` SET status = 'USED' WHERE id = NEW.quote_id AND status = 'ACTIVE'; END;
--> statement-breakpoint
CREATE TRIGGER `commerce_orders_dealer_lane_insert`
BEFORE INSERT ON `commerce_orders`
WHEN EXISTS (
  SELECT 1 FROM `commerce_quotes` quote
  WHERE quote.`id` = NEW.`quote_id`
    AND quote.`audience` = 'DEALER'
    AND (NEW.`fulfillment` = 'STORAGE' OR NEW.`payment_method` NOT IN ('PAYMENTCO', 'ACH', 'BANK_TRANSFER', '2A_CARD'))
)
BEGIN
  SELECT RAISE(ABORT, 'dealer orders require pickup and the external payment rail');
END;
--> statement-breakpoint
CREATE TRIGGER `commerce_orders_immutable_identity`
BEFORE UPDATE ON `commerce_orders`
WHEN NEW.id IS NOT OLD.id
  OR NEW.member_id IS NOT OLD.member_id
  OR NEW.quote_id IS NOT OLD.quote_id
  OR NEW.product_id IS NOT OLD.product_id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.client_request_id IS NOT OLD.client_request_id
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.fulfillment IS NOT OLD.fulfillment
  OR NEW.amount_cents IS NOT OLD.amount_cents
  OR NEW.payment_method IS NOT OLD.payment_method
  OR NEW.runtime_mode IS NOT OLD.runtime_mode
  OR NEW.business_date IS NOT OLD.business_date
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'commerce order identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_orders_no_delete`
BEFORE DELETE ON `commerce_orders`
BEGIN SELECT RAISE(ABORT, 'commerce orders cannot be deleted'); END;
--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'non-Demo order authorization outcome is not atomically projected'); END;
--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'non-Demo warehouse hold request lacks an exact workflow command'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_orders_non_demo_initial_state`
BEFORE INSERT ON `commerce_orders`
WHEN NEW.runtime_mode <> 'DEMO' AND (
  NEW.status <> 'PAYMENT_AUTHORIZATION_PENDING'
  OR NEW.payment_authorization_ref IS NOT NULL
  OR NEW.payment_capture_ref IS NOT NULL
  OR NEW.warehouse_hold_ref IS NOT NULL
  OR NEW.failure_code IS NOT NULL
)
BEGIN SELECT RAISE(ABORT, 'non-Demo commerce orders must start pending without provider outcome evidence'); END;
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
CREATE TRIGGER `commerce_orders_provider_references_set_once`
BEFORE UPDATE ON `commerce_orders`
WHEN (OLD.payment_authorization_ref IS NOT NULL AND NEW.payment_authorization_ref IS NOT OLD.payment_authorization_ref)
  OR (OLD.payment_capture_ref IS NOT NULL AND NEW.payment_capture_ref IS NOT OLD.payment_capture_ref)
  OR (OLD.warehouse_hold_ref IS NOT NULL AND NEW.warehouse_hold_ref IS NOT OLD.warehouse_hold_ref)
BEGIN SELECT RAISE(ABORT, 'commerce order provider references are set-once'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_orders_quote_binding_insert`
BEFORE INSERT ON `commerce_orders`
WHEN NOT EXISTS (
  SELECT 1 FROM `commerce_quotes` quote
  JOIN `merchant_accounts` merchant ON merchant.id = quote.merchant_id
  JOIN `purchasing_accounts` account ON account.id = quote.purchasing_account_id
    AND account.account_type = quote.audience AND account.status = 'ACTIVE'
  JOIN `purchasing_account_members` membership ON membership.account_id = account.id
    AND membership.account_type = account.account_type
    AND membership.member_id = quote.member_id AND membership.status = 'ACTIVE'
  WHERE quote.id = NEW.quote_id
    AND quote.member_id = NEW.member_id
    AND quote.product_id = NEW.product_id
    AND quote.merchant_id = NEW.merchant_id
    AND quote.quantity = NEW.quantity
    AND quote.fulfillment = NEW.fulfillment
    AND quote.subtotal_cents = NEW.amount_cents
    AND quote.runtime_mode = NEW.runtime_mode
    AND quote.status = 'ACTIVE'
    AND quote.expires_at > CAST(strftime('%s','now') AS INTEGER)
    AND merchant.status = 'ACTIVE'
    AND ((NEW.runtime_mode = 'DEMO' AND NEW.status = 'AUTHORIZED')
      OR (NEW.runtime_mode <> 'DEMO' AND NEW.status = 'PAYMENT_AUTHORIZATION_PENDING'))
    AND (
      (quote.group_buy_conversion_item_id IS NULL
        AND NEW.payment_method IN ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD'))
      OR
      (quote.group_buy_conversion_item_id IS NOT NULL
        AND NEW.payment_method IN ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD')
        AND json_extract(quote.signed_payload_json, '$.paymentMethod') IN ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD')
        AND EXISTS (
          SELECT 1 FROM `group_buy_conversion_items` item
          JOIN `group_buy_participant_acceptances` acceptance ON acceptance.id = item.acceptance_id
            AND acceptance.snapshot_id = item.snapshot_id
          JOIN `group_buy_close_snapshots` snapshot ON snapshot.id = item.snapshot_id
          WHERE item.id = quote.group_buy_conversion_item_id
            AND item.quote_id = quote.id AND item.status = 'QUOTE_CREATED'
            AND acceptance.status = 'CONVERTED'
            AND acceptance.member_id = quote.member_id
            AND acceptance.account_id = quote.purchasing_account_id
            AND acceptance.payment_method IN ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD')
            AND snapshot.status = 'CONVERTED'
        ))
    )
)
BEGIN SELECT RAISE(ABORT, 'commerce order does not match active quote'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_orders_reference_shape`
BEFORE UPDATE ON `commerce_orders`
WHEN (NEW.status IN (
  'AUTHORIZED', 'WAREHOUSE_HOLD_PENDING', 'WAREHOUSE_HELD',
  'PAYMENT_CAPTURE_PENDING', 'PAYMENT_CAPTURED', 'CUSTODY_CONFIRM_PENDING',
  'ALLOCATED', 'PICKUP_RESERVED', 'VOID_REQUIRED', 'VOID_PENDING',
  'HOLD_RELEASE_REQUIRED', 'HOLD_RELEASE_PENDING', 'REFUND_REQUIRED', 'REFUND_PENDING'
) AND NEW.payment_authorization_ref IS NULL)
  OR (NEW.status IN (
    'WAREHOUSE_HELD', 'PAYMENT_CAPTURE_PENDING', 'PAYMENT_CAPTURED',
    'CUSTODY_CONFIRM_PENDING', 'ALLOCATED', 'PICKUP_RESERVED',
    'HOLD_RELEASE_REQUIRED', 'HOLD_RELEASE_PENDING', 'REFUND_REQUIRED', 'REFUND_PENDING'
  ) AND NEW.warehouse_hold_ref IS NULL)
  OR (NEW.status IN ('PAYMENT_CAPTURED', 'CUSTODY_CONFIRM_PENDING', 'ALLOCATED', 'PICKUP_RESERVED', 'REFUND_REQUIRED', 'REFUND_PENDING')
    AND NEW.payment_capture_ref IS NULL)
BEGIN SELECT RAISE(ABORT, 'commerce order state is missing provider evidence'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_orders_reference_shape_insert`
BEFORE INSERT ON `commerce_orders`
WHEN (NEW.status IN (
  'AUTHORIZED', 'WAREHOUSE_HOLD_PENDING', 'WAREHOUSE_HELD',
  'PAYMENT_CAPTURE_PENDING', 'PAYMENT_CAPTURED', 'CUSTODY_CONFIRM_PENDING',
  'ALLOCATED', 'PICKUP_RESERVED', 'VOID_REQUIRED', 'VOID_PENDING',
  'HOLD_RELEASE_REQUIRED', 'HOLD_RELEASE_PENDING', 'REFUND_REQUIRED', 'REFUND_PENDING'
) AND NEW.payment_authorization_ref IS NULL)
  OR (NEW.status IN (
    'WAREHOUSE_HELD', 'PAYMENT_CAPTURE_PENDING', 'PAYMENT_CAPTURED',
    'CUSTODY_CONFIRM_PENDING', 'ALLOCATED', 'PICKUP_RESERVED',
    'HOLD_RELEASE_REQUIRED', 'HOLD_RELEASE_PENDING', 'REFUND_REQUIRED', 'REFUND_PENDING'
  ) AND NEW.warehouse_hold_ref IS NULL)
  OR (NEW.status IN (
    'PAYMENT_CAPTURED', 'CUSTODY_CONFIRM_PENDING', 'ALLOCATED',
    'PICKUP_RESERVED', 'REFUND_REQUIRED', 'REFUND_PENDING'
  ) AND NEW.payment_capture_ref IS NULL)
BEGIN SELECT RAISE(ABORT, 'commerce order state is missing provider evidence'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_orders_status_transition`
BEFORE UPDATE ON `commerce_orders`
WHEN NEW.status <> OLD.status AND NOT (
  (OLD.status = 'PAYMENT_AUTHORIZATION_PENDING' AND NEW.status IN ('AUTHORIZED', 'DECLINED', 'CANCELLED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'AUTHORIZED' AND (
    NEW.status IN ('WAREHOUSE_HOLD_PENDING', 'VOID_REQUIRED', 'CANCELLED', 'MANUAL_REVIEW')
    OR (OLD.runtime_mode = 'DEMO' AND NEW.status IN ('ALLOCATED', 'PICKUP_RESERVED'))
  ))
  OR (OLD.status = 'WAREHOUSE_HOLD_PENDING' AND NEW.status IN ('WAREHOUSE_HELD', 'VOID_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'WAREHOUSE_HELD' AND NEW.status IN ('PAYMENT_CAPTURE_PENDING', 'HOLD_RELEASE_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'PAYMENT_CAPTURE_PENDING' AND NEW.status IN ('PAYMENT_CAPTURED', 'HOLD_RELEASE_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'PAYMENT_CAPTURED' AND NEW.status IN ('CUSTODY_CONFIRM_PENDING', 'REFUND_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'CUSTODY_CONFIRM_PENDING' AND NEW.status IN ('ALLOCATED', 'PICKUP_RESERVED', 'REFUND_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'VOID_REQUIRED' AND NEW.status IN ('VOID_PENDING', 'MANUAL_REVIEW'))
  OR (OLD.status = 'VOID_PENDING' AND NEW.status IN ('CANCELLED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'HOLD_RELEASE_REQUIRED' AND NEW.status IN ('HOLD_RELEASE_PENDING', 'MANUAL_REVIEW'))
  OR (OLD.status = 'HOLD_RELEASE_PENDING' AND NEW.status IN ('CANCELLED', 'VOID_REQUIRED', 'REFUND_REQUIRED', 'MANUAL_REVIEW'))
  OR (OLD.status = 'REFUND_REQUIRED' AND NEW.status IN ('REFUND_PENDING', 'MANUAL_REVIEW'))
  OR (OLD.status = 'REFUND_PENDING' AND NEW.status IN ('CANCELLED', 'HOLD_RELEASE_REQUIRED', 'MANUAL_REVIEW'))
)
BEGIN SELECT RAISE(ABORT, 'illegal commerce order status transition'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_account_scope_insert`
BEFORE INSERT ON `commerce_quotes`
WHEN NEW.`purchasing_account_id` IS NULL
  OR NEW.`audience` IS NULL
  OR NEW.`offer_id` IS NULL
BEGIN SELECT RAISE(ABORT, 'commerce quote account scope is required'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_account_scope_update`
BEFORE UPDATE OF `purchasing_account_id`, `audience`, `offer_id`, `group_buy_conversion_item_id` ON `commerce_quotes`
BEGIN SELECT RAISE(ABORT, 'commerce quote account scope is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_dealer_storage_insert`
BEFORE INSERT ON `commerce_quotes`
WHEN NEW.`purchasing_account_id` IS NOT NULL
  AND NEW.`audience` = 'DEALER'
  AND NEW.`offer_id` IS NOT NULL
  AND NEW.`fulfillment` = 'STORAGE'
BEGIN SELECT RAISE(ABORT, 'dealer storage requires an account-scoped dealer custody rail'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_group_buy_item_after_expiry`
AFTER UPDATE OF `status` ON `commerce_quotes`
WHEN OLD.status = 'ACTIVE' AND NEW.status IN ('EXPIRED', 'CANCELLED')
  AND NEW.group_buy_conversion_item_id IS NOT NULL
BEGIN UPDATE `group_buy_conversion_items`
  SET status = 'MANUAL_REVIEW',
    updated_at = MAX(updated_at, CAST(strftime('%s','now') AS INTEGER))
  WHERE id = NEW.group_buy_conversion_item_id AND quote_id = NEW.id
    AND order_id IS NULL AND status = 'QUOTE_CREATED'; END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_group_buy_item_after_used`
AFTER UPDATE OF `status` ON `commerce_quotes`
WHEN OLD.status = 'ACTIVE' AND NEW.status = 'USED'
  AND NEW.group_buy_conversion_item_id IS NOT NULL
BEGIN UPDATE `group_buy_conversion_items`
  SET order_id = (SELECT id FROM `commerce_orders` WHERE quote_id = NEW.id LIMIT 1),
    status = 'ORDER_CREATED',
    updated_at = MAX(updated_at, CAST(strftime('%s','now') AS INTEGER))
  WHERE id = NEW.group_buy_conversion_item_id AND quote_id = NEW.id AND status = 'QUOTE_CREATED'; END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_group_buy_member_insert`
BEFORE INSERT ON `commerce_quotes`
WHEN NEW.group_buy_conversion_item_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM `group_buy_conversion_items` item
    JOIN `group_buy_participant_acceptances` acceptance ON acceptance.id = item.acceptance_id
      AND acceptance.snapshot_id = item.snapshot_id
    WHERE item.id = NEW.group_buy_conversion_item_id
      AND acceptance.member_id = NEW.member_id
      AND acceptance.account_id = NEW.purchasing_account_id
      AND acceptance.audience = NEW.audience
      AND acceptance.payment_method IN ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD')
  )
BEGIN SELECT RAISE(ABORT, 'group buy quote member or payment mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_group_buy_no_delete`
BEFORE DELETE ON `commerce_quotes`
WHEN OLD.group_buy_conversion_item_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'group buy quotes cannot be deleted'); END;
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
CREATE TRIGGER `commerce_quotes_offer_scope_insert`
BEFORE INSERT ON `commerce_quotes`
WHEN NEW.`purchasing_account_id` IS NOT NULL
  AND NEW.`audience` IS NOT NULL
  AND NEW.`offer_id` IS NOT NULL
  AND NOT (
    (
      NEW.`group_buy_conversion_item_id` IS NULL
      AND EXISTS (
        SELECT 1
        FROM `purchasing_accounts` account
        JOIN `purchasing_account_members` membership
          ON membership.`account_id` = account.`id`
          AND membership.`member_id` = NEW.`member_id`
          AND membership.`status` = 'ACTIVE'
        JOIN `commerce_offers` offer
          ON offer.`id` = NEW.`offer_id`
          AND offer.`audience` = account.`account_type`
          AND offer.`audience` = NEW.`audience`
          AND offer.`product_id` = NEW.`product_id`
          AND offer.`merchant_id` = NEW.`merchant_id`
          AND offer.`runtime_mode` = NEW.`runtime_mode`
          AND offer.`status` = 'ACTIVE'
          AND offer.`starts_at` <= CAST(strftime('%s','now') AS INTEGER)
          AND (offer.`ends_at` IS NULL OR offer.`ends_at` > CAST(strftime('%s','now') AS INTEGER))
          AND NEW.`quantity` BETWEEN offer.`minimum_boxes` AND offer.`maximum_boxes`
          AND (NEW.`quantity` - offer.`minimum_boxes`) % offer.`quantity_increment_boxes` = 0
          AND NEW.`unit_price_cents` = COALESCE((
            SELECT tier.`price_per_box_cents`
            FROM `commerce_offer_tiers` tier
            WHERE tier.`offer_id` = offer.`id`
              AND NEW.`quantity` >= tier.`minimum_boxes`
              AND (tier.`maximum_boxes` IS NULL OR NEW.`quantity` <= tier.`maximum_boxes`)
              AND (NEW.`quantity` - tier.`minimum_boxes`) % tier.`quantity_increment_boxes` = 0
            ORDER BY tier.`minimum_boxes` DESC LIMIT 1
          ), offer.`price_per_box_cents`)
        WHERE account.`id` = NEW.`purchasing_account_id`
          AND account.`status` = 'ACTIVE'
          AND account.`account_type` = NEW.`audience`
      )
    )
    OR (
      NEW.`group_buy_conversion_item_id` IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM `group_buy_conversion_items` item
        JOIN `group_buy_participant_acceptances` acceptance
          ON acceptance.id = item.acceptance_id
          AND acceptance.snapshot_id = item.snapshot_id
        JOIN `group_buy_close_snapshots` snapshot
          ON snapshot.id = item.snapshot_id
          AND snapshot.campaign_id = acceptance.campaign_id
        JOIN `purchasing_accounts` account
          ON account.id = acceptance.account_id
          AND account.account_type = acceptance.audience
          AND account.status = 'ACTIVE'
        JOIN `purchasing_account_members` membership
          ON membership.account_id = account.id
          AND membership.account_type = account.account_type
          AND membership.member_id = NEW.member_id
          AND membership.status = 'ACTIVE'
        WHERE item.id = NEW.group_buy_conversion_item_id
          AND item.status = 'PENDING' AND item.quote_id IS NULL
          AND acceptance.status = 'ACCEPTED'
          AND acceptance.account_id = NEW.purchasing_account_id
          AND acceptance.audience = NEW.audience
          AND snapshot.status = 'CONVERTING'
          AND snapshot.offer_id = NEW.offer_id
          AND snapshot.product_id = NEW.product_id
          AND snapshot.merchant_id = NEW.merchant_id
          AND snapshot.runtime_mode = NEW.runtime_mode
          AND snapshot.unit_price_cents = NEW.unit_price_cents
          AND snapshot.market_reference_cents = NEW.market_reference_cents
          AND acceptance.fulfillment = NEW.fulfillment
          AND item.quantity_boxes = NEW.quantity
          AND item.amount_cents = NEW.subtotal_cents
      )
    )
  )
BEGIN SELECT RAISE(ABORT, 'commerce quote account or offer is unavailable'); END;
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
CREATE TRIGGER `commerce_quotes_signed_scope_insert`
BEFORE INSERT ON `commerce_quotes`
WHEN NEW.`purchasing_account_id` IS NOT NULL
  AND NEW.`audience` IS NOT NULL
  AND NEW.`offer_id` IS NOT NULL
  AND NOT (
    json_valid(NEW.`signed_payload_json`)
    AND json_type(NEW.`signed_payload_json`) = 'object'
    AND json_extract(NEW.`signed_payload_json`, '$.quoteId') IS NEW.`id`
    AND json_extract(NEW.`signed_payload_json`, '$.memberId') IS NEW.`member_id`
    AND json_extract(NEW.`signed_payload_json`, '$.productId') IS NEW.`product_id`
    AND json_extract(NEW.`signed_payload_json`, '$.merchantId') IS NEW.`merchant_id`
    AND json_extract(NEW.`signed_payload_json`, '$.quantity') IS NEW.`quantity`
    AND json_extract(NEW.`signed_payload_json`, '$.fulfillment') IS NEW.`fulfillment`
    AND json_extract(NEW.`signed_payload_json`, '$.unitPriceCents') IS NEW.`unit_price_cents`
    AND json_extract(NEW.`signed_payload_json`, '$.subtotalCents') IS NEW.`subtotal_cents`
    AND json_extract(NEW.`signed_payload_json`, '$.marketReferenceCents') IS NEW.`market_reference_cents`
    AND json_extract(NEW.`signed_payload_json`, '$.runtimeMode') IS NEW.`runtime_mode`
    AND json_extract(NEW.`signed_payload_json`, '$.eligibilityEvidenceSha256') IS NEW.`eligibility_evidence_sha256`
    AND json_extract(NEW.`signed_payload_json`, '$.expiresAt') IS NEW.`expires_at`
    AND json_extract(NEW.`signed_payload_json`, '$.signedAt') IS NEW.`signed_at`
    AND json_extract(NEW.`signed_payload_json`, '$.purchasingAccountId') IS NEW.`purchasing_account_id`
    AND json_extract(NEW.`signed_payload_json`, '$.audience') IS NEW.`audience`
    AND json_extract(NEW.`signed_payload_json`, '$.offerId') IS NEW.`offer_id`
    AND (
      (NEW.`group_buy_conversion_item_id` IS NULL
        AND json_extract(NEW.`signed_payload_json`, '$.version') IS 2)
      OR
      (NEW.`group_buy_conversion_item_id` IS NOT NULL
        AND json_extract(NEW.`signed_payload_json`, '$.version') IS 3
        AND json_extract(NEW.`signed_payload_json`, '$.paymentMethod') IN ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD')
        AND json_extract(NEW.`signed_payload_json`, '$.groupBuyConversionItemId') IS NEW.`group_buy_conversion_item_id`
        AND EXISTS (
          SELECT 1
          FROM `group_buy_conversion_items` item
          JOIN `group_buy_participant_acceptances` acceptance ON acceptance.id = item.acceptance_id
            AND acceptance.snapshot_id = item.snapshot_id
          JOIN `group_buy_close_snapshots` snapshot ON snapshot.id = item.snapshot_id
            AND snapshot.campaign_id = acceptance.campaign_id
          WHERE item.id = NEW.`group_buy_conversion_item_id`
            AND acceptance.member_id = NEW.`member_id`
            AND acceptance.payment_method IN ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD')
            AND json_extract(NEW.`signed_payload_json`, '$.groupBuySnapshotId') IS snapshot.id
            AND json_extract(NEW.`signed_payload_json`, '$.groupBuyCampaignId') IS snapshot.campaign_id
            AND json_extract(NEW.`signed_payload_json`, '$.groupBuyCommitmentId') IS acceptance.commitment_id
            AND json_extract(NEW.`signed_payload_json`, '$.groupBuyAcceptanceId') IS acceptance.id
            AND json_extract(NEW.`signed_payload_json`, '$.groupBuyTermsSha256') IS snapshot.terms_sha256
        ))
    )
  )
BEGIN SELECT RAISE(ABORT, 'commerce quote signed account scope mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_status_binding_update`
BEFORE UPDATE OF `status` ON `commerce_quotes`
WHEN NEW.status IS NOT OLD.status
  AND NOT (
    (OLD.status = 'ACTIVE' AND NEW.status = 'USED'
      AND EXISTS (
        SELECT 1 FROM `commerce_orders` orders
        WHERE orders.quote_id = OLD.id
          AND orders.member_id = OLD.member_id
          AND orders.product_id = OLD.product_id
          AND orders.merchant_id = OLD.merchant_id
          AND orders.quantity = OLD.quantity
          AND orders.fulfillment = OLD.fulfillment
          AND orders.amount_cents = OLD.subtotal_cents
          AND orders.runtime_mode = OLD.runtime_mode
      ))
    OR (OLD.status = 'ACTIVE' AND NEW.status IN ('EXPIRED', 'CANCELLED'))
  )
BEGIN SELECT RAISE(ABORT, 'invalid commerce quote status transition'); END;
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
CREATE TRIGGER `custody_accounts_entity_binding`
BEFORE INSERT ON `custody_accounts`
WHEN
  (NEW.account_type = 'PICKUP_RESERVED' AND NOT EXISTS (
    SELECT 1 FROM commerce_orders o
    JOIN order_allocations allocation ON allocation.order_id = o.id
    WHERE o.id = NEW.entity_id AND NEW.entity_type = 'order'
      AND o.member_id = NEW.member_id AND allocation.warehouse_code = NEW.warehouse_code
      AND o.fulfillment IN ('PICKUP', 'SHIP')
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
BEGIN SELECT RAISE(ABORT, 'custody account entity binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_accounts_no_delete`
BEFORE DELETE ON `custody_accounts`
BEGIN SELECT RAISE(ABORT, 'custody accounts are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_accounts_no_update`
BEFORE UPDATE ON `custody_accounts`
BEGIN SELECT RAISE(ABORT, 'custody accounts are append-only'); END;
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
CREATE TRIGGER `custody_lot_transfers_cost_overdraft`
BEFORE INSERT ON `custody_lot_transfers`
WHEN (SELECT account_type FROM custody_accounts WHERE id = NEW.from_account_id) <> 'EXTERNAL'
AND COALESCE((
  SELECT cost_basis_cents FROM custody_lot_balances
  WHERE account_id = NEW.from_account_id AND lot_id = NEW.lot_id
), 0) < NEW.released_cost_cents
BEGIN SELECT RAISE(ABORT, 'custody lot cost overdraft'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_domain_binding`
BEFORE INSERT ON `custody_lot_transfers`
WHEN
  (NEW.correlation_type = 'ORDER_ESCROW' AND NOT EXISTS (
    SELECT 1 FROM commerce_orders o
    JOIN order_allocations allocation ON allocation.order_id = o.id
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE o.id = NEW.correlation_id
      AND o.status = 'PAYMENT_AUTHORIZATION_PENDING'
      AND o.runtime_mode <> 'DEMO'
      AND allocation.state = 'ESCROWED'
      AND allocation.member_id = o.member_id AND allocation.product_id = o.product_id
      AND allocation.warehouse_code = lot.warehouse_code AND lot.product_id = o.product_id
      AND source.account_type = 'MERCHANT_AVAILABLE' AND source.merchant_id = o.merchant_id
      AND destination.account_type = 'ORDER_ESCROW'
      AND destination.entity_type = 'order' AND destination.entity_id = o.id
      AND COALESCE((
        SELECT SUM(existing.quantity) FROM custody_lot_transfers existing
        WHERE existing.correlation_type = 'ORDER_ESCROW'
          AND existing.correlation_id = o.id
      ), 0) + NEW.quantity <= o.quantity
  ))
  OR (NEW.correlation_type IN ('ORDER_STORAGE', 'ORDER_PICKUP') AND NOT EXISTS (
    SELECT 1 FROM commerce_orders o
    JOIN order_allocations allocation ON allocation.order_id = o.id
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE o.id = NEW.correlation_id AND lot.product_id = o.product_id
      AND allocation.member_id = o.member_id AND allocation.product_id = o.product_id
      AND allocation.warehouse_code = lot.warehouse_code
      AND (
        (o.runtime_mode = 'DEMO'
          AND source.account_type = 'MERCHANT_AVAILABLE' AND source.merchant_id = o.merchant_id)
        OR (o.runtime_mode <> 'DEMO' AND source.account_type = 'ORDER_ESCROW'
          AND source.entity_type = 'order' AND source.entity_id = o.id)
      )
      AND destination.member_id = o.member_id
      AND ((NEW.correlation_type = 'ORDER_STORAGE' AND allocation.allocation_type = 'STORAGE'
          AND allocation.state = 'ALLOCATED' AND destination.account_type = 'MEMBER_AVAILABLE')
        OR (NEW.correlation_type = 'ORDER_PICKUP' AND destination.account_type = 'PICKUP_RESERVED'
          AND allocation.allocation_type = 'PICKUP' AND allocation.state = 'RESERVED'
          AND destination.entity_type = 'order' AND destination.entity_id = o.id))
      AND COALESCE((
        SELECT SUM(existing.quantity) FROM custody_lot_transfers existing
        WHERE existing.correlation_type = NEW.correlation_type
          AND existing.correlation_id = o.id
      ), 0) + NEW.quantity <= o.quantity
  ))
  OR (NEW.correlation_type = 'EXCHANGE_RESERVE' AND NOT EXISTS (
    SELECT 1 FROM exchange_listings l
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE l.id = NEW.correlation_id AND l.status IN ('ACTIVE', 'PAUSED') AND l.seller_kind = 'MEMBER'
      AND lot.product_id = l.product_id
      AND source.account_type = 'MEMBER_AVAILABLE' AND source.member_id = l.seller_member_id
      AND destination.account_type = 'EXCHANGE_RESERVED'
      AND destination.entity_type = 'exchange_listing' AND destination.entity_id = l.id
      AND destination.member_id = l.seller_member_id
  ))
  OR (NEW.correlation_type = 'EXCHANGE_TRADE_ESCROW' AND NOT EXISTS (
    SELECT 1 FROM exchange_trades t
    JOIN exchange_listings l ON l.id = t.listing_id
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE t.id = NEW.correlation_id AND t.status = 'PROCESSING'
      AND t.runtime_mode <> 'DEMO'
      AND lot.product_id = t.product_id AND lot.warehouse_code = t.warehouse_code
      AND destination.account_type = 'EXCHANGE_TRADE_ESCROW'
      AND destination.entity_type = 'exchange_trade' AND destination.entity_id = t.id
      AND ((l.seller_kind = 'MEMBER' AND source.account_type = 'EXCHANGE_RESERVED'
          AND source.entity_type = 'exchange_listing' AND source.entity_id = l.id)
        OR (l.seller_kind = 'DEALER' AND source.account_type = 'DEALER_CONSIGNMENT'
          AND source.entity_type = 'dealer_consignment' AND source.entity_id = l.source_consignment_id))
      AND COALESCE((
        SELECT SUM(existing.quantity) FROM custody_lot_transfers existing
        WHERE existing.correlation_type = 'EXCHANGE_TRADE_ESCROW'
          AND existing.correlation_id = t.id
      ), 0) + NEW.quantity <= t.quantity
  ))
  OR (NEW.correlation_type = 'EXCHANGE_TRADE' AND NOT EXISTS (
    SELECT 1 FROM exchange_trades t
    JOIN exchange_listings l ON l.id = t.listing_id
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE t.id = NEW.correlation_id AND lot.product_id = t.product_id
      AND destination.account_type = 'MEMBER_AVAILABLE' AND destination.member_id = t.buyer_member_id
      AND ((t.runtime_mode <> 'DEMO' AND source.account_type = 'EXCHANGE_TRADE_ESCROW'
          AND source.entity_type = 'exchange_trade' AND source.entity_id = t.id)
        OR (t.runtime_mode = 'DEMO' AND l.seller_kind = 'MEMBER'
          AND source.account_type = 'EXCHANGE_RESERVED'
          AND source.entity_type = 'exchange_listing' AND source.entity_id = l.id)
        OR (t.runtime_mode = 'DEMO' AND l.seller_kind = 'DEALER'
          AND source.account_type = 'DEALER_CONSIGNMENT'
          AND source.entity_type = 'dealer_consignment' AND source.entity_id = l.source_consignment_id))
      AND COALESCE((
        SELECT SUM(existing.quantity) FROM custody_lot_transfers existing
        WHERE existing.correlation_type = 'EXCHANGE_TRADE'
          AND existing.correlation_id = t.id
      ), 0) + NEW.quantity <= t.quantity
  ))
  OR (NEW.correlation_type = 'EXCHANGE_CANCEL' AND NOT EXISTS (
    SELECT 1 FROM exchange_listings l
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE l.id = NEW.correlation_id AND l.status = 'CANCELLED' AND lot.product_id = l.product_id
      AND source.account_type = 'EXCHANGE_RESERVED' AND source.entity_id = l.id
      AND destination.account_type = 'MEMBER_AVAILABLE' AND destination.member_id = l.seller_member_id
  ))
  OR (NEW.correlation_type = 'BUYBACK_RESERVE' AND NOT EXISTS (
    SELECT 1 FROM buyback_requests b
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE b.id = NEW.correlation_id
      AND b.status IN ('REVIEW_PENDING', 'OFFERED', 'INSPECTION_PENDING')
      AND lot.product_id = b.product_id
      AND source.account_type = 'MEMBER_AVAILABLE' AND source.member_id = b.member_id
      AND destination.account_type = 'BUYBACK_RESERVED' AND destination.entity_id = b.id
      AND destination.member_id = b.member_id
  ))
  OR (NEW.correlation_type = 'BUYBACK_CANCEL' AND NOT EXISTS (
    SELECT 1 FROM buyback_requests b
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE b.id = NEW.correlation_id AND b.status = 'CANCELLED' AND lot.product_id = b.product_id
      AND source.account_type = 'BUYBACK_RESERVED' AND source.entity_id = b.id
      AND destination.account_type = 'MEMBER_AVAILABLE' AND destination.member_id = b.member_id
  ))
  OR (NEW.correlation_type = 'BUYBACK_RELEASE' AND NOT EXISTS (
    SELECT 1 FROM buyback_requests b
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE b.id = NEW.correlation_id AND b.status IN ('DECLINED', 'EXPIRED') AND lot.product_id = b.product_id
      AND source.account_type = 'BUYBACK_RESERVED' AND source.entity_id = b.id
      AND destination.account_type = 'MEMBER_AVAILABLE' AND destination.member_id = b.member_id
  ))
  OR (NEW.correlation_type = 'BUYBACK_QUARANTINE' AND NOT EXISTS (
    SELECT 1 FROM buyback_requests b
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE b.id = NEW.correlation_id AND lot.product_id = b.product_id
      AND (b.status = 'DECLINED' OR EXISTS (
        SELECT 1 FROM buyback_settlements settlement
        WHERE settlement.buyback_id = b.id AND settlement.member_id = b.member_id
      ))
      AND source.account_type = 'BUYBACK_RESERVED' AND source.entity_id = b.id
      AND destination.account_type = 'BUYBACK_QUARANTINE' AND destination.entity_id = b.id
      AND source.member_id = b.member_id AND destination.member_id = b.member_id
  ))
  OR (NEW.correlation_type = 'CONSIGNMENT_RECEIPT' AND NOT EXISTS (
    SELECT 1 FROM dealer_consignments c
    JOIN sealed_inventory_lots lot ON lot.id = NEW.lot_id
    JOIN custody_accounts source ON source.id = NEW.from_account_id
    JOIN custody_accounts destination ON destination.id = NEW.to_account_id
    WHERE c.id = NEW.correlation_id AND lot.product_id = c.product_id
      AND source.account_type = 'EXTERNAL'
      AND destination.account_type = 'DEALER_CONSIGNMENT'
      AND destination.entity_type = 'dealer_consignment' AND destination.entity_id = c.id
  ))
BEGIN SELECT RAISE(ABORT, 'custody transfer domain binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_exact_release_cost`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.correlation_type <> 'REVERSAL'
  AND (SELECT account_type FROM custody_accounts WHERE id = NEW.from_account_id) <> 'EXTERNAL'
  AND NEW.released_cost_cents <> (
    SELECT CASE
      WHEN balance.sealed_boxes = NEW.quantity THEN balance.cost_basis_cents
      ELSE CAST(ROUND(balance.cost_basis_cents * 1.0 * NEW.quantity / balance.sealed_boxes) AS INTEGER)
    END
    FROM custody_lot_balances balance
    WHERE balance.account_id = NEW.from_account_id AND balance.lot_id = NEW.lot_id
  )
BEGIN SELECT RAISE(ABORT, 'custody lot release cost is not exact'); END;
--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'private exchange custody binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_external_cap`
BEFORE INSERT ON `custody_lot_transfers`
WHEN (SELECT account_type FROM custody_accounts WHERE id = NEW.from_account_id) = 'EXTERNAL'
AND COALESCE((
  SELECT SUM(CASE
    WHEN source.account_type = 'EXTERNAL' THEN transfer.quantity
    WHEN destination.account_type = 'EXTERNAL' THEN -transfer.quantity
    ELSE 0 END)
  FROM custody_lot_transfers transfer
  JOIN custody_accounts source ON source.id = transfer.from_account_id
  JOIN custody_accounts destination ON destination.id = transfer.to_account_id
  WHERE transfer.lot_id = NEW.lot_id
), 0) + NEW.quantity > (SELECT declared_boxes FROM sealed_inventory_lots WHERE id = NEW.lot_id)
BEGIN SELECT RAISE(ABORT, 'lot receipt exceeds declared sealed boxes'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_external_cost`
BEFORE INSERT ON `custody_lot_transfers`
WHEN (SELECT account_type FROM custody_accounts WHERE id = NEW.from_account_id) = 'EXTERNAL'
  AND NEW.released_cost_cents <> 0
BEGIN SELECT RAISE(ABORT, 'external custody cannot release internal cost basis'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_lot_status`
BEFORE INSERT ON `custody_lot_transfers`
WHEN COALESCE(
  (SELECT verification_status FROM sealed_inventory_lot_events WHERE lot_id = NEW.lot_id ORDER BY sequence DESC LIMIT 1),
  (SELECT verification_status FROM sealed_inventory_lots WHERE id = NEW.lot_id)
) IN ('QUARANTINED', 'REJECTED')
AND (SELECT account_type FROM custody_accounts WHERE id = NEW.to_account_id)
  NOT IN ('BUYBACK_QUARANTINE', 'EXTERNAL')
BEGIN SELECT RAISE(ABORT, 'quarantined or rejected lot cannot enter available custody'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_no_delete`
BEFORE DELETE ON `custody_lot_transfers`
BEGIN SELECT RAISE(ABORT, 'custody lot transfers are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_no_update`
BEFORE UPDATE ON `custody_lot_transfers`
BEGIN SELECT RAISE(ABORT, 'custody lot transfers are append-only'); END;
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
CREATE TRIGGER `custody_lot_transfers_quantity_overdraft`
BEFORE INSERT ON `custody_lot_transfers`
WHEN (SELECT account_type FROM custody_accounts WHERE id = NEW.from_account_id) <> 'EXTERNAL'
AND COALESCE((
  SELECT sealed_boxes FROM custody_lot_balances
  WHERE account_id = NEW.from_account_id AND lot_id = NEW.lot_id
), 0) < NEW.quantity
BEGIN SELECT RAISE(ABORT, 'custody lot quantity overdraft'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_reversal_match`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.reversal_of_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM custody_lot_transfers original
  WHERE original.id = NEW.reversal_of_id
    AND original.lot_id = NEW.lot_id
    AND original.from_account_id = NEW.to_account_id
    AND original.to_account_id = NEW.from_account_id
    AND original.quantity = NEW.quantity
    AND original.released_cost_cents = NEW.received_cost_cents
    AND original.received_cost_cents = NEW.released_cost_cents
    AND original.reversal_of_id IS NULL
)
BEGIN SELECT RAISE(ABORT, 'custody lot reversal does not mirror original transfer'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_time_order`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NEW.occurred_at < (SELECT received_at FROM sealed_inventory_lots WHERE id = NEW.lot_id)
  OR NEW.occurred_at < COALESCE((
    SELECT MAX(occurred_at) FROM custody_lot_transfers WHERE lot_id = NEW.lot_id
  ), (SELECT received_at FROM sealed_inventory_lots WHERE id = NEW.lot_id))
BEGIN SELECT RAISE(ABORT, 'custody transfer time is not monotonic'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_lot_transfers_warehouse_match`
BEFORE INSERT ON `custody_lot_transfers`
WHEN NOT EXISTS (
  SELECT 1
  FROM sealed_inventory_lots lot
  JOIN custody_accounts source ON source.id = NEW.from_account_id
  JOIN custody_accounts destination ON destination.id = NEW.to_account_id
  WHERE lot.id = NEW.lot_id
    AND source.warehouse_code = lot.warehouse_code
    AND destination.warehouse_code = lot.warehouse_code
)
BEGIN SELECT RAISE(ABORT, 'lot and custody account warehouse mismatch'); END;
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
        OR (orders.fulfillment IN ('PICKUP', 'SHIP')
          AND NEW.correlation_type = 'ORDER_PICKUP'
          AND destination.account_type = 'PICKUP_RESERVED'
          AND destination.member_id = orders.member_id
          AND destination.entity_type = 'order'
          AND destination.entity_id = orders.id)
      )
  )
BEGIN SELECT RAISE(ABORT, 'order allocation transfer lacks captured payment and custody confirmation'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_movements_no_delete`
BEFORE DELETE ON `custody_movements`
BEGIN SELECT RAISE(ABORT, 'custody movements are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `custody_movements_no_update`
BEFORE UPDATE ON `custody_movements`
BEGIN SELECT RAISE(ABORT, 'custody movements are append-only'); END;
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
CREATE TRIGGER dealer_claim_events_no_delete BEFORE DELETE ON dealer_claim_events BEGIN SELECT RAISE(ABORT, 'CLAIM_EVENT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER dealer_claim_events_no_update BEFORE UPDATE ON dealer_claim_events BEGIN SELECT RAISE(ABORT, 'CLAIM_EVENT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER dealer_claim_status_insert BEFORE INSERT ON dealer_map_claims WHEN NEW.status NOT IN ('PENDING','NEEDS_INFO','VERIFIED','REJECTED') BEGIN SELECT RAISE(ABORT, 'INVALID_CLAIM_STATUS'); END;
--> statement-breakpoint
CREATE TRIGGER dealer_claim_status_update BEFORE UPDATE OF status ON dealer_map_claims WHEN NEW.status NOT IN ('PENDING','NEEDS_INFO','VERIFIED','REJECTED') BEGIN SELECT RAISE(ABORT, 'INVALID_CLAIM_STATUS'); END;
--> statement-breakpoint
CREATE TRIGGER dealer_map_events_no_delete BEFORE DELETE ON dealer_map_events BEGIN SELECT RAISE(ABORT, 'MAP_EVENT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER dealer_map_events_no_update BEFORE UPDATE ON dealer_map_events BEGIN SELECT RAISE(ABORT, 'MAP_EVENT_IMMUTABLE'); END;
--> statement-breakpoint
CREATE TRIGGER `eligibility_authorizations_no_delete`
BEFORE DELETE ON `eligibility_authorizations`
BEGIN SELECT RAISE(ABORT, 'eligibility authorizations are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `eligibility_authorizations_no_update`
BEFORE UPDATE ON `eligibility_authorizations`
BEGIN SELECT RAISE(ABORT, 'eligibility authorizations are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `eligibility_case_events_no_delete`
BEFORE DELETE ON `eligibility_case_events`
BEGIN SELECT RAISE(ABORT, 'eligibility case events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `eligibility_case_events_no_update`
BEFORE UPDATE ON `eligibility_case_events`
BEGIN SELECT RAISE(ABORT, 'eligibility case events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `eligibility_cases_no_delete`
BEFORE DELETE ON `eligibility_cases`
BEGIN SELECT RAISE(ABORT, 'eligibility cases are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `eligibility_cases_no_update`
BEFORE UPDATE ON `eligibility_cases`
BEGIN SELECT RAISE(ABORT, 'eligibility cases are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `eligibility_policy_rules_no_delete`
BEFORE DELETE ON `eligibility_policy_rules`
BEGIN SELECT RAISE(ABORT, 'eligibility policy rules are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `eligibility_policy_rules_no_update`
BEFORE UPDATE ON `eligibility_policy_rules`
BEGIN SELECT RAISE(ABORT, 'eligibility policy rules are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_custody_movements_no_delete`
BEFORE DELETE ON `exchange_custody_movements`
BEGIN SELECT RAISE(ABORT, 'exchange custody movements are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_custody_movements_no_update`
BEFORE UPDATE ON `exchange_custody_movements`
BEGIN SELECT RAISE(ABORT, 'exchange custody movements are append-only'); END;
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
CREATE TRIGGER `exchange_payment_events_no_delete`
BEFORE DELETE ON `exchange_payment_events`
BEGIN SELECT RAISE(ABORT, 'Exchange payment events are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_payment_events_no_update`
BEFORE UPDATE ON `exchange_payment_events`
BEGIN SELECT RAISE(ABORT, 'Exchange payment events are immutable'); END;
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
CREATE TRIGGER `exchange_settlement_states_no_delete`
BEFORE DELETE ON `exchange_settlement_states`
BEGIN SELECT RAISE(ABORT, 'Exchange settlement states cannot be deleted'); END;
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
BEGIN SELECT RAISE(ABORT, 'private exchange receipt binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trade_receipts_no_delete`
BEFORE DELETE ON `exchange_trade_receipts`
BEGIN SELECT RAISE(ABORT, 'private exchange receipts are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trade_receipts_no_update`
BEFORE UPDATE ON `exchange_trade_receipts`
BEGIN SELECT RAISE(ABORT, 'private exchange receipts are append-only'); END;
--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'private exchange action binding mismatch'); END;
--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'private exchange action requires the correct exception state'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_actions_no_delete`
BEFORE DELETE ON `exchange_trade_sandbox_actions`
BEGIN SELECT RAISE(ABORT, 'private exchange actions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_actions_no_update`
BEFORE UPDATE ON `exchange_trade_sandbox_actions`
BEGIN SELECT RAISE(ABORT, 'private exchange actions are append-only'); END;
--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'private exchange exception binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_exceptions_no_delete`
BEFORE DELETE ON `exchange_trade_sandbox_exceptions`
BEGIN SELECT RAISE(ABORT, 'private exchange exceptions cannot be deleted'); END;
--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'invalid private exchange exception resolution'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_failure_requires_resolution`
BEFORE UPDATE ON `exchange_trade_sandbox_states`
WHEN NEW.state = 'FAILED_RELEASED' AND NOT EXISTS (
  SELECT 1 FROM exchange_trade_sandbox_exceptions exception
  WHERE exception.trade_id = NEW.trade_id AND exception.status = 'RESOLVED'
    AND exception.resolved_by_member_id = NEW.resolved_by_member_id
)
BEGIN SELECT RAISE(ABORT, 'private exchange exception must be resolved before release'); END;
--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'private exchange initial state binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_states_no_delete`
BEFORE DELETE ON `exchange_trade_sandbox_states`
BEGIN SELECT RAISE(ABORT, 'private exchange state history cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trade_sandbox_states_transition`
BEFORE UPDATE ON `exchange_trade_sandbox_states`
WHEN NEW.trade_id IS NOT OLD.trade_id
  OR NEW.payment_hold_reference IS NOT OLD.payment_hold_reference
  OR NEW.eligibility_evidence_sha256 IS NOT OLD.eligibility_evidence_sha256
  OR NEW.created_at <> OLD.created_at
  OR OLD.state <> 'FUNDS_HELD_VERIFICATION_PENDING'
  OR NEW.state NOT IN ('SETTLED', 'FAILED_RELEASED', 'CANCELLED')
  OR NEW.version <> OLD.version + 1
BEGIN SELECT RAISE(ABORT, 'invalid private exchange state transition'); END;
--> statement-breakpoint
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
--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'private exchange match projection mismatch'); END;
--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'private exchange timeline binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trade_timeline_events_no_delete`
BEFORE DELETE ON `exchange_trade_timeline_events`
BEGIN SELECT RAISE(ABORT, 'private exchange timeline is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trade_timeline_events_no_update`
BEFORE UPDATE ON `exchange_trade_timeline_events`
BEGIN SELECT RAISE(ABORT, 'private exchange timeline is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trades_immutable_identity`
BEFORE UPDATE ON `exchange_trades`
WHEN NEW.id IS NOT OLD.id
  OR NEW.listing_id IS NOT OLD.listing_id
  OR NEW.buyer_member_id IS NOT OLD.buyer_member_id
  OR NEW.client_request_id IS NOT OLD.client_request_id
  OR NEW.product_id IS NOT OLD.product_id
  OR NEW.warehouse_code IS NOT OLD.warehouse_code
  OR NEW.state_code IS NOT OLD.state_code
  OR NEW.quantity IS NOT OLD.quantity
  OR NEW.unit_price_cents IS NOT OLD.unit_price_cents
  OR NEW.merchandise_subtotal_cents IS NOT OLD.merchandise_subtotal_cents
  OR NEW.commission_bps IS NOT OLD.commission_bps
  OR NEW.commission_cents IS NOT OLD.commission_cents
  OR NEW.payment_cost_cents IS NOT OLD.payment_cost_cents
  OR NEW.tax_cents IS NOT OLD.tax_cents
  OR NEW.handling_cents IS NOT OLD.handling_cents
  OR NEW.seller_proceeds_cents IS NOT OLD.seller_proceeds_cents
  OR NEW.total_cents IS NOT OLD.total_cents
  OR NEW.runtime_mode IS NOT OLD.runtime_mode
  OR NEW.business_date IS NOT OLD.business_date
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'exchange trade identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trades_listing_binding`
BEFORE INSERT ON `exchange_trades`
WHEN NOT EXISTS (
  SELECT 1 FROM exchange_listings listing
  WHERE listing.id = NEW.listing_id
    AND listing.product_id = NEW.product_id
    AND listing.warehouse_code = NEW.warehouse_code
    AND listing.state_code = NEW.state_code
    AND listing.ask_unit_price_cents = NEW.unit_price_cents
)
BEGIN SELECT RAISE(ABORT, 'exchange trade does not match its listing'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trades_no_delete`
BEFORE DELETE ON `exchange_trades`
BEGIN SELECT RAISE(ABORT, 'exchange trades cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `exchange_trades_non_demo_initial_state`
BEFORE INSERT ON `exchange_trades`
WHEN NEW.runtime_mode <> 'DEMO' AND (
  NEW.status <> 'PROCESSING'
  OR NEW.payment_provider IS NOT NULL
  OR NEW.payment_reference IS NOT NULL
  OR NEW.failure_code IS NOT NULL
)
BEGIN SELECT RAISE(ABORT, 'non-Demo exchange trades must start processing without provider outcome evidence'); END;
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
CREATE TRIGGER `exchange_trades_provider_reference_set_once`
BEFORE UPDATE ON `exchange_trades`
WHEN (OLD.payment_provider IS NOT NULL AND NEW.payment_provider IS NOT OLD.payment_provider)
  OR (OLD.payment_reference IS NOT NULL AND NEW.payment_reference IS NOT OLD.payment_reference)
BEGIN SELECT RAISE(ABORT, 'exchange trade payment evidence is set-once'); END;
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
CREATE TRIGGER `exchange_trades_status_transition`
BEFORE UPDATE ON `exchange_trades`
WHEN NEW.status <> OLD.status AND NOT (
  OLD.status = 'PROCESSING'
  AND NEW.status IN ('ALLOCATED', 'FAILED_RELEASED', 'CANCELLED', 'MANUAL_REVIEW')
)
BEGIN SELECT RAISE(ABORT, 'illegal exchange trade status transition'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_acceptance_actions_binding`
BEFORE INSERT ON `group_buy_acceptance_actions`
WHEN NOT EXISTS (
  SELECT 1
  FROM `group_buy_participant_acceptances` acceptance
  JOIN `purchasing_account_members` membership
    ON membership.account_id = acceptance.account_id
    AND membership.account_type = acceptance.audience
    AND membership.member_id = NEW.actor_member_id
    AND membership.status = 'ACTIVE'
  WHERE acceptance.id = NEW.acceptance_id
    AND acceptance.snapshot_id = NEW.snapshot_id
    AND acceptance.campaign_id = NEW.campaign_id
    AND acceptance.account_id = NEW.account_id
    AND acceptance.audience = NEW.audience
    AND acceptance.status = NEW.result_status
    AND acceptance.last_action_request_id = NEW.client_request_id
    AND acceptance.member_id = NEW.actor_member_id
    AND acceptance.updated_at = NEW.created_at
)
BEGIN SELECT RAISE(ABORT, 'group buy acceptance action binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_acceptance_actions_no_delete`
BEFORE DELETE ON `group_buy_acceptance_actions`
BEGIN SELECT RAISE(ABORT, 'group buy acceptance actions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_acceptance_actions_no_update`
BEFORE UPDATE ON `group_buy_acceptance_actions`
BEGIN SELECT RAISE(ABORT, 'group buy acceptance actions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_actions_binding`
BEFORE INSERT ON `group_buy_actions`
WHEN NOT EXISTS (
	SELECT 1 FROM `group_buy_commitments` commitment
	JOIN `purchasing_account_members` membership
		ON membership.account_id = commitment.account_id AND membership.member_id = NEW.actor_member_id
	WHERE commitment.id = NEW.commitment_id
		AND commitment.campaign_id = NEW.campaign_id
		AND commitment.account_id = NEW.account_id
		AND commitment.audience = NEW.audience
		AND commitment.last_action_request_id = NEW.client_request_id
		AND commitment.quantity_boxes = NEW.quantity_boxes
		AND commitment.status = NEW.result_status
		AND membership.account_type = NEW.audience AND membership.status = 'ACTIVE'
		AND ((NEW.action_type IN ('JOIN', 'UPDATE') AND NEW.result_status = 'ACTIVE')
			OR (NEW.action_type = 'WITHDRAW' AND NEW.result_status = 'WITHDRAWN'))
)
BEGIN SELECT RAISE(ABORT, 'group action binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_actions_no_delete`
BEFORE DELETE ON `group_buy_actions`
BEGIN SELECT RAISE(ABORT, 'group actions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_actions_no_update`
BEFORE UPDATE ON `group_buy_actions`
BEGIN SELECT RAISE(ABORT, 'group actions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_lock_threshold`
BEFORE UPDATE OF `status` ON `group_buy_campaigns`
WHEN OLD.status = 'OPEN' AND NEW.status = 'LOCKED' AND (
	SELECT COALESCE(SUM(commitment.quantity_boxes), 0)
	FROM `group_buy_commitments` commitment
	WHERE commitment.campaign_id = OLD.id AND commitment.status = 'ACTIVE'
) < OLD.opening_threshold_boxes
BEGIN SELECT RAISE(ABORT, 'group campaign threshold has not been reached'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_new_draft`
BEFORE INSERT ON `group_buy_campaigns`
WHEN NEW.status <> 'DRAFT'
BEGIN SELECT RAISE(ABORT, 'new group campaigns must begin as drafts'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_offer_binding_insert`
BEFORE INSERT ON `group_buy_campaigns`
WHEN NOT EXISTS (
	SELECT 1 FROM `commerce_offers` offer
	WHERE offer.id = NEW.offer_id AND offer.product_id = NEW.product_id
		AND offer.merchant_id = NEW.merchant_id AND offer.audience = NEW.audience
		AND offer.runtime_mode = NEW.runtime_mode
		AND offer.status = 'ACTIVE' AND offer.starts_at <= NEW.opens_at
		AND (offer.ends_at IS NULL OR offer.ends_at >= NEW.closes_at)
)
BEGIN SELECT RAISE(ABORT, 'group campaign offer audience mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_offer_binding_update`
BEFORE UPDATE ON `group_buy_campaigns`
WHEN NEW.offer_id IS NOT OLD.offer_id OR NEW.product_id IS NOT OLD.product_id
	OR NEW.merchant_id IS NOT OLD.merchant_id OR NEW.audience IS NOT OLD.audience
	OR NEW.runtime_mode IS NOT OLD.runtime_mode
BEGIN SELECT RAISE(ABORT, 'group campaign commercial identity is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_open_binding`
BEFORE UPDATE OF `status` ON `group_buy_campaigns`
WHEN OLD.status = 'DRAFT' AND NEW.status = 'OPEN' AND (
	NOT EXISTS (
		SELECT 1 FROM `commerce_offers` offer
		WHERE offer.id = NEW.offer_id AND offer.product_id = NEW.product_id
			AND offer.merchant_id = NEW.merchant_id AND offer.audience = NEW.audience
			AND offer.runtime_mode = NEW.runtime_mode AND offer.status = 'ACTIVE'
			AND offer.starts_at <= NEW.opens_at
			AND (offer.ends_at IS NULL OR offer.ends_at >= NEW.closes_at)
	)
	OR NOT EXISTS (
		SELECT 1 FROM `group_buy_tiers` tier
		WHERE tier.campaign_id = NEW.id
			AND tier.threshold_boxes = NEW.opening_threshold_boxes
	)
)
BEGIN SELECT RAISE(ABORT, 'group campaign cannot open without an active offer and opening tier'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_status_transition`
BEFORE UPDATE OF `status` ON `group_buy_campaigns`
WHEN NEW.status IS NOT OLD.status AND NOT (
	(OLD.status = 'DRAFT' AND NEW.status IN ('OPEN', 'CANCELLED'))
	OR (OLD.status = 'OPEN' AND NEW.status IN ('LOCKED', 'EXPIRED', 'CANCELLED'))
	OR (OLD.status = 'LOCKED' AND NEW.status IN ('CONVERTED', 'CANCELLED'))
)
BEGIN SELECT RAISE(ABORT, 'invalid group campaign status transition'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_campaigns_terms_immutable`
BEFORE UPDATE ON `group_buy_campaigns`
WHEN OLD.status <> 'DRAFT' AND (
	NEW.title IS NOT OLD.title
	OR NEW.opening_threshold_boxes IS NOT OLD.opening_threshold_boxes
	OR NEW.minimum_commitment_boxes IS NOT OLD.minimum_commitment_boxes
	OR NEW.commitment_increment_boxes IS NOT OLD.commitment_increment_boxes
	OR NEW.maximum_commitment_boxes IS NOT OLD.maximum_commitment_boxes
	OR NEW.opens_at IS NOT OLD.opens_at OR NEW.closes_at IS NOT OLD.closes_at
)
BEGIN SELECT RAISE(ABORT, 'open group campaign terms are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_snapshots_binding_insert`
BEFORE INSERT ON `group_buy_close_snapshots`
WHEN NOT EXISTS (
  SELECT 1
  FROM `group_buy_campaigns` campaign
  JOIN `commerce_offers` offer ON offer.id = campaign.offer_id
    AND offer.product_id = campaign.product_id
    AND offer.merchant_id = campaign.merchant_id
    AND offer.audience = campaign.audience
    AND offer.runtime_mode = campaign.runtime_mode
  JOIN `inventory_balances` inventory ON inventory.product_id = campaign.product_id
    AND inventory.merchant_id = campaign.merchant_id
    AND inventory.warehouse_code = NEW.warehouse_code
  WHERE campaign.id = NEW.campaign_id
    AND campaign.status = 'LOCKED'
    AND campaign.offer_id = NEW.offer_id
    AND campaign.product_id = NEW.product_id
    AND campaign.merchant_id = NEW.merchant_id
    AND campaign.audience = NEW.audience
    AND campaign.runtime_mode = NEW.runtime_mode
    AND NEW.locked_boxes = (
      SELECT COALESCE(SUM(commitment.quantity_boxes), 0)
      FROM group_buy_commitments commitment
      WHERE commitment.campaign_id = campaign.id AND commitment.status = 'ACTIVE'
    )
    AND NEW.locked_boxes >= campaign.opening_threshold_boxes
    AND NEW.selected_tier_threshold_boxes = COALESCE((
      SELECT tier.threshold_boxes FROM group_buy_tiers tier
      WHERE tier.campaign_id = campaign.id AND tier.threshold_boxes <= NEW.locked_boxes
      ORDER BY tier.threshold_boxes DESC, tier.sequence DESC LIMIT 1
    ), campaign.opening_threshold_boxes)
    AND NEW.unit_price_cents = COALESCE((
      SELECT tier.price_per_box_cents FROM group_buy_tiers tier
      WHERE tier.campaign_id = campaign.id AND tier.threshold_boxes <= NEW.locked_boxes
      ORDER BY tier.threshold_boxes DESC, tier.sequence DESC LIMIT 1
    ), offer.price_per_box_cents)
    AND NEW.stock_available_boxes = inventory.available_boxes
    AND ((NEW.status = 'ACCEPTING' AND inventory.available_boxes >= NEW.locked_boxes AND NEW.reason_code IS NULL)
      OR (NEW.status = 'MANUAL_REVIEW' AND inventory.available_boxes < NEW.locked_boxes AND NEW.reason_code = 'INSUFFICIENT_CONFIRMED_STOCK'))
)
BEGIN SELECT RAISE(ABORT, 'group buy snapshot binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_snapshots_no_delete`
BEFORE DELETE ON `group_buy_close_snapshots`
BEGIN SELECT RAISE(ABORT, 'group buy snapshots are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_snapshots_transition`
BEFORE UPDATE ON `group_buy_close_snapshots`
WHEN NEW.id IS NOT OLD.id OR NEW.campaign_id IS NOT OLD.campaign_id
  OR NEW.offer_id IS NOT OLD.offer_id OR NEW.product_id IS NOT OLD.product_id
  OR NEW.merchant_id IS NOT OLD.merchant_id OR NEW.audience IS NOT OLD.audience
  OR NEW.runtime_mode IS NOT OLD.runtime_mode OR NEW.locked_boxes <> OLD.locked_boxes
  OR NEW.selected_tier_threshold_boxes <> OLD.selected_tier_threshold_boxes
  OR NEW.unit_price_cents <> OLD.unit_price_cents
  OR NEW.market_reference_cents <> OLD.market_reference_cents
  OR NEW.stock_available_boxes <> OLD.stock_available_boxes
  OR NEW.warehouse_code IS NOT OLD.warehouse_code
  OR NEW.acceptance_expires_at <> OLD.acceptance_expires_at
  OR NEW.terms_sha256 IS NOT OLD.terms_sha256 OR NEW.created_at <> OLD.created_at
  OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
  OR NOT (
    (OLD.status = 'ACCEPTING' AND NEW.status IN ('READY', 'CONVERTING', 'CANCELLED', 'MANUAL_REVIEW'))
    OR (OLD.status = 'READY' AND NEW.status IN ('CONVERTING', 'CANCELLED', 'MANUAL_REVIEW'))
    OR (OLD.status = 'CONVERTING' AND NEW.status IN ('CONVERTED', 'MANUAL_REVIEW'))
    OR (OLD.status = 'MANUAL_REVIEW' AND NEW.status IN ('ACCEPTING', 'CANCELLED'))
  )
BEGIN SELECT RAISE(ABORT, 'group buy snapshot is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_snapshots_warehouse_merchant_insert`
BEFORE INSERT ON `group_buy_close_snapshots`
WHEN NOT EXISTS (
  SELECT 1 FROM `warehouses` warehouse
  JOIN `merchant_accounts` merchant ON merchant.id = warehouse.merchant_id
  WHERE warehouse.code = NEW.warehouse_code
    AND warehouse.merchant_id = NEW.merchant_id
    AND warehouse.status = 'ACTIVE' AND merchant.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'group buy snapshot warehouse merchant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_commitments_insert_binding`
BEFORE INSERT ON `group_buy_commitments`
WHEN NOT EXISTS (
	SELECT 1
	FROM `group_buy_campaigns` campaign
	JOIN `commerce_offers` offer ON offer.id = campaign.offer_id
		AND offer.product_id = campaign.product_id
		AND offer.merchant_id = campaign.merchant_id
		AND offer.audience = campaign.audience
		AND offer.runtime_mode = campaign.runtime_mode
		AND offer.status = 'ACTIVE'
		AND offer.starts_at <= NEW.created_at
		AND (offer.ends_at IS NULL OR offer.ends_at > NEW.created_at)
	JOIN `purchasing_accounts` account ON account.id = NEW.account_id
	JOIN `purchasing_account_members` membership
		ON membership.account_id = account.id AND membership.member_id = NEW.created_by_member_id
	WHERE campaign.id = NEW.campaign_id
		AND campaign.audience = NEW.audience
		AND account.account_type = NEW.audience AND account.status = 'ACTIVE'
		AND membership.account_type = NEW.audience AND membership.status = 'ACTIVE'
		AND campaign.status = 'OPEN'
		AND NEW.created_at >= campaign.opens_at AND NEW.created_at < campaign.closes_at
		AND NEW.status = 'ACTIVE' AND NEW.withdrawn_at IS NULL
		AND NEW.quantity_boxes BETWEEN campaign.minimum_commitment_boxes AND campaign.maximum_commitment_boxes
		AND (NEW.quantity_boxes - campaign.minimum_commitment_boxes) % campaign.commitment_increment_boxes = 0
)
BEGIN SELECT RAISE(ABORT, 'group commitment account, audience, window or quantity mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_commitments_no_delete`
BEFORE DELETE ON `group_buy_commitments`
BEGIN SELECT RAISE(ABORT, 'group commitments cannot be deleted'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_commitments_transition`
BEFORE UPDATE ON `group_buy_commitments`
WHEN NEW.id IS NOT OLD.id OR NEW.campaign_id IS NOT OLD.campaign_id
  OR NEW.account_id IS NOT OLD.account_id OR NEW.created_by_member_id IS NOT OLD.created_by_member_id
  OR NEW.audience IS NOT OLD.audience OR NEW.created_at <> OLD.created_at
  OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
  OR NEW.last_action_request_id = OLD.last_action_request_id
  OR NOT (
    (NEW.status = 'ACTIVE' AND OLD.status IN ('ACTIVE', 'WITHDRAWN')
      AND NEW.withdrawn_at IS NULL
      AND EXISTS (
        SELECT 1 FROM `group_buy_campaigns` campaign
        JOIN `commerce_offers` offer ON offer.id = campaign.offer_id
          AND offer.product_id = campaign.product_id
          AND offer.merchant_id = campaign.merchant_id
          AND offer.audience = campaign.audience
          AND offer.runtime_mode = campaign.runtime_mode
          AND offer.status = 'ACTIVE'
          AND offer.starts_at <= NEW.updated_at
          AND (offer.ends_at IS NULL OR offer.ends_at > NEW.updated_at)
        JOIN `purchasing_accounts` account ON account.id = NEW.account_id
        JOIN `purchasing_account_members` membership
          ON membership.account_id = account.id
          AND membership.member_id = NEW.created_by_member_id
        WHERE campaign.id = NEW.campaign_id AND campaign.audience = NEW.audience
          AND account.account_type = NEW.audience AND account.status = 'ACTIVE'
          AND membership.account_type = NEW.audience AND membership.status = 'ACTIVE'
          AND campaign.status = 'OPEN'
          AND NEW.updated_at >= campaign.opens_at AND NEW.updated_at < campaign.closes_at
          AND NEW.quantity_boxes BETWEEN campaign.minimum_commitment_boxes AND campaign.maximum_commitment_boxes
          AND (NEW.quantity_boxes - campaign.minimum_commitment_boxes) % campaign.commitment_increment_boxes = 0
      ))
    OR (NEW.status = 'WITHDRAWN' AND OLD.status = 'ACTIVE'
      AND NEW.withdrawn_at = NEW.updated_at
      AND EXISTS (
        SELECT 1 FROM group_buy_campaigns campaign
        WHERE campaign.id = NEW.campaign_id AND campaign.audience = NEW.audience
          AND campaign.status = 'OPEN'
          AND NEW.updated_at >= campaign.opens_at AND NEW.updated_at < campaign.closes_at
      ))
    OR (NEW.status = 'CONVERTED' AND OLD.status = 'ACTIVE'
      AND NEW.withdrawn_at IS NULL AND NEW.last_action_request_id LIKE 'conversion:%'
      AND EXISTS (
        SELECT 1 FROM group_buy_participant_acceptances acceptance
        WHERE acceptance.commitment_id = NEW.id AND acceptance.status = 'CONVERTED'
      ))
    OR (NEW.status = 'EXPIRED' AND OLD.status = 'ACTIVE'
      AND NEW.withdrawn_at IS NULL
      AND (NEW.last_action_request_id LIKE 'terminal:%' OR NEW.last_action_request_id LIKE 'cancelled:%')
      AND EXISTS (
        SELECT 1 FROM group_buy_participant_acceptances acceptance
        WHERE acceptance.commitment_id = NEW.id
          AND acceptance.status IN ('DECLINED', 'EXPIRED', 'CANCELLED')
      ))
  )
BEGIN SELECT RAISE(ABORT, 'invalid group commitment transition'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_conversion_items_binding_insert`
BEFORE INSERT ON `group_buy_conversion_items`
WHEN NOT EXISTS (
  SELECT 1
  FROM `group_buy_participant_acceptances` acceptance
  JOIN `group_buy_close_snapshots` snapshot ON snapshot.id = acceptance.snapshot_id
  WHERE acceptance.id = NEW.acceptance_id
    AND acceptance.snapshot_id = NEW.snapshot_id
    AND acceptance.status = 'ACCEPTED'
    AND snapshot.status = 'CONVERTING'
    AND NEW.quantity_boxes <= acceptance.accepted_quantity_boxes
    AND COALESCE((
      SELECT SUM(existing.quantity_boxes)
      FROM group_buy_conversion_items existing
      WHERE existing.acceptance_id = acceptance.id
    ), 0) + NEW.quantity_boxes <= acceptance.accepted_quantity_boxes
    AND NEW.amount_cents = NEW.quantity_boxes * acceptance.unit_price_cents
)
BEGIN SELECT RAISE(ABORT, 'group buy conversion item binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_conversion_items_no_delete`
BEFORE DELETE ON `group_buy_conversion_items`
BEGIN SELECT RAISE(ABORT, 'group buy conversion items are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_conversion_items_transition`
BEFORE UPDATE ON `group_buy_conversion_items`
WHEN NEW.id IS NOT OLD.id OR NEW.snapshot_id IS NOT OLD.snapshot_id
  OR NEW.acceptance_id IS NOT OLD.acceptance_id OR NEW.sequence <> OLD.sequence
  OR NEW.conversion_key IS NOT OLD.conversion_key
  OR NEW.quantity_boxes <> OLD.quantity_boxes OR NEW.amount_cents <> OLD.amount_cents
  OR NEW.created_at <> OLD.created_at OR NEW.updated_at < OLD.updated_at
  OR NOT (
    (OLD.status = 'PENDING' AND NEW.status = 'QUOTE_CREATED'
      AND OLD.quote_id IS NULL AND NEW.quote_id IS NOT NULL AND NEW.order_id IS NULL
      AND EXISTS (
        SELECT 1 FROM commerce_quotes quote
        JOIN group_buy_participant_acceptances acceptance ON acceptance.id = NEW.acceptance_id
        WHERE quote.id = NEW.quote_id
          AND quote.group_buy_conversion_item_id = NEW.id
          AND quote.member_id = acceptance.member_id
          AND quote.product_id = (SELECT product_id FROM group_buy_close_snapshots WHERE id = NEW.snapshot_id)
          AND quote.quantity = NEW.quantity_boxes
          AND quote.subtotal_cents = NEW.amount_cents
          AND quote.fulfillment = acceptance.fulfillment
          AND quote.status = 'ACTIVE'
      ))
    OR (OLD.status = 'QUOTE_CREATED' AND NEW.status = 'ORDER_CREATED'
      AND NEW.quote_id IS OLD.quote_id AND OLD.order_id IS NULL AND NEW.order_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM commerce_orders orders
        JOIN commerce_quotes quote ON quote.id = orders.quote_id
        JOIN group_buy_participant_acceptances acceptance ON acceptance.id = NEW.acceptance_id
        JOIN group_buy_close_snapshots snapshot ON snapshot.id = NEW.snapshot_id
        WHERE orders.id = NEW.order_id AND orders.quote_id = NEW.quote_id
          AND quote.group_buy_conversion_item_id = NEW.id AND quote.status = 'USED'
          AND orders.member_id = acceptance.member_id
          AND orders.product_id = snapshot.product_id
          AND orders.merchant_id = snapshot.merchant_id
          AND orders.quantity = NEW.quantity_boxes
          AND orders.fulfillment = acceptance.fulfillment
          AND orders.amount_cents = NEW.amount_cents
          AND orders.payment_method IN ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD')
          AND orders.runtime_mode = snapshot.runtime_mode
          AND acceptance.status = 'CONVERTED' AND acceptance.payment_method IN ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD')
          AND snapshot.status = 'CONVERTED'
      ))
    OR (OLD.status IN ('PENDING', 'QUOTE_CREATED') AND NEW.status IN ('CANCELLED', 'MANUAL_REVIEW')
      AND NEW.quote_id IS OLD.quote_id AND NEW.order_id IS NULL)
  )
BEGIN SELECT RAISE(ABORT, 'invalid group buy conversion item transition'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_acceptances_binding_insert`
BEFORE INSERT ON `group_buy_participant_acceptances`
WHEN NOT EXISTS (
  SELECT 1
  FROM `group_buy_close_snapshots` snapshot
  JOIN `group_buy_commitments` commitment ON commitment.campaign_id = snapshot.campaign_id
    AND commitment.id = NEW.commitment_id
    AND commitment.account_id = NEW.account_id
    AND commitment.audience = NEW.audience
    AND commitment.created_by_member_id = NEW.member_id
    AND commitment.status = 'ACTIVE'
  WHERE snapshot.id = NEW.snapshot_id
    AND snapshot.campaign_id = NEW.campaign_id
    AND snapshot.audience = NEW.audience
    AND snapshot.status = 'ACCEPTING'
    AND NEW.committed_quantity_boxes = commitment.quantity_boxes
    AND NEW.unit_price_cents = snapshot.unit_price_cents
    AND NEW.decision_expires_at = snapshot.acceptance_expires_at
    AND (
      (NEW.status = 'PENDING' AND NOT EXISTS (
        SELECT 1 FROM demo_accounts demo
        WHERE demo.member_id = NEW.member_id
          AND demo.fixture_version = 'group-buy-v23-background'
      ))
      OR (NEW.status = 'ACCEPTED' AND snapshot.runtime_mode = 'DEMO'
        AND EXISTS (
          SELECT 1 FROM demo_accounts demo
          WHERE demo.member_id = NEW.member_id
            AND demo.fixture_version = 'group-buy-v23-background'
        )
        AND NEW.accepted_quantity_boxes = NEW.committed_quantity_boxes
        AND NEW.subtotal_cents = NEW.committed_quantity_boxes * NEW.unit_price_cents
        AND NEW.fulfillment IN ('STORAGE', 'PICKUP', 'SHIP')
        AND NEW.payment_method IN ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD'))
    )
)
BEGIN SELECT RAISE(ABORT, 'group buy acceptance binding mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_acceptances_no_delete`
BEFORE DELETE ON `group_buy_participant_acceptances`
BEGIN SELECT RAISE(ABORT, 'group buy acceptances are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_acceptances_transition`
BEFORE UPDATE ON `group_buy_participant_acceptances`
WHEN NEW.id IS NOT OLD.id OR NEW.snapshot_id IS NOT OLD.snapshot_id
  OR NEW.campaign_id IS NOT OLD.campaign_id OR NEW.commitment_id IS NOT OLD.commitment_id
  OR NEW.account_id IS NOT OLD.account_id OR NEW.member_id IS NOT OLD.member_id
  OR NEW.audience IS NOT OLD.audience
  OR NEW.committed_quantity_boxes <> OLD.committed_quantity_boxes
  OR NEW.unit_price_cents <> OLD.unit_price_cents
  OR NEW.decision_expires_at <> OLD.decision_expires_at OR NEW.created_at <> OLD.created_at
  OR NEW.last_action_request_id IS OLD.last_action_request_id
  OR NEW.version <> OLD.version + 1 OR NEW.updated_at < OLD.updated_at
  OR NOT (
    (OLD.status = 'PENDING' AND NEW.status IN ('DECLINED', 'EXPIRED', 'CANCELLED'))
    OR (OLD.status = 'PENDING' AND NEW.status = 'ACCEPTED'
      AND NEW.decided_at IS NOT NULL
      AND NEW.decided_at >= NEW.created_at AND NEW.decided_at < NEW.decision_expires_at
      AND NEW.payment_method IN ('PAYMENTCO', 'AMMOSYNC_CREDIT', 'ACH', 'BANK_TRANSFER', '2A_CARD')
      AND EXISTS (
        SELECT 1 FROM group_buy_campaigns campaign
        JOIN group_buy_close_snapshots snapshot ON snapshot.id = NEW.snapshot_id
          AND snapshot.campaign_id = campaign.id
        WHERE campaign.id = NEW.campaign_id AND campaign.audience = NEW.audience
          AND NEW.accepted_quantity_boxes BETWEEN campaign.minimum_commitment_boxes AND NEW.committed_quantity_boxes
          AND (NEW.accepted_quantity_boxes - campaign.minimum_commitment_boxes) % campaign.commitment_increment_boxes = 0
          AND (campaign.audience <> 'DEALER' OR NEW.fulfillment IN ('PICKUP', 'SHIP'))
          AND ((snapshot.runtime_mode = 'DEMO' AND NEW.payment_input_ref IS NULL)
            OR (snapshot.runtime_mode <> 'DEMO'
              AND NEW.payment_input_ref GLOB 'vaultref:*:*'
              AND length(NEW.payment_input_ref) BETWEEN 18 AND 240))
      ))
    OR (OLD.status = 'ACCEPTED' AND NEW.status = 'CANCELLED'
      AND NOT EXISTS (
        SELECT 1 FROM group_buy_conversion_items item WHERE item.acceptance_id = OLD.id
      ))
    OR (OLD.status = 'ACCEPTED' AND NEW.status = 'CONVERTED'
      AND NEW.accepted_quantity_boxes IS OLD.accepted_quantity_boxes
      AND NEW.subtotal_cents IS OLD.subtotal_cents
      AND NEW.fulfillment IS OLD.fulfillment
      AND NEW.payment_method IS OLD.payment_method
      AND NEW.payment_input_ref IS OLD.payment_input_ref
      AND NEW.decided_at IS OLD.decided_at
      AND COALESCE((
        SELECT SUM(item.quantity_boxes)
        FROM group_buy_conversion_items item
        WHERE item.acceptance_id = OLD.id AND item.status = 'QUOTE_CREATED'
      ), 0) = OLD.accepted_quantity_boxes
      AND NOT EXISTS (
        SELECT 1 FROM group_buy_conversion_items item
        WHERE item.acceptance_id = OLD.id AND item.status <> 'QUOTE_CREATED'
      ))
  )
BEGIN SELECT RAISE(ABORT, 'invalid group buy acceptance transition'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_tiers_insert_draft_only`
BEFORE INSERT ON `group_buy_tiers`
WHEN NOT EXISTS (
	SELECT 1 FROM `group_buy_campaigns` campaign
	WHERE campaign.id = NEW.campaign_id AND campaign.status = 'DRAFT'
)
BEGIN SELECT RAISE(ABORT, 'group buy tiers can only be added while the campaign is a draft'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_tiers_no_delete`
BEFORE DELETE ON `group_buy_tiers`
BEGIN SELECT RAISE(ABORT, 'group buy tiers are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `group_buy_tiers_no_update`
BEFORE UPDATE ON `group_buy_tiers`
BEGIN SELECT RAISE(ABORT, 'group buy tiers are immutable'); END;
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
CREATE TRIGGER `integration_outbox_no_delete`
BEFORE DELETE ON `integration_outbox`
BEGIN SELECT RAISE(ABORT, 'outbox events cannot be deleted'); END;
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
CREATE TRIGGER `integration_outbox_attempt_events_no_delete`
BEFORE DELETE ON `integration_outbox_attempt_events`
BEGIN SELECT RAISE(ABORT, 'outbox attempt evidence is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_outbox_attempt_events_no_update`
BEFORE UPDATE ON `integration_outbox_attempt_events`
BEGIN SELECT RAISE(ABORT, 'outbox attempt evidence is append-only'); END;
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
CREATE TRIGGER `integration_projection_effects_no_delete`
BEFORE DELETE ON `integration_projection_effects`
BEGIN SELECT RAISE(ABORT, 'projection effects are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `integration_projection_effects_no_update`
BEFORE UPDATE ON `integration_projection_effects`
BEGIN SELECT RAISE(ABORT, 'projection effects are immutable'); END;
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
CREATE TRIGGER `integration_webhook_inbox_insert_shape_v18`
BEFORE INSERT ON `integration_webhook_inbox`
WHEN NEW.status <> 'RECEIVED'
  OR NEW.attempt_count <> 0
  OR NEW.last_error_code IS NOT NULL
  OR NEW.processed_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'webhook inbox insert must begin as an unprocessed receipt'); END;
--> statement-breakpoint
CREATE TRIGGER integration_webhook_inbox_no_delete
BEFORE DELETE ON integration_webhook_inbox
BEGIN SELECT RAISE(ABORT, 'webhook evidence cannot be deleted'); END;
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
CREATE TRIGGER integration_webhook_inbox_verified_insert
BEFORE INSERT ON integration_webhook_inbox
WHEN NEW.verification_evidence_sha256 IS NULL
  OR NEW.signature_verified_at IS NULL
BEGIN SELECT RAISE(ABORT, 'webhook signature must be verified before insertion'); END;
--> statement-breakpoint
CREATE TRIGGER `inventory_balances_identity_immutable`
BEFORE UPDATE OF `product_id`, `merchant_id`, `warehouse_code` ON `inventory_balances`
WHEN NEW.product_id IS NOT OLD.product_id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.warehouse_code IS NOT OLD.warehouse_code
BEGIN SELECT RAISE(ABORT, 'inventory provenance is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `inventory_balances_warehouse_merchant_insert`
BEFORE INSERT ON `inventory_balances`
WHEN NOT EXISTS (
  SELECT 1 FROM `warehouses` warehouse
  JOIN `merchant_accounts` merchant ON merchant.id = warehouse.merchant_id
  WHERE warehouse.code = NEW.warehouse_code
    AND warehouse.merchant_id = NEW.merchant_id
    AND warehouse.status = 'ACTIVE' AND merchant.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'inventory warehouse merchant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `inventory_balances_warehouse_merchant_update`
BEFORE UPDATE ON `inventory_balances`
WHEN NOT EXISTS (
  SELECT 1 FROM `warehouses` warehouse
  WHERE warehouse.code = NEW.warehouse_code
    AND warehouse.merchant_id = NEW.merchant_id
)
BEGIN SELECT RAISE(ABORT, 'inventory warehouse merchant mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER `jurisdiction_policy_versions_no_delete`
BEFORE DELETE ON `jurisdiction_policy_versions`
BEGIN SELECT RAISE(ABORT, 'jurisdiction policy versions are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `jurisdiction_policy_versions_no_update`
BEFORE UPDATE ON `jurisdiction_policy_versions`
BEGIN SELECT RAISE(ABORT, 'jurisdiction policy versions are append-only'); END;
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
CREATE TRIGGER `market_checkpoint_events_no_delete`
BEFORE DELETE ON `market_checkpoint_events`
BEGIN SELECT RAISE(ABORT, 'checkpoint events are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_checkpoint_events_no_update`
BEFORE UPDATE ON `market_checkpoint_events`
BEGIN SELECT RAISE(ABORT, 'checkpoint events are append-only'); END;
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
CREATE TRIGGER `market_comparable_class_decisions_no_delete`
BEFORE DELETE ON `market_comparable_class_decisions`
BEGIN SELECT RAISE(ABORT, 'market comparability decisions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_comparable_class_decisions_no_update`
BEFORE UPDATE ON `market_comparable_class_decisions`
BEGIN SELECT RAISE(ABORT, 'market comparability decisions are immutable'); END;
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
CREATE TRIGGER `market_comparable_classes_no_delete`
BEFORE DELETE ON `market_comparable_classes`
BEGIN SELECT RAISE(ABORT, 'market comparable classes are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_comparable_classes_no_update`
BEFORE UPDATE ON `market_comparable_classes`
BEGIN SELECT RAISE(ABORT, 'market comparable classes are immutable'); END;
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
    AND feature.data_mode IN ('SHADOW', 'LIVE', 'PRODUCTION')
    AND offer.data_mode IN ('SHADOW', 'LIVE', 'PRODUCTION')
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
CREATE TRIGGER `market_feature_snapshot_inputs_destination_binding`
BEFORE INSERT ON `market_feature_snapshot_inputs`
WHEN NOT EXISTS (
  SELECT 1
  FROM market_feature_snapshots feature
  JOIN market_normalized_offers offer ON offer.id = NEW.offer_id
  WHERE feature.id = NEW.feature_snapshot_id
    AND feature.scope IN ('US_AZ_DELIVERED_BEFORE_TAX_V1', 'US_NATIONWIDE_DELIVERED_BEFORE_TAX_V1')
    AND offer.destination_state_code = 'AZ'
    AND length(offer.destination_postal_code) BETWEEN 5 AND 20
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
CREATE TRIGGER `market_feature_snapshot_inputs_no_delete`
BEFORE DELETE ON `market_feature_snapshot_inputs`
BEGIN SELECT RAISE(ABORT, 'feature snapshot inputs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_feature_snapshot_inputs_no_update`
BEFORE UPDATE ON `market_feature_snapshot_inputs`
BEGIN SELECT RAISE(ABORT, 'feature snapshot inputs are immutable'); END;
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
CREATE TRIGGER `market_feature_snapshots_no_delete`
BEFORE DELETE ON `market_feature_snapshots`
BEGIN SELECT RAISE(ABORT, 'market feature snapshots are immutable'); END;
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
CREATE TRIGGER `market_fetch_attempts_no_delete`
BEFORE DELETE ON `market_fetch_attempts`
BEGIN SELECT RAISE(ABORT, 'market fetch attempts are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_fetch_attempts_no_update`
BEFORE UPDATE ON `market_fetch_attempts`
BEGIN SELECT RAISE(ABORT, 'market fetch attempts are append-only'); END;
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
CREATE TRIGGER `market_ingestion_failures_no_delete`
BEFORE DELETE ON `market_ingestion_failures`
BEGIN SELECT RAISE(ABORT, 'ingestion failures are append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `market_ingestion_failures_no_update`
BEFORE UPDATE ON `market_ingestion_failures`
BEGIN SELECT RAISE(ABORT, 'ingestion failures are append-only'); END;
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
CREATE TRIGGER `market_ingestion_runs_no_delete`
BEFORE DELETE ON `market_ingestion_runs`
BEGIN SELECT RAISE(ABORT, 'ingestion runs cannot be deleted'); END;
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
CREATE TRIGGER `market_methodology_versions_no_delete`
BEFORE DELETE ON `market_methodology_versions`
BEGIN SELECT RAISE(ABORT, 'market methodology versions are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_methodology_versions_no_update`
BEFORE UPDATE ON `market_methodology_versions`
BEGIN SELECT RAISE(ABORT, 'market methodology versions are immutable'); END;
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
CREATE TRIGGER `market_model_evaluation_inputs_no_delete`
BEFORE DELETE ON `market_model_evaluation_inputs`
BEGIN SELECT RAISE(ABORT, 'market model evaluation inputs are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER `market_model_evaluation_inputs_no_update`
BEFORE UPDATE ON `market_model_evaluation_inputs`
BEGIN SELECT RAISE(ABORT, 'market model evaluation inputs are immutable'); END;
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
CREATE TRIGGER `market_model_evaluations_no_delete`
BEFORE DELETE ON `market_model_evaluations`
BEGIN SELECT RAISE(ABORT, 'market model evaluations are immutable'); END;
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
