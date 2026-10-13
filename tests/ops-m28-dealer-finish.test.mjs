import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("dealer buy reuses one clientRequestId and does not promise pay-the-shop", async () => {
  const desk = await readRel("app/dealer/buy/dealer-buy-desk.tsx");
  assert.match(desk, /const clientRequestId = crypto\.randomUUID\(\)/);
  assert.match(desk, /clientRequestId,/);
  assert.doesNotMatch(desk, /clientRequestId: crypto\.randomUUID\(\)/);
  assert.match(desk, /not pay-the-shop/);
  assert.doesNotMatch(desk, /Open \/app\/deliver/);
  assert.match(desk, /no dealer Deliver page/);
  assert.match(desk, /Four Peaks Arizona/);
  assert.match(desk, /hub on Dealer Buy is not live/);
  assert.doesNotMatch(desk, /network shelf/);
  assert.match(desk, /on network/);
  assert.match(desk, /does not pay the shop/);
});

test("bulk batch commit sends a chosen box count", async () => {
  const desk = await readRel("app/dealer/bulk-batch/dealer-bulk-batch-desk.tsx");
  assert.match(desk, /quantityBoxes: boxes/);
  assert.match(desk, /FFL shops only/);
  assert.match(desk, /not pay-the-shop/);
  assert.match(desk, /Confirm to vault/);
  assert.match(desk, /Consumers cannot join/);
  assert.match(desk, /Confirm does not pay your shop/);
});

test("dealer home Signals card trains reserve and list stock", async () => {
  const page = await readRel("app/dealer-dashboard.tsx");
  assert.match(page, /Rescue/);
  assert.match(page, /List stock for shops/);
  assert.match(page, /Customers never see this board/);
  assert.match(page, /Hub is where those boxes sit/);
  assert.match(page, /Payment to you is not live/);
  assert.doesNotMatch(page, /What just sold\. Claim a restock/);
});

test("dealer consign trains sell-to-us and does not promise a shop payout", async () => {
  const desk = await readRel("app/dealer/consign/consign-desk.tsx");
  assert.match(desk, /sell-to-us/);
  assert.match(desk, /Payment to you is not live/);
  assert.match(desk, /Customers never see this/);
  assert.match(desk, /not List stock for shops/);
  assert.match(desk, /not pay-the-shop/);
  assert.match(desk, /Trainer step/);
});
