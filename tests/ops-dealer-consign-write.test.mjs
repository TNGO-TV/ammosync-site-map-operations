import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("Dealer consign DEMO write is a new helper, not a rewrite of consumer desks", async () => {
  await access(new URL("lib/demo-dealer-writes.ts", root));
  const helper = await readFile(new URL("lib/demo-dealer-writes.ts", root), "utf8");
  const route = await readFile(new URL("app/api/exchange/consignments/route.ts", root), "utf8");
  const desk = await readFile(new URL("app/dealer/consign/consign-desk.tsx", root), "utf8");
  const buyback = await readFile(new URL("lib/demo-desk-writes.ts", root), "utf8");
  const deliver = await readFile(new URL("app/app/deliver/deliver-desk.tsx", root), "utf8");

  assert.match(helper, /export async function insertDeskConsignment/);
  assert.match(route, /insertDeskConsignment/);
  assert.match(desk, /\/api\/exchange\/consignments/);
  assert.match(buyback, /export async function handoffDeskOrder/);
  assert.match(deliver, /Request warehouse pickup/);
  assert.doesNotMatch(helper, /acceptDeskBuyback|handoffDeskOrder/);
});

test("Bulk Batch DEMO write lives in the dealer helper, not Group Buy HTTP", async () => {
  const helper = await readFile(new URL("lib/demo-dealer-writes.ts", root), "utf8");
  const list = await readFile(new URL("app/api/bulk-batch/route.ts", root), "utf8");
  const commit = await readFile(new URL("app/api/bulk-batch/[campaignId]/commitments/route.ts", root), "utf8");
  const accept = await readFile(new URL("app/api/bulk-batch/[campaignId]/acceptances/route.ts", root), "utf8");
  const groupBuy = await readFile(new URL("app/api/group-buys/route.ts", root), "utf8");
  const consumerSeed = await readFile(new URL("lib/group-buy-seed.ts", root), "utf8");

  assert.match(helper, /export async function listDeskBulkBatch/);
  assert.match(helper, /export async function commitDeskBulkBatch/);
  assert.match(helper, /export async function confirmDeskBulkBatch/);
  assert.match(list, /listDeskBulkBatch/);
  assert.match(commit, /commitDeskBulkBatch/);
  assert.match(accept, /confirmDeskBulkBatch/);
  assert.doesNotMatch(groupBuy, /listDeskBulkBatch|listDeskDealerPool/);
  assert.match(consumerSeed, /export async function commitDeskGroupBuy/);
});

test("Dealer map DEMO fallback uses Nevada pilot pins, not fictional demo locations", async () => {
  const helper = await readFile(new URL("lib/demo-dealer-writes.ts", root), "utf8");
  const map = await readFile(new URL("app/api/dealer-map/route.ts", root), "utf8");
  const claim = await readFile(new URL("app/api/dealer-map/claim/route.ts", root), "utf8");
  const demo = await readFile(new URL("lib/dealer-map/demo.ts", root), "utf8");

  assert.match(helper, /export function listDeskDealerMap/);
  assert.match(helper, /export async function insertDeskDealerClaim/);
  assert.match(helper, /NEVADA_PILOT/);
  assert.match(map, /listDeskDealerMap/);
  assert.match(claim, /insertDeskDealerClaim/);
  assert.doesNotMatch(helper, /DEMO_LOCATIONS|Example Northern Dealer/);
  assert.match(demo, /Never used by a server data route/);
});
