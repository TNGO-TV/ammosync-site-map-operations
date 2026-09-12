import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("dealer POS page exists, gates DEALER, is real first-path not stub", async () => {
  const rel = "app/dealer/pos/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");

  assert.match(page, /requireAudienceAccess\("DEALER"/);
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/pos"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /What read-only POS connection is|sales & inventory visibility/i);
  assert.match(page, /Benefits|why the feed path matters|Connected\/Performance/i);
  assert.match(page, /Live now|coming next|orientation first-path/i);
  assert.match(page, /Out of scope|No real POS|no vault|no payments/i);
  assert.match(page, /href: "\/dealer"/);
  assert.match(page, /href: "\/dealer\/tiers"/);
  assert.match(page, /href: "\/dealer\/questionnaire"/);
  assert.match(page, /href: "\/dealer\/requests"/);
  assert.match(page, /href: "\/dealer\/group-buy"/);
  assert.match(page, /href: "\/dealer-map"/);
  assert.match(page, /href: "\/dealers"/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
  assert.doesNotMatch(
    page,
    /stripe|paymentIntent|openPOS|squareSDK|cloverAPI|lightspeed|shopifyPOS|posWebhook|inventorySync|syncInventory|startPOSConnect|credentialVault/i,
  );
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});

test("dealer portal links to /dealer/pos; tiers and/or questionnaire link", async () => {
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  const tiers = await readFile(new URL("app/dealer/tiers/page.tsx", root), "utf8");
  const questionnaire = await readFile(
    new URL("app/dealer/questionnaire/page.tsx", root),
    "utf8",
  );

  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.match(dealer, /href: "\/dealer\/pos"/);
  assert.match(dealer, /label: "POS"/);
  assert.match(dealer, /href: "\/dealer\/questionnaire"/);
  assert.match(dealer, /href: "\/dealer\/requests"/);
  assert.match(dealer, /href: "\/dealer\/group-buy"/);
  assert.match(dealer, /href: "\/dealer\/tiers"/);
  assert.match(dealer, /href: "\/dealer-map"/);
  assert.match(dealer, /href: "\/dealer-map\/claim"/);

  assert.match(tiers, /requireAudienceAccess\("DEALER"/);
  assert.match(tiers, /href: "\/dealer\/pos"/);
  assert.match(tiers, /POS|read-only sales|Open POS/i);

  assert.match(questionnaire, /href: "\/dealer\/pos"/);
  assert.match(questionnaire, /Open POS|POS/i);
});

test("SITE-IA documents M19 dealer POS first-path and cites M18", async () => {
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );
  assert.match(ia, /Ops Web M19|m19-dealer-pos|dealer POS read-only/i);
  assert.match(ia, /\/dealer\/pos/);
  assert.match(ia, /first-path|orientation/i);
  assert.match(ia, /Ops Web M18|m18-dealer-questionnaire/);
  assert.match(ia, /Ops Web M17|m17-dealer-stock-request/);
  assert.match(ia, /Ops Web M16|m16-shell-freeze/);
  assert.match(ia, /requireAudienceAccess\("DEALER"\)/);
  assert.match(
    ia,
    /no real POS|credential vault|no payments|Real POS connectors/i,
  );
});

test("operations stays owner-gated; consumer buy stays CONSUMER", async () => {
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  const consumerBuy = await readFile(new URL("app/app/buy/page.tsx", root), "utf8");

  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER"/);
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER", "\/app\/buy"\)/);
});
