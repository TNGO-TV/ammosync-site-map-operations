import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("customer signal API does not promise nearest-shop match", async () => {
  const route = await readRel("app/api/signals/route.ts");
  assert.match(route, /nearestRouting: false/);
  assert.match(route, /charged: false/);
  assert.match(route, /Not a purchase/);
  assert.match(route, /Nearest-shop routing is not live/);
  assert.match(route, /shop Signals board/);
  assert.doesNotMatch(route, /We will match a networked shop with stock/);
  assert.doesNotMatch(route, /reserve-at-counter are next/);
});
