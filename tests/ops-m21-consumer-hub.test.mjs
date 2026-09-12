import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

const SHIPPED_HREFS = [
  "/app/buy",
  "/app/group-buy",
  "/app/trade",
  "/app/buyback",
  "/app/deliver",
  "/app/store",
];

test("consumer hub is CONSUMER-gated AudienceShell and lists all six shipped first-paths", async () => {
  const rel = "app/app/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");

  assert.match(page, /requireAudienceAccess\("CONSUMER"/);
  assert.match(page, /requireAudienceAccess\("CONSUMER", "\/app"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /title="Member desk"/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);

  for (const href of SHIPPED_HREFS) {
    assert.match(page, new RegExp(`href: "${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  }

  assert.match(page, /label: "BUY"/);
  assert.match(page, /label: "GROUP BUY"/);
  assert.match(page, /label: "TRADE"/);
  assert.match(page, /label: "BUYBACK"/);
  assert.match(page, /label: "DELIVER"/);
  assert.match(page, /label: "STORE"/);

  assert.match(page, /Open Buy path/);
  assert.match(page, /Open Group Buy path/);
  assert.match(page, /Open Trade path/);
  assert.match(page, /Open Buyback path/);
  assert.match(page, /Open Deliver path/);
  assert.match(page, /Open Store path/);

  // Short lede — six offers named once, not a redundant double list
  assert.match(page, /member desk|Six real paths|first-path orientation/i);
  assert.doesNotMatch(
    page,
    /open Buy, Trade, Group Buy, Buyback, Deliver, or Store\. Buy, Trade/,
  );
});

test("SITE-IA documents M21 hub consolidation and cites M20", async () => {
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );
  assert.match(ia, /Ops Web M21|m21-consumer-hub|consumer hub consolidation/i);
  assert.match(ia, /M20→M21|M20 consolidated \/dealer|ops\/m20-dealer-hub/i);
  assert.match(ia, /Ops Web M20|m20-dealer-hub/);
  assert.match(ia, /consolidat/i);
  assert.match(ia, /no new first-path|no new engines/i);
  assert.match(ia, /requireAudienceAccess\("CONSUMER"(?:, "\/app")?\)/);
  assert.match(ia, /Buy, Group Buy, Trade, Buyback, Deliver, Store/);
});

test("hub page has no stripe/payment/wrangler/drizzle engine keywords", async () => {
  const page = await readFile(new URL("app/app/page.tsx", root), "utf8");
  assert.doesNotMatch(
    page,
    /stripe|paymentIntent|openPOS|squareSDK|cloverAPI|lightspeed|shopifyPOS|posWebhook|inventorySync|syncInventory|startPOSConnect|credentialVault/i,
  );
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});

test("dealer stays DEALER-gated; consumer buy stays CONSUMER", async () => {
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  const consumerBuy = await readFile(new URL("app/app/buy/page.tsx", root), "utf8");

  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.match(dealer, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER"/);
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER", "\/app\/buy"\)/);
});
