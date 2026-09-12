import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

import {
  CLIENT_PORTAL_ORIGIN,
  DEALER_PORTAL_ORIGIN,
  MARKETING_HOME_ORIGIN,
  OPERATIONS_PORTAL_ORIGIN,
  marketingHomeHref,
  operationsEntryHref,
  portalEntryHref,
  portalOrigin,
  requestIsPortalHost,
} from "../lib/cross-portal-nav.ts";

const root = new URL("../", import.meta.url);

test("cross-portal nav helper: marketing absolute on portal hosts only", () => {
  assert.equal(MARKETING_HOME_ORIGIN, "https://ammosync.com");
  assert.equal(marketingHomeHref("clients.ammosync.com"), MARKETING_HOME_ORIGIN);
  assert.equal(marketingHomeHref("dealers.ammosync.com"), MARKETING_HOME_ORIGIN);
  assert.equal(marketingHomeHref("operations.ammosync.com"), MARKETING_HOME_ORIGIN);
  assert.equal(marketingHomeHref("ammosync.com"), "/");
  assert.equal(marketingHomeHref("www.ammosync.com"), "/");
  assert.equal(marketingHomeHref("ammosync-site-staging.zenas-capetown.workers.dev"), "/");
  assert.equal(marketingHomeHref(null), "/");
  assert.equal(requestIsPortalHost("clients.ammosync.com"), true);
  assert.equal(requestIsPortalHost("ammosync.com"), false);
});

test("cross-portal nav helper: portal entry hrefs stay relative on same host", () => {
  assert.equal(portalEntryHref("client", "clients.ammosync.com"), "/app");
  assert.equal(portalEntryHref("dealer", "dealers.ammosync.com"), "/dealer");
  assert.equal(portalEntryHref("operations", "operations.ammosync.com"), "/operations");
  assert.equal(portalEntryHref("client", "ammosync.com"), CLIENT_PORTAL_ORIGIN);
  assert.equal(portalEntryHref("dealer", "clients.ammosync.com"), DEALER_PORTAL_ORIGIN);
  assert.equal(operationsEntryHref("dealers.ammosync.com"), OPERATIONS_PORTAL_ORIGIN);
  assert.equal(operationsEntryHref("operations.ammosync.com"), "/operations");
  assert.equal(portalOrigin("client"), CLIENT_PORTAL_ORIGIN);
});

test("AudienceShell uses host-aware marketing + owner-only Operations link", async () => {
  const shell = await readFile(new URL("app/audience-shell.tsx", root), "utf8");
  assert.match(shell, /marketingHomeHref/);
  assert.match(shell, /operationsEntryHref/);
  assert.match(shell, /Marketing site/);
  assert.match(shell, /showOwnerOpsLink/);
  assert.match(shell, /accessVia === "owner"/);
  assert.match(shell, /workflowNote/);
  assert.doesNotMatch(shell, /<Link href="\/">Marketing<\/Link>/);
});

test("operations layout adds marketing + portal orientation without dropping owner tools", async () => {
  const layout = await readFile(new URL("app/operations/layout.tsx", root), "utf8");
  assert.match(layout, /Owner operations/);
  assert.match(layout, /\/operations\/research-capture/);
  assert.match(layout, /\/operations\/provider-tests/);
  assert.match(layout, /\/tervory/);
  assert.match(layout, /\/dealer-map\/claim/);
  assert.match(layout, /marketingHomeHref/);
  assert.match(layout, /Marketing site/);
  assert.match(layout, /CLIENT_PORTAL_ORIGIN|clients\.ammosync\.com/);
  assert.match(layout, /DEALER_PORTAL_ORIGIN|dealers\.ammosync\.com/);
});

test("marketing landing CTAs use absolute portal origins; honest owner note", async () => {
  const landing = await readFile(new URL("app/marketing-landing.tsx", root), "utf8");
  assert.match(landing, /CLIENT_PORTAL_ORIGIN/);
  assert.match(landing, /DEALER_PORTAL_ORIGIN/);
  assert.match(landing, /OPERATIONS_PORTAL_ORIGIN/);
  assert.match(landing, /allowlist|owner-gated|Owner operations|membership alone does not unlock/i);
});

test("three desks carry workflow orientation + Live vs Coming-next honesty", async () => {
  const consumer = await readFile(new URL("app/app/page.tsx", root), "utf8");
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");

  assert.match(consumer, /workflowNote/);
  assert.match(consumer, /What happens next/);
  assert.match(consumer, /Coming next/);
  assert.match(dealer, /workflowNote/);
  assert.match(dealer, /What happens next/);
  assert.match(ops, /What happens next/);
  assert.match(ops, /marketingHomeHref/);
  assert.match(ops, /Coming next/);
});

test("portal-hosts mappings unchanged; SITE-IA documents M33 nav/workflow", async () => {
  await access(new URL("lib/cross-portal-nav.ts", root));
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

  assert.match(ia, /Ops Web M33|M33/);
  assert.match(ia, /M32→M33/);
  assert.match(ia, /cross-portal|host-aware/i);
  assert.match(ia, /Live vs Coming-next|Coming next/);
  assert.match(ia, /https:\/\/ammosync\.com/);
  assert.match(ia, /https:\/\/clients\.ammosync\.com\/auth\/callback/);
  assert.match(ia, /https:\/\/dealers\.ammosync\.com\/auth\/callback/);
  assert.match(ia, /https:\/\/operations\.ammosync\.com\/auth\/callback/);
  assert.match(ia, /no new first-path|No new product routes/i);

  assert.match(staging, /M33/);
  assert.match(staging, /https:\/\/ammosync\.com/);
  assert.match(staging, /https:\/\/clients\.ammosync\.com\/auth\/callback/);
});

test("smoke script labels M33 and still covers hubs + gates", async () => {
  const smoke = await readFile(
    new URL("scripts/staging-anonymous-smoke.mjs", root),
    "utf8",
  );
  assert.match(smoke, /Ops Web M35|Ops Web M34|Ops Web M33/);
  assert.match(smoke, /absolute https:\/\/ammosync\.com/);
  for (const path of ["/", "/dealers", "/app", "/dealer", "/operations"]) {
    assert.match(smoke, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("M33 surfaces have no payment/engine wiring keywords", async () => {
  for (const rel of [
    "lib/cross-portal-nav.ts",
    "app/audience-shell.tsx",
    "app/operations/layout.tsx",
    "app/marketing-landing.tsx",
  ]) {
    const src = await readFile(new URL(rel, root), "utf8");
    assert.doesNotMatch(
      src,
      /stripe|paymentIntent|openPOS|squareSDK|cloverAPI|wrangler\.jsonc|ALTER TABLE/i,
      rel,
    );
  }
});
