import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { assertConsumerHomeDesks, assertDealerHubDesks } from "./ops-desk-pages.mjs";

const root = new URL("../", import.meta.url);

test("marketing landing tells dual audience story (consumers + dealers)", async () => {
  const landing = await readFile(new URL("app/marketing-landing.tsx", root), "utf8");
  const css = await readFile(new URL("app/marketing-landing.module.css", root), "utf8");
  assert.match(landing, /One network for shooters/);
  assert.match(landing, /Dual audience|dual audience|#audiences/i);
  assert.match(landing, /CONSUMERS|Buyers & collectors/);
  assert.match(landing, /DEALERS|FFLs & shops/);
  assert.match(landing, /href="\/app"/);
  assert.match(landing, /href="\/dealer"/);
  assert.match(landing, /href="\/dealers"/);
  assert.match(landing, /BUY/);
  assert.match(landing, /GROUP BUY/);
  assert.match(landing, /TRADE/);
  assert.match(landing, /BUYBACK/);
  assert.match(landing, /DELIVER/);
  assert.match(css, /\.audiences|\.audienceCard/);
});

test("public /dealers keeps join CTA", async () => {
  const page = await readFile(new URL("app/dealers/page.tsx", root), "utf8");
  const teaser = await readFile(new URL("app/dealers/dealers-map-teaser.tsx", root), "utf8");
  assert.doesNotMatch(page, /requireAudienceAccess/);
  assert.match(page, /audienceJoinPath\("DEALER", "\/dealer"\)/);
  assert.match(page, /Join as a dealer/i);
  assert.match(page, /DealersMapTeaser/);
  assert.match(teaser, /MapCanvas/);
});

test("consumer hub lists live desks", async () => {
  await assertConsumerHomeDesks();
});

test("dealer hub lists live desks", async () => {
  await assertDealerHubDesks();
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
