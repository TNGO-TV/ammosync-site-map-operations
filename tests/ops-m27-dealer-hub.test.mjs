import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("dealer list stock and shop request send a hub", async () => {
  const desk = await readRel("app/dealer/signals/signals-desk.tsx");
  assert.match(desk, /warehouseCode: hub/);
  assert.match(desk, /List stock for shops/);
  assert.match(desk, /Send a Flare/);
  assert.match(desk, /Hub is where those boxes sit/);
  assert.match(desk, /not a Four Peaks allocation/);
  assert.match(desk, /Customers never see it/);
});

test("dealer signals API accepts warehouseCode and still maps TAKE", async () => {
  const route = await readRel("app/api/dealer/signals/route.ts");
  assert.match(route, /warehouseCode/);
  assert.match(route, /NETWORK_WAREHOUSES/);
  assert.match(route, /action === "OFFER"/);
  assert.match(route, /action === "TAKE"/);
  assert.match(route, /takeDealerSignal/);
});

test("shop row write validates hub and TAKE mapping is unchanged", async () => {
  const lib = await readRel("lib/dealer-signals.ts");
  assert.match(lib, /function resolveWarehouse/);
  assert.match(lib, /UNKNOWN_HUB/);
  assert.match(lib, /source === "CUSTOMER_SEARCH" \? "RESERVED" : "TAKEN"/);
  assert.match(lib, /insertShopRow\("DEALER_OFFER"/);
});
