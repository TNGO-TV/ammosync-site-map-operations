import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("live allocation warehouse stays Arizona", async () => {
  const commerce = await readRel("lib/commerce.ts");
  const hubs = await readRel("lib/hub-inventory.ts");
  const vault = await readRel("lib/demo-vault-order.ts");
  assert.match(commerce, /export const WAREHOUSE_CODE = "FP-AZ-01"/);
  assert.match(hubs, /allocationWarehouse: "FP-AZ-01"/);
  assert.match(hubs, /CATALOG_DISPLAY/);
  assert.match(vault, /warehouse_code\)\s*VALUES \([\s\S]*'FP-AZ-01'/);
});

test("parked product is not trained as live", async () => {
  const dealerHome = await readRel("app/dealer-dashboard.tsx");
  const dealerBuy = await readRel("app/dealer/buy/dealer-buy-desk.tsx");
  const shelf = await readRel("app/public-shelf.tsx");
  assert.match(dealerHome, /Payment to you is not live/);
  assert.match(dealerBuy, /Not pay-the-shop/);
  assert.match(dealerBuy, /no dealer Deliver page/);
  assert.match(shelf, /Allocation still runs from Four Peaks Arizona/);
});

test("dealer hub helper matches the live BATCH desk", async () => {
  const helper = await readRel("tests/ops-desk-pages.mjs");
  assert.match(helper, /\/dealer\/bulk-batch/);
  assert.match(helper, /label: "Group Buys"/);
  assert.doesNotMatch(helper, /label: "POOL"/);
});
