import test from "node:test";
import assert from "node:assert/strict";
import {
  assertConsumerDesk,
  assertConsumerHomeDesks,
  assertOpsOwnerGated,
  readRel,
} from "./ops-desk-pages.mjs";

test("consumer trade page gates CONSUMER and mounts TradeDesk", async () => {
  await assertConsumerDesk("trade", "TradeDesk");
});

test("trade desk posts offers and accept-and-pay", async () => {
  const desk = await readRel("app/app/trade/trade-desk.tsx");
  assert.match(desk, /\/api\/exchange\/listings/);
  assert.match(desk, /\/api\/exchange\/trades/);
  assert.match(desk, /Accept and pay/);
});

test("consumer home lists Trade", async () => {
  await assertConsumerHomeDesks();
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
