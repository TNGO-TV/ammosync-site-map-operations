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
  for (const href of ["/app/buy", "/app/group-buy", "/app/trade", "/app/deliver", "/app/vault", "/app/account", "/app/range"]) {
    assert.match(source, new RegExp(href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(dash, /label: "Dashboard"/);
  assert.match(dash, /label: "Buy"/);
  assert.match(dash, /label: "Stack"/);
  assert.match(dash, /label: "Group Buy"/);
  assert.match(dash, /label: "Float"/);
  assert.match(dash, /label: "Deliver"/);
  assert.match(dash, /Release a Flare/);
  assert.match(dash, /Deposit Ammo/);
  assert.match(dash, /Request Delivery/);
  assert.match(dash, /Send a Float/);
  assert.match(dash, /label: "RangeSync"/);
  assert.doesNotMatch(dash, /label: "Buyback"/);
  assert.doesNotMatch(source, /href="\/app\/buyback"/);
  assert.doesNotMatch(source, /href: "\/app\/buyback"/);
  assert.match(dash, /Request Release/);
  assert.doesNotMatch(source, /\/dealer\/signals/);
  assert.doesNotMatch(dash, /Dealer Pool/);
}

export async function assertDealerHubDesks() {
  const page = await readRel("app/dealer/page.tsx");
  const home = await readRel("app/dealer/dealer-dashboard-home.tsx");
  const dash = await readRel("app/dealer-dashboard.tsx");
  const source = `${page}\n${home}\n${dash}`;
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(page, /DealerPortalView|DealerDashboardHome/);
  assert.doesNotMatch(page, /AudienceShell/);
  for (const href of ["/dealer/signals", "/dealer/buy", "/dealer/bulk-batch", "/dealer/consign", "/dealer-map", "/dealer-map/claim"]) {
    assert.match(source, new RegExp(href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(dash, /label: "Dashboard"/);
  assert.match(dash, /label: "Signals"/);
  assert.match(dash, /label: "Dealer Buy"/);
  assert.match(dash, /label: "Bulk Batch"/);
  assert.match(dash, /label: "Payouts"/);
  assert.match(dash, /label: "Tiers"/);
  assert.match(dash, /Rescue a Flare/);
  assert.match(dash, /Create consign/);
  assert.match(dash, /Request payout/);
  assert.match(dash, /Payment to you is not live/);
  assert.doesNotMatch(dash, /Dealer Pool/);
  assert.doesNotMatch(dash, /Pay the shop/);
  assert.doesNotMatch(source, /\/dealer\/group-buy/);
  assert.doesNotMatch(page, /\/dealer\/requests"/);
  assert.doesNotMatch(home, /method: "POST"/);
}
