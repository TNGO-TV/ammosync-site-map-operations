import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const root = new URL("../", import.meta.url);

function sqlFor(name) {
  return readFileSync(new URL(`drizzle/${name}`, root), "utf8")
    .replaceAll("--> statement-breakpoint", "");
}

function v18Database() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql") && entry < "0014_")
    .sort()) {
    db.exec(sqlFor(name));
  }
  return db;
}

function seedLegacyV18Offer(db) {
  const product = db.prepare(`
    SELECT gtin, manufacturer, manufacturer_sku AS manufacturerSku,
      rounds_per_box AS roundsPerBox
    FROM intelligence_products WHERE status = 'ACTIVE' ORDER BY id LIMIT 1
  `).get();
  db.prepare(`
    INSERT INTO team_members (id, email, display_name, role, status)
    VALUES ('ops-v19-upgrade', 'ops-v19-upgrade@example.test', 'Upgrade operator', 'OPERATIONS', 'ACTIVE')
  `).run();
  db.prepare(`
    INSERT INTO market_sources (
      id, display_name, base_url, access_method, approval_status,
      authentication_policy, robots_policy, rate_limit_per_minute,
      approved_by_member_id, approval_evidence_sha256, created_at
    ) VALUES (
      'source-v19-upgrade', 'Upgrade source', 'https://upgrade.example.test/catalog',
      'LICENSED_API', 'APPROVED', 'APPROVED_CREDENTIAL', 'VERIFIED_COMPLIANT',
      60, 'ops-v19-upgrade', ?, 100
    )
  `).run("b".repeat(64));
  db.prepare(`
    INSERT INTO market_source_rights (
      id, source_id, decision, rights_basis, permitted_use, effective_at,
      expires_at, terms_evidence_sha256, approved_by_member_id, created_at
    ) VALUES (
      'rights-v19-upgrade', 'source-v19-upgrade', 'APPROVED', 'LICENSED_API',
      'INDEX_ELIGIBLE', 100, NULL, ?, 'ops-v19-upgrade', 100
    )
  `).run("c".repeat(64));
  db.prepare(`
    INSERT INTO market_ingestion_runs (
      id, source_id, rights_record_id, request_id, request_payload_sha256,
      data_mode, parser_version, rules_version, status, started_at
    ) VALUES (
      'run-v19-upgrade', 'source-v19-upgrade', 'rights-v19-upgrade',
      'request-v19-upgrade', ?, 'SHADOW', 'parser-v18', 'rules-v18', 'RUNNING', 1000
    )
  `).run("d".repeat(64));
  db.prepare(`
    INSERT INTO market_fetch_attempts (
      id, run_id, attempt_number, request_url, request_evidence_sha256,
      outcome, http_status, occurred_at
    ) VALUES (
      'fetch-v19-upgrade', 'run-v19-upgrade', 1,
      'https://upgrade.example.test/catalog/feed', ?, 'RECEIVED', 200, 1001
    )
  `).run("e".repeat(64));
  db.prepare(`
    INSERT INTO market_raw_evidence (
      id, run_id, fetch_attempt_id, source_id, data_mode, media_type,
      raw_body_base64, content_sha256, byte_length, retrieved_at
    ) VALUES (
      'raw-v19-upgrade', 'run-v19-upgrade', 'fetch-v19-upgrade',
      'source-v19-upgrade', 'SHADOW', 'application/json', 'e30=', ?, 2, 1002
    )
  `).run("f".repeat(64));
  db.prepare(`
    INSERT INTO market_normalized_offers (
      id, run_id, raw_evidence_id, source_id, external_offer_id, data_mode,
      observed_at, source_url, retailer, gtin, manufacturer, manufacturer_sku,
      package_condition, pack_count, rounds_per_pack, total_rounds,
      item_price_cents, mandatory_shipping_cents, mandatory_hazmat_cents,
      mandatory_handling_cents, currency, destination_state_code,
      mandatory_fees_confirmed, landed_price_cents, landed_price_per_round_micros,
      availability, disposition, prompt_injection_status, dedupe_sha256,
      parser_version, rules_version, created_at
    ) VALUES (
      'offer-v19-upgrade', 'run-v19-upgrade', 'raw-v19-upgrade',
      'source-v19-upgrade', 'legacy-offer-v19-upgrade', 'SHADOW', 1000,
      'https://upgrade.example.test/catalog/legacy-offer', 'Upgrade retailer',
      ?, ?, ?, 'FACTORY_SEALED', 1, ?, ?, 1400, 100, 50, 0,
      'USD', 'AZ', 1, 1550, ?, 'IN_STOCK', 'NORMALIZED', 'CLEAR', ?,
      'parser-v18', 'rules-v18', 1003
    )
  `).run(
    product.gtin, product.manufacturer, product.manufacturerSku,
    Number(product.roundsPerBox), Number(product.roundsPerBox),
    Math.round(1550 * 1_000_000 / Number(product.roundsPerBox)), "1".repeat(64),
  );
  db.prepare(`
    UPDATE market_ingestion_runs SET status = 'SUCCEEDED', completed_at = 1004
    WHERE id = 'run-v19-upgrade'
  `).run();
}

test("the V19 migrations upgrade populated V18 state additively without changing customer or legacy market records", () => {
  const db = v18Database();
  const before = {
    products: db.prepare("SELECT COUNT(*) AS count FROM products").get().count,
    outlooks: db.prepare("SELECT COUNT(*) AS count FROM market_outlooks").get().count,
    intelligenceProducts: db.prepare("SELECT COUNT(*) AS count FROM intelligence_products").get().count,
    quotes: db.prepare("SELECT COUNT(*) AS count FROM commerce_quotes").get().count,
  };
  const productId = db.prepare("SELECT id FROM intelligence_products ORDER BY id LIMIT 1").get().id;
  db.prepare(`
    INSERT INTO retail_observations (
      id, product_id, observed_at, source_id, source_name, retailer, source_url,
      listed_price_cents, shipping_price_cents, pack_rounds, availability,
      evidence_status, rights_basis, capture_hash, confidence_pct, retrieved_at,
      data_mode, created_at
    ) VALUES (
      'demo-observation-v19-upgrade', ?, '2026-08-27T10:00:00Z',
      'demo-source-v19-upgrade', 'Demo source', 'Demo retailer',
      'https://example.test/demo-offer', 2000, 0, 50, 'IN_STOCK',
      'LICENSED_BACKFILL', 'PARTNER_EXPORT', ?, 80,
      '2026-08-27T10:01:00Z', 'SEEDED_DEMO', '2026-08-27 10:01:00'
    )
  `).run(productId, "a".repeat(64));
  seedLegacyV18Offer(db);

  for (const migration of [
    "0014_v19_shadow_market_lab.sql",
    "0015_v19_shadow_integrity_gates.sql",
  ]) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(sqlFor(migration));
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }

  assert.deepEqual({
    products: db.prepare("SELECT COUNT(*) AS count FROM products").get().count,
    outlooks: db.prepare("SELECT COUNT(*) AS count FROM market_outlooks").get().count,
    intelligenceProducts: db.prepare("SELECT COUNT(*) AS count FROM intelligence_products").get().count,
    quotes: db.prepare("SELECT COUNT(*) AS count FROM commerce_quotes").get().count,
  }, before);
  assert.equal(db.prepare("SELECT data_mode AS dataMode FROM retail_observations WHERE id = 'demo-observation-v19-upgrade'").get().dataMode, "SEEDED_DEMO");
  assert.equal(db.prepare("SELECT destination_postal_code AS destinationPostalCode FROM market_normalized_offers WHERE id = 'offer-v19-upgrade'").get().destinationPostalCode, "LEGACY_UNSPECIFIED");
  assert.deepEqual(db.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'trigger' AND name IN (
      'market_normalized_offers_binding',
      'market_normalized_offers_no_update',
      'market_normalized_offers_no_delete'
    ) ORDER BY name
  `).all().map((row) => row.name), [
    "market_normalized_offers_binding",
    "market_normalized_offers_no_delete",
    "market_normalized_offers_no_update",
  ]);
  assert.throws(() => db.prepare(`
    UPDATE market_normalized_offers SET destination_postal_code = '85004'
    WHERE id = 'offer-v19-upgrade'
  `).run(), /immutable/);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM market_feature_snapshots").get().count, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM market_comparable_classes").get().count, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM market_predictions").get().count, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM market_model_promotion_events").get().count, 0);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});
