import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("public /dealers page exists without auth gates", async () => {
  const rel = "app/dealers/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");
  const css = await readFile(new URL("app/dealers/dealers.module.css", root), "utf8");
  const teaser = await readFile(new URL("app/dealers/dealers-map-teaser.tsx", root), "utf8");

  assert.doesNotMatch(page, /requireAudienceAccess/);
  assert.doesNotMatch(page, /requireOwnerUser/);
  assert.doesNotMatch(page, /redirect\(/);
  assert.match(page, /audienceJoinPath\("DEALER", "\/dealer"\)/);
  assert.match(page, /ownerSignInPath/);
  assert.match(page, /Join as a dealer|join as a dealer/i);
  assert.match(page, /href="\/dealer-map"|\/dealer-map/);
  assert.match(page, /green|Grey|grey|claimable/i);
  assert.match(page, /DealersMapTeaser/);

  assert.match(teaser, /MapCanvas/);
  assert.match(teaser, /DEMO_LOCATIONS/);
  assert.match(teaser, /PARTICIPATION/);
  assert.match(css, /\.page|\.ctaPrimary|\.teaser/);
});

test("public /dealers uses AmmoSync voice — no Tervory, no invented FFL counts", async () => {
  const page = await readFile(new URL("app/dealers/page.tsx", root), "utf8");
  assert.match(page, /AmmoSync/);
  assert.match(page, /ATF/);
  assert.match(page, /enrichment in progress/i);
  assert.match(page, /Grey until claimed/);
  assert.doesNotMatch(page, /Tervory/i);
  assert.doesNotMatch(page, /76,?000/);
  assert.doesNotMatch(page, /If it exists we will find it/);
  assert.doesNotMatch(page, /live FFL count|live network of/i);
});

test("marketing landing stays a client surface", async () => {
  const landing = await readFile(new URL("app/marketing-landing.tsx", root), "utf8");
  assert.match(landing, /Release a Flare/);
  assert.match(landing, /href="\/app\/buy"/);
  assert.doesNotMatch(landing, /href="\/dealers"/);
  assert.doesNotMatch(landing, /href="\/dealer"/);
  assert.doesNotMatch(landing, /href="\/dealer-map"/);
});

test("dealer page still gates DEALER; operations still requireOwnerUser", async () => {
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  const dash = await readFile(new URL("app/dealer-dashboard.tsx", root), "utf8");
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");

  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.match(dash, /\/dealer-map/);
  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
});

test("SITE-IA documents M7 public /dealers", async () => {
  const ia = await readFile(new URL("docs/coordination/SITE-IA-20260912.md", root), "utf8");
  assert.match(ia, /Ops Web M7|m7-public-dealers/);
  assert.match(ia, /\/dealers/);
  assert.match(ia, /Public/);
  assert.match(ia, /MapCanvas|DEMO_LOCATIONS|PARTICIPATION/);
  assert.match(ia, /Ops Web M6|m6-consumer-home|offer stubs/i);
  assert.match(ia, /requireAudienceAccess\("DEALER"\)/);
  assert.match(ia, /requireOwnerUser|owner-gated/i);
});
