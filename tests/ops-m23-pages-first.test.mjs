import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("marketing landing tells dual audience story (consumers + dealers)", async () => {
  const landing = await readFile(new URL("app/marketing-landing.tsx", root), "utf8");
  const css = await readFile(new URL("app/marketing-landing.module.css", root), "utf8");

  assert.match(landing, /One network for shooters/);
  assert.match(landing, /Dual audience|dual audience|#audiences/i);
  assert.match(landing, /CONSUMERS|Buyers & collectors/);
  assert.match(landing, /DEALERS|FFLs & shops/);
  assert.match(landing, /CLIENT_PORTAL_ORIGIN|href="\/app"/);
  assert.match(landing, /DEALER_PORTAL_ORIGIN|href="\/dealer"/);
  assert.match(landing, /href="\/dealers"/);
  assert.match(landing, /BUY/);
  assert.match(landing, /GROUP BUY/);
  assert.match(landing, /TRADE/);
  assert.match(landing, /BUYBACK/);
  assert.match(landing, /DELIVER/);
  assert.match(landing, /STORE/);
  assert.match(css, /\.audiences|\.audienceCard/);
});

test("public /dealers keeps join CTA and strengthens network story", async () => {
  const page = await readFile(new URL("app/dealers/page.tsx", root), "utf8");
  const teaser = await readFile(new URL("app/dealers/dealers-map-teaser.tsx", root), "utf8");

  assert.doesNotMatch(page, /requireAudienceAccess/);
  assert.match(page, /audienceJoinPath\("DEALER", "\/dealer"\)/);
  assert.match(page, /Join as a dealer/i);
  assert.match(page, /Why dealers join|why-join/i);
  assert.match(page, /DealersMapTeaser/);
  assert.match(page, /green|Grey|grey|claimable/i);
  assert.doesNotMatch(page, /\/join\?audience=DEALER/);
  assert.match(teaser, /MapCanvas/);
  assert.match(teaser, /Preview only|Demo pins/i);
});

test("consumer hub keeps six paths with stronger path language", async () => {
  const page = await readFile(new URL("app/app/page.tsx", root), "utf8");
  assert.match(page, /requireAudienceAccess\("CONSUMER", "\/app"\)/);
  assert.match(page, /title="Member desk"/);
  assert.match(page, /member desk|Six real paths/i);
  for (const href of [
    "/app/buy",
    "/app/group-buy",
    "/app/trade",
    "/app/buyback",
    "/app/deliver",
    "/app/store",
  ]) {
    assert.match(page, new RegExp(`href: "${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  }
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
  assert.doesNotMatch(page, /These are first-path orientation pages/i);
});

test("dealer hub keeps shipped paths with stronger desk language", async () => {
  const page = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(page, /title="Dealer desk"|title="Dealer dashboard"/);
  assert.match(page, /dealer desk|Network desk for shops/i);
  for (const href of [
    "/dealer-map",
    "/dealer-map/claim",
    "/dealer/tiers",
    "/dealer/questionnaire",
    "/dealer/pos",
    "/dealer/group-buy",
    "/dealer/requests",
    "/dealers",
  ]) {
    assert.match(page, new RegExp(`href: "${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  }
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
  assert.doesNotMatch(page, /These are first-path orientation pages/i);
});

test("SITE-IA documents M23 pages-first polish; no new routes/engines", async () => {
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );
  assert.match(ia, /Ops Web M23|M23 pages-first/i);
  assert.match(ia, /M22→M23/);
  assert.match(ia, /no new routes|No new routes/i);
  assert.match(ia, /no new engines/i);
  assert.match(ia, /pages-first polish/i);
  assert.match(ia, /dual-audience|dual audience/i);
  assert.match(ia, /Ops Web M22|m22-build-freeze/);
});

test("smoke script header labels M23; matrix still covers hubs", async () => {
  const smoke = await readFile(
    new URL("scripts/staging-anonymous-smoke.mjs", root),
    "utf8",
  );
  assert.match(smoke, /Ops Web M35|Ops Web M34|Ops Web M33|Ops Web M32|Ops Web M31|Ops Web M30|Ops Web M23/);
  for (const path of ["/", "/dealers", "/app", "/dealer"]) {
    assert.match(smoke, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("home still isolates Working Model for owners; no new product routes invented", async () => {
  const page = await readFile(new URL("app/page.tsx", root), "utf8");
  assert.match(page, /MarketingLanding/);
  assert.match(page, /WorkingModel/);
  assert.match(page, /isPublicPreviewVisitor/);
  await access(new URL("app/app/page.tsx", root));
  await access(new URL("app/dealer/page.tsx", root));
  await access(new URL("app/dealers/page.tsx", root));
});
