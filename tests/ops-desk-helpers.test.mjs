import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("consumer and dealer write helpers are wired, Buy/Deliver helpers still present", async () => {
  const consumer = await readFile(new URL("lib/demo-desk-writes.ts", root), "utf8");
  const dealer = await readFile(new URL("lib/demo-dealer-writes.ts", root), "utf8");
  const groupBuy = await readFile(new URL("lib/group-buy-seed.ts", root), "utf8");
  const trades = await readFile(new URL("app/api/exchange/trades/route.ts", root), "utf8");
  const acceptances = await readFile(new URL("app/api/group-buys/[campaignId]/acceptances/route.ts", root), "utf8");
  const accept = await readFile(new URL("app/api/buybacks/[buybackId]/accept/route.ts", root), "utf8");
  const release = await readFile(new URL("app/api/buybacks/[buybackId]/release/route.ts", root), "utf8");
  const deliver = await readFile(new URL("app/app/deliver/deliver-desk.tsx", root), "utf8");

  assert.match(consumer, /export async function insertDeskBuyback/);
  assert.match(consumer, /export async function acceptDeskBuyback/);
  assert.match(consumer, /export async function cancelDeskBuyback/);
  assert.match(consumer, /export async function insertDeskListing/);
  assert.match(consumer, /export async function handoffDeskOrder/);
  assert.match(consumer, /export async function insertDeskTrade/);
  assert.match(consumer, /export async function settleDeskBuyback/);
  assert.match(consumer, /export async function spendDeskCredit/);
  assert.match(consumer, /export async function requireDeskCredit/);
  assert.match(dealer, /export async function placeDeskDealerPoolOrder/);
  assert.match(dealer, /export async function insertDeskConsignment/);
  assert.match(dealer, /export async function commitDeskDealerPool/);
  assert.match(dealer, /export async function confirmDeskDealerPool/);
  assert.match(dealer, /export async function insertDeskDealerClaim/);
  assert.match(dealer, /export async function approveDeskConsignment/);
  assert.match(groupBuy, /export async function commitDeskGroupBuy/);
  assert.match(groupBuy, /export async function placeDeskGroupBuyOrder/);
  assert.match(groupBuy, /export async function confirmDeskGroupBuy/);
  assert.match(trades, /insertDeskTrade/);
  assert.match(acceptances, /confirmDeskGroupBuy/);
  assert.match(accept, /settleDeskBuyback/);
  assert.match(release, /releaseDeskBuybackHold/);
  assert.match(deliver, /Request warehouse pickup/);
});
