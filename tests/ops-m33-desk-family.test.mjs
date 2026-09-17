import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("shared desk surface is dark and labels stack like consumer Buy", async () => {
  const desk = await readRel("app/app/path-desk.module.css");
  assert.match(desk, /\.row label/);
  assert.match(desk, /text-transform: uppercase/);
  assert.match(desk, /position: sticky/);
  assert.doesNotMatch(desk, /#fff8e6/);
  assert.doesNotMatch(desk, /#c9d7ea/);
});

test("remaining workflow desks still share the one surface", async () => {
  const group = await readRel("app/app/group-buy/group-buy-desk.tsx");
  const trade = await readRel("app/app/trade/trade-desk.tsx");
  const vault = await readRel("app/app/store/store-desk.tsx");
  const dealerBuy = await readRel("app/dealer/buy/dealer-buy-desk.tsx");
  for (const source of [group, trade, vault, dealerBuy]) {
    assert.match(source, /path-desk\.module\.css/);
  }
});

test("consumer Buy desk is still a real file", async () => {
  const buy = await readRel("app/app/buy/buy-desk.tsx");
  assert.ok(buy.length > 1000);
});
