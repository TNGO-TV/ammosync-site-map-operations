import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("public share cards use AmmoSync institutional production copy", async () => {
  const layout = await readRel("app/layout.tsx");
  assert.match(layout, /AmmoSync/);
  assert.doesNotMatch(layout, /[Dd]emo shelf/);
  assert.doesNotMatch(layout, /Public demo/);
  assert.doesNotMatch(layout, /If it exists we will find it/);
  assert.doesNotMatch(layout, /Live U\.S\. ammunition prices/);
  assert.doesNotMatch(layout, /Preview the fair-pricing/);
  assert.doesNotMatch(layout, /being built for U\.S\. buyers/);
  assert.doesNotMatch(layout, /import "\.\/globals\.css"/);
});
