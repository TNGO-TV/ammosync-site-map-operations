import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("hub inventory is a separate table from the AZ allocation locker", async () => {
  const hub = await readRel("lib/hub-inventory.ts");
  assert.match(hub, /inventory_hub_balances/);
  assert.match(hub, /PRIMARY KEY \(product_id, warehouse_code\)/);
  assert.match(hub, /allocationWarehouse: \"FP-AZ-01\"/);
  assert.match(hub, /CATALOG_DISPLAY/);
  assert.match(hub, /BUY_SHELF_SEED/);
  assert.doesNotMatch(hub, /ALTER TABLE inventory_balances/);
});

test("warehouses API returns hub balances without requiring a new route", async () => {
  const route = await readRel("app/api/warehouses/route.ts");
  assert.match(route, /listHubInventory/);
  assert.match(route, /requireActiveMember/);
});

test("public shelf keeps catalog prices and tells the truth about allocation", async () => {
  const shelf = await readRel("app/public-shelf.tsx");
  assert.match(shelf, /\$13\.80|groupBuyPriceCents/);
  assert.match(shelf, /Network map is catalog display/);
  assert.match(shelf, /Allocation still runs from Four Peaks Arizona/);
  assert.doesNotMatch(shelf, /five live inventor/i);
});

test("AZ allocation locker PK is unchanged", async () => {
  const locker = await readRel("lib/commerce-locker.ts");
  assert.match(locker, /CREATE TABLE IF NOT EXISTS inventory_balances/);
  assert.match(locker, /product_id TEXT PRIMARY KEY NOT NULL/);
});
