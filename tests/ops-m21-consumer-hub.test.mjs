import test from "node:test";
import assert from "node:assert/strict";
import { assertConsumerHomeDesks, readRel } from "./ops-desk-pages.mjs";

test("consumer hub is CONSUMER-gated and lists live desks", async () => {
  await assertConsumerHomeDesks();
});

test("hub page has no stripe/payment/wrangler/drizzle engine keywords", async () => {
  const page = await readRel("app/app/page.tsx");
  assert.doesNotMatch(
    page,
    /stripe|paymentIntent|openPOS|squareSDK|cloverAPI|lightspeed|shopifyPOS|posWebhook|inventorySync|syncInventory|startPOSConnect|credentialVault/i,
  );
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});

test("dealer stays DEALER-gated; consumer buy stays CONSUMER", async () => {
  const dealer = await readRel("app/dealer/page.tsx");
  const consumerBuy = await readRel("app/app/buy/page.tsx");
  assert.match(dealer, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER", "\/app\/buy"\)/);
});
