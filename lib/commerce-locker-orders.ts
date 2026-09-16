import { getD1 } from "@/db";
import { MERCHANT_ID, WAREHOUSE_CODE } from "@/lib/commerce";
import { custodyAccountId } from "@/lib/custody-ledger";

const FLAG = "commerce-locker-v2-orders";
const DESK_FLAG = "commerce-locker-v3-desk-tables";

export async function ensurePlaceOrderLocker(): Promise<void> {
  const db = getD1();
  try {
    const ready = await db.prepare("SELECT id FROM locker_bootstrap WHERE id = ?").bind(FLAG).first();
    if (ready) {
      await ensureDeskExtensionTables();
      return;
    }
  } catch {
    await db.prepare("CREATE TABLE IF NOT EXISTS locker_bootstrap (id TEXT PRIMARY KEY NOT NULL, applied_at TEXT DEFAULT CURRENT_TIMESTAMP)").run();
  }

  const statements = [
    `CREATE TABLE IF NOT EXISTS commerce_quotes (
      id TEXT PRIMARY KEY NOT NULL,
      member_id TEXT NOT NULL,
      purchasing_account_id TEXT,
      audience TEXT,
      offer_id TEXT,
      product_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL DEFAULT 'mrc_0001',
      client_request_id TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      fulfillment TEXT NOT NULL,
      unit_price_cents INTEGER NOT NULL,
      subtotal_cents INTEGER NOT NULL,
      market_reference_cents INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      expires_at INTEGER NOT NULL,
      runtime_mode TEXT,
      signed_payload_json TEXT,
      signed_payload_sha256 TEXT,
      signature_sha256 TEXT,
      signing_key_id TEXT,
      signed_at INTEGER,
      eligibility_evidence_sha256 TEXT,
      group_buy_conversion_item_id TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS commerce_orders (
      id TEXT PRIMARY KEY NOT NULL,
      member_id TEXT NOT NULL,
      quote_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL DEFAULT 'mrc_0001',
      client_request_id TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      fulfillment TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      payment_method TEXT,
      runtime_mode TEXT,
      business_date TEXT,
      status TEXT NOT NULL,
      payment_authorization_ref TEXT,
      payment_capture_ref TEXT,
      warehouse_hold_ref TEXT,
      failure_code TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS activity_events (
      id TEXT PRIMARY KEY NOT NULL,
      member_id TEXT NOT NULL,
      dedupe_key TEXT NOT NULL,
      category TEXT NOT NULL,
      detail TEXT NOT NULL,
      state TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS activity_events_dedupe_unique ON activity_events (dedupe_key)`,
    `CREATE TABLE IF NOT EXISTS demo_accounts (
      member_id TEXT PRIMARY KEY NOT NULL,
      seeded_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      fixture_version TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS custody_positions (
      member_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      sealed_boxes INTEGER NOT NULL,
      total_cost_cents INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'AVAILABLE',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      PRIMARY KEY (member_id, product_id)
    )`,
    `CREATE TABLE IF NOT EXISTS custody_movements (
      id TEXT PRIMARY KEY NOT NULL,
      member_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      order_id TEXT,
      movement_type TEXT NOT NULL,
      quantity_delta INTEGER NOT NULL,
      warehouse_code TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS custody_accounts (
      id TEXT PRIMARY KEY NOT NULL,
      account_type TEXT NOT NULL,
      warehouse_code TEXT NOT NULL,
      merchant_id TEXT,
      member_id TEXT,
      entity_type TEXT,
      entity_id TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sealed_inventory_lots (
      id TEXT PRIMARY KEY NOT NULL,
      product_id TEXT NOT NULL,
      warehouse_code TEXT NOT NULL,
      manufacturer_lot_code TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_reference TEXT NOT NULL,
      verification_status TEXT NOT NULL,
      declared_boxes INTEGER NOT NULL,
      rounds_per_box INTEGER NOT NULL,
      evidence_sha256 TEXT,
      received_at INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS custody_lot_transfers (
      id TEXT PRIMARY KEY NOT NULL,
      dedupe_key TEXT NOT NULL,
      lot_id TEXT NOT NULL,
      from_account_id TEXT NOT NULL,
      to_account_id TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      released_cost_cents INTEGER NOT NULL,
      received_cost_cents INTEGER NOT NULL,
      correlation_type TEXT NOT NULL,
      correlation_id TEXT NOT NULL,
      reversal_of_id TEXT,
      request_id TEXT NOT NULL,
      actor_member_id TEXT,
      evidence_sha256 TEXT NOT NULL,
      occurred_at INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS custody_lot_transfers_dedupe_unique ON custody_lot_transfers (dedupe_key)`,
    `CREATE TABLE IF NOT EXISTS payment_events (
      id TEXT PRIMARY KEY NOT NULL,
      order_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      provider TEXT NOT NULL,
      provider_reference TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS order_allocations (
      id TEXT PRIMARY KEY NOT NULL,
      order_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      allocation_type TEXT NOT NULL,
      warehouse_code TEXT NOT NULL,
      state TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS buyback_requests (
      id TEXT PRIMARY KEY NOT NULL,
      member_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      client_request_id TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL,
      indicative_unit_price_cents INTEGER NOT NULL DEFAULT 0,
      indicative_total_cents INTEGER NOT NULL DEFAULT 0,
      offer_unit_price_cents INTEGER,
      offer_total_cents INTEGER,
      offer_expires_at INTEGER,
      status TEXT NOT NULL DEFAULT 'REVIEW_PENDING',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS exchange_listings (
      id TEXT PRIMARY KEY NOT NULL,
      seller_member_id TEXT,
      client_request_id TEXT NOT NULL DEFAULT '',
      source_consignment_id TEXT,
      seller_kind TEXT NOT NULL DEFAULT 'MEMBER',
      seller_label TEXT NOT NULL DEFAULT '',
      product_id TEXT NOT NULL,
      warehouse_code TEXT NOT NULL DEFAULT 'FP-AZ-01',
      state_code TEXT NOT NULL DEFAULT 'AZ',
      quantity_listed INTEGER NOT NULL DEFAULT 0,
      quantity_available INTEGER NOT NULL DEFAULT 0,
      ask_unit_price_cents INTEGER NOT NULL DEFAULT 0,
      commission_bps INTEGER NOT NULL DEFAULT 300,
      verification_status TEXT NOT NULL DEFAULT 'VAULT_VERIFIED',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS dealer_consignments (
      id TEXT PRIMARY KEY NOT NULL,
      submitted_by_member_id TEXT NOT NULL,
      client_request_id TEXT NOT NULL DEFAULT '',
      dealer_display_name TEXT NOT NULL,
      product_id TEXT NOT NULL,
      warehouse_code TEXT NOT NULL DEFAULT 'FP-AZ-01',
      state_code TEXT NOT NULL DEFAULT 'AZ',
      quantity INTEGER NOT NULL,
      ask_unit_price_cents INTEGER NOT NULL,
      status TEXT NOT NULL,
      operations_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS group_buy_campaigns (
      id TEXT PRIMARY KEY NOT NULL,
      audience TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL,
      opening_threshold_boxes INTEGER NOT NULL,
      minimum_commitment_boxes INTEGER NOT NULL,
      commitment_increment_boxes INTEGER NOT NULL,
      maximum_commitment_boxes INTEGER NOT NULL,
      opens_at INTEGER NOT NULL,
      closes_at INTEGER NOT NULL,
      runtime_mode TEXT NOT NULL,
      offer_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS group_buy_tiers (
      campaign_id TEXT NOT NULL,
      sequence INTEGER NOT NULL,
      threshold_boxes INTEGER NOT NULL,
      price_per_box_cents INTEGER NOT NULL,
      PRIMARY KEY (campaign_id, sequence)
    )`,
    `CREATE TABLE IF NOT EXISTS group_buy_commitments (
      id TEXT PRIMARY KEY NOT NULL,
      campaign_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      audience TEXT NOT NULL,
      quantity_boxes INTEGER NOT NULL,
      status TEXT NOT NULL,
      version INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      withdrawn_at INTEGER
    )`,
    `CREATE TABLE IF NOT EXISTS group_buy_close_snapshots (
      id TEXT PRIMARY KEY NOT NULL,
      campaign_id TEXT NOT NULL,
      audience TEXT NOT NULL,
      runtime_mode TEXT NOT NULL,
      status TEXT NOT NULL,
      locked_boxes INTEGER NOT NULL,
      unit_price_cents INTEGER NOT NULL,
      acceptance_expires_at INTEGER,
      reason_code TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS group_buy_participant_acceptances (
      id TEXT PRIMARY KEY NOT NULL,
      snapshot_id TEXT NOT NULL,
      campaign_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      audience TEXT NOT NULL,
      status TEXT NOT NULL,
      committed_quantity_boxes INTEGER NOT NULL,
      accepted_quantity_boxes INTEGER,
      fulfillment TEXT,
      decision_expires_at INTEGER,
      payment_method TEXT,
      commitment_id TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS group_buy_conversion_items (
      id TEXT PRIMARY KEY NOT NULL,
      snapshot_id TEXT NOT NULL,
      acceptance_id TEXT,
      quote_id TEXT,
      order_id TEXT,
      sequence INTEGER,
      status TEXT
    )`,
    `CREATE VIEW IF NOT EXISTS custody_lot_balances AS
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
      HAVING SUM(quantity_delta) <> 0 OR SUM(cost_delta_cents) <> 0`,
  ];

  for (const sql of statements) {
    await db.prepare(sql).run();
  }

  const externalId = custodyAccountId.external(WAREHOUSE_CODE);
  const merchantAccountId = custodyAccountId.merchantAvailable(MERCHANT_ID, WAREHOUSE_CODE);
  const occurredAt = Math.floor(Date.now() / 1000);
  const lots = [
    { productId: "federal-ae9ap", boxes: 284, rounds: 50, mpn: "AE9AP" },
    { productId: "winchester-q3131a", boxes: 172, rounds: 20, mpn: "Q3131A" },
    { productId: "cci-0030", boxes: 42, rounds: 50, mpn: "0030" },
  ];

  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO custody_accounts (id, account_type, warehouse_code) VALUES (?, 'EXTERNAL', ?)`).bind(externalId, WAREHOUSE_CODE),
    db.prepare(`INSERT OR IGNORE INTO custody_accounts (id, account_type, warehouse_code, merchant_id) VALUES (?, 'MERCHANT_AVAILABLE', ?, ?)`).bind(merchantAccountId, WAREHOUSE_CODE, MERCHANT_ID),
    ...lots.flatMap((lot) => {
      const lotId = `lot:demo:merchant:${lot.productId}`;
      const evidence = "a".repeat(64);
      return [
        db.prepare(`INSERT OR IGNORE INTO sealed_inventory_lots (
          id, product_id, warehouse_code, manufacturer_lot_code, source_type,
          source_reference, verification_status, declared_boxes, rounds_per_box, received_at
        ) VALUES (?, ?, ?, ?, 'LEGACY_UNVERIFIED', ?, 'LEGACY_UNVERIFIED', ?, ?, ?)`).bind(
          lotId,
          lot.productId,
          WAREHOUSE_CODE,
          `LEGACY-${lot.mpn}-DEMO-STOCK`,
          `demo-stock-v2:${lot.productId}`,
          lot.boxes,
          lot.rounds,
          occurredAt,
        ),
        db.prepare(`INSERT OR IGNORE INTO custody_lot_transfers (
          id, dedupe_key, lot_id, from_account_id, to_account_id,
          quantity, released_cost_cents, received_cost_cents,
          correlation_type, correlation_id, request_id, evidence_sha256, occurred_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, 'DEMO_SEED', ?, 'demo-lot-stock-v2', ?, ?)`).bind(
          crypto.randomUUID(),
          `demo-lot-stock:${lot.productId}:v2`,
          lotId,
          externalId,
          merchantAccountId,
          lot.boxes,
          lot.productId,
          evidence,
          occurredAt,
        ),
      ];
    }),
    db.prepare("INSERT OR IGNORE INTO locker_bootstrap (id) VALUES (?)").bind(FLAG),
  ]);
  await ensureDeskExtensionTables();
}

async function ensureDeskExtensionTables(): Promise<void> {
  const db = getD1();
  try {
    const ready = await db.prepare("SELECT id FROM locker_bootstrap WHERE id = ?").bind(DESK_FLAG).first();
    if (ready) return;
  } catch {
    await db.prepare("CREATE TABLE IF NOT EXISTS locker_bootstrap (id TEXT PRIMARY KEY NOT NULL, applied_at TEXT DEFAULT CURRENT_TIMESTAMP)").run();
  }
  for (const sql of [
    `CREATE TABLE IF NOT EXISTS member_balances (
      member_id TEXT PRIMARY KEY NOT NULL,
      store_credit_available_cents INTEGER NOT NULL DEFAULT 0,
      cash_pending_cents INTEGER NOT NULL DEFAULT 0,
      cash_available_cents INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS exchange_trades (
      id TEXT PRIMARY KEY NOT NULL,
      listing_id TEXT NOT NULL,
      buyer_member_id TEXT NOT NULL,
      seller_member_id TEXT,
      client_request_id TEXT NOT NULL DEFAULT '',
      product_id TEXT NOT NULL,
      warehouse_code TEXT NOT NULL DEFAULT 'FP-AZ-01',
      state_code TEXT NOT NULL DEFAULT 'AZ',
      quantity INTEGER NOT NULL,
      unit_price_cents INTEGER NOT NULL DEFAULT 0,
      merchandise_subtotal_cents INTEGER NOT NULL DEFAULT 0,
      commission_bps INTEGER NOT NULL DEFAULT 300,
      commission_cents INTEGER NOT NULL DEFAULT 0,
      payment_cost_cents INTEGER NOT NULL DEFAULT 0,
      tax_cents INTEGER NOT NULL DEFAULT 0,
      handling_cents INTEGER NOT NULL DEFAULT 0,
      seller_proceeds_cents INTEGER NOT NULL DEFAULT 0,
      total_cents INTEGER NOT NULL DEFAULT 0,
      runtime_mode TEXT NOT NULL DEFAULT 'DEMO',
      business_date TEXT NOT NULL DEFAULT (date('now')),
      status TEXT NOT NULL DEFAULT 'ALLOCATED',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS dealer_map_claims (
      id TEXT PRIMARY KEY NOT NULL,
      license_id TEXT NOT NULL,
      address_key TEXT NOT NULL,
      claimant_id TEXT NOT NULL,
      claimant_email TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      business_role TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      version INTEGER NOT NULL DEFAULT 0,
      license_number TEXT,
      state_code TEXT,
      business_name TEXT,
      reviewed_at TEXT
    )`,
  ]) {
    try {
      await db.prepare(sql).run();
    } catch {
      // Table already exists on this locker.
    }
  }
  await db.prepare("INSERT OR IGNORE INTO locker_bootstrap (id) VALUES (?)").bind(DESK_FLAG).run();
}
