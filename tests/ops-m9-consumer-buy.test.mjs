import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("consumer buy page exists, gates CONSUMER, is real first-path not stub", async () => {
  const rel = "app/app/buy/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");

  assert.match(page, /requireAudienceAccess\("CONSUMER"/);
  assert.match(page, /requireAudienceAccess\("CONSUMER", "\/app\/buy"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /href: "\/app"/);
  assert.match(page, /What Buy is|price clarity|verified supply/i);
  assert.match(page, /pricing intelligence|signals|coming next/i);
  assert.match(page, /Live now|coming next|orientation first-path/i);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
  assert.doesNotMatch(page, /stripe|addToCart|createCheckout|paymentIntent|inventory engine/i);
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});

test("no remaining offer stubs; buy, group-buy, trade, buyback, deliver, and store are real", async () => {
  const slugs = ["buy", "group-buy", "trade", "buyback", "deliver", "store"];
  for (const slug of slugs) {
    const page = await readFile(new URL(`app/app/${slug}/page.tsx`, root), "utf8");
    assert.match(page, /requireAudienceAccess\("CONSUMER"/);
    assert.match(page, /href: "\/app"/);
    assert.doesNotMatch(page, /Stub — workflow wires later/i);
  }
});

test("consumer home still frames BUY and links six offers", async () => {
  const home = await readFile(new URL("app/app/page.tsx", root), "utf8");
  assert.match(home, /requireAudienceAccess\("CONSUMER"/);
  assert.match(home, /href: "\/app\/buy"/);
  assert.match(home, /price signals across verified supply/i);
  assert.match(home, /href: "\/app\/trade"/);
  assert.match(home, /href: "\/app\/store"/);
});

test("SITE-IA documents M9 consumer buy first-path", async () => {
  const ia = await readFile(new URL("docs/coordination/SITE-IA-20260912.md", root), "utf8");
  assert.match(ia, /Ops Web M9|m9-consumer-buy/);
  assert.match(ia, /\/app\/buy/);
  assert.match(ia, /first-path|orientation|pricing intelligence/i);
  assert.match(ia, /Ops Web M8|m8-dealer-tiers/);
  assert.match(ia, /requireAudienceAccess\("CONSUMER"\)/);
});

test("operations stays owner-gated; dealer tiers stay DEALER-gated", async () => {
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  const tiers = await readFile(new URL("app/dealer/tiers/page.tsx", root), "utf8");

  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
  assert.match(tiers, /requireAudienceAccess\("DEALER"/);
});
