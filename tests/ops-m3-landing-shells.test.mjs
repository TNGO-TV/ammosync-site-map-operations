import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("anonymous home uses marketing landing; owners keep Working Model", async () => {
  const page = await readFile(new URL("app/page.tsx", root), "utf8");
  const landing = await readFile(new URL("app/marketing-landing.tsx", root), "utf8");

  assert.match(page, /isPublicPreviewVisitor/);
  assert.match(page, /getOwnerUser/);
  assert.match(page, /MarketingLanding/);
  assert.doesNotMatch(page, /PublicDemoExperience/);
  assert.ok(
    page.indexOf("if (isPublicPreviewVisitor") <
      page.indexOf("signedInUser ?? await requireOwnerUser"),
  );
  assert.match(page, /WorkingModel/);

  assert.match(landing, /BUY/);
  assert.match(landing, /TRADE/);
  assert.match(landing, /DELIVER/);
  assert.match(landing, /STORE/);
  assert.match(landing, /GROUP BUY/);
  assert.match(landing, /BUYBACK/);
  assert.match(landing, /CLIENT_PORTAL_ORIGIN|href="\/app"/);
  assert.match(landing, /DEALER_PORTAL_ORIGIN|href="\/dealer"/);
  assert.match(landing, /\/dealer-map/);
});

test("consumer and dealer shells use audience access and link to operations", async () => {
  const consumer = await readFile(new URL("app/app/page.tsx", root), "utf8");
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  const shell = await readFile(new URL("app/audience-shell.tsx", root), "utf8");

  assert.match(consumer, /requireAudienceAccess\("CONSUMER"/);
  assert.match(consumer, /Member desk|Your AmmoSync home|Consumer dashboard/);

  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.match(dealer, /Dealer desk|Dealer dashboard/);

  assert.match(shell, /\/operations/);
  assert.match(shell, /membership|Owner privilege/);
  assert.doesNotMatch(shell, /owner-allowlist gated today/);
});

test("assets page lists current public files", async () => {
  const assets = await readFile(new URL("app/assets/page.tsx", root), "utf8");
  for (const path of [
    "/ammosync-home-hero.png",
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
