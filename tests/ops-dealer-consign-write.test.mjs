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
