import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const root = new URL("../", import.meta.url);

function sqlFor(name) {
  return readFileSync(new URL(`drizzle/${name}`, root), "utf8")
    .replaceAll("--> statement-breakpoint", "");
}

function pre0011Database() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql") && entry < "0011_")
    .sort()) {
    db.exec(sqlFor(name));
  }
  return db;
}

test("0011 upgrades populated D1 parent-child graphs inside one transaction", () => {
  const db = pre0011Database();
  const insertMember = db.prepare(
    "INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)",
  );
  insertMember.run("usr_upgrade", "upgrade@example.test", "Upgrade buyer");
  insertMember.run("usr_upgrade_seller", "seller-upgrade@example.test", "Upgrade seller");

  db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents,
      status, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "quote_upgrade", "usr_upgrade", "federal-ae9ap", "mrc_0001",
    "quote-request-upgrade", 2, "STORAGE", 1428, 2856, 1446,
    "USED", 2_000_000_000, "2026-08-28 05:30:00",
  );
  db.prepare(`
    INSERT INTO commerce_orders (
      id, member_id, quote_id, product_id, merchant_id, client_request_id,
      quantity, fulfillment, amount_cents, status, payment_authorization_ref,
      payment_method, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "order_upgrade", "usr_upgrade", "quote_upgrade", "federal-ae9ap",
    "mrc_0001", "order-request-upgrade", 2, "STORAGE", 2856,
    "ALLOCATED", "sim_auth_upgrade", "PAYMENTCO",
    "2026-08-28 05:30:00", "2026-08-28 05:31:00",
  );
  db.prepare(`
    INSERT INTO payment_events (
      id, order_id, member_id, merchant_id, event_type, amount_cents,
      provider, provider_reference, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "payment_capture_upgrade", "order_upgrade", "usr_upgrade", "mrc_0001",
    "CAPTURED", 2856, "SIMULATION", "sim_capture_upgrade",
    "2026-08-28 05:31:00",
  );
  db.prepare(`
    INSERT INTO order_allocations (
      id, order_id, member_id, product_id, quantity, allocation_type,
      warehouse_code, state, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "allocation_upgrade", "order_upgrade", "usr_upgrade", "federal-ae9ap",
    2, "STORAGE", "FP-AZ-01", "ALLOCATED", "2026-08-28 05:31:00",
  );
  db.prepare(`
    INSERT INTO custody_movements (
      id, member_id, product_id, order_id, movement_type, quantity_delta,
      warehouse_code, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "movement_upgrade", "usr_upgrade", "federal-ae9ap", "order_upgrade",
    "PURCHASE_ALLOCATION", 2, "FP-AZ-01", "2026-08-28 05:31:00",
  );
  db.prepare(`
    INSERT INTO value_ledger_entries (
      id, member_id, order_id, dedupe_key, entry_type, bucket,
      amount_delta_cents, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "ledger_upgrade", "usr_upgrade", "order_upgrade", "upgrade-purchase-debit",
    "PURCHASE_DEBIT", "STORE_CREDIT_AVAILABLE", -2856,
    "2026-08-28 05:31:00",
  );

  db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, seller_kind, seller_label,
      product_id, warehouse_code, state_code, quantity_listed,
      quantity_available, ask_unit_price_cents, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "listing_upgrade", "usr_upgrade_seller", "listing-request-upgrade",
    "MEMBER", "Upgrade seller", "federal-ae9ap", "FP-AZ-01", "AZ",
    2, 0, 1500, "SOLD_OUT",
  );
  db.prepare(`
    INSERT INTO exchange_trades (
      id, listing_id, buyer_member_id, client_request_id, product_id,
      warehouse_code, state_code, quantity, unit_price_cents,
      merchandise_subtotal_cents, commission_cents, seller_proceeds_cents,
      total_cents, payment_reference, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "trade_upgrade", "listing_upgrade", "usr_upgrade", "trade-request-upgrade",
    "federal-ae9ap", "FP-AZ-01", "AZ", 2, 1500, 3000, 90, 2910,
    3000, "sim_trade_upgrade", "2026-08-28 05:30:00",
  );
  const insertExchangeMovement = db.prepare(`
    INSERT INTO exchange_custody_movements (
      id, trade_id, member_id, participant_kind, participant_label,
      product_id, warehouse_code, movement_type, quantity_delta
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertExchangeMovement.run(
    "exchange_release_upgrade", "trade_upgrade", "usr_upgrade_seller",
    "MEMBER", "Upgrade seller", "federal-ae9ap", "FP-AZ-01",
    "EXCHANGE_RELEASE", -2,
  );
  insertExchangeMovement.run(
    "exchange_receipt_upgrade", "trade_upgrade", "usr_upgrade",
    "MEMBER", "Upgrade buyer", "federal-ae9ap", "FP-AZ-01",
    "EXCHANGE_RECEIPT", 2,
  );

  db.prepare(`
    INSERT INTO sealed_inventory_lots (
      id, product_id, warehouse_code, manufacturer_lot_code, source_type,
      source_reference, verification_status, declared_boxes, rounds_per_box,
      received_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "lot_upgrade", "federal-ae9ap", "FP-AZ-01", "LOT-UPGRADE",
    "LEGACY_UNVERIFIED", "upgrade-seed", "LEGACY_UNVERIFIED", 2, 50, 1000,
  );
  db.prepare(`
    INSERT INTO custody_accounts (
      id, account_type, warehouse_code, merchant_id
    ) VALUES (?, ?, ?, ?)
  `).run("account_external_upgrade", "EXTERNAL", "FP-AZ-01", null);
  db.prepare(`
    INSERT INTO custody_accounts (
      id, account_type, warehouse_code, merchant_id
    ) VALUES (?, ?, ?, ?)
  `).run("account_merchant_upgrade", "MERCHANT_AVAILABLE", "FP-AZ-01", "mrc_0001");
  db.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id, quantity,
      released_cost_cents, received_cost_cents, correlation_type,
      correlation_id, request_id, evidence_sha256, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "transfer_upgrade", "transfer-upgrade", "lot_upgrade",
    "account_external_upgrade", "account_merchant_upgrade", 2, 0, 2856,
    "DEMO_SEED", "upgrade-seed", "request-upgrade-transfer",
    "a".repeat(64), 1000,
  );

  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(sqlFor("0011_chilly_giant_man.sql"));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  assert.deepEqual(
    { ...db.prepare(`
      SELECT runtime_mode AS runtimeMode, business_date AS businessDate,
        payment_capture_ref AS captureRef
      FROM commerce_orders WHERE id = 'order_upgrade'
    `).get() },
    {
      runtimeMode: "DEMO",
      businessDate: "2026-08-27",
      captureRef: "sim_capture_upgrade",
    },
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM payment_events").get().count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM order_allocations").get().count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM custody_movements").get().count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM value_ledger_entries").get().count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM exchange_custody_movements").get().count, 2);
  assert.equal(
    db.prepare("SELECT business_date AS businessDate FROM exchange_trades WHERE id = 'trade_upgrade'").get().businessDate,
    "2026-08-27",
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM custody_lot_transfers").get().count, 1);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name LIKE '__migration_0011_%'").get().count,
    0,
  );
});
