import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("marketing aliases redirect to live shelf or home", async () => {
  const cfg = await readRel("next.config.ts");
  assert.match(cfg, /source:\s*"\/live-shelf"[\s\S]*destination:\s*"\/offers"/);
  assert.match(cfg, /source:\s*"\/place-order"[\s\S]*destination:\s*"\/offers"/);
  assert.match(cfg, /source:\s*"\/about"[\s\S]*destination:\s*"\/"/);
  assert.match(cfg, /source:\s*"\/contact"[\s\S]*destination:\s*"\/"/);
});
