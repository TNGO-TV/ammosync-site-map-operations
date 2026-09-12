import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const root = new URL("../", import.meta.url);

function sqlFor(name) {
  return readFileSync(new URL(`drizzle/${name}`, root), "utf8")
    .replaceAll("--> statement-breakpoint", "");
}

function applyMigration(db, name) {
  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(sqlFor(name));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function populatedV19Database() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql") && entry < "0016_")
    .sort()) {
    db.exec(sqlFor(name));
  }

  const insertMember = db.prepare(`
    INSERT INTO team_members (id, email, display_name, role, status)
    VALUES (?, ?, ?, ?, 'ACTIVE')
  `);
  insertMember.run(
    "usr_v21_upgrade_seller",
    "v21-upgrade-seller@example.test",
    "Legacy seller",
    "CUSTOMER",
  );
  insertMember.run(
    "usr_v21_upgrade_buyer",
    "v21-upgrade-buyer@example.test",
    "Legacy buyer",
    "CUSTOMER",
  );
  insertMember.run(
    "usr_v21_upgrade_ops",
    "v21-upgrade-ops@example.test",
    "Legacy Operations",
    "OPERATIONS",
  );

  db.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, seller_kind, seller_label,
      product_id, warehouse_code, state_code, quantity_listed,
      quantity_available, ask_unit_price_cents, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "listing_v21_upgrade",
    "usr_v21_upgrade_seller",
    "listing-v21-upgrade-request",
    "MEMBER",
    "Legacy private seller",
    "federal-ae9ap",
    "FP-AZ-01",
    "AZ",
    2,
    0,
    1500,
    "SOLD_OUT",
  );
  db.prepare(`
    INSERT INTO exchange_trades (
      id, listing_id, buyer_member_id, client_request_id, product_id,
      warehouse_code, state_code, quantity, unit_price_cents,
      merchandise_subtotal_cents, commission_cents, seller_proceeds_cents,
      total_cents, payment_provider, payment_reference, runtime_mode,
      business_date, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "trade_v21_upgrade",
    "listing_v21_upgrade",
    "usr_v21_upgrade_buyer",
    "trade-v21-upgrade-request",
    "federal-ae9ap",
    "FP-AZ-01",
    "AZ",
    2,
    1500,
    3000,
    90,
    2910,
    3000,
    "SIMULATION",
    "sim_capture_v21_upgrade",
    "DEMO",
    "2026-08-31",
    "ALLOCATED",
    "2026-08-31 10:00:00",
    "2026-08-31 10:01:00",
  );

  const insertMovement = db.prepare(`
    INSERT INTO exchange_custody_movements (
      id, trade_id, member_id, participant_kind, participant_label,
      product_id, warehouse_code, movement_type, quantity_delta
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertMovement.run(
    "exchange_release_v21_upgrade",
    "trade_v21_upgrade",
    "usr_v21_upgrade_seller",
    "MEMBER",
    "Legacy private seller",
    "federal-ae9ap",
    "FP-AZ-01",
    "EXCHANGE_RELEASE",
    -2,
  );
  insertMovement.run(
    "exchange_receipt_v21_upgrade",
    "trade_v21_upgrade",
    "usr_v21_upgrade_buyer",
    "MEMBER",
    "Legacy private buyer",
    "federal-ae9ap",
    "FP-AZ-01",
    "EXCHANGE_RECEIPT",
    2,
  );

  return db;
}

function quotedIdentifier(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function userTableNames(db) {
  return db.prepare(`
    SELECT name FROM sqlite_schema
    WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
    ORDER BY name
  `).all().map((row) => row.name);
}

function tableColumns(db, tableName) {
  return db.prepare(`PRAGMA table_info(${quotedIdentifier(tableName)})`)
    .all()
    .map((column) => column.name);
}

function stableRows(db, tableName, columns) {
  const selectedColumns = columns.map(quotedIdentifier).join(", ");
  return db.prepare(`SELECT ${selectedColumns} FROM ${quotedIdentifier(tableName)}`)
    .all()
    .map((row) => JSON.stringify(Object.fromEntries(
      columns.map((column) => [column, row[column]]),
    )))
    .sort();
}

function snapshotExistingTables(db) {
  return Object.fromEntries(userTableNames(db).map((tableName) => {
    const columns = tableColumns(db, tableName);
    return [tableName, {
      columns,
      rows: stableRows(db, tableName, columns),
    }];
  }));
}

test("0016 and 0017 upgrade a populated V19 database without rewriting existing records", () => {
  const db = populatedV19Database();
  const before = snapshotExistingTables(db);
  assert.equal(Object.keys(before).length, 89);
  assert.equal(before.exchange_trades.rows.length > 0, true);
  assert.equal(before.team_members.rows.length > 0, true);

  applyMigration(db, "0016_v21_private_exchange_sandbox.sql");
  applyMigration(db, "0017_v21_automatic_exception_queue.sql");

  for (const [tableName, snapshot] of Object.entries(before)) {
    assert.deepEqual(
      stableRows(db, tableName, snapshot.columns),
      snapshot.rows,
      `${tableName} changed while applying the additive V21 migrations`,
    );
  }

  const v21Tables = [
    "exchange_trade_receipts",
    "exchange_trade_sandbox_actions",
    "exchange_trade_sandbox_exceptions",
    "exchange_trade_sandbox_states",
    "exchange_trade_timeline_events",
  ];
  assert.deepEqual(
    userTableNames(db).filter((tableName) => v21Tables.includes(tableName)),
    v21Tables,
  );
  for (const tableName of v21Tables) {
    assert.equal(
      db.prepare(`SELECT COUNT(*) AS count FROM ${quotedIdentifier(tableName)}`).get().count,
      0,
      `${tableName} must begin empty after the additive upgrade`,
    );
  }

  const teamMemberColumns = tableColumns(db, "team_members");
  assert.ok(teamMemberColumns.includes("platform_user_id"));
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM team_members WHERE platform_user_id IS NOT NULL").get().count,
    0,
  );
  db.prepare("UPDATE team_members SET platform_user_id = ? WHERE id = ?")
    .run("platform-upgrade-seller", "usr_v21_upgrade_seller");
  db.prepare("UPDATE team_members SET platform_user_id = ? WHERE id = ?")
    .run("platform-upgrade-buyer", "usr_v21_upgrade_buyer");
  assert.throws(() => db.prepare(
    "UPDATE team_members SET platform_user_id = ? WHERE id = ?",
  ).run("platform-upgrade-seller", "usr_v21_upgrade_buyer"), /UNIQUE constraint failed/);
  assert.throws(() => db.prepare(
    "UPDATE team_members SET platform_user_id = '' WHERE id = ?",
  ).run("usr_v21_upgrade_ops"), /platform user id length is invalid/);

  assert.throws(() => db.prepare(`
    INSERT INTO exchange_trade_sandbox_exceptions (
      id, trade_id, failure_code, evidence_sha256, safe_summary, detected_at
    ) VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    "exception_v21_upgrade_invalid",
    "trade_v21_upgrade",
    "AUTOMATED_TEST_FAILURE",
    "a".repeat(64),
    "A legacy closed trade cannot be converted into an Operations exception.",
    2_000_000_000,
  ), /private exchange exception binding mismatch/);
  assert.throws(() => db.prepare(`
    INSERT INTO exchange_trade_sandbox_actions (
      id, trade_id, actor_member_id, client_request_id, action_type,
      payload_sha256, result_state, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    "action_v21_upgrade_invalid",
    "trade_v21_upgrade",
    "usr_v21_upgrade_ops",
    "operations-v21-upgrade-request",
    "OPERATIONS_REJECT",
    "b".repeat(64),
    "FAILED_RELEASED",
    2_000_000_001,
  ), /private exchange action/);
  assert.throws(() => db.prepare(`
    INSERT INTO custody_accounts (
      id, account_type, warehouse_code, entity_type, entity_id
    ) VALUES (?, 'EXCHANGE_TRADE_ESCROW', 'FP-AZ-01', 'exchange_trade', ?)
  `).run(
    "account_v21_upgrade_invalid_escrow",
    "trade_v21_upgrade",
  ), /custody account entity binding mismatch/);

  const requiredTriggers = [
    "custody_accounts_entity_binding",
    "custody_lot_transfers_exchange_sandbox_binding",
    "exchange_trade_receipts_binding",
    "exchange_trade_receipts_no_delete",
    "exchange_trade_receipts_no_update",
    "exchange_trade_sandbox_actions_binding",
    "exchange_trade_sandbox_actions_exception_gate",
    "exchange_trade_sandbox_actions_no_delete",
    "exchange_trade_sandbox_actions_no_update",
    "exchange_trade_sandbox_exceptions_insert_binding",
    "exchange_trade_sandbox_exceptions_no_delete",
    "exchange_trade_sandbox_exceptions_resolution",
    "exchange_trade_sandbox_failure_requires_resolution",
    "exchange_trade_sandbox_match_projection",
    "exchange_trade_sandbox_states_insert_binding",
    "exchange_trade_sandbox_states_no_delete",
    "exchange_trade_sandbox_states_transition",
    "exchange_trade_sandbox_terminal_projection",
    "exchange_trade_timeline_events_binding",
    "exchange_trade_timeline_events_no_delete",
    "exchange_trade_timeline_events_no_update",
    "team_members_platform_user_length_insert",
    "team_members_platform_user_length_update",
  ];
  assert.deepEqual(db.prepare(`
    SELECT name FROM sqlite_schema
    WHERE type = 'trigger' AND name IN (${requiredTriggers.map(() => "?").join(", ")})
    ORDER BY name
  `).all(...requiredTriggers).map((row) => row.name), [...requiredTriggers].sort());

  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
});
