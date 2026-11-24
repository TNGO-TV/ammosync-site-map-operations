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
  await assertConsumerDesk("deliver", "DeliverDesk");
  const buyback = await readRel("app/app/buyback/page.tsx");
  const buybackBody = buyback.slice(buyback.indexOf("export default"));
  assert.match(buybackBody, /await requireAudienceAccess\("CONSUMER", "\/app\/buyback"\)/);
  assert.ok(buybackBody.indexOf("await requireAudienceAccess") < buybackBody.indexOf('redirect("/app")'));
  assert.doesNotMatch(buyback, /BuybackDesk/);
  const store = await readRel("app/app/store/page.tsx");
  assert.match(store, /redirect\("\/app\/vault"\)/);
});

test("dealer hub keeps map and claim", async () => {
  await assertDealerHubDesks();
});

test("operations still requireOwnerUser", async () => {
  await assertOpsOwnerGated();
});
