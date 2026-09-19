import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("public share cards describe the live machine, not a preview", async () => {
  const layout = await readRel("app/layout.tsx");
  assert.match(layout, /Live U\.S\. ammunition prices/);
  assert.match(layout, /Buy Ammo Smarter. Trade It Easier./);
  assert.match(layout, /Buy Ammo Smarter\. Trade It Easier/);
  assert.doesNotMatch(layout, /Preview the fair-pricing/);
  assert.doesNotMatch(layout, /being built for U\.S\. buyers/);
  assert.doesNotMatch(layout, /import "\.\/globals\.css"/);
});
