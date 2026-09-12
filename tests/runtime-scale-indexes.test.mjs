import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const root = new URL("../", import.meta.url);

function migratedDatabase() {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("drizzle/", root)).filter((entry) => entry.endsWith(".sql")).sort()) {
    database.exec(
      readFileSync(new URL(`drizzle/${name}`, root), "utf8")
        .replaceAll("--> statement-breakpoint", ""),
    );
  }
  return database;
}

function indexNames(database, table) {
  return new Set(database.prepare(`PRAGMA index_list(${table})`).all().map(({ name }) => name));
}

function queryPlan(database, sql, ...bindings) {
  return database.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...bindings)
    .map(({ detail }) => String(detail))
    .join("\n");
}

test("V37 runtime migrations install every bounded-work index", () => {
  const database = migratedDatabase();

  assert.ok(indexNames(database, "group_buy_campaigns").has("group_buy_campaigns_due_close_idx"));
  assert.ok(indexNames(database, "group_buy_participant_acceptances").has("group_buy_acceptances_due_expiry_idx"));
  assert.ok(indexNames(database, "group_buy_close_snapshots").has("group_buy_close_snapshots_finalization_idx"));
  assert.ok(indexNames(database, "integration_outbox").has("integration_outbox_status_lease_idx"));
  assert.ok(indexNames(database, "integration_outbox").has("integration_outbox_unhashed_idx"));
  assert.ok(indexNames(database, "workflow_webhook_resolution_events")
    .has("workflow_webhook_resolution_events_delivery_resolution_idx"));
});

test("maintenance queries select the new runtime indexes", () => {
  const database = migratedDatabase();

  assert.match(queryPlan(database, `
    SELECT id FROM group_buy_campaigns
    WHERE status = 'OPEN' AND closes_at <= ?
    ORDER BY closes_at, id LIMIT ?
  `, 1_000, 10), /group_buy_campaigns_due_close_idx/);
  assert.match(queryPlan(database, `
    SELECT id FROM group_buy_participant_acceptances
    WHERE status = 'PENDING' AND decision_expires_at <= ?
    ORDER BY decision_expires_at, id LIMIT ?
  `, 1_000, 10), /group_buy_acceptances_due_expiry_idx/);
  const finalizationPlan = queryPlan(database, `
    SELECT id FROM group_buy_close_snapshots INDEXED BY group_buy_close_snapshots_finalization_idx
    WHERE status IN ('ACCEPTING', 'READY')
    ORDER BY updated_at, id LIMIT ?
  `, 10);
  assert.match(finalizationPlan, /group_buy_close_snapshots_finalization_idx/);
  assert.doesNotMatch(finalizationPlan, /USE TEMP B-TREE/);
  assert.match(queryPlan(database, `
    SELECT id FROM integration_outbox
    WHERE payload_sha256 IS NULL
    ORDER BY created_at, id LIMIT ?
  `, 10), /integration_outbox_unhashed_idx/);
  assert.match(queryPlan(database, `
    SELECT id FROM integration_outbox
    WHERE status = 'PROCESSING' AND lease_expires_at <= ?
  `, 1_000), /integration_outbox_status_lease_idx/);
  assert.match(queryPlan(database, `
    SELECT id FROM workflow_webhook_resolution_events
    WHERE delivery_id = ? AND resolution = 'OBSERVED'
  `, "delivery-v37"), /workflow_webhook_resolution_events_delivery_resolution_idx/);
});
