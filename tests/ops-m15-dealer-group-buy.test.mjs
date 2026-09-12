import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("dealer group-buy page exists, gates DEALER, is real first-path not stub", async () => {
  const rel = "app/dealer/group-buy/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");

  assert.match(page, /requireAudienceAccess\("DEALER"/);
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/group-buy"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /What dealer Group Buy is|FFL|host|fulfill|allocate/i);
  assert.match(page, /Dealer vs consumer|consumers commit|dealers fulfill/i);
  assert.match(page, /Live now|coming next|orientation first-path/i);
  assert.match(page, /pooling|allocation engines|coming next/i);
  assert.match(page, /href: "\/dealer"/);
  assert.match(page, /href: "\/dealer\/tiers"/);
  assert.match(page, /href: "\/dealer-map"/);
  assert.match(page, /href: "\/dealers"/);
  assert.match(page, /href: "\/app\/group-buy"/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
  assert.doesNotMatch(page, /stripe|paymentIntent|startPooling|createPool|openPOS|commission calc|commissionCalc/i);
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});

test("dealer portal links to /dealer/group-buy and keeps tiers/map/claim", async () => {
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");

  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.match(dealer, /href: "\/dealer\/group-buy"/);
  assert.match(dealer, /label: "Group Buy"/);
  assert.match(dealer, /href: "\/dealer\/tiers"/);
  assert.match(dealer, /href: "\/dealer-map"/);
  assert.match(dealer, /href: "\/dealer-map\/claim"/);
  assert.match(dealer, /label: "Tiers"/);
  assert.match(dealer, /label: "Network"/);
  assert.match(dealer, /label: "Claim"/);
});

test("SITE-IA documents M15 dealer group-buy first-path", async () => {
  const ia = await readFile(new URL("docs/coordination/SITE-IA-20260912.md", root), "utf8");
  assert.match(ia, /Ops Web M15|m15-dealer-group-buy/);
  assert.match(ia, /\/dealer\/group-buy/);
  assert.match(ia, /first-path|orientation/i);
  assert.match(ia, /Ops Web M14|m14-consumer-store/);
  assert.match(ia, /Ops Web M10|m10-consumer-group-buy/);
  assert.match(ia, /Ops Web M8|m8-dealer-tiers/);
  assert.match(ia, /requireAudienceAccess\("DEALER"\)/);
});

test("operations stays owner-gated; consumer group-buy stays CONSUMER", async () => {
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  const consumerGb = await readFile(new URL("app/app/group-buy/page.tsx", root), "utf8");

  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
  assert.match(consumerGb, /requireAudienceAccess\("CONSUMER"/);
  assert.match(consumerGb, /requireAudienceAccess\("CONSUMER", "\/app\/group-buy"\)/);
});
