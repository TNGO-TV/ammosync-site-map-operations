ALTER TABLE `commerce_quotes` ADD COLUMN `purchasing_account_id` text REFERENCES `purchasing_accounts`(`id`) ON DELETE restrict;--> statement-breakpoint
ALTER TABLE `commerce_quotes` ADD COLUMN `audience` text CHECK (`audience` is null or `audience` in ('CONSUMER', 'DEALER'));--> statement-breakpoint
ALTER TABLE `commerce_quotes` ADD COLUMN `offer_id` text REFERENCES `commerce_offers`(`id`) ON DELETE restrict;--> statement-breakpoint
CREATE INDEX `commerce_quotes_account_created_idx` ON `commerce_quotes` (`purchasing_account_id`,`created_at`);--> statement-breakpoint

CREATE TRIGGER `commerce_quotes_account_scope_insert`
BEFORE INSERT ON `commerce_quotes`
WHEN NEW.`purchasing_account_id` IS NULL
  OR NEW.`audience` IS NULL
  OR NEW.`offer_id` IS NULL
BEGIN SELECT RAISE(ABORT, 'commerce quote account scope is required'); END;--> statement-breakpoint

CREATE TRIGGER `commerce_quotes_offer_scope_insert`
BEFORE INSERT ON `commerce_quotes`
WHEN NEW.`purchasing_account_id` IS NOT NULL
  AND NEW.`audience` IS NOT NULL
  AND NEW.`offer_id` IS NOT NULL
  AND NOT EXISTS (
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
       ORDER BY tier.`minimum_boxes` DESC
       LIMIT 1
     ), offer.`price_per_box_cents`)
    WHERE account.`id` = NEW.`purchasing_account_id`
      AND account.`status` = 'ACTIVE'
      AND account.`account_type` = NEW.`audience`
  )
BEGIN SELECT RAISE(ABORT, 'commerce quote account or offer is unavailable'); END;--> statement-breakpoint

CREATE TRIGGER `commerce_quotes_signed_scope_insert`
BEFORE INSERT ON `commerce_quotes`
WHEN NEW.`purchasing_account_id` IS NOT NULL
  AND NEW.`audience` IS NOT NULL
  AND NEW.`offer_id` IS NOT NULL
  AND (
    NEW.`signed_payload_json` IS NULL
    OR json_extract(NEW.`signed_payload_json`, '$.version') IS NOT 2
    OR json_extract(NEW.`signed_payload_json`, '$.purchasingAccountId') IS NOT NEW.`purchasing_account_id`
    OR json_extract(NEW.`signed_payload_json`, '$.audience') IS NOT NEW.`audience`
    OR json_extract(NEW.`signed_payload_json`, '$.offerId') IS NOT NEW.`offer_id`
  )
BEGIN SELECT RAISE(ABORT, 'commerce quote scope is not bound to its signed payload'); END;--> statement-breakpoint

CREATE TRIGGER `commerce_quotes_dealer_storage_insert`
BEFORE INSERT ON `commerce_quotes`
WHEN NEW.`purchasing_account_id` IS NOT NULL
  AND NEW.`audience` = 'DEALER'
  AND NEW.`offer_id` IS NOT NULL
  AND NEW.`fulfillment` = 'STORAGE'
BEGIN SELECT RAISE(ABORT, 'dealer storage requires an account-scoped dealer custody rail'); END;--> statement-breakpoint

CREATE TRIGGER `commerce_quotes_account_scope_update`
BEFORE UPDATE OF `purchasing_account_id`, `audience`, `offer_id` ON `commerce_quotes`
BEGIN
  SELECT RAISE(ABORT, 'commerce quote account scope is immutable');
END;
--> statement-breakpoint

CREATE TRIGGER `commerce_orders_dealer_lane_insert`
BEFORE INSERT ON `commerce_orders`
WHEN EXISTS (
  SELECT 1 FROM `commerce_quotes` quote
  WHERE quote.`id` = NEW.`quote_id`
    AND quote.`audience` = 'DEALER'
    AND (NEW.`fulfillment` = 'STORAGE' OR NEW.`payment_method` <> 'PAYMENTCO')
)
BEGIN
  SELECT RAISE(ABORT, 'dealer orders require pickup and the external payment rail');
END;
