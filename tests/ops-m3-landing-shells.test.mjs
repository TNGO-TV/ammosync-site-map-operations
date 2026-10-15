import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("anonymous home uses marketing landing; signed-in members go to /app", async () => {
  const page = await readFile(new URL("app/page.tsx", root), "utf8");
  const landing = await readFile(new URL("app/marketing-landing.tsx", root), "utf8");

  assert.match(page, /portalEntryPathForHost/);
  assert.match(page, /MarketingLanding/);
  assert.match(page, /redirect\(portalEntry\)/);
  assert.doesNotMatch(page, /PublicDemoExperience/);
  assert.doesNotMatch(page, /WorkingModel/);

  assert.match(landing, /SCOOP/);
  assert.match(landing, /FLOAT/);
  assert.match(landing, /DELIVER/);
  assert.match(landing, /STACK/);
  assert.match(landing, /GROUP BUY/);
  assert.match(landing, /BUYBACK/);
  assert.match(landing, /href="\/app\/buy"/);
  assert.doesNotMatch(landing, /href="\/dealer"/);
  assert.doesNotMatch(landing, /\/dealer-map/);
  assert.match(landing, /Release a Flare/);
  assert.doesNotMatch(landing, /PublicShelf/);
  assert.doesNotMatch(landing, /Place order/);
  assert.doesNotMatch(landing, /\bshelf\b/i);
  assert.doesNotMatch(landing, /\blots\b/i);
  assert.doesNotMatch(landing, /\bdemo\b/i);
});

test("consumer and dealer shells use audience access and link to operations", async () => {
  const consumer = await readFile(new URL("app/app/page.tsx", root), "utf8");
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  const shell = await readFile(new URL("app/audience-shell.tsx", root), "utf8");

  assert.match(consumer, /requireAudienceAccess\("CONSUMER"/);
  assert.match(consumer, /CustomerDashboardHome|Consumer dashboard|Dashboard · AmmoSync/);

  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.match(dealer, /Dealer dashboard/);

  assert.match(shell, /\/operations/);
  assert.match(shell, /membership|Owner privilege/);
  assert.doesNotMatch(shell, /owner-allowlist gated today/);
});

test("assets page lists current public files", async () => {
  const assets = await readFile(new URL("app/assets/page.tsx", root), "utf8");
  for (const path of [
    "/ammosync-home-hero.webp",
    "/ammosync-home-hero.avif",
    "/ammosync-home-hero.jpg",
    "/ammosync-mark.svg",
    "/favicon.svg",
    "/og-v2.png",
    "/og.png",
    "/file.svg",
    "/globe.svg",
    "/window.svg",
  ]) {
    assert.match(assets, new RegExp(path.replaceAll("/", "\\/")));
  }
  assert.doesNotMatch(assets, /ammosync-home-hero\.png/);
});

test("SITE-IA documents auth layers and CF vs VPS boundary", async () => {
  const ia = await readFile(new URL("docs/coordination/SITE-IA-20260912.md", root), "utf8");
  assert.match(ia, /allowlist/);
  assert.match(ia, /Google identity|getGoogleIdentity/);
  assert.match(ia, /Cloudflare Worker/);
  assert.match(ia, /VPS/);
  assert.match(ia, /\/app/);
  assert.match(ia, /\/dealer/);
  assert.match(ia, /MarketingLanding|marketing landing/i);
});
