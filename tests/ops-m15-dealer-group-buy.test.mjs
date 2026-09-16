import test from "node:test";
import assert from "node:assert/strict";
import {
  assertDealerDesk,
  assertDealerHubDesks,
  assertOpsOwnerGated,
  readRel,
} from "./ops-desk-pages.mjs";

test("dealer pool page gates DEALER and mounts DealerPoolDesk", async () => {
  await assertDealerDesk("group-buy", "DealerPoolDesk");
});

test("dealer hub links Pool, not a first-path shell", async () => {
  await assertDealerHubDesks();
});

test("pool desk commits and confirms", async () => {
  const desk = await readRel("app/dealer/group-buy/dealer-pool-desk.tsx");
  assert.match(desk, /Commit/);
  assert.match(desk, /Confirm share/);
});

test("operations stays owner-gated; consumer group-buy stays CONSUMER", async () => {
  await assertOpsOwnerGated();
  const consumerGb = await readRel("app/app/group-buy/page.tsx");
  assert.match(consumerGb, /requireAudienceAccess\("CONSUMER", "\/app\/group-buy"\)/);
});
