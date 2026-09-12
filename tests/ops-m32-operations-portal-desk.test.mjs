import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

const SHIPPED_HREFS = [
  "/operations/research-capture",
  "/operations/provider-tests",
  "/tervory",
  "/dealer-map/claim",
];

test("owner /operations is OWNER-gated operations desk with status + next actions", async () => {
  const rel = "app/operations/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");
  const layout = await readFile(new URL("app/operations/layout.tsx", root), "utf8");
  const css = await readFile(new URL("app/operations/operations-hub.module.css", root), "utf8");

  assert.match(page, /requireOwnerUser\("\/operations"\)/);
  assert.doesNotMatch(page, /requireAudienceAccess/);
  assert.match(page, /title: "Operations desk · AmmoSync"/);
  assert.match(page, /Operations desk/);
  assert.match(page, /statusChips|statusStrip/);
  assert.match(page, /nextActions/);
  assert.match(page, /portalMappingForHost/);
  assert.match(page, /Operations portal/);
  assert.match(page, /Coming next/);
  assert.doesNotMatch(page, /AudienceShell/);

  for (const href of SHIPPED_HREFS) {
    assert.match(
      page,
      new RegExp(`href: "${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`),
    );
  }

  assert.match(page, /Open research capture/);
  assert.match(page, /Open provider tests/);
  assert.match(page, /Open Tervory/);
  assert.match(page, /Open dealer claim/);
  assert.match(page, /Working Model/);

  // Owner layout nav preserved (M33 nav consolidation out of scope)
  assert.match(layout, /Owner operations/);
  assert.match(layout, /\/operations\/research-capture/);
  assert.match(layout, /\/tervory/);
  assert.match(layout, /\/dealer-map\/claim/);

  assert.match(css, /\.statusStrip/);
  assert.match(css, /\.nextActions/);
  assert.match(css, /\.cardCta/);
});

test("consumer /app and dealer /dealer desks stay intact (M30/M31)", async () => {
  const consumer = await readFile(new URL("app/app/page.tsx", root), "utf8");
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  assert.match(consumer, /requireAudienceAccess\("CONSUMER", "\/app"\)/);
  assert.match(consumer, /deskMode/);
  assert.match(consumer, /title="Member desk"/);
  assert.match(dealer, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(dealer, /deskMode/);
  assert.match(dealer, /title="Dealer desk"/);
});

test("portal host mappings unchanged; SITE-IA documents M32 desk", async () => {
  const helpers = await readFile(new URL("lib/portal-hosts.ts", root), "utf8");
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );
  const staging = await readFile(new URL("README-STAGING.md", root), "utf8");

  assert.match(helpers, /clients\.ammosync\.com/);
  assert.match(helpers, /dealers\.ammosync\.com/);
  assert.match(helpers, /operations\.ammosync\.com/);
  assert.doesNotMatch(helpers, /clients\.ammosync\.co\.za/);

  assert.match(ia, /Ops Web M32|M32/);
  assert.match(ia, /M31→M32/);
  assert.match(ia, /operations desk/i);
  assert.match(ia, /no new first-path|No new product routes/i);
  assert.match(ia, /https:\/\/clients\.ammosync\.com\/auth\/callback/);
  assert.match(ia, /https:\/\/dealers\.ammosync\.com\/auth\/callback/);
  assert.match(ia, /https:\/\/operations\.ammosync\.com\/auth\/callback/);

  assert.match(staging, /https:\/\/clients\.ammosync\.com\/auth\/callback/);
  assert.match(staging, /https:\/\/dealers\.ammosync\.com\/auth\/callback/);
  assert.match(staging, /https:\/\/operations\.ammosync\.com\/auth\/callback/);
  assert.match(staging, /workers\.dev\/auth\/callback/);
  assert.match(staging, /M32 operations desk/);
});

test("smoke script labels M32 and still covers hubs + gates", async () => {
  const smoke = await readFile(
    new URL("scripts/staging-anonymous-smoke.mjs", root),
    "utf8",
  );
  assert.match(smoke, /Ops Web M35|Ops Web M34|Ops Web M33|Ops Web M32/);
  assert.match(smoke, /operations\.ammosync\.com/);
  for (const path of ["/", "/dealers", "/app", "/dealer", "/operations"]) {
    assert.match(smoke, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("ops desk has no stripe/payment/engine wiring keywords", async () => {
  const page = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  assert.doesNotMatch(
    page,
    /stripe|paymentIntent|openPOS|squareSDK|cloverAPI|lightspeed|shopifyPOS|posWebhook|inventorySync|syncInventory|startPOSConnect|credentialVault/i,
  );
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});
