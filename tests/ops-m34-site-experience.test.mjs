import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("marketing landing: clearer portal CTAs + join path into site flow", async () => {
  const landing = await readFile(new URL("app/marketing-landing.tsx", root), "utf8");
  const css = await readFile(new URL("app/marketing-landing.module.css", root), "utf8");

  assert.match(landing, /audienceJoinPath/);
  assert.match(landing, /JOIN_CONSUMER_HREF/);
  assert.match(landing, /JOIN_DEALER_HREF/);
  assert.match(landing, /Client portal/);
  assert.match(landing, /Join as a buyer/);
  assert.match(landing, /Join as a dealer/);
  assert.match(landing, /Read the dealer network story/);
  assert.match(landing, /CLIENT_PORTAL_ORIGIN/);
  assert.match(landing, /DEALER_PORTAL_ORIGIN/);
  assert.doesNotMatch(landing, /Consumer app/);

  assert.match(css, /\.ctaPrimary[\s\S]*font-size:\s*14px/);
  assert.match(css, /\.ctaHint/);
  assert.match(css, /\.ctaText/);
  assert.match(css, /\.lede[\s\S]*font-size:\s*17px/);
  assert.match(css, /\.sectionLede[\s\S]*font-size:\s*16px/);
  assert.match(css, /\.headerNav a[\s\S]*font-size:\s*13px/);
});

test("dealers + join public entry keep readable type scale", async () => {
  const dealersCss = await readFile(new URL("app/dealers/dealers.module.css", root), "utf8");
  const dealers = await readFile(new URL("app/dealers/page.tsx", root), "utf8");
  const joinCss = await readFile(new URL("app/join/join.module.css", root), "utf8");

  assert.match(dealers, /Join as a dealer/);
  assert.match(dealers, /audienceJoinPath\("DEALER"/);
  assert.match(dealersCss, /\.lede[\s\S]*font-size:\s*16px/);
  assert.match(dealersCss, /\.ctaPrimary[\s\S]*font-size:\s*14px/);
  assert.match(joinCss, /\.title[\s\S]*clamp\(1\.55rem/);
  assert.match(joinCss, /\.lede[\s\S]*font-size:\s*1rem/);
});

test("layout metadataBase points at live marketing .com host", async () => {
  const layout = await readFile(new URL("app/layout.tsx", root), "utf8");
  assert.match(layout, /const siteUrl = "https:\/\/ammosync\.com"/);
  assert.doesNotMatch(layout, /siteUrl = "https:\/\/ammosync\.co\.za"/);
});

test("portal-hosts mappings unchanged; wrangler bindings sole owner", async () => {
  const helpers = await readFile(new URL("lib/portal-hosts.ts", root), "utf8");
  const wrangler = await readFile(new URL("wrangler.jsonc", root), "utf8");

  assert.match(helpers, /clients\.ammosync\.com/);
  assert.match(helpers, /dealers\.ammosync\.com/);
  assert.match(helpers, /operations\.ammosync\.com/);
  assert.doesNotMatch(helpers, /clients\.ammosync\.co\.za/);

  assert.match(wrangler, /"name": "ammosync-site-staging"/);
  assert.match(wrangler, /"binding": "DB"/);
  assert.match(wrangler, /"binding": "RESEARCH_EVIDENCE"/);
  assert.match(wrangler, /d7000a5708fdeb67be6e21ee40e9105e/);
});

test("SITE-IA documents M34 site experience; smoke labeled", async () => {
  await access(new URL("docs/coordination/SITE-IA-20260912.md", root));
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );
  const staging = await readFile(new URL("README-STAGING.md", root), "utf8");
  const smoke = await readFile(
    new URL("scripts/staging-anonymous-smoke.mjs", root),
    "utf8",
  );

  assert.match(ia, /Ops Web M34|M34/);
  assert.match(ia, /M33→M34/);
  assert.match(ia, /site experience|type scale|CTA/i);
  assert.match(ia, /no new first-path|No new product routes/i);
  assert.match(ia, /portal-host mappings unchanged|mappings unchanged/i);

  assert.match(staging, /M34/);
  assert.match(smoke, /Ops Web M35|Ops Web M34/);
  for (const path of ["/", "/dealers", "/app", "/dealer", "/operations", "/join"]) {
    assert.match(smoke, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("M34 surfaces have no payment/engine/Turnstile/Tunnel wiring", async () => {
  for (const rel of [
    "app/marketing-landing.tsx",
    "app/marketing-landing.module.css",
    "app/dealers/page.tsx",
    "app/dealers/dealers.module.css",
    "app/join/join.module.css",
    "app/layout.tsx",
  ]) {
    const src = await readFile(new URL(rel, root), "utf8");
    assert.doesNotMatch(
      src,
      /stripe|paymentIntent|turnstile|cloudflare.?tunnel|openPOS|squareSDK|ALTER TABLE/i,
      rel,
    );
  }
});
