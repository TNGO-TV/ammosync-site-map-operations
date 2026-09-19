import test from "node:test";
import assert from "node:assert/strict";
import {
  assertDealerDesk,
  assertDealerHubDesks,
  assertOpsOwnerGated,
  readRel,
} from "./ops-desk-pages.mjs";

test("old dealer group-buy URL only redirects to Bulk Batch", async () => {
  const page = await readRel("app/dealer/group-buy/page.tsx");
  assert.match(page, /redirect\("\/dealer\/bulk-batch"\)/);
});

test("dealer hub links Bulk Batch, not a first-path shell", async () => {
  await assertDealerHubDesks();
});

test("Bulk Batch desk commits and confirms", async () => {
  const desk = await readRel("app/dealer/bulk-batch/dealer-bulk-batch-desk.tsx");
  assert.match(desk, /Commit/);
  assert.match(desk, /Confirm to vault/);
});

test("operations stays owner-gated; consumer group-buy stays CONSUMER", async () => {
  await assertOpsOwnerGated();
  const consumerGb = await readRel("app/app/group-buy/page.tsx");
  assert.match(consumerGb, /requireAudienceAccess\("CONSUMER", "\/app\/group-buy"\)/);
});
