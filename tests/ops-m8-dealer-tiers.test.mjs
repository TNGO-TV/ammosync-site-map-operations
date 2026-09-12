import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

const TIER_NAMES = ["Verified", "Buying Group", "Connected", "Performance", "Strategic"];

test("dealer tiers page exists, gates DEALER, lists five tiers", async () => {
  const rel = "app/dealer/tiers/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");

  assert.match(page, /requireAudienceAccess\("DEALER"/);
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/tiers"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /You are here|default entry/i);
  assert.match(page, /Verified/);
  assert.match(page, /no stored|default entry label|not a computed/i);

  for (const name of TIER_NAMES) {
    assert.match(page, new RegExp(`title: "${name}"`));
  }

  assert.doesNotMatch(page, /questionnaire engine|build questionnaire|POS feed|bank connection wiring/i);
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|dealer_tier|purchasing_accounts.*tier/i);
});

test("dealer portal links to /dealer/tiers and keeps Network/Claim/Directory", async () => {
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");

  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.match(dealer, /href: "\/dealer\/tiers"/);
  assert.match(dealer, /label: "Tiers"/);
  assert.match(dealer, /href: "\/dealer-map"/);
  assert.match(dealer, /href: "\/dealer-map\/claim"/);
  assert.match(dealer, /label: "Network"/);
  assert.match(dealer, /label: "Claim"/);
  assert.match(dealer, /label: "Directory"/);
});

test("SITE-IA documents M8 dealer tiers", async () => {
  const ia = await readFile(new URL("docs/coordination/SITE-IA-20260912.md", root), "utf8");
  assert.match(ia, /Ops Web M8|m8-dealer-tiers/);
  assert.match(ia, /\/dealer\/tiers/);
  assert.match(ia, /Verified/);
  assert.match(ia, /Buying Group/);
  assert.match(ia, /Connected/);
  assert.match(ia, /Performance/);
  assert.match(ia, /Strategic/);
  assert.match(ia, /requireAudienceAccess\("DEALER"\)/);
  assert.match(ia, /Ops Web M7|m7-public-dealers/);
});

test("operations stays owner-gated; public /dealers stays ungated", async () => {
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  const dealers = await readFile(new URL("app/dealers/page.tsx", root), "utf8");

  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
  assert.doesNotMatch(dealers, /requireAudienceAccess/);
  assert.doesNotMatch(dealers, /requireOwnerUser/);
});
