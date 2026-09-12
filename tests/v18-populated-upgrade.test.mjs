import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  backfillOutboxPayloadHashes,
  claimOutboxEvent,
} from "../lib/transactional-outbox.ts";

const root = new URL("../", import.meta.url);

function sqlFor(name) {
  return readFileSync(new URL(`drizzle/${name}`, root), "utf8")
    .replaceAll("--> statement-breakpoint", "");
}

class D1StatementAdapter {
  constructor(statement) {
    this.statement = statement;
    this.parameters = [];
  }
  bind(...parameters) { this.parameters = parameters; return this; }
  first() { return this.statement.get(...this.parameters) ?? null; }
  all() { return { results: this.statement.all(...this.parameters) }; }
  run() {
    const result = this.statement.run(...this.parameters);
    return { success: true, meta: { changes: Number(result.changes) } };
  }
}

class D1DatabaseAdapter {
  constructor(database) { this.database = database; }
  prepare(sql) { return new D1StatementAdapter(this.database.prepare(sql)); }
}

function v17Database() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql") && entry < "0013_")
    .sort()) {
    db.exec(sqlFor(name));
  }
  return db;
}

test("0013 upgrades a populated V17 graph atomically without relabelling it as live", async () => {
  const db = v17Database();
  const insertMember = db.prepare(
    "INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)",
  );
  insertMember.run("usr_v18_buyer", "v18-buyer@example.test", "V18 buyer");
  insertMember.run("usr_v18_seller", "v18-seller@example.test", "V18 seller");

  db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents,
      status, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "quote_v18_upgrade", "usr_v18_buyer", "federal-ae9ap", "mrc_0001",
    "quote-v18-upgrade-request", 2, "STORAGE", 1428, 2856, 1446,
    "USED", 2_000_000_000, "2026-08-28 05:30:00",
  );
  db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents,
      status, expires_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "quote_v18_unreferenced", "usr_v18_buyer", "federal-ae9ap", "mrc_0001",
    "quote-v18-unreferenced-request", 1, "STORAGE", 1428, 1428, 1446,
    "ACTIVE", 2_000_000_000, "2026-08-28 05:30:00",
  );
  db.prepare(`
    INSERT INTO commerce_orders (
      id, member_id, quote_id, product_id, merchant_id, client_request_id,
      quantity, fulfillment, amount_cents, payment_method, runtime_mode,
      business_date, status, payment_authorization_ref, payment_capture_ref,
      warehouse_hold_ref, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "order_v18_upgrade", "usr_v18_buyer", "quote_v18_upgrade",
    "federal-ae9ap", "mrc_0001", "order-v18-upgrade-request", 2,
    "STORAGE", 2856, "PAYMENTCO", "DEMO", "2026-08-27", "ALLOCATED",
    "sim_auth_v18_upgrade", "sim_capture_v18_upgrade", "sim_hold_v18_upgrade",
    "2026-08-28 05:30:00", "2026-08-28 05:31:00",
  );

  const intelligenceProductId = db.prepare(
    "SELECT id FROM intelligence_products ORDER BY id LIMIT 1",
  ).get().id;
  db.prepare(`
    INSERT INTO retail_observations (
      id, product_id, observed_at, source_id, source_name, retailer,
      source_url, listed_price_cents, shipping_price_cents, pack_rounds,
      availability, evidence_status, rights_basis, capture_hash,
      confidence_pct, retrieved_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "retail_v18_upgrade", intelligenceProductId,
    "2026-08-27T10:00:00Z", "legacy-v17-demo", "Legacy V17 demo",
    "Example retailer", "https://example.test/product", 2500, 0, 50,
    "IN_STOCK", "LICENSED_BACKFILL", "PARTNER_EXPORT", "b".repeat(64),
    80, "2026-08-27T10:01:00Z", "2026-08-27 10:01:00",
  );

  db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, seller_kind, seller_label,
      product_id, warehouse_code, state_code, quantity_listed,
      quantity_available, ask_unit_price_cents, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "listing_v18_upgrade", "usr_v18_seller", "listing-v18-upgrade-request",
    "MEMBER", "V18 seller", "federal-ae9ap", "FP-AZ-01", "AZ",
    2, 0, 1500, "SOLD_OUT",
  );
  db.prepare(`
    INSERT INTO exchange_trades (
      id, listing_id, buyer_member_id, client_request_id, product_id,
      warehouse_code, state_code, quantity, unit_price_cents,
      merchandise_subtotal_cents, commission_cents, seller_proceeds_cents,
      total_cents, payment_reference, runtime_mode, business_date, status,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "trade_v18_upgrade", "listing_v18_upgrade", "usr_v18_buyer",
    "trade-v18-upgrade-request", "federal-ae9ap", "FP-AZ-01", "AZ", 2,
    1500, 3000, 90, 2910, 3000, "sim_capture_v18_upgrade", "DEMO",
    "2026-08-27", "ALLOCATED", "2026-08-28 05:30:00",
    "2026-08-28 05:31:00",
  );

  const insertLegacyOutbox = db.prepare(`
    INSERT INTO integration_outbox (
      id, dedupe_key, aggregate_type, aggregate_id, event_type, payload_json,
      status, attempt_count, available_at, created_at, published_at,
      last_error_code
    ) VALUES (?, ?, 'order', ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertLegacyOutbox.run(
    "outbox_v17_failed",
    "outbox-v17-failed",
    "order_v18_upgrade",
    "ORDER_V17_FAILED",
    JSON.stringify({ orderId: "order_v18_upgrade", legacyStatus: "FAILED" }),
    "FAILED",
    3,
    "2099-01-01 00:00:00",
    "2026-08-28 05:32:00",
    "2026-08-28 05:32:30",
    "x",
  );
  insertLegacyOutbox.run(
    "outbox_v17_processing",
    "outbox-v17-processing",
    "order_v18_upgrade",
    "ORDER_V17_PROCESSING",
    JSON.stringify({ orderId: "order_v18_upgrade", legacyStatus: "PROCESSING" }),
    "PROCESSING",
    4,
    "2099-01-01 00:00:00",
    "2026-08-28 05:33:00",
    "2026-08-28 05:33:30",
    "legacy-processing",
  );
  insertLegacyOutbox.run(
    "outbox_v17_exhausted",
    "outbox-v17-exhausted",
    "order_v18_upgrade",
    "ORDER_V17_EXHAUSTED",
    JSON.stringify({ orderId: "order_v18_upgrade", legacyStatus: "PROCESSING", attempts: 100 }),
    "PROCESSING",
    100,
    "2099-01-01 00:00:00",
    "2026-08-28 05:34:00",
    null,
    null,
  );

  const before = {
    quotes: db.prepare("SELECT COUNT(*) AS count FROM commerce_quotes").get().count,
    orders: db.prepare("SELECT COUNT(*) AS count FROM commerce_orders").get().count,
    observations: db.prepare("SELECT COUNT(*) AS count FROM retail_observations").get().count,
    trades: db.prepare("SELECT COUNT(*) AS count FROM exchange_trades").get().count,
    outbox: db.prepare("SELECT COUNT(*) AS count FROM integration_outbox").get().count,
  };

  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(sqlFor("0013_v18_durable_workflows_market_ingestion.sql"));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  assert.deepEqual(
    {
      quotes: db.prepare("SELECT COUNT(*) AS count FROM commerce_quotes").get().count,
      orders: db.prepare("SELECT COUNT(*) AS count FROM commerce_orders").get().count,
      observations: db.prepare("SELECT COUNT(*) AS count FROM retail_observations").get().count,
      trades: db.prepare("SELECT COUNT(*) AS count FROM exchange_trades").get().count,
      outbox: db.prepare("SELECT COUNT(*) AS count FROM integration_outbox").get().count,
    },
    before,
  );
  assert.deepEqual(
    { ...db.prepare(`
      SELECT runtime_mode AS runtimeMode, signed_payload_json AS signedPayload
      FROM commerce_quotes WHERE id = 'quote_v18_upgrade'
    `).get() },
    { runtimeMode: "DEMO", signedPayload: null },
  );
  assert.equal(
    db.prepare("SELECT data_mode AS dataMode FROM retail_observations WHERE id = 'retail_v18_upgrade'").get().dataMode,
    "SEEDED_DEMO",
  );
  assert.deepEqual(
    { ...db.prepare(`
      SELECT state, legacy_imported AS legacyImported
      FROM exchange_settlement_states WHERE trade_id = 'trade_v18_upgrade'
    `).get() },
    { state: "LEGACY_PRE_V18", legacyImported: 1 },
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM workflow_commands").get().count, 0);
  assert.deepEqual(
    db.prepare(`
      SELECT id, status, attempt_count AS attemptCount,
        published_at AS publishedAt, last_error_code AS lastErrorCode,
        lease_owner AS leaseOwner, lease_token_sha256 AS leaseTokenSha256,
        lease_expires_at AS leaseExpiresAt
      FROM integration_outbox ORDER BY id
    `).all().map((row) => ({ ...row })),
    [
      {
        id: "outbox_v17_exhausted",
        status: "DEAD_LETTER",
        attemptCount: 100,
        publishedAt: null,
        lastErrorCode: "V17_OUTBOX_ATTEMPTS_EXHAUSTED",
        leaseOwner: null,
        leaseTokenSha256: null,
        leaseExpiresAt: null,
      },
      {
        id: "outbox_v17_failed",
        status: "FAILED",
        attemptCount: 3,
        publishedAt: null,
        lastErrorCode: "V17_OUTBOX_FAILURE_RECOVERED",
        leaseOwner: null,
        leaseTokenSha256: null,
        leaseExpiresAt: null,
      },
      {
        id: "outbox_v17_processing",
        status: "FAILED",
        attemptCount: 4,
        publishedAt: null,
        lastErrorCode: "V17_OUTBOX_PROCESSING_RECOVERED",
        leaseOwner: null,
        leaseTokenSha256: null,
        leaseExpiresAt: null,
      },
    ],
  );
  assert.deepEqual(
    db.prepare(`
      SELECT entity_id AS entityId,
        json_extract(detail_json, '$.fromStatus') AS fromStatus,
        json_extract(detail_json, '$.toStatus') AS toStatus,
        json_extract(detail_json, '$.attemptCount') AS attemptCount
      FROM audit_events
      WHERE action = 'V18_OUTBOX_LEGACY_RECOVERY'
      ORDER BY entity_id
    `).all().map((row) => ({ ...row })),
    [
      { entityId: "outbox_v17_exhausted", fromStatus: "PROCESSING", toStatus: "DEAD_LETTER", attemptCount: 100 },
      { entityId: "outbox_v17_failed", fromStatus: "FAILED", toStatus: "FAILED", attemptCount: 3 },
      { entityId: "outbox_v17_processing", fromStatus: "PROCESSING", toStatus: "FAILED", attemptCount: 4 },
    ],
  );

  const d1 = new D1DatabaseAdapter(db);
  assert.deepEqual(
    await backfillOutboxPayloadHashes({ db: d1, now: 2_000_000_000, batchSize: 10 }),
    { backfilled: 3, invalid: 0 },
  );
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS count FROM integration_outbox
    WHERE length(payload_sha256) = 64 AND state_updated_at = 2000000000
  `).get().count, 3);

  const firstLegacyClaim = await claimOutboxEvent({
    db: d1,
    workerId: "v18-upgrade-worker-a",
    now: 2_000_000_001,
  });
  const secondLegacyClaim = await claimOutboxEvent({
    db: d1,
    workerId: "v18-upgrade-worker-b",
    now: 2_000_000_001,
  });
  assert.deepEqual(
    [firstLegacyClaim, secondLegacyClaim].map((claim) => ({
      id: claim?.id,
      attemptCount: claim?.attemptCount,
    })),
    [
      { id: "outbox_v17_failed", attemptCount: 4 },
      { id: "outbox_v17_processing", attemptCount: 5 },
    ],
  );
  assert.equal(await claimOutboxEvent({
    db: d1,
    workerId: "v18-upgrade-worker-c",
    now: 2_000_000_001,
  }), null);
  assert.deepEqual(
    db.prepare(`
      SELECT outbox_id AS outboxId, event_type AS eventType,
        attempt_count AS attemptCount
      FROM integration_outbox_attempt_events ORDER BY outbox_id
    `).all().map((row) => ({ ...row })),
    [
      { outboxId: "outbox_v17_failed", eventType: "CLAIMED", attemptCount: 4 },
      { outboxId: "outbox_v17_processing", eventType: "CLAIMED", attemptCount: 5 },
    ],
  );
  assert.equal(db.prepare("SELECT quote_id AS quoteId FROM commerce_orders WHERE id = 'order_v18_upgrade'").get().quoteId, "quote_v18_upgrade");
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS count FROM audit_events
    WHERE action = 'V17_UNSIGNED_QUOTE_IMPORTED'
  `).get().count, 2);
  assert.throws(() => db.prepare(`
    INSERT INTO audit_events (
      id, request_id, actor_type, action, entity_type, entity_id, outcome, detail_json
    ) VALUES ('fake-v17-marker', 'fake-v17-marker-request', 'SYSTEM',
      'V17_UNSIGNED_QUOTE_IMPORTED', 'commerce_quote', 'quote_fake', 'SUCCEEDED', '{}')
  `).run(), /migration markers are sealed/);
  assert.throws(() => db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents,
      status, expires_at, runtime_mode
    ) VALUES ('quote_v18_new_unsigned', 'usr_v18_buyer', 'federal-ae9ap', 'mrc_0001',
      'quote-v18-new-unsigned-request', 1, 'STORAGE', 1428, 1428, 1446,
      'ACTIVE', 2000000000, 'DEMO')
  `).run(), /quote signature evidence is incomplete/);
  assert.throws(() => db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents,
      status, expires_at, runtime_mode, signed_payload_json
    ) VALUES ('quote_v18_partial', 'usr_v18_buyer', 'federal-ae9ap', 'mrc_0001',
      'quote-v18-partial-request', 1, 'STORAGE', 1428, 1428, 1446,
      'ACTIVE', 2000000000, 'DEMO', '{}')
  `).run(), /quote signature evidence is incomplete/);
  assert.throws(
    () => db.prepare("DELETE FROM commerce_quotes WHERE id = 'quote_v18_unreferenced'").run(),
    /V17 unsigned quotes are immutable/,
  );
  assert.equal(db.prepare(`
    SELECT COUNT(*) AS count FROM commerce_quotes WHERE id = 'quote_v18_unreferenced'
  `).get().count, 1);
});
