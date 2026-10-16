import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("buy desk is a full desk, not a stub", async () => {
  const desk = await readRel("app/app/buy/buy-desk.tsx");
  assert.ok(desk.length > 10000, "buy-desk.tsx is too small to be the live desk");
  assert.match(desk, /export function BuyDesk/);
  assert.match(desk, /async function placeOrder/);
  assert.match(desk, /Release a Flare/);
  assert.match(desk, /Buy boxes/);
  assert.doesNotMatch(desk, /Scoop/);
  assert.doesNotMatch(desk, /^PLACEHOLDER\s*$/);
});
