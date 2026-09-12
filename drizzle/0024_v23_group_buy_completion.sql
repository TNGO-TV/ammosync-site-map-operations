CREATE TRIGGER `inventory_balances_warehouse_merchant_insert`
BEFORE INSERT ON `inventory_balances`
WHEN NOT EXISTS (
  SELECT 1 FROM `warehouses` warehouse
  JOIN `merchant_accounts` merchant ON merchant.id = warehouse.merchant_id
  WHERE warehouse.code = NEW.warehouse_code
    AND warehouse.merchant_id = NEW.merchant_id
    AND warehouse.status = 'ACTIVE' AND merchant.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'inventory warehouse merchant mismatch'); END;--> statement-breakpoint

CREATE TRIGGER `inventory_balances_warehouse_merchant_update`
BEFORE UPDATE ON `inventory_balances`
WHEN NOT EXISTS (
  SELECT 1 FROM `warehouses` warehouse
  WHERE warehouse.code = NEW.warehouse_code
    AND warehouse.merchant_id = NEW.merchant_id
)
BEGIN SELECT RAISE(ABORT, 'inventory warehouse merchant mismatch'); END;--> statement-breakpoint

CREATE TRIGGER `inventory_balances_identity_immutable`
BEFORE UPDATE OF `product_id`, `merchant_id`, `warehouse_code` ON `inventory_balances`
WHEN NEW.product_id IS NOT OLD.product_id
  OR NEW.merchant_id IS NOT OLD.merchant_id
  OR NEW.warehouse_code IS NOT OLD.warehouse_code
BEGIN SELECT RAISE(ABORT, 'inventory provenance is immutable'); END;--> statement-breakpoint

CREATE TRIGGER `group_buy_snapshots_warehouse_merchant_insert`
BEFORE INSERT ON `group_buy_close_snapshots`
WHEN NOT EXISTS (
  SELECT 1 FROM `warehouses` warehouse
  JOIN `merchant_accounts` merchant ON merchant.id = warehouse.merchant_id
  WHERE warehouse.code = NEW.warehouse_code
    AND warehouse.merchant_id = NEW.merchant_id
    AND warehouse.status = 'ACTIVE' AND merchant.status = 'ACTIVE'
)
BEGIN SELECT RAISE(ABORT, 'group buy snapshot warehouse merchant mismatch'); END;--> statement-breakpoint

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
      AND acceptance.payment_method = 'PAYMENTCO'
  )
BEGIN SELECT RAISE(ABORT, 'group buy quote member or payment mismatch'); END;--> statement-breakpoint

DROP TRIGGER `commerce_quotes_signed_scope_insert`;--> statement-breakpoint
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
        AND json_extract(NEW.`signed_payload_json`, '$.paymentMethod') IS 'PAYMENTCO'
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
            AND acceptance.payment_method = 'PAYMENTCO'
            AND json_extract(NEW.`signed_payload_json`, '$.groupBuySnapshotId') IS snapshot.id
            AND json_extract(NEW.`signed_payload_json`, '$.groupBuyCampaignId') IS snapshot.campaign_id
            AND json_extract(NEW.`signed_payload_json`, '$.groupBuyCommitmentId') IS acceptance.commitment_id
            AND json_extract(NEW.`signed_payload_json`, '$.groupBuyAcceptanceId') IS acceptance.id
            AND json_extract(NEW.`signed_payload_json`, '$.groupBuyTermsSha256') IS snapshot.terms_sha256
        ))
    )
  )
BEGIN SELECT RAISE(ABORT, 'commerce quote signed account scope mismatch'); END;--> statement-breakpoint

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
        AND NEW.payment_method IN ('PAYMENTCO', 'AMMOSYNC_CREDIT'))
      OR
      (quote.group_buy_conversion_item_id IS NOT NULL
        AND NEW.payment_method = 'PAYMENTCO'
        AND json_extract(quote.signed_payload_json, '$.paymentMethod') = 'PAYMENTCO'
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
            AND acceptance.payment_method = 'PAYMENTCO'
            AND snapshot.status = 'CONVERTED'
        ))
    )
)
BEGIN SELECT RAISE(ABORT, 'commerce order does not match active quote'); END;--> statement-breakpoint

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
BEGIN SELECT RAISE(ABORT, 'invalid commerce quote status transition'); END;--> statement-breakpoint

CREATE TRIGGER `commerce_quotes_group_buy_no_delete`
BEFORE DELETE ON `commerce_quotes`
WHEN OLD.group_buy_conversion_item_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'group buy quotes cannot be deleted'); END;--> statement-breakpoint

CREATE TRIGGER `commerce_orders_consume_quote_after_insert`
AFTER INSERT ON `commerce_orders`
BEGIN UPDATE `commerce_quotes` SET status = 'USED' WHERE id = NEW.quote_id AND status = 'ACTIVE'; END;--> statement-breakpoint

CREATE TRIGGER `commerce_quotes_group_buy_item_after_used`
AFTER UPDATE OF `status` ON `commerce_quotes`
WHEN OLD.status = 'ACTIVE' AND NEW.status = 'USED'
  AND NEW.group_buy_conversion_item_id IS NOT NULL
BEGIN UPDATE `group_buy_conversion_items`
  SET order_id = (SELECT id FROM `commerce_orders` WHERE quote_id = NEW.id LIMIT 1),
    status = 'ORDER_CREATED',
    updated_at = MAX(updated_at, CAST(strftime('%s','now') AS INTEGER))
  WHERE id = NEW.group_buy_conversion_item_id AND quote_id = NEW.id AND status = 'QUOTE_CREATED'; END;--> statement-breakpoint

CREATE TRIGGER `commerce_quotes_group_buy_item_after_expiry`
AFTER UPDATE OF `status` ON `commerce_quotes`
WHEN OLD.status = 'ACTIVE' AND NEW.status IN ('EXPIRED', 'CANCELLED')
  AND NEW.group_buy_conversion_item_id IS NOT NULL
BEGIN UPDATE `group_buy_conversion_items`
  SET status = 'MANUAL_REVIEW',
    updated_at = MAX(updated_at, CAST(strftime('%s','now') AS INTEGER))
  WHERE id = NEW.group_buy_conversion_item_id AND quote_id = NEW.id
    AND order_id IS NULL AND status = 'QUOTE_CREATED'; END;--> statement-breakpoint

CREATE TRIGGER `payment_events_order_binding_insert`
BEFORE INSERT ON `payment_events`
WHEN NOT EXISTS (
  SELECT 1 FROM `commerce_orders` orders
  JOIN `merchant_accounts` merchant ON merchant.id = orders.merchant_id
  WHERE orders.id = NEW.order_id
    AND orders.member_id = NEW.member_id
    AND orders.merchant_id = NEW.merchant_id
    AND orders.amount_cents = NEW.amount_cents
    AND (merchant.status = 'ACTIVE' OR NEW.event_type IN ('VOIDED', 'REFUNDED'))
    AND length(trim(NEW.provider)) BETWEEN 2 AND 120
    AND (
      orders.runtime_mode <> 'DEMO'
      OR (orders.payment_method = 'PAYMENTCO' AND NEW.provider = 'SIMULATION')
      OR (orders.payment_method = 'AMMOSYNC_CREDIT' AND NEW.provider = 'AMMOSYNC_CREDIT')
    )
)
BEGIN SELECT RAISE(ABORT, 'payment event does not match order provenance'); END;--> statement-breakpoint

DROP TRIGGER `group_buy_acceptances_transition`;--> statement-breakpoint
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
      AND NEW.payment_method = 'PAYMENTCO'
      AND EXISTS (
        SELECT 1 FROM group_buy_campaigns campaign
        JOIN group_buy_close_snapshots snapshot ON snapshot.id = NEW.snapshot_id
          AND snapshot.campaign_id = campaign.id
        WHERE campaign.id = NEW.campaign_id AND campaign.audience = NEW.audience
          AND NEW.accepted_quantity_boxes BETWEEN campaign.minimum_commitment_boxes AND NEW.committed_quantity_boxes
          AND (NEW.accepted_quantity_boxes - campaign.minimum_commitment_boxes) % campaign.commitment_increment_boxes = 0
          AND (campaign.audience <> 'DEALER' OR NEW.fulfillment = 'PICKUP')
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
BEGIN SELECT RAISE(ABORT, 'invalid group buy acceptance transition'); END;--> statement-breakpoint

DROP TRIGGER `group_buy_acceptance_actions_binding`;--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'group buy acceptance action binding mismatch'); END;--> statement-breakpoint

DROP TRIGGER `group_buy_conversion_items_transition`;--> statement-breakpoint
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
          AND orders.payment_method = 'PAYMENTCO'
          AND orders.runtime_mode = snapshot.runtime_mode
          AND acceptance.status = 'CONVERTED' AND acceptance.payment_method = 'PAYMENTCO'
          AND snapshot.status = 'CONVERTED'
      ))
    OR (OLD.status IN ('PENDING', 'QUOTE_CREATED') AND NEW.status IN ('CANCELLED', 'MANUAL_REVIEW')
      AND NEW.quote_id IS OLD.quote_id AND NEW.order_id IS NULL)
  )
BEGIN SELECT RAISE(ABORT, 'invalid group buy conversion item transition'); END;--> statement-breakpoint
