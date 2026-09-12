import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("dealer-map claim page uses DEALER audience gate (not owner-only)", async () => {
  const page = await readFile(new URL("app/dealer-map/claim/page.tsx", root), "utf8");
  assert.match(page, /requireAudienceAccess\("DEALER"/);
  assert.doesNotMatch(page, /requireOwnerUser/);
  assert.doesNotMatch(page, /getOwnerUser/);
});

test("dealer-map claim API accepts owner OR active DEALER membership", async () => {
  const route = await readFile(new URL("app/api/dealer-map/claim/route.ts", root), "utf8");
  const access = await readFile(new URL("lib/audience-access.ts", root), "utf8");

  assert.match(route, /requireDealerClaimActor/);
  assert.doesNotMatch(route, /getOwnerUser\(\)/);
  assert.doesNotMatch(route, /requireOwnerUser/);

  assert.match(access, /export async function requireDealerClaimActor/);
  assert.match(access, /DEALER_MEMBERSHIP_REQUIRED/);
  assert.match(access, /findActiveAudienceMembership\(member\.id, "DEALER"\)/);
  assert.match(access, /accessVia: "owner"/);
  assert.match(access, /accessVia: "membership"/);
  // Owner override still present inside the helper.
  assert.match(access, /getOwnerUser/);
  assert.match(access, /getGoogleIdentity/);
});

test("dealer shell exposes network entry to existing map + claim", async () => {
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  const shell = await readFile(new URL("app/audience-shell.tsx", root), "utf8");

  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.match(dealer, /\/dealer-map/);
  assert.match(dealer, /\/dealer-map\/claim/);
  assert.match(dealer, /Map teaser|green|Grey|grey/i);
  assert.match(dealer, /Claim & status|claim status/i);
  assert.match(dealer, /href: "\/dealer-map"/);
  assert.match(dealer, /href: "\/dealer-map\/claim"/);

  assert.match(shell, /card\.href/);
  assert.match(shell, /cardLink|card\.cta/);
});

test("operations stays owner-gated; consumer shell unchanged gate", async () => {
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  const consumer = await readFile(new URL("app/app/page.tsx", root), "utf8");

  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
  assert.match(consumer, /requireAudienceAccess\("CONSUMER"/);
  assert.doesNotMatch(consumer, /requireDealerClaimActor/);
});

test("SITE-IA documents M5 dealer claim unlock", async () => {
  const ia = await readFile(new URL("docs/coordination/SITE-IA-20260912.md", root), "utf8");
  assert.match(ia, /Ops Web M5|m5-dealer-claim-auth/);
  assert.match(ia, /requireDealerClaimActor/);
  assert.match(ia, /requireAudienceAccess\("DEALER"\)/);
  assert.doesNotMatch(ia, /claim remains owner-gated today/);
  assert.match(ia, /\/operations.*owner|owner-gated/i);
});
