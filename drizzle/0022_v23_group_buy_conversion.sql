CREATE TABLE `group_buy_close_snapshots` (
  `id` text PRIMARY KEY NOT NULL,
  `campaign_id` text NOT NULL,
  `offer_id` text NOT NULL,
  `product_id` text NOT NULL,
  `merchant_id` text NOT NULL,
  `audience` text NOT NULL,
  `runtime_mode` text NOT NULL,
  `status` text NOT NULL,
  `locked_boxes` integer NOT NULL,
  `selected_tier_threshold_boxes` integer NOT NULL,
  `unit_price_cents` integer NOT NULL,
  `market_reference_cents` integer NOT NULL,
  `stock_available_boxes` integer NOT NULL,
  `warehouse_code` text NOT NULL,
  `acceptance_expires_at` integer NOT NULL,
  `terms_sha256` text NOT NULL,
  `reason_code` text,
  `version` integer DEFAULT 1 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`campaign_id`) REFERENCES `group_buy_campaigns`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`offer_id`) REFERENCES `commerce_offers`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`merchant_id`) REFERENCES `merchant_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`warehouse_code`) REFERENCES `warehouses`(`code`) ON UPDATE no action ON DELETE restrict,
  CONSTRAINT `group_buy_close_snapshots_audience` CHECK (`audience` in ('CONSUMER', 'DEALER')),
  CONSTRAINT `group_buy_close_snapshots_runtime` CHECK (`runtime_mode` in ('DEMO', 'PILOT', 'PRODUCTION')),
  CONSTRAINT `group_buy_close_snapshots_status` CHECK (`status` in ('ACCEPTING', 'READY', 'CONVERTING', 'CONVERTED', 'CANCELLED', 'MANUAL_REVIEW')),
  CONSTRAINT `group_buy_close_snapshots_quantity` CHECK (`locked_boxes` >= 1 and `selected_tier_threshold_boxes` >= 1 and `stock_available_boxes` >= 0),
  CONSTRAINT `group_buy_close_snapshots_money` CHECK (`unit_price_cents` > 0 and `market_reference_cents` > 0),
  CONSTRAINT `group_buy_close_snapshots_hash` CHECK (length(`terms_sha256`) = 64 and `terms_sha256` not glob '*[^0-9a-f]*'),
  CONSTRAINT `group_buy_close_snapshots_time` CHECK (`acceptance_expires_at` > `created_at` and `updated_at` >= `created_at`),
  CONSTRAINT `group_buy_close_snapshots_version` CHECK (`version` >= 1),
  CONSTRAINT `group_buy_close_snapshots_reason` CHECK (`reason_code` is null or length(`reason_code`) between 3 and 80)
);--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_close_snapshots_campaign_unique` ON `group_buy_close_snapshots` (`campaign_id`);--> statement-breakpoint
CREATE INDEX `group_buy_close_snapshots_status_expiry_idx` ON `group_buy_close_snapshots` (`status`,`acceptance_expires_at`);--> statement-breakpoint

CREATE TABLE `group_buy_participant_acceptances` (
  `id` text PRIMARY KEY NOT NULL,
  `snapshot_id` text NOT NULL,
  `campaign_id` text NOT NULL,
  `commitment_id` text NOT NULL,
  `account_id` text NOT NULL,
  `member_id` text NOT NULL,
  `audience` text NOT NULL,
  `committed_quantity_boxes` integer NOT NULL,
  `accepted_quantity_boxes` integer,
  `unit_price_cents` integer NOT NULL,
  `subtotal_cents` integer,
  `fulfillment` text,
  `payment_method` text,
  `payment_input_ref` text,
  `last_action_request_id` text,
  `status` text NOT NULL,
  `decision_expires_at` integer NOT NULL,
  `decided_at` integer,
  `converted_at` integer,
  `version` integer DEFAULT 1 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`snapshot_id`) REFERENCES `group_buy_close_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`campaign_id`) REFERENCES `group_buy_campaigns`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`commitment_id`) REFERENCES `group_buy_commitments`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`account_id`) REFERENCES `purchasing_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
  CONSTRAINT `group_buy_acceptances_audience` CHECK (`audience` in ('CONSUMER', 'DEALER')),
  CONSTRAINT `group_buy_acceptances_quantity` CHECK (`committed_quantity_boxes` >= 1 and (`accepted_quantity_boxes` is null or `accepted_quantity_boxes` between 1 and `committed_quantity_boxes`)),
  CONSTRAINT `group_buy_acceptances_money` CHECK (`unit_price_cents` > 0 and (`subtotal_cents` is null or `subtotal_cents` = `accepted_quantity_boxes` * `unit_price_cents`)),
  CONSTRAINT `group_buy_acceptances_fulfillment` CHECK (`fulfillment` is null or `fulfillment` in ('STORAGE', 'PICKUP')),
  CONSTRAINT `group_buy_acceptances_payment` CHECK (`payment_method` is null or `payment_method` = 'PAYMENTCO'),
  CONSTRAINT `group_buy_acceptances_request` CHECK (`last_action_request_id` is null or length(`last_action_request_id`) between 8 and 128),
  CONSTRAINT `group_buy_acceptances_status` CHECK (`status` in ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'CONVERTED')),
  CONSTRAINT `group_buy_acceptances_shape` CHECK (
    (`status` = 'PENDING' and `accepted_quantity_boxes` is null and `subtotal_cents` is null and `fulfillment` is null and `payment_method` is null and `last_action_request_id` is null and `decided_at` is null and `converted_at` is null)
    or (`status` in ('ACCEPTED', 'CONVERTED') and `accepted_quantity_boxes` is not null and `subtotal_cents` is not null and `fulfillment` is not null and `payment_method` = 'PAYMENTCO' and `last_action_request_id` is not null and `decided_at` is not null and (`status` <> 'CONVERTED' or `converted_at` is not null))
    or (`status` in ('DECLINED', 'EXPIRED', 'CANCELLED') and `accepted_quantity_boxes` is null and `subtotal_cents` is null and `fulfillment` is null and `payment_method` is null and `last_action_request_id` is not null and `decided_at` is not null and `converted_at` is null)
  ),
  CONSTRAINT `group_buy_acceptances_time` CHECK (`decision_expires_at` > `created_at` and `updated_at` >= `created_at` and (`decided_at` is null or `decided_at` between `created_at` and `updated_at`) and (`converted_at` is null or `converted_at` between `decided_at` and `updated_at`)),
  CONSTRAINT `group_buy_acceptances_version` CHECK (`version` >= 1)
);--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_acceptances_commitment_unique` ON `group_buy_participant_acceptances` (`commitment_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_acceptances_snapshot_account_unique` ON `group_buy_participant_acceptances` (`snapshot_id`,`account_id`);--> statement-breakpoint
CREATE INDEX `group_buy_acceptances_snapshot_status_idx` ON `group_buy_participant_acceptances` (`snapshot_id`,`status`,`decision_expires_at`);--> statement-breakpoint
CREATE INDEX `group_buy_acceptances_account_status_idx` ON `group_buy_participant_acceptances` (`account_id`,`status`,`updated_at`);--> statement-breakpoint

CREATE TABLE `group_buy_acceptance_actions` (
  `id` text PRIMARY KEY NOT NULL,
  `acceptance_id` text NOT NULL,
  `snapshot_id` text NOT NULL,
  `campaign_id` text NOT NULL,
  `account_id` text NOT NULL,
  `actor_member_id` text NOT NULL,
  `audience` text NOT NULL,
  `client_request_id` text NOT NULL,
  `action_type` text NOT NULL,
  `payload_sha256` text NOT NULL,
  `result_status` text NOT NULL,
  `created_at` integer NOT NULL,
  FOREIGN KEY (`acceptance_id`) REFERENCES `group_buy_participant_acceptances`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`snapshot_id`) REFERENCES `group_buy_close_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`campaign_id`) REFERENCES `group_buy_campaigns`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`account_id`) REFERENCES `purchasing_accounts`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`actor_member_id`) REFERENCES `team_members`(`id`) ON UPDATE no action ON DELETE restrict,
  CONSTRAINT `group_buy_acceptance_actions_audience` CHECK (`audience` in ('CONSUMER', 'DEALER')),
  CONSTRAINT `group_buy_acceptance_actions_type` CHECK (`action_type` in ('ACCEPT', 'DECLINE', 'CANCEL')),
  CONSTRAINT `group_buy_acceptance_actions_result` CHECK (`result_status` in ('ACCEPTED', 'DECLINED', 'CANCELLED')),
  CONSTRAINT `group_buy_acceptance_actions_shape` CHECK ((`action_type` = 'ACCEPT' and `result_status` = 'ACCEPTED') or (`action_type` = 'DECLINE' and `result_status` = 'DECLINED') or (`action_type` = 'CANCEL' and `result_status` = 'CANCELLED')),
  CONSTRAINT `group_buy_acceptance_actions_request` CHECK (length(`client_request_id`) between 8 and 128),
  CONSTRAINT `group_buy_acceptance_actions_hash` CHECK (length(`payload_sha256`) = 64 and `payload_sha256` not glob '*[^0-9a-f]*'),
  CONSTRAINT `group_buy_acceptance_actions_time` CHECK (`created_at` >= 0)
);--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_acceptance_actions_account_request_unique` ON `group_buy_acceptance_actions` (`account_id`,`client_request_id`);--> statement-breakpoint
CREATE INDEX `group_buy_acceptance_actions_acceptance_created_idx` ON `group_buy_acceptance_actions` (`acceptance_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `group_buy_acceptance_actions_snapshot_created_idx` ON `group_buy_acceptance_actions` (`snapshot_id`,`created_at`);--> statement-breakpoint

CREATE TABLE `group_buy_conversion_items` (
  `id` text PRIMARY KEY NOT NULL,
  `snapshot_id` text NOT NULL,
  `acceptance_id` text NOT NULL,
  `sequence` integer NOT NULL,
  `conversion_key` text NOT NULL,
  `quantity_boxes` integer NOT NULL,
  `amount_cents` integer NOT NULL,
  `quote_id` text,
  `order_id` text,
  `status` text DEFAULT 'PENDING' NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`snapshot_id`) REFERENCES `group_buy_close_snapshots`(`id`) ON UPDATE no action ON DELETE restrict,
  FOREIGN KEY (`acceptance_id`) REFERENCES `group_buy_participant_acceptances`(`id`) ON UPDATE no action ON DELETE restrict,
  CONSTRAINT `group_buy_conversion_items_sequence` CHECK (`sequence` between 1 and 100),
  CONSTRAINT `group_buy_conversion_items_quantity` CHECK (`quantity_boxes` between 1 and 50),
  CONSTRAINT `group_buy_conversion_items_money` CHECK (`amount_cents` > 0),
  CONSTRAINT `group_buy_conversion_items_identity` CHECK (length(`conversion_key`) between 8 and 180),
  CONSTRAINT `group_buy_conversion_items_status` CHECK (`status` in ('PENDING', 'QUOTE_CREATED', 'ORDER_CREATED', 'CANCELLED', 'MANUAL_REVIEW')),
  CONSTRAINT `group_buy_conversion_items_shape` CHECK ((`status` = 'PENDING' and `quote_id` is null and `order_id` is null) or (`status` = 'QUOTE_CREATED' and `quote_id` is not null and `order_id` is null) or (`status` = 'ORDER_CREATED' and `quote_id` is not null and `order_id` is not null) or (`status` in ('CANCELLED', 'MANUAL_REVIEW') and `order_id` is null)),
  CONSTRAINT `group_buy_conversion_items_time` CHECK (`created_at` >= 0 and `updated_at` >= `created_at`)
);--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_conversion_items_acceptance_sequence_unique` ON `group_buy_conversion_items` (`acceptance_id`,`sequence`);--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_conversion_items_conversion_key_unique` ON `group_buy_conversion_items` (`conversion_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_conversion_items_quote_unique` ON `group_buy_conversion_items` (`quote_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `group_buy_conversion_items_order_unique` ON `group_buy_conversion_items` (`order_id`);--> statement-breakpoint
CREATE INDEX `group_buy_conversion_items_snapshot_status_idx` ON `group_buy_conversion_items` (`snapshot_id`,`status`,`updated_at`);--> statement-breakpoint

ALTER TABLE `commerce_quotes` ADD COLUMN `group_buy_conversion_item_id` text REFERENCES `group_buy_conversion_items`(`id`) ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX `commerce_quotes_group_buy_item_unique` ON `commerce_quotes` (`group_buy_conversion_item_id`);--> statement-breakpoint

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
BEGIN SELECT RAISE(ABORT, 'group buy snapshot binding mismatch'); END;--> statement-breakpoint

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
BEGIN SELECT RAISE(ABORT, 'group buy snapshot is immutable'); END;--> statement-breakpoint

CREATE TRIGGER `group_buy_snapshots_no_delete`
BEFORE DELETE ON `group_buy_close_snapshots`
BEGIN SELECT RAISE(ABORT, 'group buy snapshots are append-only'); END;--> statement-breakpoint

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
        AND NEW.fulfillment = CASE NEW.audience WHEN 'DEALER' THEN 'PICKUP' ELSE 'STORAGE' END
        AND NEW.payment_method = 'PAYMENTCO')
    )
)
BEGIN SELECT RAISE(ABORT, 'group buy acceptance binding mismatch'); END;--> statement-breakpoint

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
    (OLD.status = 'PENDING' AND NEW.status IN ('ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED'))
    OR (OLD.status = 'ACCEPTED' AND NEW.status = 'CANCELLED')
    OR (OLD.status = 'ACCEPTED' AND NEW.status = 'CONVERTED'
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

CREATE TRIGGER `group_buy_acceptances_no_delete`
BEFORE DELETE ON `group_buy_participant_acceptances`
BEGIN SELECT RAISE(ABORT, 'group buy acceptances are append-only'); END;--> statement-breakpoint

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
)
BEGIN SELECT RAISE(ABORT, 'group buy acceptance action binding mismatch'); END;--> statement-breakpoint

CREATE TRIGGER `group_buy_acceptance_actions_no_update`
BEFORE UPDATE ON `group_buy_acceptance_actions`
BEGIN SELECT RAISE(ABORT, 'group buy acceptance actions are append-only'); END;--> statement-breakpoint

CREATE TRIGGER `group_buy_acceptance_actions_no_delete`
BEFORE DELETE ON `group_buy_acceptance_actions`
BEGIN SELECT RAISE(ABORT, 'group buy acceptance actions are append-only'); END;--> statement-breakpoint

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
BEGIN SELECT RAISE(ABORT, 'group buy conversion item binding mismatch'); END;--> statement-breakpoint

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
      AND EXISTS (SELECT 1 FROM commerce_quotes quote WHERE quote.id = NEW.quote_id AND quote.group_buy_conversion_item_id = NEW.id))
    OR (OLD.status = 'QUOTE_CREATED' AND NEW.status = 'ORDER_CREATED'
      AND NEW.quote_id IS OLD.quote_id AND OLD.order_id IS NULL AND NEW.order_id IS NOT NULL
      AND EXISTS (SELECT 1 FROM commerce_orders orders WHERE orders.id = NEW.order_id AND orders.quote_id = NEW.quote_id))
    OR (OLD.status IN ('PENDING', 'QUOTE_CREATED') AND NEW.status IN ('CANCELLED', 'MANUAL_REVIEW')
      AND NEW.order_id IS NULL)
  )
BEGIN SELECT RAISE(ABORT, 'invalid group buy conversion item transition'); END;--> statement-breakpoint

CREATE TRIGGER `group_buy_conversion_items_no_delete`
BEFORE DELETE ON `group_buy_conversion_items`
BEGIN SELECT RAISE(ABORT, 'group buy conversion items are append-only'); END;--> statement-breakpoint

DROP TRIGGER `commerce_quotes_offer_scope_insert`;--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'commerce quote account or offer is unavailable'); END;--> statement-breakpoint

DROP TRIGGER `commerce_quotes_signed_scope_insert`;--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_signed_scope_insert`
BEFORE INSERT ON `commerce_quotes`
WHEN NEW.`purchasing_account_id` IS NOT NULL
  AND NEW.`audience` IS NOT NULL
  AND NEW.`offer_id` IS NOT NULL
  AND NOT (
    (NEW.`group_buy_conversion_item_id` IS NULL
      AND json_extract(NEW.`signed_payload_json`, '$.version') IS 2
      AND json_extract(NEW.`signed_payload_json`, '$.purchasingAccountId') IS NEW.`purchasing_account_id`
      AND json_extract(NEW.`signed_payload_json`, '$.audience') IS NEW.`audience`
      AND json_extract(NEW.`signed_payload_json`, '$.offerId') IS NEW.`offer_id`)
    OR
    (NEW.`group_buy_conversion_item_id` IS NOT NULL
      AND json_extract(NEW.`signed_payload_json`, '$.version') IS 3
      AND json_extract(NEW.`signed_payload_json`, '$.purchasingAccountId') IS NEW.`purchasing_account_id`
      AND json_extract(NEW.`signed_payload_json`, '$.audience') IS NEW.`audience`
      AND json_extract(NEW.`signed_payload_json`, '$.offerId') IS NEW.`offer_id`
      AND json_extract(NEW.`signed_payload_json`, '$.groupBuyConversionItemId') IS NEW.`group_buy_conversion_item_id`
      AND EXISTS (
        SELECT 1
        FROM `group_buy_conversion_items` item
        JOIN `group_buy_participant_acceptances` acceptance ON acceptance.id = item.acceptance_id
        JOIN `group_buy_close_snapshots` snapshot ON snapshot.id = item.snapshot_id
        WHERE item.id = NEW.group_buy_conversion_item_id
          AND json_extract(NEW.signed_payload_json, '$.groupBuySnapshotId') IS snapshot.id
          AND json_extract(NEW.signed_payload_json, '$.groupBuyCampaignId') IS snapshot.campaign_id
          AND json_extract(NEW.signed_payload_json, '$.groupBuyCommitmentId') IS acceptance.commitment_id
          AND json_extract(NEW.signed_payload_json, '$.groupBuyAcceptanceId') IS acceptance.id
          AND json_extract(NEW.signed_payload_json, '$.groupBuyTermsSha256') IS snapshot.terms_sha256
      ))
  )
BEGIN SELECT RAISE(ABORT, 'commerce quote scope is not bound to its signed payload'); END;--> statement-breakpoint

DROP TRIGGER `commerce_quotes_account_scope_update`;--> statement-breakpoint
CREATE TRIGGER `commerce_quotes_account_scope_update`
BEFORE UPDATE OF `purchasing_account_id`, `audience`, `offer_id`, `group_buy_conversion_item_id` ON `commerce_quotes`
BEGIN SELECT RAISE(ABORT, 'commerce quote account scope is immutable'); END;--> statement-breakpoint

DROP TRIGGER `group_buy_commitments_transition`;--> statement-breakpoint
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
BEGIN SELECT RAISE(ABORT, 'invalid group commitment transition'); END;--> statement-breakpoint
