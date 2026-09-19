import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("customer dashboard wires money and delivery quick actions to sandbox adapters", async () => {
  const dash = await readRel("app/customer-dashboard.tsx");
  const css = await readRel("app/customer-dashboard.module.css");
  const home = await readRel("app/app/page.tsx");
  const loader = await readRel("app/app/customer-dashboard-home.tsx");
  const preview = await readRel("app/dev/dashboard-shell/page.tsx");
  const checkpoint = await readRel("CHECKPOINT.md");
  const deposit = await readRel("app/api/app/sandbox/deposit/route.ts");
  const delivery = await readRel("app/api/app/sandbox/delivery/route.ts");

  assert.match(dash, /Deposit Ammo/);
  assert.match(dash, /Request Delivery/);
  assert.match(dash, /Create Trade Offer/);
  assert.match(dash, /Request Release/);
  assert.match(dash, /Release a Flare/);
  assert.match(dash, /label: "Place order"/);
  assert.match(dash, /label: "Deliver"/);
  assert.match(dash, /Account value/);
  assert.match(dash, /Caliber · qty · status · value/);
  assert.match(dash, /\/api\/app\/sandbox\/deposit/);
  assert.match(dash, /\/api\/app\/sandbox\/delivery/);
  assert.match(dash, /SANDBOX/);
  assert.match(dash, /PRODUCTION capture/);
  assert.match(dash, /failClosedMessage/);
  assert.doesNotMatch(dash, /href="\/dealer"/);
  assert.doesNotMatch(dash, /Request payout/);
  assert.doesNotMatch(dash, /DEMO fake success|money moved live|live money moved/i);
  assert.doesNotMatch(dash, /STRIPE_SECRET|PAYMENTCO_SECRET/);
  assert.doesNotMatch(dash, /label: "VERIFIED"|STATUS: VERIFIED/);

  const chrome = await readRel("app/client-portal-chrome.tsx");
  const pathChrome = await readRel("app/app/path-chrome.tsx");
  assert.match(chrome, /data-client-portal="true"/);
  assert.match(chrome, /toggleCollapsed/);
  assert.match(chrome, /Collapse/);
  assert.doesNotMatch(chrome, /href="\/dealer"/);
  assert.match(pathChrome, /ClientPortalChrome/);
  assert.match(pathChrome, /label: "Place order"/);
  assert.match(pathChrome, /label: "RangeSync"/);
  assert.doesNotMatch(pathChrome, /href="\/dealer"/);

  assert.match(css, /--navy: #12243a/);
  assert.doesNotMatch(css, /#6d28d9|#7c3aed|#8b5cf6|purple/i);

  assert.match(home, /CustomerDashboardHome/);
  assert.match(loader, /\/api\/model\?audience=CONSUMER/);
  assert.doesNotMatch(loader, /method: "POST"/);

  assert.match(preview, /notFound\(\)/);
  assert.match(preview, /PLACEHOLDER LAYOUT/);
  assert.match(preview, /storedMarketCents=\{0\}/);

  assert.match(deposit, /requireConsumerPortalActor/);
  assert.match(deposit, /stripeProductionCaptureAllowed/);
  assert.match(delivery, /requireConsumerPortalActor/);
  assert.match(delivery, /REQUEST_DELIVERY/);
  assert.match(delivery, /REQUEST_RELEASE/);
  assert.doesNotMatch(deposit, /requireDealerClaimActor/);
  assert.doesNotMatch(delivery, /requireDealerClaimActor/);

  assert.match(checkpoint, /What works in sandbox/);
  assert.match(checkpoint, /PRODUCTION capture stays off/);
});

test("portal host still maps clients.ammosync.com to /app", async () => {
  const hosts = await readRel("lib/portal-hosts.ts");
  assert.match(hosts, /"clients\.ammosync\.com".*entryPath: "\/app"/);
});
