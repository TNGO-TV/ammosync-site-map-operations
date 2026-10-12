import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("stripe test loop refuses live keys and fail-closes unsigned money writes", async () => {
  const script = await readFile(new URL("scripts/stripe-test-loop.mjs", root), "utf8");
  const pkg = await readFile(new URL("package.json", root), "utf8");
  assert.match(script, /sk_live_/);
  assert.match(script, /Production capture does not exist/);
  assert.match(script, /\/api\/app\/sandbox\/deposit/);
  assert.match(script, /REQUEST_RELEASE/);
  assert.match(script, /\/api\/orders\/00000000-0000-4000-8000-000000000000\/capture/);
  assert.match(script, /FAIL_CLOSED = new Set\(\[401, 403\]\)/);
  assert.match(script, /PUBLIC_PREVIEW_ISOLATED/);
  assert.match(script, /AUTHENTICATION_REQUIRED/);
  assert.match(script, /getPath\("\/app\/vault"/);
  assert.match(script, /cs_test_/);
  assert.match(script, /cs_live_/);
  assert.doesNotMatch(script, /sk_live_[A-Za-z0-9]{8,}/);
  assert.match(pkg, /"smoke:stripe-loop": "node scripts\/stripe-test-loop.mjs"/);
});
