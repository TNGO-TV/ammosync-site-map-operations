import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { assertDealerHubDesks, assertOpsHubDesks, readRel } from "./ops-desk-pages.mjs";

const root = new URL("../", import.meta.url);

async function readLocal(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("dealer dashboard is a light shell with fail-closed shop actions", async () => {
  const dash = await readLocal("app/dealer-dashboard.tsx");
  const css = await readLocal("app/customer-dashboard.module.css");
  const home = await readLocal("app/dealer/page.tsx");
  const loader = await readLocal("app/dealer/dealer-dashboard-home.tsx");
  const preview = await readLocal("app/dev/dealer-dashboard-shell/page.tsx");
  const checkpoint = await readLocal("CHECKPOINT.md");

  assert.match(dash, /import "\.\/globals\.css"/);
  assert.match(dash, /NEXT MILESTONE/);
  assert.match(dash, /payment-provider sandbox/i);
  assert.match(dash, /PRODUCTION real-money capture must remain impossible/);
  assert.match(dash, /failClosedMessage/);
  assert.match(dash, /Respond to signal/);
  assert.match(dash, /Create consign lot/);
  assert.match(dash, /Request payout/);
  assert.doesNotMatch(dash, /sk_live_|sk_test_|STRIPE_SECRET|PAYMENTCO_SECRET/);
  assert.doesNotMatch(dash, /Deposit Ammo|Request Delivery|Create Trade Offer/);
  assert.doesNotMatch(dash, /Custom Nation/i);

  assert.match(css, /--navy: #12243a/);
  assert.doesNotMatch(css, /#6d28d9|#7c3aed|#8b5cf6|purple/i);

  assert.match(home, /DealerDashboardHome/);
  assert.match(home, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(loader, /\/api\/dealer\/signals/);
  assert.match(loader, /\/api\/dealer\/payouts/);
  assert.match(loader, /\/api\/model\?audience=DEALER/);
  assert.doesNotMatch(loader, /method: "POST"/);

  assert.match(preview, /notFound\(\)/);
  assert.match(preview, /PLACEHOLDER LAYOUT/);

  assert.match(checkpoint, /UI shell only/);
  assert.match(checkpoint, /dealer \+ operations/i);
  assert.match(checkpoint, /sandbox function wiring/i);
  assert.match(checkpoint, /PRODUCTION capture stays off/);
});

test("operations dashboard is a light shell with fail-closed staff actions", async () => {
  const dash = await readLocal("app/operations-dashboard.tsx");
  const home = await readLocal("app/operations/page.tsx");
  const loader = await readLocal("app/operations/operations-dashboard-home.tsx");
  const preview = await readLocal("app/dev/operations-dashboard-shell/page.tsx");

  assert.match(dash, /import "\.\/globals\.css"/);
  assert.match(dash, /NEXT MILESTONE/);
  assert.match(dash, /No Tervory engines/);
  assert.match(dash, /Publish feed draft/);
  assert.match(dash, /Revalidate provider evidence/);
  assert.match(dash, /Queue research capture/);
  assert.match(dash, /failClosedMessage/);
  assert.doesNotMatch(dash, /sk_live_|sk_test_|STRIPE_SECRET|PAYMENTCO_SECRET/);
  assert.doesNotMatch(dash, /Deposit Ammo|Respond to signal|Request payout/);
  assert.doesNotMatch(dash, /Custom Nation/i);
  assert.doesNotMatch(dash, /tervory engine/i);

  assert.match(home, /OperationsDashboardHome/);
  assert.match(home, /requireOwnerUser\("\/operations"\)/);
  assert.match(loader, /\/api\/feeds\?channel=NEWS&all=1/);
  assert.match(loader, /\/api\/operations\/provider-tests/);
  assert.match(loader, /\/api\/operations\/research-captures/);
  assert.match(loader, /\/api\/operations\/launch-readiness/);
  assert.doesNotMatch(loader, /method: "POST"/);

  assert.match(preview, /notFound\(\)/);
  assert.match(preview, /PLACEHOLDER LAYOUT/);
});

test("portal hosts still map dealer and operations entry paths", async () => {
  const hosts = await readLocal("lib/portal-hosts.ts");
  assert.match(hosts, /"dealers\.ammosync\.com".*entryPath: "\/dealer"/);
  assert.match(hosts, /"operations\.ammosync\.com".*entryPath: "\/operations"/);
});

test("dealer and operations hubs keep existing desks and gates", async () => {
  await assertDealerHubDesks();
  await assertOpsHubDesks();
  const signals = await readRel("app/dealer/signals/page.tsx");
  const feeds = await readRel("app/operations/feeds/page.tsx");
  assert.match(signals, /requireAudienceAccess\("DEALER", "\/dealer\/signals"\)/);
  assert.match(feeds, /requireOwnerUser\("\/operations\/feeds"\)/);
});
