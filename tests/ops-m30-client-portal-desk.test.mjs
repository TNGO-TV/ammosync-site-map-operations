import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

const SHIPPED_HREFS = [
  "/app/buy",
  "/app/group-buy",
  "/app/trade",
  "/app/buyback",
  "/app/deliver",
  "/app/store",
];

test("consumer /app is CONSUMER-gated member desk with status + next actions", async () => {
  const rel = "app/app/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");
  const shell = await readFile(new URL("app/audience-shell.tsx", root), "utf8");
  const css = await readFile(new URL("app/audience-shell.module.css", root), "utf8");

  assert.match(page, /requireAudienceAccess\("CONSUMER", "\/app"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /deskMode/);
  assert.match(page, /title="Member desk"/);
  assert.match(page, /statusChips/);
  assert.match(page, /nextActions/);
  assert.match(page, /portalMappingForHost/);
  assert.match(page, /Client portal/);
  assert.match(page, /Coming next/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);

  for (const href of SHIPPED_HREFS) {
    assert.match(
      page,
      new RegExp(`href: "${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`),
    );
  }

  assert.match(page, /Open Buy path/);
  assert.match(page, /Open Group Buy path/);
  assert.match(page, /Open Trade path/);
  assert.match(page, /Open Buyback path/);
  assert.match(page, /Open Deliver path/);
  assert.match(page, /Open Store path/);

  assert.match(shell, /statusChips\?/);
  assert.match(shell, /nextActions\?/);
  assert.match(shell, /deskMode\?/);
  assert.match(shell, /roleLabelOverride\?/);
  assert.match(css, /\.statusStrip/);
  assert.match(css, /\.nextActions/);
  assert.match(css, /\.cardCta/);
});

test("dealer /dealer later opts into deskMode (M31); M30 kept consumer desk", async () => {
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  assert.match(dealer, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  // M31 reuses AudienceShell desk props on /dealer; consumer desk assertions above remain the M30 contract.
  assert.match(dealer, /deskMode/);
  assert.match(dealer, /statusChips/);
  assert.match(dealer, /nextActions/);
});

test("portal host mappings unchanged; SITE-IA documents M30 desk", async () => {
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

  assert.match(ia, /Ops Web M30|M30/);
  assert.match(ia, /M29→M30/);
  assert.match(ia, /member desk/i);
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

test("smoke script labels M30 and still covers hubs + gates", async () => {
  const smoke = await readFile(
    new URL("scripts/staging-anonymous-smoke.mjs", root),
    "utf8",
  );
  assert.match(smoke, /Ops Web M35|Ops Web M34|Ops Web M33|Ops Web M32|Ops Web M31|Ops Web M30/);
  assert.match(smoke, /clients\.ammosync\.com/);
  for (const path of ["/", "/dealers", "/app", "/dealer", "/operations"]) {
    assert.match(smoke, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("hub page has no stripe/payment/engine wiring keywords", async () => {
  const page = await readFile(new URL("app/app/page.tsx", root), "utf8");
  assert.doesNotMatch(
    page,
    /stripe|paymentIntent|openPOS|squareSDK|cloverAPI|lightspeed|shopifyPOS|posWebhook|inventorySync|syncInventory|startPOSConnect|credentialVault/i,
  );
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});
