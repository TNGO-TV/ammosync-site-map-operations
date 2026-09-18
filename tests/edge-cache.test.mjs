import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("public HTML cache ignores leftover cookies and only private desks stay uncached", async () => {
  const cache = await readRel("lib/edge-cache.ts");
  assert.match(cache, /OWNER_SESSION_COOKIE/);
  assert.match(cache, /s-maxage=300/);
  assert.match(cache, /caches\.default|publicPageCacheKey/);
  assert.doesNotMatch(cache, /if \(cookie && cookie\.trim\(\)\.length > 0\) return false/);
});

test("home gates public preview and members without a static working-model bounce", async () => {
  const home = await readRel("app/page.tsx");
  assert.doesNotMatch(home, /force-dynamic/);
  assert.match(home, /isPublicPreviewVisitor/);
  assert.match(home, /MarketingLanding/);
});

test("offers shelf is not force-dynamic", async () => {
  const offers = await readRel("app/offers/page.tsx");
  assert.doesNotMatch(offers, /force-dynamic/);
});
