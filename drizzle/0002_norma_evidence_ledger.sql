CREATE TABLE `intelligence_products` (
	`id` text PRIMARY KEY NOT NULL,
	`manufacturer` text NOT NULL,
	`manufacturer_sku` text NOT NULL,
	`gtin` text NOT NULL,
	`segment` text NOT NULL,
	`family` text NOT NULL,
	`caliber_display` text NOT NULL,
	`load_display` text NOT NULL,
	`use_case` text NOT NULL,
	`raw_description` text NOT NULL,
	`rounds_per_box` integer NOT NULL,
	`boxes_per_case` integer NOT NULL,
	`manufacturer_msrp_cents` integer NOT NULL,
	`reference_label` text NOT NULL,
	`reference_period` text NOT NULL,
	`status` text DEFAULT 'ACTIVE' NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT "intelligence_products_segment" CHECK("intelligence_products"."segment" in ('HANDGUN', 'RIFLE', 'RIMFIRE', 'SHOTSHELL')),
	CONSTRAINT "intelligence_products_pack" CHECK("intelligence_products"."rounds_per_box" between 1 and 10000 and "intelligence_products"."boxes_per_case" between 1 and 10000),
	CONSTRAINT "intelligence_products_gtin_length" CHECK(length("intelligence_products"."gtin") between 8 and 14),
	CONSTRAINT "intelligence_products_msrp" CHECK(typeof("intelligence_products"."manufacturer_msrp_cents") = 'integer' and "intelligence_products"."manufacturer_msrp_cents" > 0),
	CONSTRAINT "intelligence_products_status" CHECK("intelligence_products"."status" in ('ACTIVE', 'INACTIVE'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `intelligence_products_sku_unique` ON `intelligence_products` (`manufacturer`,`manufacturer_sku`);
--> statement-breakpoint
CREATE UNIQUE INDEX `intelligence_products_gtin_unique` ON `intelligence_products` (`gtin`);
--> statement-breakpoint
CREATE INDEX `intelligence_products_segment_status_idx` ON `intelligence_products` (`segment`,`status`);
--> statement-breakpoint
CREATE TABLE `retail_observations` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`observed_at` text NOT NULL,
	`source_id` text NOT NULL,
	`source_name` text NOT NULL,
	`retailer` text NOT NULL,
	`source_url` text NOT NULL,
	`listed_price_cents` integer NOT NULL,
	`shipping_price_cents` integer,
	`pack_rounds` integer NOT NULL,
	`availability` text NOT NULL,
	`evidence_status` text NOT NULL,
	`rights_basis` text NOT NULL,
	`capture_hash` text NOT NULL,
	`confidence_pct` integer NOT NULL,
	`retrieved_at` text NOT NULL,
	`created_at` text DEFAULT CURRENT_TIMESTAMP NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `intelligence_products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "retail_observations_prices" CHECK(typeof("retail_observations"."listed_price_cents") = 'integer' and "retail_observations"."listed_price_cents" > 0 and ("retail_observations"."shipping_price_cents" is null or (typeof("retail_observations"."shipping_price_cents") = 'integer' and "retail_observations"."shipping_price_cents" >= 0))),
	CONSTRAINT "retail_observations_pack" CHECK("retail_observations"."pack_rounds" between 1 and 10000),
	CONSTRAINT "retail_observations_availability" CHECK("retail_observations"."availability" in ('IN_STOCK', 'OUT_OF_STOCK', 'UNKNOWN')),
	CONSTRAINT "retail_observations_evidence_status" CHECK("retail_observations"."evidence_status" in ('OBSERVED_PUBLIC', 'LICENSED_BACKFILL')),
	CONSTRAINT "retail_observations_rights_basis" CHECK("retail_observations"."rights_basis" in ('LICENSED_API', 'AFFILIATE_FEED', 'DIRECT_MERCHANT', 'PARTNER_EXPORT')),
	CONSTRAINT "retail_observations_confidence" CHECK("retail_observations"."confidence_pct" between 0 and 100),
	CONSTRAINT "retail_observations_utc" CHECK(substr("retail_observations"."observed_at", -1, 1) = 'Z' and substr("retail_observations"."retrieved_at", -1, 1) = 'Z')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `retail_observations_capture_unique` ON `retail_observations` (`capture_hash`);
--> statement-breakpoint
CREATE INDEX `retail_observations_product_observed_idx` ON `retail_observations` (`product_id`,`observed_at`);
--> statement-breakpoint
CREATE INDEX `retail_observations_source_observed_idx` ON `retail_observations` (`source_id`,`observed_at`);
--> statement-breakpoint
INSERT INTO `intelligence_products` (`id`, `manufacturer`, `manufacturer_sku`, `gtin`, `segment`, `family`, `caliber_display`, `load_display`, `use_case`, `raw_description`, `rounds_per_box`, `boxes_per_case`, `manufacturer_msrp_cents`, `reference_label`, `reference_period`, `status`) VALUES
  ('norma-10157692', 'Norma', '10157692', '7393923325439', 'RIFLE', 'Gold Target', '.223 Rem', '69 gr', 'Precision target', 'NORMA GLD TARGET 223REM 69GR', 20, 10, 1859, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-601704041', 'Norma', '601704041', '810036152471', 'RIFLE', 'TSX', '5.56 NATO', '70 gr', 'Barrier / hunting', 'NORMA 5.56X45 70GR TSX', 20, 10, 3203, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-10177432', 'Norma', '10177432', '7393923327785', 'RIFLE', 'Gold Target', '.308 Win', '168 gr', 'Precision target', 'NORMA GLD TARGET 308WIN 168GR', 20, 10, 3429, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-10166522', 'Norma', '10166522', '7393923325453', 'RIFLE', 'Gold Target', '6.5 Creedmoor', '143 gr', 'Precision target', 'NORMA GLD TARGET 6.5CM 143GR', 20, 10, 3149, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-20177392', 'Norma', '20177392', '7393923325323', 'RIFLE', 'Whitetail', '.30-06 Sprg', '150 gr', 'Hunting', 'NORMA WHITETAIL 30-06SPR 150GR', 20, 10, 3341, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-601801709', 'Norma', '601801709', '810036152129', 'RIFLE', 'Range & Training', '.300 BLK', '147 gr', 'Supersonic training', 'NORMA R&T 300BLK 147GR', 20, 10, 2149, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-601804287', 'Norma', '601804287', '810036151849', 'RIFLE', 'Range & Training', '.300 BLK', '220 gr', 'Subsonic training', 'NORMA R&T 300BLK 220GR', 20, 10, 2719, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-295540020', 'Norma', '295540020', '810036150415', 'RIFLE', 'Range & Training', '7.62x39', '124 gr', 'Range training', 'NORMA R&T 7.62X39 124GR', 20, 50, 1549, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-620240050', 'Norma', '620240050', '810036150255', 'HANDGUN', 'Range & Training', '9mm Luger', '115 gr', 'Range training', 'NORMA R&T 9MM 115GR', 50, 20, 1569, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-620340050', 'Norma', '620340050', '810036150262', 'HANDGUN', 'Range & Training', '9mm Luger', '124 gr', 'Range training', 'NORMA R&T 9MM 124GR', 50, 20, 1569, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-801907288', 'Norma', '801907288', '810036151788', 'HANDGUN', 'Safeguard', '9mm Luger', '124 gr', 'Defensive', 'NORMA SAFEGUARD 9MM 124GR', 50, 20, 3139, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-804504217', 'Norma', '804504217', '810036151825', 'HANDGUN', 'Range & Training', '.45 ACP', '230 gr', 'Range training', 'NORMA R&T 45ACP 230GR', 50, 20, 3199, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-801105383', 'Norma', '801105383', '810036151702', 'HANDGUN', 'Range & Training', '10mm Auto', '180 gr', 'Range training', 'NORMA R&T 10MM 180GR', 50, 20, 3199, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-620140050', 'Norma', '620140050', '810036150248', 'HANDGUN', 'Range & Training', '.380 ACP', '95 gr', 'Range training', 'NORMA R&T 380ACP 95GR', 50, 20, 2269, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-2425092', 'Norma', '2425092', '4000294250927', 'RIMFIRE', 'TAC-22', '.22 LR', '40 gr', 'Target / training', 'NORMA TAC-22 22LR 40GR', 50, 100, 539, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-1198053275', 'Norma', '1198053275', '8436587336881', 'SHOTSHELL', 'Claystrike', '12 ga · 2¾ in', '#7.5 · 1⅛ oz', 'Clays', 'CLAYSTRIKE 12ga 2.75" #7.5shot 1 1/8oz', 25, 10, 1139, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-1198033420', 'Norma', '1198033420', '843510164396', 'SHOTSHELL', 'Wingstrike Steel', '12 ga · 3 in', '#2 · 1¼ oz', 'Waterfowl', 'WINGSTRIKE STEEL 12ga 3" #2 shot 1 1/4oz', 25, 10, 2113, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE'),
  ('norma-1198043400', 'Norma', '1198043400', '843510164402', 'SHOTSHELL', 'Whitetail', '12 ga · 2¾ in', '00 buck · 9 pellet', 'Buckshot', 'WHITETAIL 12ga 2.75" 00 Buck 9 Pellet', 25, 10, 2569, 'Norma USA 2025 supplied price list', '2025', 'ACTIVE');
