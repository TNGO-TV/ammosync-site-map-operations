import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  dealerConsignmentForParticipant,
  exchangeReceiptForParticipant,
} from "../lib/exchange-trade-response.ts";

const root = new URL("../", import.meta.url);

function makeDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql") && entry < "0018_")
    .sort()) {
    db.exec(readFileSync(new URL(`drizzle/${name}`, root), "utf8")
      .replaceAll("--> statement-breakpoint", ""));
  }
  return db;
}

function insertAccount(db, values) {
  db.prepare(`
    INSERT INTO custody_accounts (
      id, account_type, warehouse_code, merchant_id, member_id, entity_type, entity_id
    ) VALUES (?, ?, 'FP-AZ-01', ?, ?, ?, ?)
  `).run(...values);
}

function insertTransfer(db, input) {
  db.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id,
      quantity, released_cost_cents, received_cost_cents,
      correlation_type, correlation_id, request_id, actor_member_id,
      evidence_sha256, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    input.dedupe,
    input.lotId ?? "lot_private",
    input.from,
    input.to,
    input.quantity,
    input.released,
    input.received,
    input.type,
    input.correlation,
    `request:${input.id}`,
    input.actor ?? null,
    "d".repeat(64),
    input.occurredAt,
  );
}

function insertTimeline(db, input) {
  db.prepare(`
    INSERT INTO exchange_trade_timeline_events (
      id, trade_id, dedupe_key, visibility, event_type, state,
      summary, actor_type, actor_member_id, occurred_at
    ) VALUES (?, 'trade_private', ?, 'PARTICIPANTS', ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    input.dedupe,
    input.eventType,
    input.state,
    input.summary,
    input.actorType,
    input.actorMemberId ?? null,
    input.occurredAt,
  );
}

function insertReceipt(db, input) {
  db.prepare(`
    INSERT INTO exchange_trade_receipts (
      id, trade_id, audience, receipt_type, receipt_code, status,
      merchandise_subtotal_cents, commission_cents,
      seller_proceeds_cents, buyer_total_cents, issued_at
    ) VALUES (?, 'trade_private', ?, ?, ?, ?, 4000, 120, 3880, 4000, ?)
  `).run(
    input.id,
    input.audience,
    input.receiptType,
    input.receiptCode,
    input.status,
    input.issuedAt,
  );
}

function seedPendingPrivateTrade(db) {
  db.prepare(`
    INSERT INTO team_members (id, platform_user_id, email, display_name)
    VALUES ('seller_private', 'platform-seller', 'seller-private@example.test', 'Private seller')
  `).run();
  db.prepare(`
    INSERT INTO team_members (id, platform_user_id, email, display_name)
    VALUES ('buyer_private', 'platform-buyer', 'buyer-private@example.test', 'Private buyer')
  `).run();
  db.prepare(`
    INSERT INTO team_members (id, platform_user_id, email, display_name, role)
    VALUES ('ops_private', 'platform-ops', 'ops-private@example.test', 'Operations', 'OPERATIONS')
  `).run();
  db.prepare(`
    INSERT INTO custody_positions (
      member_id, product_id, sealed_boxes, total_cost_cents, status
    ) VALUES ('seller_private', 'federal-ae9ap', 10, 10000, 'AVAILABLE')
  `).run();
  db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, seller_kind, seller_label,
      product_id, warehouse_code, state_code, quantity_listed,
      quantity_available, ask_unit_price_cents, status
    ) VALUES (
      'listing_private', 'seller_private', 'listing-private-request', 'MEMBER',
      'Private seller', 'federal-ae9ap', 'FP-AZ-01', 'AZ', 6, 6, 2000, 'ACTIVE'
    )
  `).run();
  insertAccount(db, ["account_external_private", "EXTERNAL", null, null, null, null]);
  insertAccount(db, ["account_seller_private", "MEMBER_AVAILABLE", null, "seller_private", null, null]);
  insertAccount(db, ["account_listing_private", "EXCHANGE_RESERVED", null, "seller_private", "exchange_listing", "listing_private"]);
  db.prepare(`
    INSERT INTO sealed_inventory_lots (
      id, product_id, warehouse_code, manufacturer_lot_code, source_type,
      source_reference, verification_status, declared_boxes, rounds_per_box,
      evidence_sha256, received_at
    ) VALUES (
      'lot_private', 'federal-ae9ap', 'FP-AZ-01', 'PRIVATE-LOT-001',
      'SUPPLIER_RECEIPT', 'private-fixture-receipt', 'VERIFIED', 10, 50,
      ?, 1
    )
  `).run("b".repeat(64));
  insertTransfer(db, {
    id: "transfer_private_open",
    dedupe: "private:open",
    from: "account_external_private",
    to: "account_seller_private",
    quantity: 10,
    released: 0,
    received: 10000,
    type: "DEMO_SEED",
    correlation: "private-seed",
    occurredAt: 1,
  });
  insertTransfer(db, {
    id: "transfer_private_reserve",
    dedupe: "private:reserve",
    from: "account_seller_private",
    to: "account_listing_private",
    quantity: 6,
    released: 6000,
    received: 6000,
    type: "EXCHANGE_RESERVE",
    correlation: "listing_private",
    actor: "seller_private",
    occurredAt: 2,
  });
  db.prepare(`
    INSERT INTO exchange_trades (
      id, listing_id, buyer_member_id, client_request_id, product_id,
      warehouse_code, state_code, quantity, unit_price_cents,
      merchandise_subtotal_cents, commission_cents, seller_proceeds_cents,
      total_cents, payment_provider, payment_reference, runtime_mode, status
    ) VALUES (
      'trade_private', 'listing_private', 'buyer_private', 'trade-private-request',
      'federal-ae9ap', 'FP-AZ-01', 'AZ', 2, 2000, 4000, 120, 3880,
      4000, 'SIMULATION', 'sandbox_hold_trade_private', 'DEMO', 'PROCESSING'
    )
  `).run();
  db.prepare(`
    INSERT INTO exchange_trade_sandbox_states (
      trade_id, state, payment_hold_reference, eligibility_evidence_sha256,
      verification_outcome, version, created_at, updated_at
    ) VALUES (
      'trade_private', 'FUNDS_HELD_VERIFICATION_PENDING',
      'sandbox_hold_trade_private', ?, 'PENDING', 1, 3, 3
    )
  `).run("c".repeat(64));
  insertAccount(db, ["account_trade_private", "EXCHANGE_TRADE_ESCROW", null, null, "exchange_trade", "trade_private"]);
  insertTransfer(db, {
    id: "transfer_private_escrow",
    dedupe: "private:escrow",
    from: "account_listing_private",
    to: "account_trade_private",
    quantity: 2,
    released: 2000,
    received: 2000,
    type: "ADJUSTMENT",
    correlation: "exchange-sandbox:trade_private:escrow",
    actor: "buyer_private",
    occurredAt: 3,
  });
  db.prepare(`
    UPDATE exchange_listings
    SET quantity_available = 4, status = 'ACTIVE'
    WHERE id = 'listing_private'
  `).run();
  insertTimeline(db, {
    id: "timeline_private_match",
    dedupe: "private:timeline:match",
    eventType: "MATCH_CREATED",
    state: "FUNDS_HELD_VERIFICATION_PENDING",
    summary: "A private match was created without revealing either counterparty.",
    actorType: "MEMBER",
    actorMemberId: "buyer_private",
    occurredAt: 3,
  });
  insertTimeline(db, {
    id: "timeline_private_hold",
    dedupe: "private:timeline:hold",
    eventType: "FUNDS_HELD",
    state: "FUNDS_HELD_VERIFICATION_PENDING",
    summary: "A simulated payment hold was recorded while automated checks run.",
    actorType: "SYSTEM",
    occurredAt: 3,
  });
  insertReceipt(db, {
    id: "receipt_private_buyer_hold",
    audience: "BUYER",
    receiptType: "PAYMENT_HOLD",
    receiptCode: "AS-B-H-PRIVATE-001",
    status: "HELD",
    issuedAt: 3,
  });
  insertReceipt(db, {
    id: "receipt_private_seller_hold",
    audience: "SELLER",
    receiptType: "PAYMENT_HOLD",
    receiptCode: "AS-S-H-PRIVATE-001",
    status: "HELD",
    issuedAt: 3,
  });
}

test("V21 keys identities by platform user and keeps legacy rows adoptable", () => {
  const db = makeDb();
  const columns = db.prepare("PRAGMA table_info(team_members)").all().map((column) => column.name);
  assert.ok(columns.includes("platform_user_id"));
  db.prepare(`
    INSERT INTO team_members (id, platform_user_id, email, display_name)
    VALUES ('identity_one', 'platform-one', 'identity-one@example.test', 'Identity one')
  `).run();
  db.prepare(`
    INSERT INTO team_members (id, email, display_name)
    VALUES ('identity_legacy', 'identity-legacy@example.test', 'Legacy identity')
  `).run();
  assert.equal(db.prepare("SELECT platform_user_id AS platformUserId FROM team_members WHERE id = 'identity_legacy'").get().platformUserId, null);
  assert.throws(() => db.prepare(`
    INSERT INTO team_members (id, platform_user_id, email, display_name)
    VALUES ('identity_two', 'platform-one', 'identity-two@example.test', 'Identity two')
  `).run(), /UNIQUE constraint failed/);
  assert.throws(() => db.prepare(`
    UPDATE team_members SET platform_user_id = '' WHERE id = 'identity_legacy'
  `).run(), /platform user id length is invalid/);
});

test("a verified merchant purchase keeps the exact lot eligible for a private listing", () => {
  const db = makeDb();
  db.prepare(`
    INSERT INTO team_members (id, platform_user_id, email, display_name)
    VALUES ('circle_seller', 'platform-circle-seller', 'circle-seller@example.test', 'Circle seller')
  `).run();
  insertAccount(db, ["account_circle_external", "EXTERNAL", null, null, null, null]);
  insertAccount(db, ["account_circle_merchant", "MERCHANT_AVAILABLE", "mrc_0001", null, null, null]);
  insertAccount(db, ["account_circle_seller", "MEMBER_AVAILABLE", null, "circle_seller", null, null]);
  db.prepare(`
    INSERT INTO sealed_inventory_lots (
      id, product_id, warehouse_code, manufacturer_lot_code, source_type,
      source_reference, verification_status, evidence_sha256, declared_boxes,
      rounds_per_box, received_at
    ) VALUES (
      'lot_circle_verified', 'federal-ae9ap', 'FP-AZ-01', 'CIRCLE-LOT-001',
      'SUPPLIER_RECEIPT', 'circle-supplier-receipt', 'VERIFIED', ?, 5, 50, 10
    )
  `).run("6".repeat(64));
  insertTransfer(db, {
    id: "transfer_circle_receive",
    dedupe: "circle:receive",
    lotId: "lot_circle_verified",
    from: "account_circle_external",
    to: "account_circle_merchant",
    quantity: 5,
    released: 0,
    received: 5000,
    type: "DEMO_SEED",
    correlation: "circle-receipt",
    occurredAt: 11,
  });
  db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents,
      status, expires_at, runtime_mode, signed_payload_json,
      signed_payload_sha256, signature_sha256, signing_key_id,
      signed_at, eligibility_evidence_sha256
    ) VALUES (
      'quote_circle', 'circle_seller', 'federal-ae9ap', 'mrc_0001',
      'quote-circle-request', 5, 'STORAGE', 1000, 5000, 1000,
      'USED', 2000000000, 'DEMO', '{}',
      '${"a".repeat(64)}', '${"b".repeat(64)}', 'test-key-v21',
      1000, '${"c".repeat(64)}'
    )
  `).run();
  db.prepare(`
    INSERT INTO commerce_orders (
      id, member_id, quote_id, product_id, merchant_id, client_request_id,
      quantity, fulfillment, amount_cents, payment_method, runtime_mode,
      business_date, status, payment_authorization_ref,
      payment_authorization_expires_at, payment_capture_ref, warehouse_hold_ref
    ) VALUES (
      'order_circle', 'circle_seller', 'quote_circle', 'federal-ae9ap', 'mrc_0001',
      'order-circle-request', 5, 'STORAGE', 5000, 'PAYMENTCO', 'DEMO',
      '2026-09-01', 'ALLOCATED', 'auth-circle',
      2000000000, 'capture-circle', 'hold-circle'
    )
  `).run();
  db.prepare(`
    INSERT INTO order_allocations (
      id, order_id, member_id, product_id, quantity,
      allocation_type, warehouse_code, state
    ) VALUES (
      'allocation_circle', 'order_circle', 'circle_seller', 'federal-ae9ap',
      5, 'STORAGE', 'FP-AZ-01', 'ALLOCATED'
    )
  `).run();
  insertTransfer(db, {
    id: "transfer_circle_purchase",
    dedupe: "circle:purchase",
    lotId: "lot_circle_verified",
    from: "account_circle_merchant",
    to: "account_circle_seller",
    quantity: 5,
    released: 5000,
    received: 5000,
    type: "ORDER_STORAGE",
    correlation: "order_circle",
    actor: "circle_seller",
    occurredAt: 12,
  });
  db.prepare(`
    INSERT INTO custody_positions (
      member_id, product_id, sealed_boxes, total_cost_cents, status
    ) VALUES ('circle_seller', 'federal-ae9ap', 5, 5000, 'AVAILABLE')
  `).run();
  db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, seller_kind, seller_label,
      product_id, warehouse_code, state_code, quantity_listed,
      quantity_available, ask_unit_price_cents, commission_bps,
      verification_status, status
    ) VALUES (
      'listing_circle', 'circle_seller', 'listing-circle-request', 'MEMBER',
      'Circle seller', 'federal-ae9ap', 'FP-AZ-01', 'AZ', 2, 2,
      1200, 300, 'VAULT_VERIFIED', 'ACTIVE'
    )
  `).run();
  insertAccount(db, [
    "account_circle_listing", "EXCHANGE_RESERVED", null, "circle_seller",
    "exchange_listing", "listing_circle",
  ]);
  insertTransfer(db, {
    id: "transfer_circle_listing",
    dedupe: "circle:listing",
    lotId: "lot_circle_verified",
    from: "account_circle_seller",
    to: "account_circle_listing",
    quantity: 2,
    released: 2000,
    received: 2000,
    type: "EXCHANGE_RESERVE",
    correlation: "listing_circle",
    actor: "circle_seller",
    occurredAt: 13,
  });
  assert.equal(db.prepare(`
    SELECT balance.sealed_boxes AS boxes
    FROM custody_lot_balances balance
    JOIN sealed_inventory_lots lot ON lot.id = balance.lot_id
    WHERE balance.account_id = 'account_circle_listing'
      AND lot.verification_status = 'VERIFIED'
  `).get().boxes, 2);
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS count FROM custody_lot_balances
    WHERE account_id = 'account_circle_listing' AND lot_id <> 'lot_circle_verified'
  `).get().count, 0);
});

test("a normal private trade settles automatically without an Operations action", () => {
  const db = makeDb();
  seedPendingPrivateTrade(db);

  assert.throws(() => db.prepare(`
    INSERT INTO exchange_trade_sandbox_actions (
      id, trade_id, actor_member_id, client_request_id, action_type,
      payload_sha256, result_state, created_at
    ) VALUES (
      'action_bad_ops', 'trade_private', 'seller_private', 'bad-ops-request',
      'OPERATIONS_REJECT', ?, 'FAILED_RELEASED', 4
    )
  `).run("a".repeat(64)), /private exchange action requires the correct exception state|private exchange action binding mismatch/);

  db.prepare(`
    INSERT INTO exchange_trade_sandbox_actions (
      id, trade_id, actor_member_id, client_request_id, action_type,
      payload_sha256, result_state, created_at
    ) VALUES (
      'action_private_auto', 'trade_private', 'buyer_private', 'auto-pass-request',
      'AUTOMATED_VERIFY', ?, 'SETTLED', 4
    )
  `).run("a".repeat(64));
  insertAccount(db, ["account_buyer_private", "MEMBER_AVAILABLE", null, "buyer_private", null, null]);
  insertTransfer(db, {
    id: "transfer_private_settle",
    dedupe: "private:settle",
    from: "account_trade_private",
    to: "account_buyer_private",
    quantity: 2,
    released: 2000,
    received: 4000,
    type: "ADJUSTMENT",
    correlation: "exchange-sandbox:trade_private:settle",
    actor: "buyer_private",
    occurredAt: 4,
  });
  db.prepare(`
    UPDATE custody_positions
    SET sealed_boxes = 8, total_cost_cents = 8000
    WHERE member_id = 'seller_private' AND product_id = 'federal-ae9ap'
  `).run();
  db.prepare(`
    INSERT INTO custody_positions (
      member_id, product_id, sealed_boxes, total_cost_cents, status
    ) VALUES ('buyer_private', 'federal-ae9ap', 2, 4000, 'AVAILABLE')
  `).run();
  insertTimeline(db, {
    id: "timeline_private_verified",
    dedupe: "private:timeline:verified",
    eventType: "VERIFICATION_PASSED",
    state: "SETTLED",
    summary: "Eligibility, exact-lot custody, availability and hold checks passed automatically.",
    actorType: "SYSTEM",
    occurredAt: 4,
  });
  insertTimeline(db, {
    id: "timeline_private_custody",
    dedupe: "private:timeline:custody",
    eventType: "CUSTODY_TRANSFERRED",
    state: "SETTLED",
    summary: "Exact-lot custody transferred to the verified buyer.",
    actorType: "SYSTEM",
    occurredAt: 4,
  });
  insertTimeline(db, {
    id: "timeline_private_settlement",
    dedupe: "private:timeline:settlement",
    eventType: "SETTLEMENT_RECORDED",
    state: "SETTLED",
    summary: "The simulated settlement was recorded and private receipts were issued.",
    actorType: "SYSTEM",
    occurredAt: 4,
  });
  insertReceipt(db, {
    id: "receipt_private_buyer_settlement",
    audience: "BUYER",
    receiptType: "SETTLEMENT",
    receiptCode: "AS-B-S-PRIVATE-001",
    status: "SETTLED",
    issuedAt: 4,
  });
  insertReceipt(db, {
    id: "receipt_private_seller_settlement",
    audience: "SELLER",
    receiptType: "SETTLEMENT",
    receiptCode: "AS-S-S-PRIVATE-001",
    status: "SETTLED",
    issuedAt: 4,
  });
  db.prepare(`
    UPDATE exchange_trades SET status = 'ALLOCATED'
    WHERE id = 'trade_private' AND status = 'PROCESSING'
  `).run();
  db.prepare(`
    UPDATE exchange_trade_sandbox_states
    SET state = 'SETTLED', payment_capture_reference = 'sandbox_capture_trade_private',
      verification_outcome = 'PASSED', version = 2, updated_at = 4,
      verified_at = 4, settled_at = 4, closed_at = 4
    WHERE trade_id = 'trade_private'
  `).run();

  const state = db.prepare(`
    SELECT state, verification_outcome AS outcome
    FROM exchange_trade_sandbox_states WHERE trade_id = 'trade_private'
  `).get();
  assert.equal(state.state, "SETTLED");
  assert.equal(state.outcome, "PASSED");
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS count FROM exchange_trade_sandbox_actions
    WHERE trade_id = 'trade_private' AND action_type = 'OPERATIONS_REJECT'
  `).get().count, 0);
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS count FROM exchange_trade_receipts
    WHERE trade_id = 'trade_private' AND receipt_type = 'SETTLEMENT'
  `).get().count, 2);
  assert.equal(db.prepare(`
    SELECT sealed_boxes AS boxes FROM custody_positions
    WHERE member_id = 'buyer_private' AND product_id = 'federal-ae9ap'
  `).get().boxes, 2);
  assert.throws(() => db.prepare(`
    UPDATE exchange_trade_receipts SET status = 'RELEASED'
    WHERE id = 'receipt_private_buyer_settlement'
  `).run(), /append-only/);
  assert.throws(() => db.prepare(`
    DELETE FROM exchange_trade_timeline_events
    WHERE id = 'timeline_private_settlement'
  `).run(), /append-only/);
  assert.throws(() => db.prepare(`
    UPDATE exchange_trade_sandbox_states SET state = 'CANCELLED'
    WHERE trade_id = 'trade_private'
  `).run(), /invalid private exchange state transition|terminal projection mismatch/);
});

test("the buyer can cancel while funds are held and exact-lot verification is pending", () => {
  const db = makeDb();
  seedPendingPrivateTrade(db);

  db.prepare(`
    INSERT INTO exchange_trade_sandbox_actions (
      id, trade_id, actor_member_id, client_request_id, action_type,
      payload_sha256, result_state, created_at
    ) VALUES (
      'action_private_cancel', 'trade_private', 'buyer_private', 'buyer-cancel-request',
      'BUYER_CANCEL', ?, 'CANCELLED', 4
    )
  `).run("6".repeat(64));
  insertTransfer(db, {
    id: "transfer_private_cancel_release",
    dedupe: "private:cancel:release",
    from: "account_trade_private",
    to: "account_listing_private",
    quantity: 2,
    released: 2000,
    received: 2000,
    type: "ADJUSTMENT",
    correlation: "exchange-sandbox:trade_private:release",
    actor: "buyer_private",
    occurredAt: 4,
  });
  db.prepare(`
    UPDATE exchange_listings SET quantity_available = 6, status = 'ACTIVE'
    WHERE id = 'listing_private'
  `).run();
  insertTimeline(db, {
    id: "timeline_private_cancelled",
    dedupe: "private:timeline:cancelled",
    eventType: "CANCELLED",
    state: "CANCELLED",
    summary: "The verified buyer cancelled before automated custody verification completed.",
    actorType: "MEMBER",
    actorMemberId: "buyer_private",
    occurredAt: 4,
  });
  insertTimeline(db, {
    id: "timeline_private_cancel_release",
    dedupe: "private:timeline:cancel-release",
    eventType: "HOLD_RELEASED",
    state: "CANCELLED",
    summary: "The simulated payment hold was released and exact-lot inventory returned to the listing.",
    actorType: "SYSTEM",
    occurredAt: 4,
  });
  insertReceipt(db, {
    id: "receipt_private_buyer_cancel_release",
    audience: "BUYER",
    receiptType: "HOLD_RELEASE",
    receiptCode: "AS-B-R-CANCEL-001",
    status: "RELEASED",
    issuedAt: 4,
  });
  insertReceipt(db, {
    id: "receipt_private_seller_cancel_release",
    audience: "SELLER",
    receiptType: "HOLD_RELEASE",
    receiptCode: "AS-S-R-CANCEL-001",
    status: "RELEASED",
    issuedAt: 4,
  });
  db.prepare(`
    UPDATE exchange_trades
    SET status = 'CANCELLED', failure_code = 'BUYER_CANCELLED'
    WHERE id = 'trade_private' AND status = 'PROCESSING'
  `).run();
  db.prepare(`
    UPDATE exchange_trade_sandbox_states
    SET state = 'CANCELLED', payment_release_reference = 'sandbox_release_trade_private',
      verification_outcome = 'PENDING', failure_code = 'BUYER_CANCELLED',
      version = 2, updated_at = 4, closed_at = 4
    WHERE trade_id = 'trade_private'
  `).run();

  const terminal = db.prepare(`
    SELECT trade.status, trade.failure_code AS tradeFailureCode,
      sandbox.state, sandbox.verification_outcome AS verificationOutcome,
      sandbox.failure_code AS sandboxFailureCode, sandbox.version
    FROM exchange_trades trade
    JOIN exchange_trade_sandbox_states sandbox ON sandbox.trade_id = trade.id
    WHERE trade.id = 'trade_private'
  `).get();
  assert.deepEqual({ ...terminal }, {
    status: "CANCELLED",
    tradeFailureCode: "BUYER_CANCELLED",
    state: "CANCELLED",
    verificationOutcome: "PENDING",
    sandboxFailureCode: "BUYER_CANCELLED",
    version: 2,
  });
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS count FROM exchange_trade_sandbox_actions
    WHERE trade_id = 'trade_private' AND action_type = 'BUYER_CANCEL'
  `).get().count, 1);
  assert.equal(db.prepare(`
    SELECT quantity_available AS quantity FROM exchange_listings WHERE id = 'listing_private'
  `).get().quantity, 6);
  assert.equal(db.prepare(`
    SELECT COALESCE(SUM(sealed_boxes), 0) AS boxes FROM custody_lot_balances
    WHERE account_id = 'account_trade_private'
  `).get().boxes, 0);
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS count FROM custody_positions
    WHERE member_id = 'buyer_private' AND product_id = 'federal-ae9ap'
  `).get().count, 0);
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS count FROM exchange_trade_receipts
    WHERE trade_id = 'trade_private' AND receipt_type = 'HOLD_RELEASE'
      AND status = 'RELEASED'
  `).get().count, 2);
});

test("Operations can close only a recorded exception and the hold returns to the listing", () => {
  const db = makeDb();
  seedPendingPrivateTrade(db);
  assert.throws(() => db.prepare(`
    INSERT INTO exchange_trade_sandbox_actions (
      id, trade_id, actor_member_id, client_request_id, action_type,
      payload_sha256, result_state, created_at
    ) VALUES (
      'action_unrecorded_exception', 'trade_private', 'ops_private', 'ops-unrecorded-request',
      'OPERATIONS_REJECT', ?, 'FAILED_RELEASED', 4
    )
  `).run("d".repeat(64)), /correct exception state/);
  db.prepare(`
    INSERT INTO exchange_trade_sandbox_exceptions (
      id, trade_id, failure_code, evidence_sha256, safe_summary, status, detected_at
    ) VALUES (
      'exception_private', 'trade_private', 'AUTOMATED_CUSTODY_MISMATCH', ?,
      'An automated verification check could not be confirmed; custody remains held.',
      'OPEN', 3
    )
  `).run("f".repeat(64));
  db.prepare(`
    INSERT INTO exchange_trade_sandbox_actions (
      id, trade_id, actor_member_id, client_request_id, action_type,
      payload_sha256, result_state, created_at
    ) VALUES (
      'action_private_exception', 'trade_private', 'ops_private', 'ops-exception-request',
      'OPERATIONS_REJECT', ?, 'FAILED_RELEASED', 4
    )
  `).run("e".repeat(64));
  insertTransfer(db, {
    id: "transfer_private_release",
    dedupe: "private:release",
    from: "account_trade_private",
    to: "account_listing_private",
    quantity: 2,
    released: 2000,
    received: 2000,
    type: "ADJUSTMENT",
    correlation: "exchange-sandbox:trade_private:release",
    actor: "ops_private",
    occurredAt: 4,
  });
  db.prepare(`
    UPDATE exchange_listings SET quantity_available = 6, status = 'ACTIVE'
    WHERE id = 'listing_private'
  `).run();
  insertTimeline(db, {
    id: "timeline_private_exception",
    dedupe: "private:timeline:exception",
    eventType: "VERIFICATION_FAILED",
    state: "FAILED_RELEASED",
    summary: "An automated custody check raised an Operations exception.",
    actorType: "OPERATIONS",
    actorMemberId: "ops_private",
    occurredAt: 4,
  });
  insertTimeline(db, {
    id: "timeline_private_release",
    dedupe: "private:timeline:release",
    eventType: "HOLD_RELEASED",
    state: "FAILED_RELEASED",
    summary: "The simulated hold was released and exact-lot inventory returned.",
    actorType: "SYSTEM",
    occurredAt: 4,
  });
  insertReceipt(db, {
    id: "receipt_private_buyer_release",
    audience: "BUYER",
    receiptType: "HOLD_RELEASE",
    receiptCode: "AS-B-R-PRIVATE-001",
    status: "RELEASED",
    issuedAt: 4,
  });
  insertReceipt(db, {
    id: "receipt_private_seller_release",
    audience: "SELLER",
    receiptType: "HOLD_RELEASE",
    receiptCode: "AS-S-R-PRIVATE-001",
    status: "RELEASED",
    issuedAt: 4,
  });
  db.prepare(`
    UPDATE exchange_trades
    SET status = 'FAILED_RELEASED', failure_code = 'CUSTODY_VERIFICATION_EXCEPTION'
    WHERE id = 'trade_private'
  `).run();
  db.prepare(`
    UPDATE exchange_trade_sandbox_exceptions
    SET status = 'RESOLVED', resolved_by_member_id = 'ops_private', resolved_at = 4
    WHERE trade_id = 'trade_private' AND status = 'OPEN'
  `).run();
  db.prepare(`
    UPDATE exchange_trade_sandbox_states
    SET state = 'FAILED_RELEASED', payment_release_reference = 'sandbox_release_trade_private',
      verification_outcome = 'FAILED', exception_note = 'Exact-lot evidence mismatch',
      resolved_by_member_id = 'ops_private', failure_code = 'CUSTODY_VERIFICATION_EXCEPTION',
      version = 2, updated_at = 4, verified_at = 4, closed_at = 4
    WHERE trade_id = 'trade_private'
  `).run();

  assert.equal(db.prepare(`
    SELECT state FROM exchange_trade_sandbox_states WHERE trade_id = 'trade_private'
  `).get().state, "FAILED_RELEASED");
  assert.equal(db.prepare(`
    SELECT quantity_available AS quantity FROM exchange_listings WHERE id = 'listing_private'
  `).get().quantity, 6);
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS count FROM custody_positions WHERE member_id = 'buyer_private'
  `).get().count, 0);
  assert.equal(db.prepare(`
    SELECT action_type AS actionType FROM exchange_trade_sandbox_actions
    WHERE trade_id = 'trade_private'
  `).get().actionType, "OPERATIONS_REJECT");
  assert.equal(db.prepare(`
    SELECT status FROM exchange_trade_sandbox_exceptions WHERE trade_id = 'trade_private'
  `).get().status, "RESOLVED");
});

test("a quarantined escrow lot cannot be released back to an active listing", () => {
  const db = makeDb();
  seedPendingPrivateTrade(db);
  db.prepare(`
    INSERT INTO exchange_trade_sandbox_exceptions (
      id, trade_id, failure_code, evidence_sha256, safe_summary, status, detected_at
    ) VALUES (
      'exception_quarantine', 'trade_private', 'AUTOMATED_CUSTODY_MISMATCH', ?,
      'An automated verification check quarantined exact-lot custody.', 'OPEN', 4
    )
  `).run("9".repeat(64));
  db.prepare(`
    INSERT INTO sealed_inventory_lot_events (
      id, lot_id, dedupe_key, verification_status, source_type,
      evidence_sha256, reason_code, occurred_at
    ) VALUES (
      'event_private_quarantine', 'lot_private', 'private:lot:quarantine',
      'QUARANTINED', 'WAREHOUSE', ?, 'SEAL_EXCEPTION', 4
    )
  `).run("8".repeat(64));

  db.exec("BEGIN");
  try {
    db.prepare(`
      INSERT INTO exchange_trade_sandbox_actions (
        id, trade_id, actor_member_id, client_request_id, action_type,
        payload_sha256, result_state, created_at
      ) VALUES (
        'action_quarantine_release', 'trade_private', 'ops_private', 'ops-quarantine-request',
        'OPERATIONS_REJECT', ?, 'FAILED_RELEASED', 5
      )
    `).run("7".repeat(64));
    assert.throws(() => insertTransfer(db, {
      id: "transfer_quarantine_release",
      dedupe: "private:quarantine:release",
      from: "account_trade_private",
      to: "account_listing_private",
      quantity: 2,
      released: 2000,
      received: 2000,
      type: "ADJUSTMENT",
      correlation: "exchange-sandbox:trade_private:release",
      actor: "ops_private",
      occurredAt: 5,
    }), /quarantined or rejected lot cannot enter available custody|private exchange custody binding mismatch/);
  } finally {
    db.exec("ROLLBACK");
  }
  assert.equal(db.prepare(`
    SELECT status FROM exchange_trade_sandbox_exceptions WHERE trade_id = 'trade_private'
  `).get().status, "OPEN");
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS count FROM exchange_trade_sandbox_actions WHERE trade_id = 'trade_private'
  `).get().count, 0);
  assert.equal(db.prepare(`
    SELECT sealed_boxes AS boxes FROM custody_lot_balances
    WHERE account_id = 'account_trade_private' AND lot_id = 'lot_private'
  `).get().boxes, 2);
});

test("private customer projections stay bilateral and omit raw identities and provider references", () => {
  const store = readFileSync(new URL("lib/commerce-store.ts", root), "utf8");
  const receiptRoute = readFileSync(new URL("app/api/exchange/trades/[tradeId]/route.ts", root), "utf8");
  assert.match(store, /viewer\.account_type = 'CONSUMER'[\s\S]*t\.buyer_member_id = viewer\.member_id/);
  assert.match(store, /'Verified seller' ELSE 'Verified buyer'/);
  assert.doesNotMatch(store, /t\.payment_reference AS paymentReference/);
  assert.doesNotMatch(receiptRoute, /payment_reference AS paymentReference/);
  assert.match(receiptRoute, /receipt\.audience|audience = \?/);
  assert.doesNotMatch(receiptRoute, /seller_member_id AS sellerMemberId/);
});

test("participant response projectors redact opposite-side money and internal dealer notes", () => {
  const buyerReceipt = exchangeReceiptForParticipant({
    audience: "BUYER",
    buyerTotalCents: 1_550,
    sellerProceedsCents: 1_455,
  });
  const sellerReceipt = exchangeReceiptForParticipant({
    audience: "SELLER",
    buyerTotalCents: 1_550,
    sellerProceedsCents: 1_455,
  });
  assert.equal(buyerReceipt.buyerTotalCents, 1_550);
  assert.equal(buyerReceipt.sellerProceedsCents, null);
  assert.equal(sellerReceipt.buyerTotalCents, null);
  assert.equal(sellerReceipt.sellerProceedsCents, 1_455);

  const dealerResponse = dealerConsignmentForParticipant({
    id: "consignment_private",
    operationsNote: "INTERNAL_SENTINEL_DO_NOT_DISCLOSE",
    status: "SUBMITTED",
  });
  assert.equal("operationsNote" in dealerResponse, false);
  assert.doesNotMatch(JSON.stringify(dealerResponse), /INTERNAL_SENTINEL_DO_NOT_DISCLOSE/);
});

test("the UI describes automatic checks and exception-only Operations handling", () => {
  const exchange = readFileSync(new URL("app/vault-exchange.tsx", root), "utf8");
  const model = readFileSync(new URL("app/working-model.tsx", root), "utf8");
  const tradeRoute = readFileSync(new URL("app/api/exchange/trades/route.ts", root), "utf8");
  const exceptionRoute = readFileSync(new URL("app/api/exchange/trades/[tradeId]/verification/route.ts", root), "utf8");
  const sandboxStore = readFileSync(new URL("lib/exchange-sandbox-store.ts", root), "utf8");
  const custodyLedger = readFileSync(new URL("lib/custody-ledger.ts", root), "utf8");
  const verifiedLotUpgrade = readFileSync(new URL("lib/demo-verified-lot-upgrade.ts", root), "utf8");
  const orderCaptureRoute = readFileSync(new URL("app/api/orders/[orderId]/capture/route.ts", root), "utf8");
  assert.match(exchange, /automatically checks eligibility, listing availability, exact-lot custody/);
  assert.match(model, /Operations sees only the recorded exception/);
  assert.match(tradeRoute, /runAutomaticPrivateVerification/);
  assert.doesNotMatch(model, /outcome:\s*"AUTO_PASS"/);
  assert.doesNotMatch(exceptionRoute, /AUTO_PASS/);
  assert.match(exceptionRoute, /requireOperationsMember/);
  assert.match(sandboxStore, /actorRole: verificationFailed \? "OPERATIONS" : "CUSTOMER"/);
  assert.match(orderCaptureRoute, /verifiedOnly: order\.fulfillment === "STORAGE"/);
  assert.match(custodyLedger, /ensureDemoVerifiedMerchantLotsInDb/);
  assert.match(verifiedLotUpgrade, /requiredTransferDedupeKey: retirementDedupe/);
  assert.ok(tradeRoute.indexOf("const securedTrade = await findTradeById") < tradeRoute.indexOf("await runAutomaticPrivateVerification"));
  assert.match(exchange, /Custody disposition required/);
  assert.doesNotMatch(exchange, /Operations records the outcome/);
  assert.doesNotMatch(model, /Operations records the outcome/);
});
