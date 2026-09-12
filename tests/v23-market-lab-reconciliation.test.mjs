import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const root = new URL("../", import.meta.url);
const migrations = readdirSync(new URL("../drizzle/", import.meta.url))
  .filter((name) => name.endsWith(".sql"))
  .sort();
const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const OWNER_ID = "owner-upgrade-fixture";
const SUBMISSION_ID = "00000000-0000-4000-8000-000000000123";
const NONCE_ID = "00000000-0000-4000-8000-000000000124";
const TERVORY_TABLES = [
  "tervory_cloud_heartbeat",
  "tervory_enrichment_events",
  "tervory_enrichment_facts",
  "tervory_job_events",
  "tervory_job_write_guards",
  "tervory_license_observations",
  "tervory_licenses",
  "tervory_locations",
  "tervory_monthly_snapshots",
  "tervory_organizations",
  "tervory_processing_jobs",
  "tervory_reconciliation_exceptions",
  "tervory_reconciliation_type_totals",
  "tervory_reconciliations",
  "tervory_source_evidence",
  "tervory_source_files",
  "tervory_source_records",
  "tervory_worker_events",
];

function applyMigration(db, name) {
  const sql = readFileSync(new URL(`drizzle/${name}`, root), "utf8")
    .replaceAll("--> statement-breakpoint", "");
  db.exec(sql);
}

test("the deployed owner-capture state upgrades through V23 without losing private evidence", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of migrations.filter((entry) => entry < "0022_")) applyMigration(db, name);

  db.prepare(`
    INSERT INTO team_members (id, email, display_name, role, status)
    VALUES (?, 'zenas.capetown@gmail.com', 'Owner upgrade fixture', 'OPERATIONS', 'ACTIVE')
  `).run(OWNER_ID);
  const now = Number(db.prepare("SELECT CAST(strftime('%s', 'now') AS INTEGER) AS now").get().now);
  db.prepare(`
    INSERT INTO market_research_capture_submissions (
      id, client_request_id, owner_member_id, envelope_schema, encryption_key_id,
      wrapped_key, iv, ciphertext_byte_size, ciphertext_sha256, storage_binding,
      storage_object_key, storage_etag, storage_receipt_sha256, queue_receipt_key_id,
      queue_receipt_hmac, received_at, recorded_at
    ) VALUES (?, ?, ?, 'ammosync-owner-capture-envelope-v1', ?, ?, ?, 21, ?,
      'RESEARCH_EVIDENCE', ?, 'upgrade-etag', ?, ?, ?, ?, ?)
  `).run(
    SUBMISSION_ID,
    SUBMISSION_ID,
    OWNER_ID,
    HASH_A,
    "A".repeat(512),
    "A".repeat(16),
    HASH_A,
    `research/console/ciphertext/sha256/aa/${HASH_A}`,
    HASH_B,
    HASH_B,
    "A".repeat(43),
    now,
    now,
  );
  db.prepare(`
    INSERT INTO market_research_capture_events (
      id, submission_id, sequence, event_type, supersedes_event_id, actor_type,
      actor_member_id, engine_key_id, safe_code, evidence_sha256, occurred_at, recorded_at
    ) VALUES ('upgrade-received', ?, 1, 'RECEIVED', NULL, 'OWNER', ?, NULL, NULL, ?, ?, ?)
  `).run(SUBMISSION_ID, OWNER_ID, HASH_A, now, now);
  db.prepare(`
    INSERT INTO market_research_capture_bridge_nonces (
      id, bridge_key_id, request_method, request_path, request_body_sha256,
      request_signature_sha256, received_at, expires_at, recorded_at
    ) VALUES (?, ?, 'POST', '/api/operations/research-captures/bridge/lease', ?, ?, ?, ?, ?)
  `).run(NONCE_ID, HASH_B, HASH_A, HASH_B, now, now + 90, now);

  const evidenceBefore = {
    submission: db.prepare("SELECT * FROM market_research_capture_submissions WHERE id = ?").get(SUBMISSION_ID),
    event: db.prepare("SELECT * FROM market_research_capture_events WHERE id = 'upgrade-received'").get(),
    nonce: db.prepare("SELECT * FROM market_research_capture_bridge_nonces WHERE id = ?").get(NONCE_ID),
  };

  for (const name of migrations.filter((entry) => entry >= "0022_")) applyMigration(db, name);

  assert.deepEqual(
    db.prepare("SELECT * FROM market_research_capture_submissions WHERE id = ?").get(SUBMISSION_ID),
    evidenceBefore.submission,
  );
  assert.deepEqual(
    db.prepare("SELECT * FROM market_research_capture_events WHERE id = 'upgrade-received'").get(),
    evidenceBefore.event,
  );
  assert.deepEqual(
    db.prepare("SELECT * FROM market_research_capture_bridge_nonces WHERE id = ?").get(NONCE_ID),
    evidenceBefore.nonce,
  );
  const tableNames = db.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
    ORDER BY name
  `).all().map((row) => row.name);
  assert.equal(tableNames.filter((name) => !name.startsWith("tervory_")).length, 109);
  assert.deepEqual(tableNames.filter((name) => name.startsWith("tervory_")), TERVORY_TABLES);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");

  const requiredTriggers = [
    "commerce_orders_quote_binding_insert",
    "inventory_balances_warehouse_merchant_insert",
    "market_research_capture_bridge_nonces_no_delete",
    "market_research_capture_events_no_delete",
    "market_research_capture_submissions_no_update",
  ];
  assert.deepEqual(
    db.prepare(`
      SELECT name FROM sqlite_master
      WHERE type = 'trigger' AND name IN (${requiredTriggers.map(() => "?").join(",")})
      ORDER BY name
    `).all(...requiredTriggers).map((row) => row.name),
    [...requiredTriggers].sort(),
  );
  assert.throws(
    () => db.prepare("UPDATE market_research_capture_submissions SET storage_etag = storage_etag WHERE id = ?").run(SUBMISSION_ID),
    /immutable/,
  );
  assert.throws(
    () => db.prepare("DELETE FROM market_research_capture_events WHERE id = 'upgrade-received'").run(),
    /append-only/,
  );
  assert.throws(
    () => db.prepare("DELETE FROM market_research_capture_bridge_nonces WHERE id = ?").run(NONCE_ID),
    /append-only/,
  );
});
