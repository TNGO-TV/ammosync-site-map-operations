import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("site description is launch-ready and does not claim live U.S. prices", async () => {
  const layout = await readFile(new URL("app/layout.tsx", root), "utf8");
  assert.match(layout, /siteDescription/);
  assert.match(layout, /Scoop yours\. Build your Stack\. Float it/);
  assert.doesNotMatch(layout, /[Dd]emo shelf/);
  assert.doesNotMatch(layout, /Public demo/);
  assert.doesNotMatch(layout, /Live U\.S\. ammunition prices/);
});
