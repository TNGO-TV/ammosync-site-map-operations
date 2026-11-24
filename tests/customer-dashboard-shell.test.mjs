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
  assert.match(dash, /Send a Float/);
  assert.match(dash, /Request Release/);
  assert.match(dash, /Release a Flare/);
  assert.doesNotMatch(dash, /href="\/app\/buyback"/);
  assert.doesNotMatch(dash, /label: "Buyback"/);
  assert.match(dash, /label: "Buy"/);
  assert.doesNotMatch(dash, /Scoop/);
  assert.match(dash, /label: "Deliver"/);
  assert.match(dash, /Account value/);
  assert.match(dash, /Caliber · qty · status · value/);
  assert.match(dash, /Your Vault/);
  assert.match(dash, /Open Group Buy/);
  assert.doesNotMatch(dash, /PRODUCTION capture/);
  assert.doesNotMatch(dash, /Carrier dispatch is off/);
  assert.doesNotMatch(dash, /client rails/);
  assert.match(dash, /\/api\/app\/sandbox\/deposit/);
  assert.match(dash, /\/api\/app\/sandbox\/delivery/);
  assert.match(dash, /\/app\/market-lab/);
  assert.doesNotMatch(dash, /href="\/news"/);
  assert.doesNotMatch(dash, /TEST ·/);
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
  assert.match(pathChrome, /label: "Buy"/);
  assert.doesNotMatch(pathChrome, /Scoop/);
  assert.match(pathChrome, /label: "RangeSync"/);
  assert.doesNotMatch(pathChrome, /href="\/dealer"/);

  assert.match(css, /--navy: #100e0c/);
  assert.match(css, /--copper: #c4845a/);
  assert.match(css, /--bad: #b42318/);
  assert.match(css, /Palette lock/);
  assert.match(css, /Quality lock/);
  assert.match(css, /overflow-wrap: anywhere/);
  assert.match(checkpoint, /ZERO purple/);

  const purple = /purple|violet|indigo|fuchsia|magenta|#6d28d9|#7c3aed|#8b5cf6|#a78bfa|#c084fc|#7e22ce|#9333ea|#a855f7|#6366f1|#4f46e5|#818cf8|#c4b5fd|#ddd6fe|#ede9fe|#e9d5ff|#f3e8ff|#fae8ff/i;
  for (const [name, source] of [
    ["dashboard css", css],
    ["dashboard tsx", dash],
    ["client chrome", chrome],
    ["path chrome", pathChrome],
    ["path desk css", await readRel("app/app/path-desk.module.css")],
    ["buy desk css", await readRel("app/app/buy/buy-desk.module.css")],
  ]) {
    assert.doesNotMatch(source, purple, name);
    assert.doesNotMatch(source, /#f3ebe3/i, name);
  }

  assert.match(home, /CustomerDashboardHome/);
  assert.match(loader, /\/api\/model\?audience=CONSUMER/);
  assert.doesNotMatch(loader, /method: "POST"/);

  const previewClient = await readRel("app/dev/dashboard-shell/preview.tsx");
  assert.match(preview, /notFound\(\)/);
  assert.match(preview, /DashboardShellPreview/);
  assert.match(previewClient, /PLACEHOLDER LAYOUT/);
  assert.match(previewClient, /storedMarketCents=\{0\}/);
  assert.doesNotMatch(previewClient, purple);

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

test("vault rounds never render NaN when pack size is missing", async () => {
  const dash = await readRel("app/customer-dashboard.tsx");
  const store = await readRel("lib/commerce-store.ts");
  const loader = await readRel("app/app/customer-dashboard-home.tsx");
  assert.match(dash, /function finiteNonNeg/);
  assert.match(dash, /function formatRounds/);
  assert.match(dash, /pack size missing or zero/);
  assert.match(dash, /Sealed boxes are on the book, but countable rounds are 0/);
  assert.match(dash, /!Number\.isFinite\(value\) \|\| value <= 0/);
  assert.doesNotMatch(dash, /Math\.max\(0, lot\.sealedBoxes\) \* Math\.max\(0, lot\.packSize\)/);
  assert.match(store, /const packSizeRaw = Number\(row\.packSize\)/);
  assert.match(loader, /const packSizeRaw = Number\(position\.packSize\)/);
});
