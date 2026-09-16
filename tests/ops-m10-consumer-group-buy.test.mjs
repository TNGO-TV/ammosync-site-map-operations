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
  assert.match(desk, /Confirm my share/);
});

test("consumer home lists Group Buy", async () => {
  await assertConsumerHomeDesks();
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
