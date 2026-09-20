import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("staging anonymous smoke covers vault/bulk-batch/signals renames", async () => {
  const smoke = await readFile(new URL("../scripts/staging-anonymous-smoke.mjs", import.meta.url), "utf8");
  assert.match(smoke, /path: "\/app\/vault"/);
  assert.match(smoke, /path: "\/app\/store", expect: "307-to", to: "\/app\/vault"/);
  assert.match(smoke, /path: "\/dealer\/bulk-batch"/);
  assert.match(smoke, /path: "\/dealer\/signals"/);
  assert.match(smoke, /path: "\/dealer\/group-buy", expect: "308-to", to: "\/dealer\/bulk-batch"/);
  assert.match(smoke, /path: "\/dealer\/requests", expect: "308-to", to: "\/dealer\/signals"/);
});
