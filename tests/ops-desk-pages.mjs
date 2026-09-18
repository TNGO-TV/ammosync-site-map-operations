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
  assert.match(home, /requireAudienceAccess\("CONSUMER", "\/app"\)/);
  assert.match(home, /AudienceShell/);
  assert.match(home, /title="Your AmmoSync home"/);
  for (const href of ["/app/buy", "/app/group-buy", "/app/trade", "/app/buyback", "/app/deliver", "/app/vault", "/app/account"]) {
    assert.match(home, new RegExp(`href: "${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  }
  assert.match(home, /label: "BUY"/);
  assert.match(home, /label: "GROUP BUY"/);
  assert.match(home, /label: "TRADE"/);
  assert.match(home, /label: "BUYBACK"/);
  assert.match(home, /label: "DELIVER"/);
  assert.match(home, /label: "VAULT"/);
  assert.match(home, /label: "ACCOUNT"/);
}

export async function assertDealerHubDesks() {
  const dealer = await readRel("app/dealer/page.tsx");
  assert.match(dealer, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(dealer, /AudienceShell/);
  assert.match(dealer, /title="Dealer dashboard"/);
  for (const href of ["/dealer/signals", "/dealer/buy", "/dealer/bulk-batch", "/dealer/consign", "/dealer-map", "/dealer-map/claim"]) {
    assert.match(dealer, new RegExp(`href: "${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  }
  assert.match(dealer, /label: "SIGNALS"/);
  assert.match(dealer, /label: "BUY"/);
  assert.match(dealer, /label: "BATCH"/);
  assert.match(dealer, /label: "CONSIGN"/);
  assert.match(dealer, /label: "MAP"/);
  assert.match(dealer, /label: "CLAIM"/);
  assert.doesNotMatch(dealer, new RegExp(`label: ${JSON.stringify("POOL")}`));
  assert.doesNotMatch(dealer, /\/dealer\/group-buy/);
  assert.doesNotMatch(dealer, /\/dealer\/requests"/);
}
