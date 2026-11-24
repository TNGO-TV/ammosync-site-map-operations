import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { assertConsumerHomeDesks, assertDealerHubDesks } from "./ops-desk-pages.mjs";

const root = new URL("../", import.meta.url);

test("marketing landing is glossary homepage, not a demo shelf", async () => {
  const landing = await readFile(new URL("app/marketing-landing.tsx", root), "utf8");
  assert.match(landing, /Scoop yours/);
  assert.match(landing, /Build your Stack/);
  assert.match(landing, /Market Lab/);
  assert.match(landing, /href="\/app\/buy"/);
  assert.doesNotMatch(landing, /href="\/dealer"/);
  assert.doesNotMatch(landing, /PublicShelf/);
  assert.doesNotMatch(landing, /Place order/);
  assert.doesNotMatch(landing, /\bshelf\b/i);
  assert.doesNotMatch(landing, /\blots\b/i);
  assert.doesNotMatch(landing, /\bdemo\b/i);
  assert.match(landing, /SCOOP/);
  assert.match(landing, /GROUP BUY/);
  assert.match(landing, /FLOAT/);
  assert.match(landing, /BUYBACK/);
  assert.match(landing, /DELIVER/);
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

test("home keeps marketing for the public and sends members to /app", async () => {
  const page = await readFile(new URL("app/page.tsx", root), "utf8");
  assert.match(page, /MarketingLanding/);
  assert.match(page, /redirect\(portalEntry\)/);
  assert.doesNotMatch(page, /WorkingModel/);
  await access(new URL("app/app/page.tsx", root));
  await access(new URL("app/dealer/page.tsx", root));
  await access(new URL("app/dealers/page.tsx", root));
});
