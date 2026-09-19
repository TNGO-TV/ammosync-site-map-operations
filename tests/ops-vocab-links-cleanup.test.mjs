import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("one Flare/Rescue vocabulary across shells and nested desks", async () => {
  const vocab = await readRel("lib/clerk-vocab.ts");
  const client = await readRel("app/customer-dashboard.tsx");
  const dealer = await readRel("app/dealer-dashboard.tsx");
  const signals = await readRel("app/dealer/signals/signals-desk.tsx");
  const buy = await readRel("app/app/buy/buy-desk.tsx");
  const chrome = await readRel("app/dealer/dealer-chrome.tsx");
  const payouts = await readRel("app/dealer/payouts/payouts-desk.tsx");
  const landing = await readRel("app/marketing-landing.tsx");

  assert.match(vocab, /Customer Flare/);
  assert.match(vocab, /Shop Flare/);
  assert.match(vocab, /Listed for shops/);
  assert.match(vocab, /Sold from our vault/);
  assert.match(client, /Release a Flare/);
  assert.match(client, /label: "Place order"/);
  assert.match(dealer, /Customer Flare/);
  assert.match(dealer, /Rescue a Flare/);
  assert.match(signals, /Send a Flare/);
  assert.match(signals, /Rescue/);
  assert.match(buy, /Release a Flare/);
  assert.match(chrome, /"Payouts"/);
  assert.match(payouts, /<h1>Payouts<\/h1>/);
  assert.match(landing, /Release a Flare/);
  assert.doesNotMatch(landing, /sectionEyebrow}>Signals/);
});

test("client surfaces never deep-link the dealer portal", async () => {
  const client = await readRel("app/customer-dashboard.tsx");
  const home = await readRel("app/app/customer-dashboard-home.tsx");
  const chrome = await readRel("app/app/path-chrome.tsx");
  const landing = await readRel("app/marketing-landing.tsx");
  const news = await readRel("app/news/page.tsx");
  const offers = await readRel("app/offers/page.tsx");
  const source = `${client}\n${home}\n${chrome}\n${landing}\n${news}\n${offers}`;
  assert.doesNotMatch(source, /href="\/dealer"/);
  assert.doesNotMatch(source, /href="\/dealer\//);
  assert.doesNotMatch(landing, /href="\/dealer-map"/);
  assert.doesNotMatch(news, /href="\/dealer-map"/);
  assert.doesNotMatch(offers, /href="\/dealer-map"/);
});

test("Bulk Batch names won and Group Buy HTTP refuses the dealer campaign", async () => {
  const helper = await readRel("lib/demo-dealer-writes.ts");
  const accept = await readRel("app/api/group-buys/[campaignId]/acceptances/route.ts");
  const commit = await readRel("app/api/group-buys/[campaignId]/commitments/route.ts");
  assert.match(helper, /listDeskBulkBatch/);
  assert.doesNotMatch(helper, /listDeskDealerPool/);
  assert.match(accept, /USE_BULK_BATCH/);
  assert.match(commit, /USE_BULK_BATCH/);
  assert.doesNotMatch(accept, /confirmDeskBulkBatch|confirmDeskDealerPool/);
});
