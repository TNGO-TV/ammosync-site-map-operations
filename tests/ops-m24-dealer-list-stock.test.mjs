import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("dealer signals desk lists stock for shops on the dealer board only", async () => {
  const desk = await readRel("app/dealer/requests/signals-desk.tsx");
  assert.match(desk, /List stock for shops/);
  assert.match(desk, /action: "OFFER"/);
  assert.match(desk, /DEALER_OFFER/);
  assert.match(desk, /Listed for shops/);
  assert.match(desk, /Customers never see it/);
  assert.match(desk, /not a sale to AmmoSync/);
  assert.match(desk, /Payment is not live/);
});

test("customer signal reserve copy stays on the same desk", async () => {
  const desk = await readRel("app/dealer/requests/signals-desk.tsx");
  assert.match(desk, /Reserve at this shop/);
  assert.match(desk, /CUSTOMER_SEARCH/);
  assert.match(desk, /AmmoSync owns the lot/);
  assert.match(desk, /We have not paid you yet/);
  assert.match(desk, /Post shop request/);
});

test("dealer signals API still accepts OFFER and TAKE", async () => {
  const route = await readRel("app/api/dealer/signals/route.ts");
  assert.match(route, /requireDealerClaimActor/);
  assert.match(route, /action === "OFFER"/);
  assert.match(route, /postDealerOffer/);
  assert.match(route, /action === "TAKE"/);
  assert.match(route, /takeDealerSignal/);
});
