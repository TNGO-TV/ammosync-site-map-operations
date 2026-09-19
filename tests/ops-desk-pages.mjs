import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";

export const root = new URL("../", import.meta.url);

export async function readRel(rel) {
  await access(new URL(rel, root));
  return readFile(new URL(rel, root), "utf8");
}

export async function assertConsumerDesk(slug, deskExport) {
  const page = await readRel(`app/app/${slug}/page.tsx`);
  assert.match(page, /requireAudienceAccess\("CONSUMER"/);
  assert.match(page, new RegExp(`requireAudienceAccess\\("CONSUMER", "/app/${slug}"\\)`));
  assert.match(page, new RegExp(deskExport));
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
}

export async function assertDealerDesk(slug, deskExport) {
  const page = await readRel(`app/dealer/${slug}/page.tsx`);
  assert.match(page, /requireAudienceAccess\("DEALER"/);
  assert.match(page, new RegExp(`requireAudienceAccess\\("DEALER", "/dealer/${slug}"\\)`));
  assert.match(page, new RegExp(deskExport));
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
}

export async function assertOpsOwnerGated() {
  const ops = await readRel("app/operations/page.tsx");
  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
}

export async function assertConsumerHomeDesks() {
  const home = await readRel("app/app/page.tsx");
  const dash = await readRel("app/customer-dashboard.tsx");
  const loader = await readRel("app/app/customer-dashboard-home.tsx");
  const source = `${home}\n${dash}\n${loader}`;
  assert.match(home, /requireAudienceAccess\("CONSUMER", "\/app"\)/);
  assert.match(home, /CustomerDashboardHome/);
  assert.doesNotMatch(home, /AudienceShell/);
  for (const href of ["/app/buy", "/app/group-buy", "/app/trade", "/app/buyback", "/app/deliver", "/app/vault", "/app/account"]) {
    assert.match(source, new RegExp(href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(dash, /label: "Dashboard"/);
  assert.match(dash, /label: "Vault"/);
  assert.match(dash, /label: "Group Buys"/);
  assert.match(dash, /label: "Trade"/);
  assert.match(dash, /label: "Compliance"/);
  assert.match(dash, /Deposit Ammo/);
  assert.match(dash, /Request Delivery/);
  assert.match(dash, /Create Trade Offer/);
}

export async function assertDealerHubDesks() {
  const dealer = await readRel("app/dealer/page.tsx");
  const dash = await readRel("app/dealer-dashboard.tsx");
  const loader = await readRel("app/dealer/dealer-dashboard-home.tsx");
  const source = `${dealer}\n${dash}\n${loader}`;
  assert.match(dealer, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(dealer, /DealerDashboardHome/);
  assert.doesNotMatch(dealer, /AudienceShell/);
  for (const href of ["/dealer/signals", "/dealer/buy", "/dealer/bulk-batch", "/dealer/consign", "/dealer/payouts", "/dealer-map", "/dealer-map/claim"]) {
    assert.match(source, new RegExp(href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(dash, /label: "Dashboard"/);
  assert.match(dash, /label: "Signals"/);
  assert.match(dash, /label: "Buy"/);
  assert.match(dash, /label: "Consign"/);
  assert.match(dash, /label: "Group Buys"/);
  assert.match(dash, /label: "Payouts"/);
  assert.match(dash, /label: "POS \/ Tiers"/);
  assert.match(dash, /Respond to signal/);
  assert.match(dash, /Create consign lot/);
  assert.match(dash, /Request payout/);
  assert.doesNotMatch(source, /label: "POOL"/);
  assert.doesNotMatch(source, /\/dealer\/group-buy/);
  assert.doesNotMatch(dealer, /\/dealer\/requests"/);
  assert.doesNotMatch(dash, /\/dealer\/requests"/);
}

export async function assertOpsHubDesks() {
  const ops = await readRel("app/operations/page.tsx");
  const dash = await readRel("app/operations-dashboard.tsx");
  const loader = await readRel("app/operations/operations-dashboard-home.tsx");
  const source = `${ops}\n${dash}\n${loader}`;
  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
  assert.match(ops, /OperationsDashboardHome/);
  assert.doesNotMatch(ops, /PublicDemoExperience/);
  for (const href of ["/operations/feeds", "/operations/provider-tests", "/operations/research-capture"]) {
    assert.match(source, new RegExp(href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(dash, /label: "Dashboard"/);
  assert.match(dash, /label: "Feeds"/);
  assert.match(dash, /label: "Provider tests"/);
  assert.match(dash, /label: "Research capture"/);
  assert.match(dash, /label: "Portal health"/);
  assert.match(dash, /Publish feed draft/);
  assert.match(dash, /Revalidate provider evidence/);
  assert.match(dash, /Queue research capture/);
}
