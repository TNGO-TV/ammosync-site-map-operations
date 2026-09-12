import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

const SHIPPED_HREFS = [
  "/dealer-map",
  "/dealer-map/claim",
  "/dealer/tiers",
  "/dealer/questionnaire",
  "/dealer/pos",
  "/dealer/group-buy",
  "/dealer/requests",
];

test("dealer /dealer is DEALER-gated member desk with status + next actions", async () => {
  const rel = "app/dealer/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");
  const shell = await readFile(new URL("app/audience-shell.tsx", root), "utf8");
  const css = await readFile(new URL("app/audience-shell.module.css", root), "utf8");

  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /deskMode/);
  assert.match(page, /title="Dealer desk"/);
  assert.match(page, /statusChips/);
  assert.match(page, /nextActions/);
  assert.match(page, /portalMappingForHost/);
  assert.match(page, /Dealer portal/);
  assert.match(page, /Coming next/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);

  for (const href of SHIPPED_HREFS) {
    assert.match(
      page,
      new RegExp(`href: "${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`),
    );
  }

  assert.match(page, /Open dealer map/);
  assert.match(page, /Open claim path/);
  assert.match(page, /Open dealer tiers/);
  assert.match(page, /Open Questionnaire/);
  assert.match(page, /Open POS/);
  assert.match(page, /Open Group Buy/);
  assert.match(page, /Open Stock request/);

  // Public story folded into next-actions (not a seventh ops card duplicate)
  assert.match(page, /href: "\/dealers"/);
  assert.match(page, /Public network story|Open public story/);

  assert.match(shell, /statusChips\?/);
  assert.match(shell, /nextActions\?/);
  assert.match(shell, /deskMode\?/);
  assert.match(shell, /roleLabelOverride\?/);
  assert.match(css, /\.statusStrip/);
  assert.match(css, /\.nextActions/);
  assert.match(css, /\.cardCta/);
});

test("consumer /app desk stays intact (M30)", async () => {
  const consumer = await readFile(new URL("app/app/page.tsx", root), "utf8");
  assert.match(consumer, /requireAudienceAccess\("CONSUMER", "\/app"\)/);
  assert.match(consumer, /deskMode/);
  assert.match(consumer, /title="Member desk"/);
  assert.match(consumer, /statusChips/);
  assert.match(consumer, /nextActions/);
});

test("portal host mappings unchanged; SITE-IA documents M31 desk", async () => {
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

  assert.match(ia, /Ops Web M31|M31/);
  assert.match(ia, /M30→M31/);
  assert.match(ia, /dealer desk/i);
  assert.match(ia, /AudienceShell/);
  assert.match(ia, /no new first-path|No new product routes/i);
  assert.match(ia, /https:\/\/clients\.ammosync\.com\/auth\/callback/);
  assert.match(ia, /https:\/\/dealers\.ammosync\.com\/auth\/callback/);
  assert.match(ia, /https:\/\/operations\.ammosync\.com\/auth\/callback/);

  assert.match(staging, /https:\/\/clients\.ammosync\.com\/auth\/callback/);
  assert.match(staging, /https:\/\/dealers\.ammosync\.com\/auth\/callback/);
  assert.match(staging, /https:\/\/operations\.ammosync\.com\/auth\/callback/);
  assert.match(staging, /workers\.dev\/auth\/callback/);
});

test("smoke script labels M31 and still covers hubs + gates", async () => {
  const smoke = await readFile(
    new URL("scripts/staging-anonymous-smoke.mjs", root),
    "utf8",
  );
  assert.match(smoke, /Ops Web M35|Ops Web M34|Ops Web M33|Ops Web M32|Ops Web M31/);
  assert.match(smoke, /dealers\.ammosync\.com/);
  for (const path of ["/", "/dealers", "/app", "/dealer", "/operations"]) {
    assert.match(smoke, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("hub page has no stripe/payment/engine wiring keywords", async () => {
  const page = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  assert.doesNotMatch(
    page,
    /stripe|paymentIntent|openPOS|squareSDK|cloverAPI|lightspeed|shopifyPOS|posWebhook|inventorySync|syncInventory|startPOSConnect|credentialVault/i,
  );
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});
