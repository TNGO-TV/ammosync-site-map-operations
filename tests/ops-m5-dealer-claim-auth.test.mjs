import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { assertDealerHubDesks, assertOpsOwnerGated, readRel } from "./ops-desk-pages.mjs";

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
  assert.doesNotMatch(route, /requireOwnerUser/);
  assert.match(access, /export async function requireDealerClaimActor/);
  assert.match(access, /DEALER_MEMBERSHIP_REQUIRED/);
});

test("dealer hub exposes map and claim", async () => {
  await assertDealerHubDesks();
  const shell = await readRel("app/audience-shell.tsx");
  assert.match(shell, /card\.href/);
});

test("operations stays owner-gated; consumer shell unchanged gate", async () => {
  await assertOpsOwnerGated();
  const consumer = await readRel("app/app/page.tsx");
  assert.match(consumer, /requireAudienceAccess\("CONSUMER"/);
  assert.doesNotMatch(consumer, /requireDealerClaimActor/);
});
