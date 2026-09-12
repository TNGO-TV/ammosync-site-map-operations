import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("consumer buyback page exists, gates CONSUMER, is real first-path not stub", async () => {
  const rel = "app/app/buyback/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");

  assert.match(page, /requireAudienceAccess\("CONSUMER"/);
  assert.match(page, /requireAudienceAccess\("CONSUMER", "\/app\/buyback"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /href: "\/app"/);
  assert.match(page, /What Buyback is|illustrated exit|inspection|settlement/i);
  assert.match(page, /Live now|coming next|orientation first-path/i);
  assert.match(page, /appraisal|inspection|engines|coming next/i);
  assert.match(page, /href: "\/app\/buy"/);
  assert.match(page, /href: "\/app\/group-buy"/);
  assert.match(page, /href: "\/app\/trade"/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
  assert.doesNotMatch(page, /stripe|addToCart|createCheckout|paymentIntent|appraisal-engine|createAppraisal|submitBuyback|acceptOffer/i);
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});

test("no remaining offer stubs; prior first-paths and store are real", async () => {
  const slugs = ["buy", "group-buy", "trade", "buyback", "deliver", "store"];
  for (const slug of slugs) {
    const page = await readFile(new URL(`app/app/${slug}/page.tsx`, root), "utf8");
    assert.match(page, /requireAudienceAccess\("CONSUMER"/);
    assert.match(page, /href: "\/app"/);
    assert.doesNotMatch(page, /Stub — workflow wires later/i);
  }
});

test("consumer home still frames BUYBACK and links six offers", async () => {
  const home = await readFile(new URL("app/app/page.tsx", root), "utf8");
  assert.match(home, /requireAudienceAccess\("CONSUMER"/);
  assert.match(home, /href: "\/app\/buyback"/);
  assert.match(home, /href: "\/app\/buy"/);
  assert.match(home, /href: "\/app\/group-buy"/);
  assert.match(home, /href: "\/app\/trade"/);
  assert.match(home, /href: "\/app\/store"/);
});

test("SITE-IA documents M12 consumer buyback first-path", async () => {
  const ia = await readFile(new URL("docs/coordination/SITE-IA-20260912.md", root), "utf8");
  assert.match(ia, /Ops Web M12|m12-consumer-buyback/);
  assert.match(ia, /\/app\/buyback/);
  assert.match(ia, /first-path|orientation|illustrated exit|inspection|settlement|appraisal/i);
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
