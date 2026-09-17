import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("dealer buy reuses one clientRequestId and does not promise pay-the-shop", async () => {
  const desk = await readRel("app/dealer/buy/dealer-buy-desk.tsx");
  assert.match(desk, /const clientRequestId = crypto\.randomUUID\(\)/);
  assert.match(desk, /clientRequestId,/);
  assert.doesNotMatch(desk, /clientRequestId: crypto\.randomUUID\(\)/);
  assert.match(desk, /not pay-the-shop/);
  assert.match(desk, /\/app\/deliver/);
  assert.match(desk, /no dealer Deliver page/);
});

test("bulk batch commit sends a chosen box count", async () => {
  const desk = await readRel("app/dealer/group-buy/dealer-pool-desk.tsx");
  assert.match(desk, /quantityBoxes: boxes/);
  assert.match(desk, /FFL shops only/);
  assert.match(desk, /not pay-the-shop/);
  assert.match(desk, /Confirm to vault/);
  assert.match(desk, /Consumers cannot join/);
});

test("dealer home Signals card trains reserve and list stock", async () => {
  const page = await readRel("app/dealer/page.tsx");
  assert.match(page, /Reserve at this shop/);
  assert.match(page, /List stock for shops/);
  assert.match(page, /Customers never see this board/);
  assert.doesNotMatch(page, /What just sold\. Claim a restock/);
});
