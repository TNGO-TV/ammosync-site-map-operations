import { getD1 } from "@/db";

/** Minimum commerce locker so signed-in Buy can list SKUs. No Tervory tables. */

export const BUY_SHELF_SEED = [
  {
    id: "federal-ae9ap",
    manufacturer: "Federal",
    productName: "American Eagle Handgun",
    caliber: "9mm Luger",
    specification: "124 GR · FMJ",
    packSize: 50,
    mpn: "AE9AP",
    offerPriceCents: 1428,
    inventoryBoxes: 284,
    warehouseCode: "FP-AZ-01",
    offer: {
      id: "offer-consumer-federal-ae9ap",
      minimumBoxes: 1,
      quantityIncrementBoxes: 1,
      maximumBoxes: 50,
      displayUnit: "BOX",
      fulfillmentSummary: "Store in vault or warehouse pickup.",
      leadTimeSummary: "Same-desk allocation.",
      tiers: [{ sequence: 1, minimumBoxes: 1, maximumBoxes: 50, quantityIncrementBoxes: 1, pricePerBoxCents: 1428 }],
    },
  },
  {
    id: "winchester-q3131a",
    manufacturer: "Winchester",
    productName: "USA White Box M193",
    caliber: "5.56 NATO",
    specification: "55 GR · FMJ",
    packSize: 20,
    mpn: "Q3131A",
    offerPriceCents: 1084,
    inventoryBoxes: 172,
    warehouseCode: "FP-AZ-01",
    offer: {
      id: "offer-consumer-winchester-q3131a",
      minimumBoxes: 1,
      quantityIncrementBoxes: 1,
      maximumBoxes: 50,
      displayUnit: "BOX",
      fulfillmentSummary: "Store in vault or warehouse pickup.",
      leadTimeSummary: "Same-desk allocation.",
      tiers: [{ sequence: 1, minimumBoxes: 1, maximumBoxes: 50, quantityIncrementBoxes: 1, pricePerBoxCents: 1084 }],
    },
  },
  {
    id: "cci-0030",
    manufacturer: "CCI",
    productName: "Blazer Brass",
    caliber: ".45 Auto",
    specification: "230 GR · FMJ",
    packSize: 50,
    mpn: "0030",
    offerPriceCents: 2490,
    inventoryBoxes: 42,
    warehouseCode: "FP-AZ-01",
    offer: {
      id: "offer-consumer-cci-0030",
      minimumBoxes: 1,
      quantityIncrementBoxes: 1,
      maximumBoxes: 42,
      displayUnit: "BOX",
      fulfillmentSummary: "Store in vault or warehouse pickup.",
      leadTimeSummary: "Same-desk allocation.",
      tiers: [{ sequence: 1, minimumBoxes: 1, maximumBoxes: 42, quantityIncrementBoxes: 1, pricePerBoxCents: 2490 }],
    },
  },
] as const;

export function seedBuyShelf() {
  return BUY_SHELF_SEED.map((product) => ({
    ...product,
    offer: { ...product.offer, tiers: product.offer.tiers.map((tier) => ({ ...tier })) },
  }));
}

function isMissingTable(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error ?? "");
  return /no such table/i.test(text) || /SQLITE_ERROR/i.test(text);
}

export async function ensureCommerceLocker(): Promise<void> {
  const db = getD1();
  const statements = [
    `CREATE TABLE IF NOT EXISTS team_members (
      id TEXT PRIMARY KEY NOT NULL,
      platform_user_id TEXT,
      email TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'CUSTOMER',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS team_members_email_unique ON team_members (email)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS team_members_platform_user_id_unique ON team_members (platform_user_id)`,
    `CREATE TABLE IF NOT EXISTS member_balances (
      member_id TEXT PRIMARY KEY NOT NULL,
      store_credit_available_cents INTEGER NOT NULL DEFAULT 0,
      cash_pending_cents INTEGER NOT NULL DEFAULT 0,
      cash_available_cents INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS purchasing_accounts (
      id TEXT PRIMARY KEY NOT NULL,
      account_type TEXT NOT NULL,
      display_name TEXT NOT NULL,
      state_code TEXT NOT NULL DEFAULT 'AZ',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      verification_basis TEXT NOT NULL DEFAULT 'SELF_SERVICE',
      verified_at INTEGER,
      version INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE TABLE IF NOT EXISTS purchasing_account_members (
      account_id TEXT NOT NULL,
      account_type TEXT NOT NULL,
      member_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'OWNER',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      PRIMARY KEY (account_id, member_id)
    )`,
    `CREATE TABLE IF NOT EXISTS merchant_accounts (
      id TEXT PRIMARY KEY NOT NULL,
      legal_name TEXT NOT NULL,
      platform_role TEXT NOT NULL DEFAULT 'AMMOSYNC_MERCHANT',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS warehouses (
      code TEXT PRIMARY KEY NOT NULL,
      merchant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      state_code TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY NOT NULL,
      manufacturer TEXT NOT NULL,
      product_name TEXT NOT NULL,
      caliber TEXT NOT NULL,
      specification TEXT NOT NULL,
      pack_size INTEGER NOT NULL,
      mpn TEXT NOT NULL,
      tone TEXT NOT NULL DEFAULT 'AMBER',
      offer_price_cents INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS inventory_balances (
      product_id TEXT PRIMARY KEY NOT NULL,
      merchant_id TEXT NOT NULL DEFAULT 'mrc_0001',
      warehouse_code TEXT NOT NULL,
      available_boxes INTEGER NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS commerce_offers (
      id TEXT PRIMARY KEY NOT NULL,
      product_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL DEFAULT 'mrc_0001',
      audience TEXT NOT NULL,
      runtime_mode TEXT NOT NULL DEFAULT 'DEMO',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      price_per_box_cents INTEGER NOT NULL,
      minimum_boxes INTEGER NOT NULL DEFAULT 1,
      quantity_increment_boxes INTEGER NOT NULL DEFAULT 1,
      maximum_boxes INTEGER NOT NULL DEFAULT 50,
      display_unit TEXT NOT NULL DEFAULT 'BOX',
      boxes_per_display_unit INTEGER NOT NULL DEFAULT 1,
      fulfillment_summary TEXT NOT NULL DEFAULT 'Store in vault or warehouse pickup.',
      lead_time_summary TEXT NOT NULL DEFAULT 'Same-desk allocation.',
      starts_at INTEGER NOT NULL DEFAULT 0,
      ends_at INTEGER
    )`,
    `CREATE TABLE IF NOT EXISTS commerce_offer_tiers (
      offer_id TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      minimum_boxes INTEGER NOT NULL,
      maximum_boxes INTEGER,
      quantity_increment_boxes INTEGER NOT NULL DEFAULT 1,
      price_per_box_cents INTEGER NOT NULL,
      PRIMARY KEY (offer_id, sequence)
    )`,
    `CREATE TABLE IF NOT EXISTS market_snapshots (
      id TEXT PRIMARY KEY NOT NULL,
      product_id TEXT NOT NULL,
      index_price_cents INTEGER NOT NULL,
      low_price_cents INTEGER NOT NULL,
      high_price_cents INTEGER NOT NULL,
      previous_index_cents INTEGER NOT NULL,
      source_count INTEGER NOT NULL DEFAULT 3,
      eligible_source_count INTEGER NOT NULL DEFAULT 3,
      confidence_pct INTEGER NOT NULL DEFAULT 80,
      observed_at TEXT NOT NULL,
      method_version TEXT NOT NULL DEFAULT 'seed-v1',
      data_mode TEXT NOT NULL DEFAULT 'SEEDED_DEMO',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS market_outlooks (
      id TEXT PRIMARY KEY NOT NULL,
      product_id TEXT NOT NULL,
      forecast_7d_cents INTEGER NOT NULL,
      forecast_7d_low_cents INTEGER NOT NULL,
      forecast_7d_high_cents INTEGER NOT NULL,
      shortage_7d_pct INTEGER NOT NULL DEFAULT 10,
      confidence_7d_pct INTEGER NOT NULL DEFAULT 70,
      forecast_30d_cents INTEGER NOT NULL,
      forecast_30d_low_cents INTEGER NOT NULL,
      forecast_30d_high_cents INTEGER NOT NULL,
      shortage_30d_pct INTEGER NOT NULL DEFAULT 15,
      confidence_30d_pct INTEGER NOT NULL DEFAULT 65,
      forecast_90d_cents INTEGER NOT NULL,
      forecast_90d_low_cents INTEGER NOT NULL,
      forecast_90d_high_cents INTEGER NOT NULL,
      shortage_90d_pct INTEGER NOT NULL DEFAULT 20,
      confidence_90d_pct INTEGER NOT NULL DEFAULT 60,
      trend TEXT NOT NULL DEFAULT 'STABLE',
      drivers_json TEXT NOT NULL DEFAULT '[]',
      source_health_json TEXT NOT NULL DEFAULT '[]',
      narrative TEXT NOT NULL DEFAULT 'Seeded demo outlook.',
      generated_at TEXT NOT NULL,
      data_cutoff_at TEXT NOT NULL,
      model_version TEXT NOT NULL DEFAULT 'seed-v1',
      data_mode TEXT NOT NULL DEFAULT 'SEEDED_DEMO'
    )`,
  ];

  for (const sql of statements) {
    await db.prepare(sql).run();
  }

  for (const column of ["platform_user_id", "role"]) {
    try {
      await db.prepare(`ALTER TABLE team_members ADD COLUMN ${column} TEXT`).run();
    } catch {
      // Column already exists on this locker.
    }
  }

  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO merchant_accounts (id, legal_name, platform_role, status) VALUES ('mrc_0001', 'Four Peaks LLC', 'AMMOSYNC_MERCHANT', 'ACTIVE')`),
    db.prepare(`INSERT OR IGNORE INTO warehouses (code, merchant_id, name, state_code, status) VALUES ('FP-AZ-01', 'mrc_0001', 'Four Peaks Arizona', 'AZ', 'ACTIVE')`),
    db.prepare(`INSERT OR IGNORE INTO warehouses (code, merchant_id, name, state_code, status) VALUES ('FP-WY-01', 'mrc_0001', 'Four Peaks Wyoming', 'WY', 'ACTIVE')`),
    db.prepare(`INSERT OR IGNORE INTO warehouses (code, merchant_id, name, state_code, status) VALUES ('FP-FL-01', 'mrc_0001', 'Four Peaks Florida', 'FL', 'ACTIVE')`),
    db.prepare(`INSERT OR IGNORE INTO warehouses (code, merchant_id, name, state_code, status) VALUES ('FP-GA-01', 'mrc_0001', 'Four Peaks Georgia', 'GA', 'ACTIVE')`),
    db.prepare(`INSERT OR IGNORE INTO warehouses (code, merchant_id, name, state_code, status) VALUES ('FP-CA-01', 'mrc_0001', 'Four Peaks California', 'CA', 'ACTIVE')`),
    db.prepare(`INSERT OR IGNORE INTO products (id, manufacturer, product_name, caliber, specification, pack_size, mpn, tone, offer_price_cents, status) VALUES ('federal-ae9ap', 'Federal', 'American Eagle Handgun', '9mm Luger', '124 GR · FMJ', 50, 'AE9AP', 'AMBER', 1428, 'ACTIVE')`),
    db.prepare(`INSERT OR IGNORE INTO products (id, manufacturer, product_name, caliber, specification, pack_size, mpn, tone, offer_price_cents, status) VALUES ('winchester-q3131a', 'Winchester', 'USA White Box M193', '5.56 NATO', '55 GR · FMJ', 20, 'Q3131A', 'IVORY', 1084, 'ACTIVE')`),
    db.prepare(`INSERT OR IGNORE INTO products (id, manufacturer, product_name, caliber, specification, pack_size, mpn, tone, offer_price_cents, status) VALUES ('cci-0030', 'CCI', 'Blazer Brass', '.45 Auto', '230 GR · FMJ', 50, '0030', 'GRAPHITE', 2490, 'ACTIVE')`),
    db.prepare(`INSERT OR IGNORE INTO inventory_balances (product_id, merchant_id, warehouse_code, available_boxes) VALUES ('federal-ae9ap', 'mrc_0001', 'FP-AZ-01', 284)`),
    db.prepare(`INSERT OR IGNORE INTO inventory_balances (product_id, merchant_id, warehouse_code, available_boxes) VALUES ('winchester-q3131a', 'mrc_0001', 'FP-AZ-01', 172)`),
    db.prepare(`INSERT OR IGNORE INTO inventory_balances (product_id, merchant_id, warehouse_code, available_boxes) VALUES ('cci-0030', 'mrc_0001', 'FP-AZ-01', 42)`),
    db.prepare(`INSERT OR IGNORE INTO commerce_offers (id, product_id, merchant_id, audience, runtime_mode, status, price_per_box_cents, minimum_boxes, quantity_increment_boxes, maximum_boxes, display_unit, boxes_per_display_unit, starts_at) VALUES ('offer-consumer-federal-ae9ap', 'federal-ae9ap', 'mrc_0001', 'CONSUMER', 'DEMO', 'ACTIVE', 1428, 1, 1, 50, 'BOX', 1, 0)`),
    db.prepare(`INSERT OR IGNORE INTO commerce_offers (id, product_id, merchant_id, audience, runtime_mode, status, price_per_box_cents, minimum_boxes, quantity_increment_boxes, maximum_boxes, display_unit, boxes_per_display_unit, starts_at) VALUES ('offer-consumer-winchester-q3131a', 'winchester-q3131a', 'mrc_0001', 'CONSUMER', 'DEMO', 'ACTIVE', 1084, 1, 1, 50, 'BOX', 1, 0)`),
    db.prepare(`INSERT OR IGNORE INTO commerce_offers (id, product_id, merchant_id, audience, runtime_mode, status, price_per_box_cents, minimum_boxes, quantity_increment_boxes, maximum_boxes, display_unit, boxes_per_display_unit, starts_at) VALUES ('offer-consumer-cci-0030', 'cci-0030', 'mrc_0001', 'CONSUMER', 'DEMO', 'ACTIVE', 2490, 1, 1, 42, 'BOX', 1, 0)`),
    db.prepare(`INSERT OR IGNORE INTO commerce_offer_tiers (offer_id, sequence, minimum_boxes, maximum_boxes, quantity_increment_boxes, price_per_box_cents) VALUES ('offer-consumer-federal-ae9ap', 1, 1, 50, 1, 1428)`),
    db.prepare(`INSERT OR IGNORE INTO commerce_offer_tiers (offer_id, sequence, minimum_boxes, maximum_boxes, quantity_increment_boxes, price_per_box_cents) VALUES ('offer-consumer-winchester-q3131a', 1, 1, 50, 1, 1084)`),
    db.prepare(`INSERT OR IGNORE INTO commerce_offer_tiers (offer_id, sequence, minimum_boxes, maximum_boxes, quantity_increment_boxes, price_per_box_cents) VALUES ('offer-consumer-cci-0030', 1, 1, 42, 1, 2490)`),
    db.prepare(`INSERT OR IGNORE INTO market_snapshots (id, product_id, index_price_cents, low_price_cents, high_price_cents, previous_index_cents, source_count, eligible_source_count, confidence_pct, observed_at, method_version, data_mode) VALUES ('snap-federal-ae9ap', 'federal-ae9ap', 1480, 1320, 1650, 1460, 4, 3, 82, ?, 'seed-v1', 'SEEDED_DEMO')`).bind(now),
    db.prepare(`INSERT OR IGNORE INTO market_snapshots (id, product_id, index_price_cents, low_price_cents, high_price_cents, previous_index_cents, source_count, eligible_source_count, confidence_pct, observed_at, method_version, data_mode) VALUES ('snap-winchester-q3131a', 'winchester-q3131a', 1120, 980, 1280, 1100, 4, 3, 78, ?, 'seed-v1', 'SEEDED_DEMO')`).bind(now),
    db.prepare(`INSERT OR IGNORE INTO market_snapshots (id, product_id, index_price_cents, low_price_cents, high_price_cents, previous_index_cents, source_count, eligible_source_count, confidence_pct, observed_at, method_version, data_mode) VALUES ('snap-cci-0030', 'cci-0030', 2550, 2300, 2800, 2520, 3, 3, 74, ?, 'seed-v1', 'SEEDED_DEMO')`).bind(now),
    db.prepare(`INSERT OR IGNORE INTO market_outlooks (id, product_id, forecast_7d_cents, forecast_7d_low_cents, forecast_7d_high_cents, shortage_7d_pct, confidence_7d_pct, forecast_30d_cents, forecast_30d_low_cents, forecast_30d_high_cents, shortage_30d_pct, confidence_30d_pct, forecast_90d_cents, forecast_90d_low_cents, forecast_90d_high_cents, shortage_90d_pct, confidence_90d_pct, trend, drivers_json, source_health_json, narrative, generated_at, data_cutoff_at, model_version, data_mode) VALUES ('out-federal-ae9ap', 'federal-ae9ap', 1480, 1400, 1560, 10, 70, 1500, 1410, 1600, 15, 65, 1520, 1420, 1650, 20, 60, 'STABLE', '[]', '[]', 'Seeded demo outlook.', ?, ?, 'seed-v1', 'SEEDED_DEMO')`).bind(now, now),
    db.prepare(`INSERT OR IGNORE INTO market_outlooks (id, product_id, forecast_7d_cents, forecast_7d_low_cents, forecast_7d_high_cents, shortage_7d_pct, confidence_7d_pct, forecast_30d_cents, forecast_30d_low_cents, forecast_30d_high_cents, shortage_30d_pct, confidence_30d_pct, forecast_90d_cents, forecast_90d_low_cents, forecast_90d_high_cents, shortage_90d_pct, confidence_90d_pct, trend, drivers_json, source_health_json, narrative, generated_at, data_cutoff_at, model_version, data_mode) VALUES ('out-winchester-q3131a', 'winchester-q3131a', 1120, 1040, 1200, 10, 70, 1140, 1050, 1240, 15, 65, 1160, 1060, 1280, 20, 60, 'STABLE', '[]', '[]', 'Seeded demo outlook.', ?, ?, 'seed-v1', 'SEEDED_DEMO')`).bind(now, now),
    db.prepare(`INSERT OR IGNORE INTO market_outlooks (id, product_id, forecast_7d_cents, forecast_7d_low_cents, forecast_7d_high_cents, shortage_7d_pct, confidence_7d_pct, forecast_30d_cents, forecast_30d_low_cents, forecast_30d_high_cents, shortage_30d_pct, confidence_30d_pct, forecast_90d_cents, forecast_90d_low_cents, forecast_90d_high_cents, shortage_90d_pct, confidence_90d_pct, trend, drivers_json, source_health_json, narrative, generated_at, data_cutoff_at, model_version, data_mode) VALUES ('out-cci-0030', 'cci-0030', 2550, 2400, 2700, 10, 70, 2580, 2420, 2750, 15, 65, 2600, 2440, 2800, 20, 60, 'STABLE', '[]', '[]', 'Seeded demo outlook.', ?, ?, 'seed-v1', 'SEEDED_DEMO')`).bind(now, now),
  ]);
}

export async function ensureCommerceLockerSafe(): Promise<void> {
  try {
    await ensureCommerceLocker();
  } catch (error) {
    if (!isMissingTable(error)) {
      // Locker apply failed for a non-schema reason; Buy can still use the in-memory shelf.
      console.error("commerce locker apply failed", error instanceof Error ? error.message : "unknown");
    }
  }
}
