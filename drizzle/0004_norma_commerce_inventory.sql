INSERT OR IGNORE INTO `products` (
  `id`, `manufacturer`, `product_name`, `caliber`, `specification`, `pack_size`,
  `mpn`, `tone`, `offer_price_cents`, `status`
) VALUES
  ('norma-620340050', 'Norma', 'Range & Training', '9mm Luger', '124 gr FMJ', 50, '620340050', 'AMBER', 1529, 'ACTIVE'),
  ('norma-620240050', 'Norma', 'Range & Training', '9mm Luger', '115 gr FMJ', 50, '620240050', 'IVORY', 1499, 'ACTIVE');
--> statement-breakpoint
INSERT OR IGNORE INTO `inventory_balances` (
  `product_id`, `merchant_id`, `warehouse_code`, `available_boxes`
) VALUES
  ('norma-620340050', 'mrc_0001', 'FP-AZ-01', 360),
  ('norma-620240050', 'mrc_0001', 'FP-AZ-01', 480);
--> statement-breakpoint
INSERT OR IGNORE INTO `market_snapshots` (
  `id`, `product_id`, `index_price_cents`, `low_price_cents`, `high_price_cents`,
  `previous_index_cents`, `source_count`, `eligible_source_count`, `confidence_pct`,
  `observed_at`, `method_version`, `data_mode`
) VALUES
  ('ms-norma-620340050-demo-v1', 'norma-620340050', 1589, 1449, 1749, 1569, 12, 8, 82, '2026-08-23T16:00:00Z', 'exact-sku-seeded-v1', 'SEEDED_DEMO'),
  ('ms-norma-620240050-demo-v1', 'norma-620240050', 1569, 1429, 1719, 1549, 13, 9, 84, '2026-08-23T16:00:00Z', 'exact-sku-seeded-v1', 'SEEDED_DEMO');
--> statement-breakpoint
INSERT OR IGNORE INTO `market_outlooks` (
  `id`, `product_id`,
  `forecast_7d_cents`, `forecast_7d_low_cents`, `forecast_7d_high_cents`, `shortage_7d_pct`, `confidence_7d_pct`,
  `forecast_30d_cents`, `forecast_30d_low_cents`, `forecast_30d_high_cents`, `shortage_30d_pct`, `confidence_30d_pct`,
  `forecast_90d_cents`, `forecast_90d_low_cents`, `forecast_90d_high_cents`, `shortage_90d_pct`, `confidence_90d_pct`,
  `trend`, `drivers_json`, `source_health_json`, `narrative`, `generated_at`, `data_cutoff_at`, `model_version`, `data_mode`
) VALUES
  (
    'mo-norma-620340050-demo-v1', 'norma-620340050',
    1599, 1499, 1719, 14, 78,
    1619, 1459, 1789, 20, 71,
    1649, 1399, 1879, 27, 63,
    'STABLE',
    '[{"label":"Training demand","direction":"UP","evidence":"Illustrative platform-interest fixture"},{"label":"Warehouse depth","direction":"DOWN","evidence":"Illustrative Four Peaks balance remains healthy"},{"label":"Supplier coverage","direction":"NEUTRAL","evidence":"Live manufacturer feed not connected"}]',
    '[{"label":"Identity","value":"Exact Norma SKU + GTIN"},{"label":"Inventory","value":"Seeded demo balance"},{"label":"Retail feeds","value":"Integration pending"}]',
    'The seeded model treats Norma Range & Training 124 gr as stable, with healthy illustrative inventory offsetting steady training demand. This is not a live forecast.',
    '2026-08-23T16:05:00Z', '2026-08-23T16:00:00Z', 'demo-outlook-v1', 'SEEDED_DEMO'
  ),
  (
    'mo-norma-620240050-demo-v1', 'norma-620240050',
    1579, 1479, 1699, 13, 80,
    1599, 1439, 1759, 19, 73,
    1629, 1379, 1849, 26, 65,
    'STABLE',
    '[{"label":"Training demand","direction":"UP","evidence":"Illustrative platform-interest fixture"},{"label":"Warehouse depth","direction":"DOWN","evidence":"Illustrative Four Peaks balance remains healthy"},{"label":"Supplier coverage","direction":"NEUTRAL","evidence":"Live manufacturer feed not connected"}]',
    '[{"label":"Identity","value":"Exact Norma SKU + GTIN"},{"label":"Inventory","value":"Seeded demo balance"},{"label":"Retail feeds","value":"Integration pending"}]',
    'The seeded model treats Norma Range & Training 115 gr as stable. Verified manufacturer and distributor feeds will replace the illustrative availability signal.',
    '2026-08-23T16:05:00Z', '2026-08-23T16:00:00Z', 'demo-outlook-v1', 'SEEDED_DEMO'
  );
