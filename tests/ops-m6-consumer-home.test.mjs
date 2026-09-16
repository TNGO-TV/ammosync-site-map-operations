import test from "node:test";
import assert from "node:assert/strict";
import {
  assertConsumerDesk,
  assertConsumerHomeDesks,
  assertDealerHubDesks,
  assertOpsOwnerGated,
  readRel,
} from "./ops-desk-pages.mjs";

test("consumer home gates CONSUMER and lists live desks", async () => {
  await assertConsumerHomeDesks();
});

test("offer desks exist and gate CONSUMER", async () => {
  await assertConsumerDesk("buy", "BuyDesk");
  await assertConsumerDesk("group-buy", "GroupBuyDesk");
  await assertConsumerDesk("trade", "TradeDesk");
  await assertConsumerDesk("buyback", "BuybackDesk");
  await assertConsumerDesk("deliver", "DeliverDesk");
  const store = await readRel("app/app/store/page.tsx");
  assert.match(store, /redirect\("\/app\/vault"\)/);
});

test("dealer hub keeps map and claim", async () => {
  await assertDealerHubDesks();
});

test("operations still requireOwnerUser", async () => {
  await assertOpsOwnerGated();
});
