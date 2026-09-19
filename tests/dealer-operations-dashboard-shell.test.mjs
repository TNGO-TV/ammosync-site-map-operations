import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("dealer dashboard is a light shell with fail-closed money actions", async () => {
  const dash = await readRel("app/dealer-dashboard.tsx");
  const css = await readRel("app/customer-dashboard.module.css");
  const home = await readRel("app/dealer/page.tsx");
  const loader = await readRel("app/dealer/dealer-dashboard-home.tsx");
  const preview = await readRel("app/dev/dealer-dashboard-shell/page.tsx");
  const checkpoint = await readRel("CHECKPOINT.md");

  assert.match(dash, /NEXT MILESTONE/);
  assert.match(dash, /payment-provider sandbox/i);
  assert.match(dash, /PRODUCTION real-money capture must remain impossible/);
  assert.match(dash, /failClosedMessage/);
  assert.match(dash, /Respond to signal/);
  assert.match(dash, /Create consign lot/);
  assert.match(dash, /Request payout/);
  assert.match(dash, /Reserve at this shop/);
  assert.match(dash, /List stock for shops/);
  assert.match(dash, /Customers never see this board/);
  assert.match(dash, /Hub is where those boxes sit/);
  assert.match(dash, /Payment to you is not live/);
  assert.doesNotMatch(dash, /sk_live_|sk_test_|STRIPE_SECRET|PAYMENTCO_SECRET/);
  assert.doesNotMatch(dash, /#6d28d9|#7c3aed|#8b5cf6/i);

  assert.match(css, /--navy: #12243a/);
  assert.doesNotMatch(css, /#6d28d9|#7c3aed|#8b5cf6|purple/i);

  assert.match(home, /DealerDashboardHome/);
  assert.match(home, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.doesNotMatch(home, /AudienceShell/);
  assert.match(loader, /\/api\/dealer\/signals/);
  assert.match(loader, /\/api\/dealer\/payouts/);
  assert.match(loader, /\/api\/model\?audience=DEALER/);
  assert.doesNotMatch(loader, /method: "POST"/);

  assert.match(preview, /notFound\(\)/);
  assert.match(preview, /PLACEHOLDER LAYOUT/);
  assert.match(preview, /amountCents: 0/);

  assert.match(checkpoint, /UI shell only/);
  assert.match(checkpoint, /Dealer \+ operations dashboard shells|dealer \+ ops shells|Dealer shell/i);
  assert.match(checkpoint, /live\/sandbox function wiring/i);
  assert.match(checkpoint, /PRODUCTION capture stays off/);
  assert.match(checkpoint, /Client shell/);
});

test("operations dashboard is a light shell with fail-closed stubs", async () => {
  const dash = await readRel("app/operations-dashboard.tsx");
  const home = await readRel("app/operations/page.tsx");
  const loader = await readRel("app/operations/operations-dashboard-home.tsx");
  const preview = await readRel("app/dev/operations-dashboard-shell/page.tsx");
  const layout = await readRel("app/operations/layout.tsx");
  const chrome = await readRel("app/operations/operations-layout-chrome.tsx");

  assert.match(dash, /NEXT MILESTONE/);
  assert.match(dash, /PRODUCTION real-money capture must remain impossible/);
  assert.match(dash, /failClosedMessage/);
  assert.match(dash, /Run provider test/);
  assert.match(dash, /Open research capture/);
  assert.match(dash, /Refresh feeds/);
  assert.match(dash, /label: "Dashboard"/);
  assert.match(dash, /label: "Feeds"/);
  assert.match(dash, /label: "Provider tests"/);
  assert.match(dash, /label: "Research capture"/);
  assert.doesNotMatch(dash, /sk_live_|sk_test_|STRIPE_SECRET|PAYMENTCO_SECRET/);
  assert.doesNotMatch(dash, /method: "POST"/);

  assert.match(home, /requireOwnerUser\("\/operations"\)/);
  assert.match(home, /OperationsDashboardHome/);
  assert.doesNotMatch(home, /PublicDemoExperience/);
  assert.match(loader, /\/api\/feeds\?channel=NEWS&all=1/);
  assert.match(loader, /\/api\/operations\/provider-tests/);
  assert.match(loader, /\/api\/operations\/research-captures/);
  assert.doesNotMatch(loader, /method: "POST"/);

  assert.match(preview, /notFound\(\)/);
  assert.match(preview, /PLACEHOLDER LAYOUT/);

  assert.match(layout, /Owner operations/);
  assert.match(layout, /\/operations\/research-capture/);
  assert.match(chrome, /pathname === "\/operations"/);
});

test("portal hosts still map dealers and operations entry paths", async () => {
  const hosts = await readRel("lib/portal-hosts.ts");
  assert.match(hosts, /"dealers\.ammosync\.com".*entryPath: "\/dealer"/);
  assert.match(hosts, /"operations\.ammosync\.com".*entryPath: "\/operations"/);
});
