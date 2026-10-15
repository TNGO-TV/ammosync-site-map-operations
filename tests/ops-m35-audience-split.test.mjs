import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("Group Buy API refuses dealers", async () => {
  const route = await readRel("app/api/group-buys/route.ts");
  assert.match(route, /GROUP_BUY_REQUIRES_CONSUMER/);
  assert.match(route, /Dealers use Bulk Batch/);
  assert.doesNotMatch(route, /listDeskDealerPool/);
});

test("Bulk Batch API refuses consumers", async () => {
  const route = await readRel("app/api/bulk-batch/route.ts");
  assert.match(route, /BULK_BATCH_REQUIRES_DEALER/);
});

test("dealer Bulk Batch page does not import the consumer Group Buy desk", async () => {
  const page = await readRel("app/dealer/bulk-batch/page.tsx");
  const consumer = await readRel("app/app/group-buy/page.tsx");
  assert.match(page, /DealerBulkBatchDesk/);
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/bulk-batch"\)/);
  assert.match(consumer, /GroupBuyDesk/);
  assert.match(consumer, /requireAudienceAccess\("CONSUMER", "\/app\/group-buy"\)/);
});

test("Signals fan out by location (Task 14)", async () => {
  const desk = await readRel("app/dealer/signals/signals-desk.tsx");
  assert.doesNotMatch(desk, /Nearest-shop routing is not live/);
  assert.match(desk, /Flares fan to shops by location/);
  assert.match(desk, /A customer cannot see this page/);
});
