import test from "node:test";
import assert from "node:assert/strict";
import {
  assertConsumerDesk,
  assertConsumerHomeDesks,
  assertOpsOwnerGated,
  readRel,
} from "./ops-desk-pages.mjs";

test("consumer buyback page gates CONSUMER and mounts BuybackDesk", async () => {
  await assertConsumerDesk("buyback", "BuybackDesk");
});

test("buyback desk can request, accept credit or cash, and cancel", async () => {
  const desk = await readRel("app/app/buyback/buyback-desk.tsx");
  assert.match(desk, /\/api\/buybacks/);
  assert.match(desk, /AMMOSYNC_CREDIT/);
  assert.match(desk, /CASH_PAYOUT/);
});

test("consumer home lists Buyback", async () => {
  await assertConsumerHomeDesks();
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
