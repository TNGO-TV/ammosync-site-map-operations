import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("dealer dashboard wires payout sandbox on /dealer and keeps Flare/Rescue labels", async () => {
  const dash = await readRel("app/dealer-dashboard.tsx");
  const css = await readRel("app/customer-dashboard.module.css");
  const home = await readRel("app/dealer/page.tsx");
  const loader = await readRel("app/dealer/dealer-dashboard-home.tsx");
  const preview = await readRel("app/dev/dealer-dashboard-shell/page.tsx");
  const checkpoint = await readRel("CHECKPOINT.md");
  const chrome = await readRel("app/dealer/dealer-chrome.tsx");
  const shell = await readRel("app/portal-dashboard-shell.tsx");
  const payoutRequest = await readRel("app/api/dealer/payouts/request/route.ts");

  assert.match(dash, /PRODUCTION capture stays off/);
  assert.match(dash, /failClosedMessage/);
  assert.match(dash, /Rescue a Flare/);
  assert.match(dash, /Create consign/);
  assert.match(dash, /Request payout/);
  assert.match(dash, /Rescue/);
  assert.match(dash, /List stock for shops/);
  assert.match(dash, /Customers never see this board/);
  assert.match(dash, /Hub is where those boxes sit/);
  assert.match(dash, /Payment to you is not live/);
  assert.match(dash, /Customer Flare/);
  assert.match(dash, /Listed for shops/);
  assert.match(dash, /Shop Flare/);
  assert.match(dash, /Sold from our vault/);
  assert.match(dash, /label: "Dealer Buy"/);
  assert.match(dash, /label: "Bulk Batch"/);
  assert.match(dash, /label: "Payouts"/);
  assert.match(dash, /\/dealer\/bulk-batch/);
  assert.match(dash, /Customer pays AmmoSync only/);
  assert.match(dash, /Shop never checkout/);
  assert.match(dash, /Customers never see \/dealer/);
  assert.match(dash, /Nearest-shop routing is not live/);
  assert.match(dash, /rescueActionLabel/);
  assert.match(dash, /\/api\/dealer\/payouts\/request/);
  assert.match(dash, /\/api\/dealer\/signals/);
  assert.match(dash, /action: "TAKE"/);
  assert.match(dash, /Open Flares/);
  assert.match(dash, /Accrued payouts/);
  assert.match(dash, /Book badge/);
  assert.match(dash, /heroCard/);
  assert.match(dash, /laneAllocation/);
  assert.doesNotMatch(dash, /<img |background-image:/i);
  assert.doesNotMatch(dash, /Pay the shop|pay-the-shop/);
  assert.doesNotMatch(dash, /dealer-pool/);
  assert.doesNotMatch(dash, /Deposit Ammo/);
  assert.doesNotMatch(dash, /\/api\/app\/sandbox\/deposit/);
  assert.doesNotMatch(dash, /STRIPE_SECRET|PAYMENTCO_SECRET/);
  assert.doesNotMatch(dash, /#6d28d9|#7c3aed|#8b5cf6/i);

  assert.match(chrome, /"Payouts"/);
  assert.match(shell, /toggleCollapsed/);
  assert.match(shell, /Collapse/);
  assert.match(chrome, /PortalDashboardShell/);
  assert.match(chrome, /Dealer Portal/);
  assert.doesNotMatch(chrome, /Pay the shop/);
  assert.doesNotMatch(chrome, /href="\/app"/);

  assert.match(css, /--navy: #100e0c/);
  assert.match(css, /--copper: #c4845a/);
  assert.match(css, /Quality lock/);
  assert.match(css, /overflow-wrap: anywhere/);
  assert.match(css, /frameGrid/);
  assert.match(css, /frameTile/);
  assert.doesNotMatch(css, /#6d28d9|#7c3aed|#8b5cf6|purple/i);

  assert.match(home, /DealerPortalView|DealerDashboardHome/);
  assert.match(home, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.doesNotMatch(home, /AudienceShell/);
  assert.match(loader, /\/api\/dealer\/signals/);
  assert.match(loader, /\/api\/dealer\/payouts/);
  assert.match(loader, /\/api\/model\?audience=DEALER/);
  assert.match(loader, /allowSandboxWrites/);
  assert.doesNotMatch(loader, /method: "POST"/);

  assert.match(preview, /notFound\(\)/);
  assert.match(preview, /PLACEHOLDER LAYOUT/);
  assert.match(preview, /variant="embedded"/);
  assert.match(preview, /amountCents: 0/);
  assert.match(preview, /source: "CUSTOMER_SEARCH"/);
  assert.match(preview, /source: "DEALER_OFFER"/);
  assert.match(preview, /source: "DEALER_NEED"/);
  assert.match(preview, /source: "CONSUMER_ORDER"/);

  assert.match(payoutRequest, /requireDealerClaimActor/);
  assert.match(payoutRequest, /requestDealerPayoutSandbox/);
  assert.doesNotMatch(payoutRequest, /requireConsumerPortalActor/);

  assert.match(checkpoint, /Vocabulary lock/);
  assert.match(checkpoint, /Customer Flare/);
  assert.match(checkpoint, /Listed for shops/);
  assert.match(checkpoint, /Shop Flare/);
  assert.match(checkpoint, /Sold from our vault/);
  assert.match(checkpoint, /Rescue/);
  assert.match(checkpoint, /Payouts/);
  assert.match(checkpoint, /\/dealer\/bulk-batch/);
  assert.match(checkpoint, /Nearest-shop routing is not live/);
  assert.match(checkpoint, /PRODUCTION capture stays off/);
  assert.doesNotMatch(checkpoint, /Pay the shop ledger/i);
});

test("operations dashboard is a light shell with wired sandbox actions", async () => {
  const dash = await readRel("app/operations-dashboard.tsx");
  const home = await readRel("app/operations/page.tsx");
  const loader = await readRel("app/operations/operations-dashboard-home.tsx");
  const preview = await readRel("app/dev/operations-dashboard-shell/page.tsx");
  const layout = await readRel("app/operations/layout.tsx");
  const chrome = await readRel("app/operations/operations-layout-chrome.tsx");
  const shell = await readRel("app/portal-dashboard-shell.tsx");

  assert.match(dash, /PRODUCTION real-money capture must remain impossible/);
  assert.match(dash, /failClosedMessage/);
  assert.match(dash, /Run provider test/);
  assert.match(dash, /Open research capture/);
  assert.match(dash, /Refresh feeds/);
  assert.match(dash, /label: "Dashboard"/);
  assert.match(dash, /label: "Feeds"/);
  assert.match(dash, /label: "Provider tests"/);
  assert.match(dash, /label: "Research capture"/);
  assert.match(dash, /label: "Central node"/);
  assert.match(dash, /\/api\/feeds\?channel=NEWS&all=1/);
  assert.match(dash, /\/api\/operations\/provider-tests/);
  assert.match(dash, /method: "POST"/);
  assert.match(dash, /This shell does not publish/);
  assert.match(dash, /Feeds health/);
  assert.match(dash, /Portal health/);
  assert.match(dash, /heroCard/);
  assert.match(dash, /frameGrid/);
  assert.match(dash, /not a scrapbook/);
  assert.doesNotMatch(dash, /<img |background-image:/i);

  assert.match(preview, /id: "stripe"/);
  assert.match(preview, /id: "delivery"/);
  assert.match(preview, /id: "tervory-base"/);
  assert.match(preview, /id: "tervory-tiger"/);
  assert.match(preview, /id: "tervory-market-lab"/);
  assert.match(preview, /id: "dealers"/);
  assert.match(preview, /Placeholder frame/);
  assert.doesNotMatch(preview, /sk_live_|sk_test_|STRIPE_SECRET/);
  assert.doesNotMatch(dash, /sk_live_|sk_test_|STRIPE_SECRET|PAYMENTCO_SECRET/);
  assert.doesNotMatch(dash, /\/api\/app\/sandbox/);
  assert.doesNotMatch(dash, /#6d28d9|#7c3aed|#8b5cf6/i);

  assert.match(shell, /toggleCollapsed/);
  assert.match(shell, /Collapse/);

  assert.match(home, /requireOwnerUser\("\/operations"\)/);
  assert.match(home, /OperationsDashboardHome/);
  assert.doesNotMatch(home, /PublicDemoExperience/);
  assert.match(loader, /\/api\/feeds\?channel=NEWS&all=1/);
  assert.match(loader, /\/api\/operations\/provider-tests/);
  assert.match(loader, /\/api\/operations\/research-captures/);
  assert.match(loader, /allowSandboxWrites/);
  assert.doesNotMatch(loader, /method: "POST"/);

  assert.match(preview, /notFound\(\)/);
  assert.match(preview, /PLACEHOLDER LAYOUT/);
  assert.match(preview, /variant="embedded"/);

  assert.match(layout, /Owner operations/);
  assert.match(layout, /\/operations\/research-capture/);
  assert.match(chrome, /pathname === "\/operations"/);
  assert.match(chrome, /PortalDashboardShell/);
});

test("portal hosts still map dealers and operations entry paths", async () => {
  const hosts = await readRel("lib/portal-hosts.ts");
  assert.match(hosts, /"dealers\.ammosync\.com".*entryPath: "\/dealer"/);
  assert.match(hosts, /"operations\.ammosync\.com".*entryPath: "\/operations"/);
});
