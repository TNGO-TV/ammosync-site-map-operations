import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const migrationDirectory = new URL("../drizzle/", import.meta.url);
const migrationName = readdirSync(migrationDirectory).find((name) => /^0026_.*\.sql$/u.test(name));
assert.ok(migrationName, "The Tervory migration must be version 0026.");
const migrationUrl = new URL(migrationName, migrationDirectory);
const migration = readFileSync(migrationUrl, "utf8").replaceAll("--> statement-breakpoint", "");

function sourceValues({ id, kind, scope, state, hash }) {
  return [
    id, kind, "2026-08", scope, state, "https://www.atf.gov/firearms/source",
    `${scope.toLowerCase()}.csv`, `tervory/atf/2026-08/${scope.toLowerCase()}/${hash}/source.csv`,
    hash, "owner", 1,
  ];
}

function insertSource(db, values) {
  db.prepare(`
    INSERT INTO tervory_source_files (
      id, dataset_kind, source_period, scope_code, state_code, source_url,
      original_filename, media_type, object_key, sha256, byte_size, status,
      total_records, accepted_records, rejected_records, duplicate_records,
      warning_records, received_by_user_id, received_at, finalized_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'text/csv', ?, ?, 1, 'INGESTED', 1, 1, 0, 0, 0, ?, ?, ?)
  `).run(...values, 1);
}

test("the isolated migration installs all Tervory tables and integrity guards", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(migration);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'tervory_%' ORDER BY name").all();
  assert.equal(tables.length, 15);
  const triggers = db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'tervory_%'").all();
  assert.ok(triggers.length >= 20);
  assert.ok(triggers.some((row) => row.name === "tervory_snapshot_clean_guard"));
  assert.ok(triggers.some((row) => row.name === "tervory_enrichment_status_guard"));
  db.close();
});

test("database guards block source mutation and an unclean monthly snapshot", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(migration);
  const nationalHash = "a".repeat(64);
  const stateHash = "b".repeat(64);
  insertSource(db, sourceValues({ id: "source-national", kind: "ATF_FFL_COMPLETE", scope: "US", state: null, hash: nationalHash }));
  insertSource(db, sourceValues({ id: "source-arizona", kind: "ATF_FFL_STATE", scope: "AZ", state: "AZ", hash: stateHash }));
  db.prepare(`
    INSERT INTO tervory_reconciliations (
      id, source_period, state_code, national_source_file_id, state_source_file_id,
      status, national_record_count, state_record_count, matched_record_count,
      exception_count, type_mismatch_count, accounting_imbalance_count,
      evidence_sha256, completed_by_user_id, completed_at
    ) VALUES ('recon-unclean', '2026-08', 'AZ', 'source-national', 'source-arizona',
      'EXCEPTIONS', 0, 0, 0, 0, 0, 1, ?, 'owner', 2)
  `).run("c".repeat(64));
  assert.throws(() => db.prepare(`
    INSERT INTO tervory_monthly_snapshots (
      id, source_period, state_code, national_source_file_id, state_source_file_id,
      reconciliation_id, record_count, evidence_sha256, published_by_user_id, published_at
    ) VALUES ('snapshot-bad', '2026-08', 'AZ', 'source-national', 'source-arizona',
      'recon-unclean', 0, ?, 'owner', 3)
  `).run("c".repeat(64)), /TERVORY_UNCLEAN_SNAPSHOT_BLOCKED/u);
  assert.throws(
    () => db.prepare("UPDATE tervory_source_files SET source_url = 'https://www.atf.gov/changed' WHERE id = 'source-national'").run(),
    /TERVORY_SOURCE_IDENTITY_IMMUTABLE/u,
  );
  assert.throws(
    () => db.prepare("DELETE FROM tervory_source_files WHERE id = 'source-arizona'").run(),
    /TERVORY_SOURCE_DELETE_BLOCKED/u,
  );
  db.close();
});

test("database guards admit a fully accounted exact national-to-state control", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(migration);
  const sourceHash = "a".repeat(64);
  const canonicalHash = "b".repeat(64);
  const identity = JSON.stringify({
    licenseNumber: "9-86-001-01-7L-00001",
    licenseType: "01",
    premiseState: "AZ",
  });
  for (const source of [
    { id: "source-clean-national", kind: "ATF_FFL_COMPLETE", scope: "US", state: null, hash: sourceHash },
    { id: "source-clean-arizona", kind: "ATF_FFL_STATE", scope: "AZ", state: "AZ", hash: "c".repeat(64) },
  ]) {
    db.prepare(`
      INSERT INTO tervory_source_files (
        id, dataset_kind, source_period, scope_code, state_code, source_url,
        original_filename, media_type, object_key, sha256, byte_size,
        received_by_user_id, received_at
      ) VALUES (?, ?, '2026-08', ?, ?, 'https://www.atf.gov/firearms/source',
        ?, 'text/csv', ?, ?, 1, 'owner', 1)
    `).run(source.id, source.kind, source.scope, source.state, `${source.scope}.csv`, `tervory/${source.id}`, source.hash);
    db.prepare(`
      INSERT INTO tervory_processing_jobs (
        id, source_file_id, status, created_by_user_id, created_at, updated_at
      ) VALUES (?, ?, 'RUNNING', 'owner', 1, 1)
    `).run(`job-${source.scope}`, source.id);
  }
  db.prepare(`
    INSERT INTO tervory_organizations (
      id, source_identity_sha256, license_name, business_name, normalized_name,
      first_seen_period, last_seen_period, created_at, updated_at
    ) VALUES ('organization-one', ?, 'ARIZONA LICENSEE', 'DESERT ARMORY',
      'ARIZONA LICENSEE · DESERT ARMORY', '2026-08', '2026-08', 1, 1)
  `).run("d".repeat(64));
  db.prepare(`
    INSERT INTO tervory_locations (
      id, address_sha256, premise_street, premise_city, premise_state, premise_zip,
      first_seen_period, last_seen_period, created_at, updated_at
    ) VALUES ('location-one', ?, '123 MAIN ST', 'PHOENIX', 'AZ', '85001',
      '2026-08', '2026-08', 1, 1)
  `).run("e".repeat(64));
  db.prepare(`
    INSERT INTO tervory_licenses (
      id, license_number, region, district, county_code, license_type,
      expiration_code, sequence_number, organization_id, location_id,
      first_seen_period, last_seen_period, created_at, updated_at
    ) VALUES ('tervory_lic_9860010100001', '9-86-001-01-7L-00001', '9', '86', '001', '01',
      '7L', '00001', 'organization-one', 'location-one', '2026-08', '2026-08', 1, 1)
  `).run();
  for (const source of [
    { id: "source-clean-national", record: "record-national", scope: "US" },
    { id: "source-clean-arizona", record: "record-state", scope: "AZ" },
  ]) {
    db.prepare(`
      INSERT INTO tervory_source_records (
        id, source_file_id, record_number, license_id, raw_sha256,
        canonical_sha256, disposition, warning_json, normalized_json, recorded_at
      ) VALUES (?, ?, 1, 'tervory_lic_9860010100001', ?, ?, 'ACCEPTED', '[]', ?, 2)
    `).run(source.record, source.id, source.scope === "US" ? "f".repeat(64) : "1".repeat(64), canonicalHash, identity);
    db.prepare(`
      INSERT INTO tervory_license_observations (
        id, source_record_id, source_file_id, license_id, license_number,
        organization_id, location_id, source_period, scope_code, state_code,
        license_type, canonical_sha256, identity_json, observed_at
      ) VALUES (?, ?, ?, 'tervory_lic_9860010100001', '9-86-001-01-7L-00001',
        'organization-one', 'location-one', '2026-08', ?, 'AZ', '01', ?, ?, 2)
    `).run(`observation-${source.scope}`, source.record, source.id, source.scope, canonicalHash, identity);
    db.prepare(`
      UPDATE tervory_processing_jobs SET status = 'SUCCEEDED', cursor_record = 1,
        total_records = 1, accepted_records = 1, updated_at = 2, completed_at = 2
      WHERE source_file_id = ?
    `).run(source.id);
    db.prepare(`
      UPDATE tervory_source_files SET status = 'INGESTED', total_records = 1,
        accepted_records = 1, header_json = '[]', finalized_at = 2
      WHERE id = ?
    `).run(source.id);
  }
  const evidenceHash = "9".repeat(64);
  db.prepare(`
    INSERT INTO tervory_reconciliations (
      id, source_period, state_code, national_source_file_id, state_source_file_id,
      status, national_record_count, state_record_count, matched_record_count,
      exception_count, type_mismatch_count, accounting_imbalance_count,
      evidence_sha256, completed_by_user_id, completed_at
    ) VALUES ('recon-clean', '2026-08', 'AZ', 'source-clean-national', 'source-clean-arizona',
      'CLEAN', 1, 1, 1, 0, 0, 0, ?, 'owner', 3)
  `).run(evidenceHash);
  db.prepare(`
    INSERT INTO tervory_reconciliation_type_totals (
      reconciliation_id, license_type, national_count, state_count, delta, status
    ) VALUES ('recon-clean', '01', 1, 1, 0, 'MATCH')
  `).run();
  db.prepare(`
    INSERT INTO tervory_monthly_snapshots (
      id, source_period, state_code, national_source_file_id, state_source_file_id,
      reconciliation_id, record_count, evidence_sha256, published_by_user_id, published_at
    ) VALUES ('snapshot-clean', '2026-08', 'AZ', 'source-clean-national', 'source-clean-arizona',
      'recon-clean', 1, ?, 'owner', 4)
  `).run(evidenceHash);
  assert.equal(db.prepare("SELECT record_count AS recordCount FROM tervory_monthly_snapshots WHERE id = 'snapshot-clean'").get().recordCount, 1);
  db.close();
});
