import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

const OFFER_SLUGS = ["buy", "trade", "group-buy", "buyback", "deliver", "store"];
/** Remaining offer stub; buy (M9), group-buy (M10), trade (M11), buyback (M12), and deliver (M13) may be real first-paths. */
const STUB_OFFER_SLUGS = ["store"];

test("consumer home gates CONSUMER and exposes six offer hrefs", async () => {
  const page = await readFile(new URL("app/app/page.tsx", root), "utf8");

  assert.match(page, /requireAudienceAccess\("CONSUMER"/);
  assert.match(page, /Your AmmoSync home|account summary|offer/i);
  assert.doesNotMatch(page, /Placeholder shell/i);

  for (const slug of OFFER_SLUGS) {
    assert.match(page, new RegExp(`href: "/app/${slug}"`));
  }

  assert.match(page, /label: "BUY"/);
  assert.match(page, /label: "TRADE"/);
  assert.match(page, /label: "GROUP BUY"/);
  assert.match(page, /label: "BUYBACK"/);
  assert.match(page, /label: "DELIVER"/);
  assert.match(page, /label: "STORE"/);
});

test("offer pages exist and gate CONSUMER with back link to /app; remaining stub stays stub", async () => {
  for (const slug of OFFER_SLUGS) {
    const rel = `app/app/${slug}/page.tsx`;
    await access(new URL(rel, root));
    const page = await readFile(new URL(rel, root), "utf8");
    assert.match(page, /requireAudienceAccess\("CONSUMER"/);
    assert.match(page, new RegExp(`requireAudienceAccess\\("CONSUMER", "/app/${slug}"\\)`));
    assert.match(page, /href: "\/app"/);
    assert.match(page, /AudienceShell/);
  }

  for (const slug of STUB_OFFER_SLUGS) {
    const page = await readFile(new URL(`app/app/${slug}/page.tsx`, root), "utf8");
    assert.match(page, /Stub|workflow wires later/i);
  }
});

test("dealer page still has map/claim links unchanged", async () => {
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.match(dealer, /href: "\/dealer-map"/);
  assert.match(dealer, /href: "\/dealer-map\/claim"/);
});

test("operations still requireOwnerUser", async () => {
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
});

test("SITE-IA documents M6 consumer home and offer stubs", async () => {
  const ia = await readFile(new URL("docs/coordination/SITE-IA-20260912.md", root), "utf8");
  assert.match(ia, /Ops Web M6|m6-consumer-home/);
  assert.match(ia, /offer stubs|Offer stubs/i);
  assert.match(ia, /\/app\/buy/);
  assert.match(ia, /Ops Web M5|requireDealerClaimActor/);
  assert.match(ia, /requireAudienceAccess\("DEALER"\)/);
});
