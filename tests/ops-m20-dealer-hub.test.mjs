import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

const SHIPPED_HREFS = [
  "/dealer-map",
  "/dealer-map/claim",
  "/dealer/tiers",
  "/dealer/group-buy",
  "/dealer/requests",
  "/dealer/questionnaire",
  "/dealer/pos",
];

test("dealer hub is DEALER-gated AudienceShell and lists all shipped first-paths", async () => {
  const rel = "app/dealer/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");

  assert.match(page, /requireAudienceAccess\("DEALER"/);
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /title="Dealer desk"|title="Dealer dashboard"/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);

  for (const href of SHIPPED_HREFS) {
    assert.match(page, new RegExp(`href: "${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  }

  assert.match(page, /label: "Network"/);
  assert.match(page, /label: "Claim"/);
  assert.match(page, /label: "Tiers"/);
  assert.match(page, /label: "Questionnaire"/);
  assert.match(page, /label: "POS"/);
  assert.match(page, /label: "Group Buy"/);
  assert.match(page, /label: "Stock request"/);
  assert.match(page, /href: "\/dealers"/);

  // One Network/map card — no leftover Directory card also pointing at /dealer-map
  assert.doesNotMatch(page, /label: "Directory"/);
  const mapHrefs = page.match(/href: "\/dealer-map"/g) || [];
  // M31: Network card + next-action may both link /dealer-map
  assert.ok(mapHrefs.length >= 1 && mapHrefs.length <= 2);
});

test("SITE-IA documents M20 hub consolidation and cites M19", async () => {
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );
  assert.match(ia, /Ops Web M20|m20-dealer-hub|dealer hub consolidation/i);
  assert.match(ia, /M19→M20|M19 added \/dealer\/pos|ops\/m19-dealer-pos/i);
  assert.match(ia, /Ops Web M19|m19-dealer-pos/);
  assert.match(ia, /consolidat/i);
  assert.match(ia, /no new first-path|no new engines/i);
  assert.match(ia, /requireAudienceAccess\("DEALER"\)/);
  assert.match(ia, /Network \(map\)|Network \(map \/dealer-map\)/i);
});

test("hub page has no stripe/POS SDK/wrangler/drizzle engine keywords", async () => {
  const page = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  assert.doesNotMatch(
    page,
    /stripe|paymentIntent|openPOS|squareSDK|cloverAPI|lightspeed|shopifyPOS|posWebhook|inventorySync|syncInventory|startPOSConnect|credentialVault/i,
  );
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});

test("operations stays owner-gated; consumer buy stays CONSUMER", async () => {
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  const consumerBuy = await readFile(new URL("app/app/buy/page.tsx", root), "utf8");

  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER"/);
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER", "\/app\/buy"\)/);
});
