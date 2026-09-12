import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const root = new URL("../", import.meta.url);

function makeDb(options = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrationNames = readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((name) => name.endsWith(".sql") && (!options.beforeV22 || name < "0018_"))
    .sort();
  for (const name of migrationNames) {
    const sql = readFileSync(new URL("drizzle/" + name, root), "utf8").replaceAll("--> statement-breakpoint", "");
    db.exec(sql);
  }
  return db;
}

test("D1 migrations apply cleanly with the complete seeded market fixture", () => {
  const db = makeDb();
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM products").get().count, 5);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM market_outlooks").get().count, 5);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM intelligence_products").get().count, 18);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM retail_observations").get().count, 0);
  assert.equal(db.prepare("SELECT COUNT(DISTINCT manufacturer_sku) AS count FROM intelligence_products").get().count, 18);
  assert.equal(db.prepare("SELECT COUNT(DISTINCT gtin) AS count FROM intelligence_products").get().count, 18);
  assert.equal(
    db.prepare("SELECT legal_name AS legalName FROM merchant_accounts WHERE id = 'mrc_0001'").get().legalName,
    "Four Peaks LLC",
  );
  const norma = db.prepare("SELECT manufacturer, product_name AS productName, mpn FROM products WHERE id = 'norma-620340050'").get();
  assert.equal(norma.manufacturer, "Norma");
  assert.equal(norma.productName, "Range & Training");
  assert.equal(norma.mpn, "620340050");
});

test("Norma evidence ledger excludes confidential cost and rejects non-integer money", () => {
  const db = makeDb();
  const productColumns = db.prepare("PRAGMA table_info(intelligence_products)").all().map((column) => column.name);
  assert.equal(productColumns.some((name) => /dealer|cost|wholesale/i.test(String(name))), false);

  assert.throws(() => db.prepare(`
    INSERT INTO retail_observations (
      id, product_id, observed_at, source_id, source_name, retailer, source_url,
      listed_price_cents, shipping_price_cents, pack_rounds, availability,
      evidence_status, rights_basis, capture_hash, confidence_pct, retrieved_at
    ) VALUES (
      'obs_bad_money', 'norma-620340050', '2026-08-23T12:00:00Z', 'licensed-test',
      'Licensed test', 'Test retailer', 'https://example.test/item', 15.5, 0, 50,
      'IN_STOCK', 'LICENSED_BACKFILL', 'PARTNER_EXPORT', 'hash-bad-money', 90,
      '2026-08-23T12:01:00Z'
    )
  `).run(), /CHECK constraint failed/);
});

test("database constraints reject quote tampering and invalid forecast probability", () => {
  const db = makeDb({ beforeV22: true });
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)").run("usr_alice", "alice@example.test", "Alice");

  assert.throws(() => db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents, expires_at,
      signed_payload_json, signed_payload_sha256, signature_sha256,
      signing_key_id, signed_at, eligibility_evidence_sha256
    ) VALUES ('quote_bad', 'usr_alice', 'federal-ae9ap', 'mrc_0001', 'request_bad', 4,
      'STORAGE', 1428, 9999, 1446, 2000000000, '{}',
      '${"a".repeat(64)}', '${"b".repeat(64)}', 'test-key-v18', 1000, '${"c".repeat(64)}')
  `).run(), /CHECK constraint failed/);

  assert.throws(() => db.prepare(`
    UPDATE market_outlooks SET shortage_7d_pct = 70, shortage_30d_pct = 20
    WHERE product_id = 'federal-ae9ap'
  `).run(), /CHECK constraint failed|market outlooks are immutable/);
});

test("non-Demo orders and trades cannot skip pending provider and custody states", () => {
  const db = makeDb({ beforeV22: true });
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)")
    .run("usr_pilot_buyer", "pilot-buyer@example.test", "Pilot buyer");
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)")
    .run("usr_pilot_seller", "pilot-seller@example.test", "Pilot seller");
  db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents,
      expires_at, runtime_mode, signed_payload_json, signed_payload_sha256,
      signature_sha256, signing_key_id, signed_at, eligibility_evidence_sha256
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PILOT', '{}',
      '${"a".repeat(64)}', '${"b".repeat(64)}', 'test-key-v18', 1000, '${"c".repeat(64)}')
  `).run(
    "quote_pilot_guard", "usr_pilot_buyer", "federal-ae9ap", "mrc_0001",
    "quote-pilot-guard", 2, "STORAGE", 1428, 2856, 1446, 2_000_000_000,
  );
  assert.throws(() => db.prepare(`
    INSERT INTO commerce_orders (
      id, member_id, quote_id, product_id, merchant_id, client_request_id,
      quantity, fulfillment, amount_cents, payment_method, runtime_mode,
      business_date, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "order_pilot_skip", "usr_pilot_buyer", "quote_pilot_guard",
    "federal-ae9ap", "mrc_0001", "order-pilot-skip", 2, "STORAGE", 2856,
    "PAYMENTCO", "PILOT", "2026-08-27", "ALLOCATED",
  ), /non-Demo commerce orders must start pending|missing provider evidence/);

  db.prepare(`
    INSERT INTO commerce_orders (
      id, member_id, quote_id, product_id, merchant_id, client_request_id,
      quantity, fulfillment, amount_cents, payment_method, runtime_mode,
      business_date, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "order_pilot_guard", "usr_pilot_buyer", "quote_pilot_guard",
    "federal-ae9ap", "mrc_0001", "order-pilot-guard", 2, "STORAGE", 2856,
    "PAYMENTCO", "PILOT", "2026-08-27", "PAYMENT_AUTHORIZATION_PENDING",
  );
  assert.throws(() => db.prepare(`
    UPDATE commerce_orders
    SET status = 'AUTHORIZED', payment_authorization_ref = 'auth_pilot_guard'
    WHERE id = 'order_pilot_guard'
  `).run(), /authorization outcome is not atomically projected/);
  assert.throws(() => db.prepare(`
    UPDATE commerce_orders SET status = 'WAREHOUSE_HOLD_PENDING'
    WHERE id = 'order_pilot_guard'
  `).run(), /illegal commerce order status transition|commerce order state is missing provider evidence/);

  db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, seller_kind, seller_label,
      product_id, warehouse_code, state_code, quantity_listed,
      quantity_available, ask_unit_price_cents, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "listing_pilot_guard", "usr_pilot_seller", "listing-pilot-guard",
    "MEMBER", "Pilot seller", "federal-ae9ap", "FP-AZ-01", "AZ",
    2, 2, 1500, "ACTIVE",
  );
  const insertPilotTrade = db.prepare(`
    INSERT INTO exchange_trades (
      id, listing_id, buyer_member_id, client_request_id, product_id,
      warehouse_code, state_code, quantity, unit_price_cents,
      merchandise_subtotal_cents, commission_cents, seller_proceeds_cents,
      total_cents, payment_provider, payment_reference, runtime_mode,
      business_date, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  assert.throws(() => insertPilotTrade.run(
    "trade_pilot_skip", "listing_pilot_guard", "usr_pilot_buyer",
    "trade-pilot-skip", "federal-ae9ap", "FP-AZ-01", "AZ", 2, 1500,
    3000, 90, 2910, 3000, null, null, "PILOT", "2026-08-27", "ALLOCATED",
  ), /non-Demo exchange trades must start processing/);
  insertPilotTrade.run(
    "trade_pilot_guard", "listing_pilot_guard", "usr_pilot_buyer",
    "trade-pilot-guard", "federal-ae9ap", "FP-AZ-01", "AZ", 2, 1500,
    3000, 90, 2910, 3000, null, null, "PILOT", "2026-08-27", "PROCESSING",
  );
  assert.throws(() => db.prepare(`
    UPDATE exchange_trades SET status = 'ALLOCATED'
    WHERE id = 'trade_pilot_guard'
  `).run(), /non-Demo Exchange terminal state lacks capture, compensation, or custody evidence|non-Demo exchange trade terminal state lacks payment or custody evidence|Exchange authorization outcome is not atomically projected/);
});

test("customer ownership and idempotency keys remain isolated", () => {
  const db = makeDb({ beforeV22: true });
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)").run("usr_alice", "alice@example.test", "Alice");
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)").run("usr_bob", "bob@example.test", "Bob");
  const insertQuote = db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents, expires_at,
      signed_payload_json, signed_payload_sha256, signature_sha256,
      signing_key_id, signed_at, eligibility_evidence_sha256
    ) VALUES (?, ?, 'federal-ae9ap', 'mrc_0001', ?, 4, 'STORAGE', 1428, 5712, 1446,
      2000000000, '{}', '${"a".repeat(64)}', '${"b".repeat(64)}',
      'test-key-v18', 1000, '${"c".repeat(64)}')
  `);
  insertQuote.run("quote_alice", "usr_alice", "request_once");

  assert.equal(
    db.prepare("SELECT id FROM commerce_quotes WHERE id = ? AND member_id = ?").get("quote_alice", "usr_bob"),
    undefined,
  );
  assert.throws(
    () => insertQuote.run("quote_duplicate", "usr_alice", "request_once"),
    /UNIQUE constraint failed/,
  );
});

test("buyback operations preserve role, money, custody and balance invariants", () => {
  const db = makeDb();
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)").run("usr_customer", "customer@example.test", "Customer");
  db.prepare("INSERT INTO team_members (id, email, display_name, role) VALUES (?, ?, ?, 'OPERATIONS')").run("usr_ops", "ops@example.test", "Operator");
  assert.equal(db.prepare("SELECT role FROM team_members WHERE id = 'usr_customer'").get().role, "CUSTOMER");
  assert.equal(db.prepare("SELECT role FROM team_members WHERE id = 'usr_ops'").get().role, "OPERATIONS");

  db.prepare(`
    INSERT INTO custody_positions (member_id, product_id, sealed_boxes, total_cost_cents, status)
    VALUES ('usr_customer', 'federal-ae9ap', 10, 14000, 'AVAILABLE')
  `).run();
  db.prepare(`
    INSERT INTO buyback_requests (
      id, member_id, product_id, client_request_id, quantity,
      indicative_unit_price_cents, indicative_total_cents,
      offer_unit_price_cents, offer_total_cents, offer_expires_at,
      reviewed_by_member_id, settlement_method, status
    ) VALUES (
      'buyback_valid', 'usr_customer', 'federal-ae9ap', 'request_buyback', 2,
      1374, 2748, 1374, 2748, 2000000000,
      'usr_ops', 'AMMOSYNC_CREDIT', 'INSPECTION_PENDING'
    )
  `).run();

  assert.throws(() => db.prepare(`
    INSERT INTO buyback_requests (
      id, member_id, product_id, client_request_id, quantity,
      indicative_unit_price_cents, indicative_total_cents, status
    ) VALUES ('buyback_bad', 'usr_customer', 'federal-ae9ap', 'request_bad', 2, 1374, 9999, 'REVIEW_PENDING')
  `).run(), /CHECK constraint failed/);
  assert.throws(() => db.prepare("UPDATE buyback_requests SET status = 'ACCEPTED' WHERE id = 'buyback_valid'").run(), /CHECK constraint failed/);

  db.prepare("INSERT INTO member_balances (member_id, store_credit_available_cents) VALUES ('usr_customer', 2748)").run();
  assert.throws(() => db.prepare("UPDATE member_balances SET cash_available_cents = -1 WHERE member_id = 'usr_customer'").run(), /CHECK constraint failed/);

  db.prepare(`
    INSERT INTO buyback_settlements (
      id, buyback_id, member_id, merchant_id, settlement_method, amount_cents,
      released_cost_cents, cash_delay_days, status, provider, provider_reference
    ) VALUES (
      'settlement_valid', 'buyback_valid', 'usr_customer', 'mrc_0001',
      'AMMOSYNC_CREDIT', 2748, 2800, 14, 'CREDIT_AVAILABLE', 'SIMULATION', 'test-settlement-ref'
    )
  `).run();
  db.prepare(`
    INSERT INTO custody_movements (
      id, member_id, product_id, order_id, buyback_id, movement_type, quantity_delta, warehouse_code
    ) VALUES ('movement_once', 'usr_customer', 'federal-ae9ap', NULL, 'buyback_valid', 'BUYBACK_RELEASE', -2, 'FP-AZ-01')
  `).run();
  db.prepare(`
    INSERT INTO buyback_receipts (
      id, buyback_id, merchant_id, product_id, quantity, warehouse_code, state
    ) VALUES (
      'receipt_once', 'buyback_valid', 'mrc_0001', 'federal-ae9ap', 2, 'FP-AZ-01', 'QUARANTINE'
    )
  `).run();
  assert.equal(
    db.prepare("SELECT quantity FROM buyback_receipts WHERE buyback_id = 'buyback_valid'").get().quantity,
    Math.abs(db.prepare("SELECT quantity_delta AS quantityDelta FROM custody_movements WHERE buyback_id = 'buyback_valid'").get().quantityDelta),
  );
  assert.throws(() => db.prepare(`
    INSERT INTO custody_movements (
      id, member_id, product_id, order_id, buyback_id, movement_type, quantity_delta, warehouse_code
    ) VALUES ('movement_twice', 'usr_customer', 'federal-ae9ap', NULL, 'buyback_valid', 'BUYBACK_RELEASE', -2, 'FP-AZ-01')
  `).run(), /UNIQUE constraint failed/);
  assert.throws(() => db.prepare(`
    INSERT INTO buyback_receipts (
      id, buyback_id, merchant_id, product_id, quantity, warehouse_code, state
    ) VALUES (
      'receipt_twice', 'buyback_valid', 'mrc_0001', 'federal-ae9ap', 2, 'FP-AZ-01', 'QUARANTINE'
    )
  `).run(), /UNIQUE constraint failed/);
});

test("Vault Exchange enforces verified ownership, integer money and the exact 3% commission", () => {
  const db = makeDb();
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)").run("usr_dealer", "dealer@example.test", "Dealer intake");
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)").run("usr_buyer", "buyer@example.test", "Buyer");
  db.prepare(`
    INSERT INTO dealer_consignments (
      id, submitted_by_member_id, client_request_id, dealer_display_name, product_id,
      warehouse_code, state_code, quantity, ask_unit_price_cents, status
    ) VALUES (
      'consignment_valid', 'usr_dealer', 'consignment_request', 'Test Dealer',
      'federal-ae9ap', 'FP-AZ-01', 'AZ', 10, 10000, 'LISTED'
    )
  `).run();
  db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, source_consignment_id, seller_kind,
      seller_label, product_id, warehouse_code, state_code, quantity_listed,
      quantity_available, ask_unit_price_cents, status
    ) VALUES (
      'listing_valid', NULL, 'listing_request', 'consignment_valid', 'DEALER',
      'Test Dealer', 'federal-ae9ap', 'FP-AZ-01', 'AZ', 10, 10, 10000, 'ACTIVE'
    )
  `).run();
  db.prepare(`
    INSERT INTO exchange_trades (
      id, listing_id, buyer_member_id, client_request_id, product_id, warehouse_code,
      state_code, quantity, unit_price_cents, merchandise_subtotal_cents,
      commission_cents, seller_proceeds_cents, total_cents, payment_reference
    ) VALUES (
      'trade_valid', 'listing_valid', 'usr_buyer', 'trade_request', 'federal-ae9ap',
      'FP-AZ-01', 'AZ', 4, 10000, 40000, 1200, 38800, 40000, 'pc_test_exchange_valid'
    )
  `).run();
  const trade = db.prepare(`
    SELECT merchandise_subtotal_cents AS merchandise, commission_cents AS commission,
      seller_proceeds_cents AS proceeds, total_cents AS total
    FROM exchange_trades WHERE id = 'trade_valid'
  `).get();
  assert.equal(trade.merchandise, 40000);
  assert.equal(trade.commission, 1200);
  assert.equal(trade.proceeds, 38800);
  assert.equal(trade.total, 40000);

  assert.throws(() => db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, source_consignment_id, seller_kind,
      seller_label, product_id, warehouse_code, state_code, quantity_listed,
      quantity_available, ask_unit_price_cents, status
    ) VALUES (
      'listing_unbacked', NULL, 'bad_owner', NULL, 'DEALER', 'Unbacked Dealer',
      'federal-ae9ap', 'FP-AZ-01', 'AZ', 2, 2, 10000, 'ACTIVE'
    )
  `).run(), /CHECK constraint failed/);
  assert.throws(() => db.prepare(`
    UPDATE exchange_listings SET quantity_available = 0, status = 'ACTIVE'
    WHERE id = 'listing_valid'
  `).run(), /CHECK constraint failed/);
  assert.throws(() => db.prepare(`
    UPDATE exchange_trades SET commission_cents = 1199 WHERE id = 'trade_valid'
  `).run(), /exchange trade identity is immutable|CHECK constraint failed/);
  assert.throws(() => db.prepare(`
    UPDATE exchange_trades SET total_cents = 40000.5 WHERE id = 'trade_valid'
  `).run(), /exchange trade identity is immutable|CHECK constraint failed/);
});

test("Vault Exchange records one release and one receipt for each allocated trade", () => {
  const db = makeDb();
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)").run("usr_seller", "seller@example.test", "Seller");
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)").run("usr_buyer", "buyer2@example.test", "Buyer");
  db.prepare("INSERT INTO custody_positions (member_id, product_id, sealed_boxes, total_cost_cents) VALUES ('usr_seller', 'federal-ae9ap', 6, 8400)").run();
  db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, source_consignment_id, seller_kind,
      seller_label, product_id, warehouse_code, state_code, quantity_listed,
      quantity_available, ask_unit_price_cents, status
    ) VALUES (
      'member_listing', 'usr_seller', 'member_listing_request', NULL, 'MEMBER',
      'Seller', 'federal-ae9ap', 'FP-AZ-01', 'AZ', 2, 2, 1500, 'ACTIVE'
    )
  `).run();
  db.prepare(`
    INSERT INTO exchange_trades (
      id, listing_id, buyer_member_id, client_request_id, product_id, warehouse_code,
      state_code, quantity, unit_price_cents, merchandise_subtotal_cents,
      commission_cents, seller_proceeds_cents, total_cents, payment_reference
    ) VALUES (
      'member_trade', 'member_listing', 'usr_buyer', 'member_trade_request',
      'federal-ae9ap', 'FP-AZ-01', 'AZ', 2, 1500, 3000, 90, 2910, 3000,
      'pc_test_exchange_member'
    )
  `).run();
  const insertMovement = db.prepare(`
    INSERT INTO exchange_custody_movements (
      id, trade_id, member_id, participant_kind, participant_label,
      product_id, warehouse_code, movement_type, quantity_delta
    ) VALUES (?, 'member_trade', ?, 'MEMBER', ?, 'federal-ae9ap', 'FP-AZ-01', ?, ?)
  `);
  insertMovement.run("release_once", "usr_seller", "Seller", "EXCHANGE_RELEASE", -2);
  insertMovement.run("receipt_once", "usr_buyer", "Buyer", "EXCHANGE_RECEIPT", 2);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM exchange_custody_movements WHERE trade_id = 'member_trade'").get().count, 2);
  assert.equal(db.prepare("SELECT SUM(quantity_delta) AS net FROM exchange_custody_movements WHERE trade_id = 'member_trade'").get().net, 0);
  assert.throws(() => insertMovement.run("release_twice", "usr_seller", "Seller", "EXCHANGE_RELEASE", -2), /UNIQUE constraint failed/);
  assert.throws(() => insertMovement.run("wrong_direction", "usr_buyer", "Buyer", "EXCHANGE_RECEIPT", -2), /CHECK constraint failed/);
});

test("launch integration journals are idempotent and the audit trail is immutable", () => {
  const db = makeDb();
  db.prepare("INSERT INTO team_members (id, email, display_name, role) VALUES (?, ?, ?, 'OPERATIONS')").run("usr_launch_ops", "launch@example.test", "Launch operator");
  db.prepare(`
    INSERT INTO audit_events (
      id, request_id, actor_member_id, actor_type, action, entity_type, entity_id, outcome, detail_json
    ) VALUES (
      'audit_launch_1', '12345678-1234-4234-8234-123456789abc', 'usr_launch_ops',
      'MEMBER', 'LAUNCH_GATE_REVIEWED', 'launch_gate', 'PAYMENTS', 'SUCCEEDED', '{}'
    )
  `).run();
  assert.throws(() => db.prepare("UPDATE audit_events SET outcome = 'FAILED' WHERE id = 'audit_launch_1'").run(), /audit_events_append_only/);
  assert.throws(() => db.prepare("DELETE FROM audit_events WHERE id = 'audit_launch_1'").run(), /audit_events_append_only/);

  const insertOutbox = db.prepare(`
    INSERT INTO integration_outbox (
      id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json
    ) VALUES (?, 'order:launch-1:authorized', 'order', 'launch-1', 'ORDER_AUTHORIZED', '{}')
  `);
  insertOutbox.run("outbox_launch_1");
  assert.throws(() => insertOutbox.run("outbox_launch_2"), /UNIQUE constraint failed/);

  const insertWebhook = db.prepare(`
    INSERT INTO integration_webhook_inbox (
      id, provider_key, external_event_id, event_type, payload_json,
      payload_sha256, verification_evidence_sha256, signature_verified_at
    ) VALUES (?, 'PAYMENTS', 'evt_launch_1', 'payment.authorized', '{}', ?, ?, 100)
  `);
  insertWebhook.run("webhook_launch_1", "a".repeat(64), "c".repeat(64));
  assert.throws(
    () => insertWebhook.run("webhook_launch_2", "b".repeat(64), "d".repeat(64)),
    /UNIQUE constraint failed/,
  );
});

test("a clean daily close requires zero imbalances and immutable evidence", () => {
  const db = makeDb();
  db.prepare("INSERT INTO team_members (id, email, display_name, role) VALUES (?, ?, ?, 'OPERATIONS')").run("usr_close_ops", "close@example.test", "Close operator");
  db.prepare(`
    INSERT INTO daily_reconciliations (
      business_date, status, evidence_sha256, closed_by_member_id, closed_at
    ) VALUES ('2026-08-27', 'CLEAN', ?, 'usr_close_ops', CURRENT_TIMESTAMP)
  `).run("c".repeat(64));
  assert.throws(() => db.prepare(`
    INSERT INTO daily_reconciliations (
      business_date, status, stock_imbalance_count, evidence_sha256, closed_by_member_id, closed_at
    ) VALUES ('2026-08-28', 'CLEAN', 1, ?, 'usr_close_ops', CURRENT_TIMESTAMP)
  `).run("d".repeat(64)), /CHECK constraint failed/);
  for (const [index, column] of [
    "unresolved_command_count",
    "workflow_integrity_exception_count",
    "provider_evidence_mismatch_count",
  ].entries()) {
    assert.throws(() => db.prepare(`
      INSERT INTO daily_reconciliations (
        business_date, status, ${column}, evidence_sha256, closed_by_member_id, closed_at
      ) VALUES (?, 'CLEAN', 1, ?, 'usr_close_ops', CURRENT_TIMESTAMP)
    `).run(`2026-09-0${index + 1}`, "e".repeat(64)), /CHECK constraint failed/);
  }
  assert.throws(() => db.prepare(`
    INSERT INTO daily_reconciliations (
      business_date, status, evidence_sha256, evidence_scope,
      closed_by_member_id, closed_at
    ) VALUES (
      '2026-09-04', 'CLEAN', ?, 'PROVIDER_MATCHED',
      'usr_close_ops', CURRENT_TIMESTAMP
    )
  `).run("f".repeat(64)), /CHECK constraint failed/);
  assert.throws(
    () => db.prepare("UPDATE daily_reconciliations SET evidence_scope = 'PROVIDER_MATCHED' WHERE business_date = '2026-08-27'").run(),
    /closed daily reconciliations are immutable/,
  );
  assert.throws(
    () => db.prepare("DELETE FROM daily_reconciliations WHERE business_date = '2026-08-27'").run(),
    /daily reconciliations cannot be deleted/,
  );
});

test("eligibility evidence is exact-SKU, data-minimized and append-only", () => {
  const db = makeDb();
  db.prepare("INSERT INTO team_members (id, email, display_name, role) VALUES ('usr_policy_ops', 'policy@example.test', 'Policy operator', 'OPERATIONS')").run();
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES ('usr_eligible', 'eligible@example.test', 'Eligible member')").run();
  db.prepare(`
    INSERT INTO jurisdiction_policy_versions (
      version, state_code, approval_evidence_sha256, approved_by_member_id,
      approved_at, effective_at
    ) VALUES ('az-v1', 'AZ', ?, 'usr_policy_ops', 100, 100)
  `).run("a".repeat(64));
  db.prepare(`
    INSERT INTO eligibility_policy_rules (
      policy_version, state_code, capability, product_id, minimum_age_years,
      decision_ttl_seconds, requirements_sha256, approved_by_member_id,
      approved_at, effective_at
    ) VALUES ('az-v1', 'AZ', 'PURCHASE', 'federal-ae9ap', 21, 86400, ?, 'usr_policy_ops', 100, 100)
  `).run("b".repeat(64));
  db.prepare(`
    INSERT INTO policy_acceptances (
      id, member_id, policy_version, client_request_id, document_sha256, accepted_at
    ) VALUES ('accept_1', 'usr_eligible', 'az-v1', 'accept-request-1', ?, 105)
  `).run("c".repeat(64));
  db.prepare(`
    INSERT INTO eligibility_cases (
      id, member_id, client_request_id, policy_version, requested_state_code,
      requested_minimum_age_years, provider_key, created_at
    ) VALUES ('case_1', 'usr_eligible', 'case-request-1', 'az-v1', 'AZ', 21, 'IDV_TEST', 106)
  `).run();
  db.prepare(`
    INSERT INTO eligibility_case_events (
      id, case_id, dedupe_key, status, source_type, provider_reference,
      identity_verified, age_requirement_met, verified_state_code,
      reason_code, evidence_sha256, valid_until, occurred_at
    ) VALUES (
      'event_eligible', 'case_1', 'case:1:eligible', 'ELIGIBLE', 'PROVIDER',
      'idv_ref_opaque', 1, 1, 'AZ', 'VERIFIED', ?, 1000, 110
    )
  `).run("d".repeat(64));
  const decisionSequence = db.prepare("SELECT sequence FROM eligibility_case_events WHERE id = 'event_eligible'").get().sequence;
  db.prepare(`
    INSERT INTO pilot_launch_approvals (
      id, dedupe_key, scope, decision, policy_version, approved_by_member_id,
      approval_evidence_sha256, reason, effective_at
    ) VALUES (
      'launch_1', 'launch:az-v1:pilot', 'ARIZONA_PILOT', 'APPROVED', 'az-v1',
      'usr_policy_ops', ?, 'Controlled pilot approval', 120
    )
  `).run("e".repeat(64));
  db.prepare(`
    INSERT INTO eligibility_authorizations (
      id, action_key, member_id, decision_sequence, launch_approval_id,
      policy_version, state_code, capability, product_id, entity_type,
      entity_id, request_id, inputs_sha256
    ) VALUES (
      'auth_1', 'quote:quote_1:create:purchase', 'usr_eligible', ?, 'launch_1',
      'az-v1', 'AZ', 'PURCHASE', 'federal-ae9ap', 'quote', 'quote_1',
      '12345678-1234-4234-8234-123456789abc', ?
    )
  `).run(decisionSequence, "f".repeat(64));

  assert.throws(() => db.prepare("UPDATE eligibility_case_events SET status = 'REVOKED' WHERE id = 'event_eligible'").run(), /append-only/);
  assert.throws(() => db.prepare("DELETE FROM eligibility_authorizations WHERE id = 'auth_1'").run(), /append-only/);
  assert.throws(() => db.prepare(`
    INSERT INTO eligibility_case_events (
      id, case_id, dedupe_key, status, source_type, provider_reference,
      identity_verified, age_requirement_met, verified_state_code,
      reason_code, evidence_sha256, valid_until, occurred_at
    ) VALUES (
      'event_bad', 'case_1', 'case:1:bad', 'ELIGIBLE', 'PROVIDER',
      'idv_ref_bad', 1, 0, 'AZ', 'VERIFIED', ?, 1000, 111
    )
  `).run("1".repeat(64)), /CHECK constraint failed/);

  const minimizedTables = [
    "eligibility_cases",
    "eligibility_case_events",
    "eligibility_authorizations",
  ];
  const forbidden = /dob|birth|ssn|document_(number|image)|address|biometric|raw_payload|pan|cvv/i;
  for (const table of minimizedTables) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((column) => String(column.name));
    assert.equal(columns.some((column) => forbidden.test(column)), false, `${table} contains a forbidden identity field`);
  }
});

test("sealed lot identity and verification history are exact, chronological and append-only", () => {
  const db = makeDb();
  const evidence = "a".repeat(64);
  assert.throws(() => db.prepare(`
    INSERT INTO sealed_inventory_lots (
      id, product_id, warehouse_code, manufacturer_lot_code, source_type,
      source_reference, verification_status, declared_boxes, rounds_per_box,
      evidence_sha256, received_at
    ) VALUES (
      'lot_bad_pack', 'federal-ae9ap', 'FP-AZ-01', 'BAD-PACK',
      'SUPPLIER_RECEIPT', 'receipt-bad-pack', 'VERIFIED', 10, 20, ?, 100
    )
  `).run(evidence), /pack identity mismatch/);
  assert.throws(() => db.prepare(`
    INSERT INTO sealed_inventory_lots (
      id, product_id, warehouse_code, manufacturer_lot_code, source_type,
      source_reference, verification_status, declared_boxes, rounds_per_box,
      evidence_sha256, received_at
    ) VALUES (
      'lot_bad_evidence', 'federal-ae9ap', 'FP-AZ-01', 'BAD-EVIDENCE',
      'SUPPLIER_RECEIPT', 'receipt-bad-evidence', 'VERIFIED', 10, 50, ?, 100
    )
  `).run("G".repeat(64)), /CHECK constraint failed/);
  db.prepare(`
    INSERT INTO sealed_inventory_lots (
      id, product_id, warehouse_code, manufacturer_lot_code, source_type,
      source_reference, verification_status, declared_boxes, rounds_per_box,
      evidence_sha256, received_at
    ) VALUES (
      'lot_verified', 'federal-ae9ap', 'FP-AZ-01', 'FED-LOT-001',
      'SUPPLIER_RECEIPT', 'receipt-fed-001', 'VERIFIED', 10, 50, ?, 100
    )
  `).run(evidence);
  assert.throws(() => db.prepare("UPDATE sealed_inventory_lots SET declared_boxes = 11 WHERE id = 'lot_verified'").run(), /append-only/);
  assert.throws(() => db.prepare("DELETE FROM sealed_inventory_lots WHERE id = 'lot_verified'").run(), /append-only/);

  const insertEvent = db.prepare(`
    INSERT INTO sealed_inventory_lot_events (
      id, lot_id, dedupe_key, verification_status, source_type,
      evidence_sha256, reason_code, occurred_at
    ) VALUES (?, ?, ?, ?, 'WAREHOUSE', ?, ?, ?)
  `);
  assert.throws(
    () => insertEvent.run("event_early", "lot_verified", "lot:event:early", "QUARANTINED", evidence, "EARLY_EVENT", 99),
    /predates receipt|not monotonic/,
  );
  insertEvent.run("event_quarantine", "lot_verified", "lot:event:quarantine", "QUARANTINED", evidence, "SEAL_REVIEW", 110);
  assert.throws(
    () => insertEvent.run("event_backdated", "lot_verified", "lot:event:backdated", "VERIFIED", evidence, "BACKDATED", 109),
    /not monotonic/,
  );
  insertEvent.run("event_reverified", "lot_verified", "lot:event:reverified", "VERIFIED", evidence, "REVERIFIED", 120);
  assert.throws(
    () => insertEvent.run("event_downgrade", "lot_verified", "lot:event:downgrade", "LEGACY_UNVERIFIED", evidence, "DOWNGRADE", 121),
    /downgraded to legacy/,
  );
  insertEvent.run("event_rejected", "lot_verified", "lot:event:rejected", "REJECTED", evidence, "REJECTED_SEAL", 122);
  assert.throws(
    () => insertEvent.run("event_after_reject", "lot_verified", "lot:event:after-reject", "VERIFIED", evidence, "REOPEN", 123),
    /terminal/,
  );

  db.prepare(`
    INSERT INTO sealed_inventory_lots (
      id, product_id, warehouse_code, manufacturer_lot_code, source_type,
      source_reference, verification_status, declared_boxes, rounds_per_box, received_at
    ) VALUES (
      'lot_legacy', 'federal-ae9ap', 'FP-AZ-01', 'FED-LEGACY-001',
      'LEGACY_UNVERIFIED', 'legacy-fed-001', 'LEGACY_UNVERIFIED', 5, 50, 100
    )
  `).run();
  assert.throws(
    () => insertEvent.run("event_legacy_promote", "lot_legacy", "lot:event:legacy-promote", "VERIFIED", evidence, "PROMOTE", 110),
    /cannot be promoted/,
  );
});

test("custody accounts have one canonical owner and entity binding", () => {
  const db = makeDb();
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES ('usr_lot_owner', 'lot-owner@example.test', 'Lot owner')").run();
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES ('usr_other_owner', 'other-owner@example.test', 'Other owner')").run();
  insertCustodyAccount(db, ["account_external", "EXTERNAL", "FP-AZ-01", null, null, null, null]);
  assert.throws(
    () => insertCustodyAccount(db, ["account_external_duplicate", "EXTERNAL", "FP-AZ-01", null, null, null, null]),
    /UNIQUE constraint failed/,
  );
  assert.throws(
    () => insertCustodyAccount(db, ["account_member_bad", "MEMBER_AVAILABLE", "FP-AZ-01", "mrc_0001", "usr_lot_owner", null, null]),
    /CHECK constraint failed/,
  );
  insertCustodyAccount(db, ["account_member", "MEMBER_AVAILABLE", "FP-AZ-01", null, "usr_lot_owner", null, null]);
  assert.throws(
    () => insertCustodyAccount(db, ["account_member_duplicate", "MEMBER_AVAILABLE", "FP-AZ-01", null, "usr_lot_owner", null, null]),
    /UNIQUE constraint failed/,
  );
  db.prepare(`
    INSERT INTO buyback_requests (
      id, member_id, product_id, client_request_id, quantity,
      indicative_unit_price_cents, indicative_total_cents, status
    ) VALUES (
      'buyback_account_binding', 'usr_lot_owner', 'federal-ae9ap',
      'buyback-account-request', 2, 1000, 2000, 'REVIEW_PENDING'
    )
  `).run();
  assert.throws(
    () => insertCustodyAccount(db, [
      "account_buyback_wrong", "BUYBACK_RESERVED", "FP-AZ-01", null,
      "usr_other_owner", "buyback", "buyback_account_binding",
    ]),
    /entity binding mismatch/,
  );
  insertCustodyAccount(db, [
    "account_buyback", "BUYBACK_RESERVED", "FP-AZ-01", null,
    "usr_lot_owner", "buyback", "buyback_account_binding",
  ]);
  assert.throws(() => db.prepare("UPDATE custody_accounts SET entity_id = 'changed' WHERE id = 'account_buyback'").run(), /append-only/);
  assert.throws(() => db.prepare("DELETE FROM custody_accounts WHERE id = 'account_buyback'").run(), /append-only/);
});

test("lot transfers conserve quantity, consume exact cost and reverse exactly once", () => {
  const db = makeDb();
  const evidence = "b".repeat(64);
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES ('usr_lot_member', 'lot-member@example.test', 'Lot member')").run();
  insertCustodyAccount(db, ["ledger_external", "EXTERNAL", "FP-AZ-01", null, null, null, null]);
  insertCustodyAccount(db, ["ledger_merchant", "MERCHANT_AVAILABLE", "FP-AZ-01", "mrc_0001", null, null, null]);
  insertCustodyAccount(db, ["ledger_member", "MEMBER_AVAILABLE", "FP-AZ-01", null, "usr_lot_member", null, null]);
  insertVerifiedLot(db, "lot_cost", "FED-COST-001", "receipt-fed-cost", 10, 100, evidence);
  insertTransfer(db, {
    id: "transfer_open", dedupe: "transfer:open", lot: "lot_cost",
    from: "ledger_external", to: "ledger_merchant", quantity: 10,
    released: 0, received: 1001, type: "DEMO_SEED", correlation: "seed-cost", occurredAt: 100,
  });
  insertTransfer(db, {
    id: "transfer_partial", dedupe: "transfer:partial", lot: "lot_cost",
    from: "ledger_merchant", to: "ledger_member", quantity: 4,
    released: 400, received: 400, type: "ADJUSTMENT", correlation: "partial-cost", occurredAt: 101,
  });
  const partialMerchantBalance = db.prepare("SELECT sealed_boxes AS boxes, cost_basis_cents AS cost FROM custody_lot_balances WHERE account_id = 'ledger_merchant' AND lot_id = 'lot_cost'").get();
  assert.equal(partialMerchantBalance.boxes, 6);
  assert.equal(partialMerchantBalance.cost, 601);
  assert.throws(() => insertTransfer(db, {
    id: "transfer_wrong_cost", dedupe: "transfer:wrong-cost", lot: "lot_cost",
    from: "ledger_merchant", to: "ledger_member", quantity: 1,
    released: 99, received: 99, type: "ADJUSTMENT", correlation: "wrong-cost", occurredAt: 102,
  }), /release cost is not exact/);
  assert.throws(() => insertTransfer(db, {
    id: "transfer_backdated", dedupe: "transfer:backdated", lot: "lot_cost",
    from: "ledger_merchant", to: "ledger_member", quantity: 1,
    released: 100, received: 100, type: "ADJUSTMENT", correlation: "backdated", occurredAt: 99,
  }), /not monotonic/);
  insertTransfer(db, {
    id: "transfer_final", dedupe: "transfer:final", lot: "lot_cost",
    from: "ledger_merchant", to: "ledger_member", quantity: 6,
    released: 601, received: 601, type: "ADJUSTMENT", correlation: "final-cost", occurredAt: 103,
  });
  assert.equal(db.prepare("SELECT * FROM custody_lot_balances WHERE account_id = 'ledger_merchant' AND lot_id = 'lot_cost'").get(), undefined);
  const finalMemberBalance = db.prepare("SELECT sealed_boxes AS boxes, cost_basis_cents AS cost FROM custody_lot_balances WHERE account_id = 'ledger_member' AND lot_id = 'lot_cost'").get();
  assert.equal(finalMemberBalance.boxes, 10);
  assert.equal(finalMemberBalance.cost, 1001);
  assert.throws(() => db.prepare("UPDATE custody_lot_transfers SET quantity = 9 WHERE id = 'transfer_open'").run(), /append-only/);

  insertVerifiedLot(db, "lot_reversal", "FED-REV-001", "receipt-fed-reversal", 5, 200, evidence);
  insertTransfer(db, {
    id: "reversal_open", dedupe: "reversal:open", lot: "lot_reversal",
    from: "ledger_external", to: "ledger_merchant", quantity: 5,
    released: 0, received: 500, type: "DEMO_SEED", correlation: "seed-reversal", occurredAt: 200,
  });
  insertTransfer(db, {
    id: "reversal_original", dedupe: "reversal:original", lot: "lot_reversal",
    from: "ledger_merchant", to: "ledger_member", quantity: 2,
    released: 200, received: 200, type: "ADJUSTMENT", correlation: "adjust-reversal", occurredAt: 201,
  });
  insertTransfer(db, {
    id: "reversal_once", dedupe: "reversal:once", lot: "lot_reversal",
    from: "ledger_member", to: "ledger_merchant", quantity: 2,
    released: 200, received: 200, type: "REVERSAL", correlation: "reverse-once",
    reversalOf: "reversal_original", occurredAt: 202,
  });
  assert.throws(() => insertTransfer(db, {
    id: "reversal_of_reversal", dedupe: "reversal:of-reversal", lot: "lot_reversal",
    from: "ledger_merchant", to: "ledger_member", quantity: 2,
    released: 200, received: 200, type: "REVERSAL", correlation: "reverse-twice",
    reversalOf: "reversal_once", occurredAt: 203,
  }), /does not mirror original/);
});

test("buyback lot transfers are bound to the correlated member, SKU and workflow state", () => {
  const db = makeDb();
  const evidence = "c".repeat(64);
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES ('usr_bound_member', 'bound@example.test', 'Bound member')").run();
  insertCustodyAccount(db, ["bound_external", "EXTERNAL", "FP-AZ-01", null, null, null, null]);
  insertCustodyAccount(db, ["bound_member", "MEMBER_AVAILABLE", "FP-AZ-01", null, "usr_bound_member", null, null]);
  insertVerifiedLot(db, "lot_bound", "FED-BOUND-001", "receipt-fed-bound", 5, 300, evidence);
  insertTransfer(db, {
    id: "bound_open", dedupe: "bound:open", lot: "lot_bound",
    from: "bound_external", to: "bound_member", quantity: 5,
    released: 0, received: 500, type: "DEMO_SEED", correlation: "bound-seed", occurredAt: 300,
  });
  db.prepare(`
    INSERT INTO buyback_requests (
      id, member_id, product_id, client_request_id, quantity,
      indicative_unit_price_cents, indicative_total_cents, status
    ) VALUES (
      'buyback_bound', 'usr_bound_member', 'federal-ae9ap',
      'buyback-bound-request', 3, 1000, 3000, 'REVIEW_PENDING'
    )
  `).run();
  insertCustodyAccount(db, [
    "bound_reserved", "BUYBACK_RESERVED", "FP-AZ-01", null,
    "usr_bound_member", "buyback", "buyback_bound",
  ]);
  insertTransfer(db, {
    id: "bound_reserve", dedupe: "bound:reserve", lot: "lot_bound",
    from: "bound_member", to: "bound_reserved", quantity: 3,
    released: 300, received: 300, type: "BUYBACK_RESERVE", correlation: "buyback_bound", occurredAt: 301,
  });
  db.prepare("UPDATE buyback_requests SET status = 'CANCELLED' WHERE id = 'buyback_bound'").run();
  assert.throws(() => insertTransfer(db, {
    id: "bound_stale_reserve", dedupe: "bound:stale-reserve", lot: "lot_bound",
    from: "bound_member", to: "bound_reserved", quantity: 1,
    released: 100, received: 100, type: "BUYBACK_RESERVE", correlation: "buyback_bound", occurredAt: 302,
  }), /domain binding mismatch/);
  insertTransfer(db, {
    id: "bound_cancel", dedupe: "bound:cancel", lot: "lot_bound",
    from: "bound_reserved", to: "bound_member", quantity: 3,
    released: 300, received: 300, type: "BUYBACK_CANCEL", correlation: "buyback_bound", occurredAt: 303,
  });
  assert.equal(
    db.prepare("SELECT sealed_boxes AS boxes FROM custody_lot_balances WHERE account_id = 'bound_reserved' AND lot_id = 'lot_bound'").get(),
    undefined,
  );
});

test("custody health evaluates lot, projection, workflow and Demo residue signals", async () => {
  const db = makeDb();
  const { getCustodyHealth, isVerifiedCustodyReady } = await import("../lib/custody-health.ts");
  const d1 = {
    prepare(sql) {
      const statement = db.prepare(sql);
      let bindings = [];
      return {
        bind(...values) {
          bindings = values;
          return this;
        },
        async first() {
          return statement.get(...bindings) ?? null;
        },
      };
    },
  };
  const health = await getCustodyHealth(d1, 2_000_000_000);
  assert.equal(health.verifiedMerchantBoxes, 0);
  assert.equal(health.merchantMismatchRows, 5);
  assert.equal(health.ledgerAnomalyRows, 0);
  assert.equal(health.workflowMismatchRows, 0);
  assert.equal(health.demoResidueRows, 0);
  assert.equal(isVerifiedCustodyReady(health), false);
});

function insertCustodyAccount(db, values) {
  return db.prepare(`
    INSERT INTO custody_accounts (
      id, account_type, warehouse_code, merchant_id, member_id, entity_type, entity_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(...values);
}

function insertVerifiedLot(db, id, manufacturerLotCode, sourceReference, boxes, receivedAt, evidence) {
  return db.prepare(`
    INSERT INTO sealed_inventory_lots (
      id, product_id, warehouse_code, manufacturer_lot_code, source_type,
      source_reference, verification_status, declared_boxes, rounds_per_box,
      evidence_sha256, received_at
    ) VALUES (?, 'federal-ae9ap', 'FP-AZ-01', ?, 'SUPPLIER_RECEIPT', ?, 'VERIFIED', ?, 50, ?, ?)
  `).run(id, manufacturerLotCode, sourceReference, boxes, evidence, receivedAt);
}

function insertTransfer(db, input) {
  return db.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id,
      quantity, released_cost_cents, received_cost_cents,
      correlation_type, correlation_id, reversal_of_id, request_id,
      evidence_sha256, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    input.dedupe,
    input.lot,
    input.from,
    input.to,
    input.quantity,
    input.released,
    input.received,
    input.type,
    input.correlation,
    input.reversalOf ?? null,
    `request:${input.id}`,
    "d".repeat(64),
    input.occurredAt,
  );
}
