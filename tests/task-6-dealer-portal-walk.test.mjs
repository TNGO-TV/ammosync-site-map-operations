import test from "node:test";
import assert from "node:assert/strict";
import { assertDealerDesk, assertDealerHubDesks, readRel } from "./ops-desk-pages.mjs";
import { deskModeLabel } from "../lib/desk-chrome-labels.ts";

const WALK = [
  ["signals", "SignalsDesk"],
  ["buy", "DealerBuyDesk"],
  ["bulk-batch", "DealerBulkBatchDesk"],
  ["consign", "ConsignDesk"],
  ["payouts", "PayoutsDesk"],
];

test("Task 6 walk: dealer desks gate DEALER and render live components", async () => {
  for (const [slug, deskExport] of WALK) {
    await assertDealerDesk(slug, deskExport);
  }
  const home = await readRel("app/dealer/page.tsx");
  assert.match(home, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(home, /DealerPortalView|DealerDashboardHome/);

  const claim = await readRel("app/dealer-map/claim/page.tsx");
  assert.match(claim, /requireAudienceAccess\("DEALER"/);

  const questionnaire = await readRel("app/dealer/questionnaire/page.tsx");
  assert.match(questionnaire, /requireAudienceAccess\("DEALER", "\/dealer\/questionnaire"\)/);

  const map = await readRel("app/dealer-map/page.tsx");
  assert.match(map, /requireOwnerUser\("\/dealer-map"\)/);
  assert.doesNotMatch(map, /requireAudienceAccess\("DEALER"/);
  assert.doesNotMatch(map, /requireAudienceAccess\("CONSUMER"/);
});

test("Task 6 chrome walk includes Claim and Questionnaire; Bulk Batch is live path", async () => {
  await assertDealerHubDesks();
  const chrome = await readRel("app/dealer/dealer-chrome.tsx");
  const dash = await readRel("app/dealer-dashboard.tsx");
  const source = `${chrome}\n${dash}`;

  assert.match(source, /label: "Claim"/);
  assert.match(source, /\/dealer-map\/claim/);
  assert.match(source, /label: "Questionnaire"/);
  assert.match(source, /\/dealer\/questionnaire/);
  assert.match(dash, /href: "\/dealer\/bulk-batch"/);
  assert.doesNotMatch(chrome, /\/dealer\/group-buy/);
  // Old group-buy is not treated as the live Bulk Batch nav id path
  assert.doesNotMatch(chrome, /pathname\.startsWith\("\/dealer\/group-buy"\)/);
  assert.match(chrome, /pathname\.startsWith\("\/dealer\/bulk-batch"\)/);
});

test("Task 6 old group-buy URL gates DEALER then redirects; never a live dealer page name", async () => {
  const page = await readRel("app/dealer/group-buy/page.tsx");
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/bulk-batch"\)/);
  assert.match(page, /redirect\("\/dealer\/bulk-batch"\)/);
  assert.ok(page.indexOf("await requireAudienceAccess") < page.indexOf("redirect(\"/dealer/bulk-batch\")"));
  assert.doesNotMatch(page, /Group Buy/);
  assert.doesNotMatch(page, /DealerBulkBatchDesk|GroupBuyDesk/);
});

test("Task 6 customer lock: CONSUMER cannot open /dealer or /dealer-map", async () => {
  const dealerPages = [
    "app/dealer/page.tsx",
    "app/dealer/signals/page.tsx",
    "app/dealer/buy/page.tsx",
    "app/dealer/bulk-batch/page.tsx",
    "app/dealer/consign/page.tsx",
    "app/dealer/payouts/page.tsx",
    "app/dealer/questionnaire/page.tsx",
    "app/dealer/tiers/page.tsx",
    "app/dealer/pos/page.tsx",
    "app/dealer-map/claim/page.tsx",
  ];
  for (const rel of dealerPages) {
    const page = await readRel(rel);
    assert.match(page, /requireAudienceAccess\("DEALER"/, `${rel} must gate DEALER`);
    assert.doesNotMatch(page, /requireAudienceAccess\("CONSUMER"/, `${rel} must not gate CONSUMER`);
  }

  // /dealer-map is staff/ops closest-pickup/delivery — owner allowlist only, not DEALER/CONSUMER
  const dealerMap = await readRel("app/dealer-map/page.tsx");
  assert.match(dealerMap, /requireOwnerUser\("\/dealer-map"\)/);
  assert.doesNotMatch(dealerMap, /requireAudienceAccess\("DEALER"/);
  assert.doesNotMatch(dealerMap, /requireAudienceAccess\("CONSUMER"/);

  const consumerHome = await readRel("app/app/page.tsx");
  assert.match(consumerHome, /requireAudienceAccess\("CONSUMER", "\/app"\)/);
  assert.doesNotMatch(consumerHome, /\/dealer\/signals/);
  assert.doesNotMatch(consumerHome, /href: "\/dealer"/);

  const customerDash = await readRel("app/customer-dashboard.tsx");
  assert.doesNotMatch(customerDash, /\/dealer\/signals/);
  assert.doesNotMatch(customerDash, /href: "\/dealer"/);
});

test("Task 6 glossary lock: no Scoop/Stack/Float/Group Buy/Ammo Drop/demo on dealer surfaces", async () => {
  const files = [
    "app/dealer/dealer-chrome.tsx",
    "app/dealer-dashboard.tsx",
    "app/dealer/signals/signals-desk.tsx",
    "app/dealer/buy/dealer-buy-desk.tsx",
    "app/dealer/bulk-batch/dealer-bulk-batch-desk.tsx",
    "app/dealer/consign/consign-desk.tsx",
    "app/dealer/payouts/payouts-desk.tsx",
    "app/dealer/tiers/page.tsx",
    "app/dealer/questionnaire/page.tsx",
  ];
  for (const rel of files) {
    const source = await readRel(rel);
    assert.doesNotMatch(source, /\bScoop\b/, rel);
    assert.doesNotMatch(source, /\bStack\b/, rel);
    assert.doesNotMatch(source, /\bFloat\b/, rel);
    assert.doesNotMatch(source, /Group Buy/, rel);
    assert.doesNotMatch(source, /Ammo Drop/, rel);
    assert.doesNotMatch(source, /hot deal/i, rel);
    assert.doesNotMatch(source, /\bshelf\b/i, rel);
    assert.doesNotMatch(source, /Place order/, rel);
    // Visible DEMO label forbidden; internal environmentMode prop may still be DEMO
    assert.doesNotMatch(source, /DEMO · /, rel);
    assert.doesNotMatch(source, />\s*DEMO\s*</, rel);
    assert.doesNotMatch(source, /["']Demo["']/, rel);
  }

  assert.equal(deskModeLabel("DEMO"), "TEST");
  const chrome = await readRel("app/dealer/dealer-chrome.tsx");
  assert.match(chrome, /badgeLabel="TEST · capture off"/);
  assert.match(chrome, /banner="TEST · Customer pays AmmoSync only/);
  const shell = await readRel("app/portal-dashboard-shell.tsx");
  assert.match(shell, /deskModeLabel\(environmentMode\)/);
});

test("Task 6 walk labels stay on glossary dealer words", async () => {
  const dash = await readRel("app/dealer-dashboard.tsx");
  for (const label of ["Signals", "Dealer Buy", "Bulk Batch", "Consign", "Payouts", "Claim", "Questionnaire"]) {
    assert.match(dash, new RegExp(`label: "${label}"`));
  }
  assert.match(dash, /ACCRUED/);
  assert.match(dash, /Dealer Portal/);
  assert.match(dash, /Rescue/);
});

test("Task 6 GET /api/dealer-map requires ops owner before registry JSON", async () => {
  const route = await readRel("app/api/dealer-map/route.ts");
  assert.match(route, /getOwnerUser/);
  assert.match(route, /OPERATIONS_REQUIRED/);
  assert.match(route, /ReviewHttpError/);
  assert.doesNotMatch(route, /requireDealerClaimActor/);
  assert.ok(
    route.indexOf("getOwnerUser") < route.indexOf("readMapRegistry"),
    "auth must run before registry read",
  );
  assert.ok(
    route.indexOf("getOwnerUser") < route.indexOf("listDeskDealerMap"),
    "auth must run before DEMO fallback list",
  );
  assert.doesNotMatch(route, /cache-control": "public/);
  assert.match(route, /cache-control": "private, no-store"/);

  const preview = await readRel("lib/public-preview.ts");
  assert.doesNotMatch(
    preview,
    /request\.method === "GET" && url\.pathname === "\/api\/dealer-map"/,
  );
});
