import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("customer dashboard is a light shell with fail-closed money actions", async () => {
  const dash = await readRel("app/customer-dashboard.tsx");
  const css = await readRel("app/customer-dashboard.module.css");
  const home = await readRel("app/app/page.tsx");
  const loader = await readRel("app/app/customer-dashboard-home.tsx");
  const preview = await readRel("app/dev/dashboard-shell/page.tsx");
  const checkpoint = await readRel("CHECKPOINT.md");

  assert.match(dash, /import "\.\/globals\.css"/);
  assert.match(dash, /NEXT MILESTONE/);
  assert.match(dash, /payment-provider sandbox/i);
  assert.match(dash, /PRODUCTION real-money capture must remain impossible/);
  assert.match(dash, /failClosedMessage/);
  assert.match(dash, /Deposit Ammo/);
  assert.match(dash, /Request Delivery/);
  assert.match(dash, /Create Trade Offer/);
  assert.match(dash, /Request Release/);
  assert.match(dash, /Release a Flare/);
  assert.match(dash, /label: "Place order"/);
  assert.match(dash, /label: "Deliver"/);
  assert.doesNotMatch(dash, /href="\/dealer"/);
  assert.doesNotMatch(dash, /sk_live_|sk_test_|STRIPE_SECRET|PAYMENTCO_SECRET/);

  assert.match(css, /--navy: #12243a/);
  assert.doesNotMatch(css, /#6d28d9|#7c3aed|#8b5cf6|purple/i);

  assert.match(home, /CustomerDashboardHome/);
  assert.match(loader, /\/api\/model\?audience=CONSUMER/);
  assert.doesNotMatch(loader, /method: "POST"/);

  assert.match(preview, /notFound\(\)/);
  assert.match(preview, /PLACEHOLDER LAYOUT/);
  assert.match(preview, /storedMarketCents=\{0\}/);

  assert.match(checkpoint, /Cleanup pack|UI shell only/);
  assert.match(checkpoint, /live\/sandbox function wiring|Remaining sandbox-wire gaps/i);
  assert.match(checkpoint, /PRODUCTION capture stays off/);
});

test("portal host still maps clients.ammosync.com to /app", async () => {
  const hosts = await readRel("lib/portal-hosts.ts");
  assert.match(hosts, /"clients\.ammosync\.com".*entryPath: "\/app"/);
});
