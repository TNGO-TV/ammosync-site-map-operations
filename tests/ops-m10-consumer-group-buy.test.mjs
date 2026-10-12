import test from "node:test";
import {
  assertConsumerDesk,
  assertConsumerHomeDesks,
  assertOpsOwnerGated,
  readRel,
} from "./ops-desk-pages.mjs";
import assert from "node:assert/strict";

test("consumer group-buy page gates CONSUMER and mounts GroupBuyDesk", async () => {
  await assertConsumerDesk("group-buy", "GroupBuyDesk");
});

test("group-buy desk commits and confirms the roster", async () => {
  const desk = await readRel("app/app/group-buy/group-buy-desk.tsx");
  assert.match(desk, /\/api\/group-buys\//);
  assert.match(desk, /Commit to roster/);
  assert.match(desk, /Confirm to vault/);
  assert.match(desk, /Confirm to deliver/);
  assert.match(desk, /\$13\.80/);
  assert.match(desk, /\$14\.28/);
  assert.match(desk, /openingThresholdBoxes/);
});

test("group-buy seed matches the live AE9AP catalog lot", async () => {
  const seed = await readRel("lib/group-buy-seed.ts");
  assert.match(seed, /American Eagle Handgun/);
  assert.match(seed, /9mm Luger/);
  assert.match(seed, /124 GR · FMJ/);
  assert.match(seed, /boxPricePerBoxCents: 1428/);
  assert.match(seed, /offerPricePerBoxCents: 1380/);
  assert.doesNotMatch(seed, /115gr/);
});

test("consumer home lists Group Buy", async () => {
  await assertConsumerHomeDesks();
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
