import test from "node:test";
import { assertDealerHubDesks, assertOpsOwnerGated, readRel } from "./ops-desk-pages.mjs";
import assert from "node:assert/strict";

test("dealer hub is DEALER-gated and lists live desks", async () => {
  await assertDealerHubDesks();
});

test("hub page has no stripe/POS SDK/wrangler/drizzle engine keywords", async () => {
  const page = await readRel("app/dealer/page.tsx");
  assert.doesNotMatch(
    page,
    /stripe|paymentIntent|openPOS|squareSDK|cloverAPI|lightspeed|shopifyPOS|posWebhook|inventorySync|syncInventory|startPOSConnect|credentialVault/i,
  );
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});

test("operations stays owner-gated; consumer buy stays CONSUMER", async () => {
  await assertOpsOwnerGated();
  const consumerBuy = await readRel("app/app/buy/page.tsx");
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER", "\/app\/buy"\)/);
});
