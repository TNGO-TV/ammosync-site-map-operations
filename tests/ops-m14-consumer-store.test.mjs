import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("consumer store page exists, gates CONSUMER, is real first-path not stub", async () => {
  const rel = "app/app/store/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");

  assert.match(page, /requireAudienceAccess\("CONSUMER"/);
  assert.match(page, /requireAudienceAccess\("CONSUMER", "\/app\/store"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /href: "\/app"/);
  assert.match(page, /What Store is|vault|lot|custody/i);
  assert.match(page, /Live now|coming next|orientation first-path/i);
  assert.match(page, /vault|lot-identity|custody|engines|coming next/i);
  assert.match(page, /href: "\/app\/buy"/);
  assert.match(page, /href: "\/app\/group-buy"/);
  assert.match(page, /href: "\/app\/trade"/);
  assert.match(page, /href: "\/app\/buyback"/);
  assert.match(page, /href: "\/app\/deliver"/);
  assert.match(page, /href: "\/dealers"/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
  assert.doesNotMatch(page, /ConsumerStoreStubPage/);
  assert.doesNotMatch(page, /stripe|addToCart|createCheckout|paymentIntent|warehouseAPI|createVault|inventoryAdjust/i);
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});

test("no remaining offer stubs; all six first-paths are real", async () => {
  const slugs = ["buy", "group-buy", "trade", "buyback", "deliver", "store"];
  for (const slug of slugs) {
    const page = await readFile(new URL(`app/app/${slug}/page.tsx`, root), "utf8");
    assert.match(page, /requireAudienceAccess\("CONSUMER"/);
    assert.match(page, /href: "\/app"/);
    assert.doesNotMatch(page, /Stub — workflow wires later/i);
  }
});

test("consumer home frames STORE as first-path and links six offers", async () => {
  const home = await readFile(new URL("app/app/page.tsx", root), "utf8");
  assert.match(home, /requireAudienceAccess\("CONSUMER"/);
  assert.match(home, /href: "\/app\/store"/);
  assert.match(home, /href: "\/app\/buy"/);
  assert.match(home, /href: "\/app\/group-buy"/);
  assert.match(home, /href: "\/app\/trade"/);
  assert.match(home, /href: "\/app\/buyback"/);
  assert.match(home, /href: "\/app\/deliver"/);
  assert.match(home, /Store are first-path|and Store are first-path|first-path orientation pages/i);
  assert.doesNotMatch(home, /only Store remains a navigation stub/i);
});

test("SITE-IA documents M14 consumer store first-path", async () => {
  const ia = await readFile(new URL("docs/coordination/SITE-IA-20260912.md", root), "utf8");
  assert.match(ia, /Ops Web M14|m14-consumer-store/);
  assert.match(ia, /\/app\/store/);
  assert.match(ia, /first-path|orientation|vault|lot|custody/i);
  assert.match(ia, /Ops Web M13|m13-consumer-deliver/);
  assert.match(ia, /Ops Web M12|m12-consumer-buyback/);
  assert.match(ia, /Ops Web M11|m11-consumer-trade/);
  assert.match(ia, /Ops Web M10|m10-consumer-group-buy/);
  assert.match(ia, /Ops Web M9|m9-consumer-buy/);
  assert.match(ia, /requireAudienceAccess\("CONSUMER"\)/);
});

test("operations stays owner-gated; dealer tiers stay DEALER-gated", async () => {
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  const tiers = await readFile(new URL("app/dealer/tiers/page.tsx", root), "utf8");

  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
  assert.match(tiers, /requireAudienceAccess\("DEALER"/);
});
