import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("dealer stock-request page exists, gates DEALER, is real first-path not stub", async () => {
  const rel = "app/dealer/requests/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");

  assert.match(page, /requireAudienceAccess\("DEALER"/);
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/requests"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /What a stock request is|Ask the network for stock/i);
  assert.match(page, /Partner fulfillment|partner FFLs|fulfill/i);
  assert.match(page, /Live now|coming next|orientation first-path/i);
  assert.match(page, /matching|coming next/i);
  assert.match(page, /href: "\/dealer"/);
  assert.match(page, /href: "\/dealer\/tiers"/);
  assert.match(page, /href: "\/dealer\/group-buy"/);
  assert.match(page, /href: "\/dealer-map"/);
  assert.match(page, /href: "\/dealers"/);
  assert.match(page, /href: "\/app\/buy"/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
  assert.doesNotMatch(
    page,
    /stripe|paymentIntent|openPOS|startMatching|matchEngine|commission calc|commissionCalc/i,
  );
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});

test("dealer portal links to /dealer/requests and keeps group-buy/tiers/map/claim", async () => {
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");

  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.match(dealer, /href: "\/dealer\/requests"/);
  assert.match(dealer, /label: "Stock request"/);
  assert.match(dealer, /href: "\/dealer\/group-buy"/);
  assert.match(dealer, /href: "\/dealer\/tiers"/);
  assert.match(dealer, /href: "\/dealer-map"/);
  assert.match(dealer, /href: "\/dealer-map\/claim"/);
  assert.match(dealer, /label: "Group Buy"/);
  assert.match(dealer, /label: "Tiers"/);
  assert.match(dealer, /label: "Network"/);
  assert.match(dealer, /label: "Claim"/);
});

test("SITE-IA documents M17 dealer stock-request first-path", async () => {
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );
  assert.match(ia, /Ops Web M17|m17-dealer-stock-request|dealer stock-request/i);
  assert.match(ia, /\/dealer\/requests/);
  assert.match(ia, /first-path|orientation/i);
  assert.match(ia, /Ops Web M16|m16-shell-freeze/);
  assert.match(ia, /Ops Web M15|m15-dealer-group-buy/);
  assert.match(ia, /requireAudienceAccess\("DEALER"\)/);
  assert.match(ia, /no payments\/POS\/matching|No payments\/POS\/matching|matching\/partner-fulfillment|Matching \/ partner-fulfillment/i);
});

test("operations stays owner-gated; consumer buy stays CONSUMER", async () => {
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  const consumerBuy = await readFile(new URL("app/app/buy/page.tsx", root), "utf8");

  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER"/);
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER", "\/app\/buy"\)/);
});
