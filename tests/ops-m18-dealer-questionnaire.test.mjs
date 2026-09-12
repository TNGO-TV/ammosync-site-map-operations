import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("dealer questionnaire page exists, gates DEALER, is real first-path not stub", async () => {
  const rel = "app/dealer/questionnaire/page.tsx";
  await access(new URL(rel, root));
  const page = await readFile(new URL(rel, root), "utf8");

  assert.match(page, /requireAudienceAccess\("DEALER"/);
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/questionnaire"\)/);
  assert.match(page, /AudienceShell/);
  assert.match(page, /What the questionnaire is|gate for higher tier/i);
  assert.match(page, /How it relates to tiers|read-only ladder/i);
  assert.match(page, /Live now|coming next|orientation first-path/i);
  assert.match(page, /scoring|No scoring/i);
  assert.match(page, /href: "\/dealer"/);
  assert.match(page, /href: "\/dealer\/tiers"/);
  assert.match(page, /href: "\/dealer\/group-buy"/);
  assert.match(page, /href: "\/dealer\/requests"/);
  assert.match(page, /href: "\/dealer-map"/);
  assert.match(page, /href: "\/dealers"/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
  assert.doesNotMatch(
    page,
    /stripe|paymentIntent|openPOS|scoreAnswers|persistUnlock|tierScore|commissionCalc/i,
  );
  assert.doesNotMatch(page, /drizzle|ALTER TABLE|wrangler\.jsonc/i);
});

test("dealer portal and tiers link to /dealer/questionnaire", async () => {
  const dealer = await readFile(new URL("app/dealer/page.tsx", root), "utf8");
  const tiers = await readFile(new URL("app/dealer/tiers/page.tsx", root), "utf8");

  assert.match(dealer, /requireAudienceAccess\("DEALER"/);
  assert.match(dealer, /href: "\/dealer\/questionnaire"/);
  assert.match(dealer, /label: "Questionnaire"/);
  assert.match(dealer, /href: "\/dealer\/requests"/);
  assert.match(dealer, /href: "\/dealer\/group-buy"/);
  assert.match(dealer, /href: "\/dealer\/tiers"/);
  assert.match(dealer, /href: "\/dealer-map"/);
  assert.match(dealer, /href: "\/dealer-map\/claim"/);

  assert.match(tiers, /requireAudienceAccess\("DEALER"/);
  assert.match(tiers, /href: "\/dealer\/questionnaire"/);
  assert.match(tiers, /Questionnaire orientation|Open Questionnaire/i);
});

test("SITE-IA documents M18 dealer questionnaire first-path", async () => {
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );
  assert.match(ia, /Ops Web M18|m18-dealer-questionnaire|dealer questionnaire/i);
  assert.match(ia, /\/dealer\/questionnaire/);
  assert.match(ia, /first-path|orientation/i);
  assert.match(ia, /Ops Web M17|m17-dealer-stock-request/);
  assert.match(ia, /Ops Web M16|m16-shell-freeze/);
  assert.match(ia, /requireAudienceAccess\("DEALER"\)/);
  assert.match(
    ia,
    /no scoring|No scoring|scoring engine|answer-persistence|answer persistence/i,
  );
});

test("operations stays owner-gated; consumer buy stays CONSUMER", async () => {
  const ops = await readFile(new URL("app/operations/page.tsx", root), "utf8");
  const consumerBuy = await readFile(new URL("app/app/buy/page.tsx", root), "utf8");

  assert.match(ops, /requireOwnerUser\("\/operations"\)/);
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER"/);
  assert.match(consumerBuy, /requireAudienceAccess\("CONSUMER", "\/app\/buy"\)/);
});
