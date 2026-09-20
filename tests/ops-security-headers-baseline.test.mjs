import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("next.config sets baseline security headers", async () => {
  const cfg = await readFile(new URL("next.config.ts", root), "utf8");
  assert.match(cfg, /async headers\(\)/);
  assert.match(cfg, /X-Content-Type-Options/);
  assert.match(cfg, /nosniff/);
  assert.match(cfg, /X-Frame-Options/);
  assert.match(cfg, /DENY/);
  assert.match(cfg, /Referrer-Policy/);
  assert.match(cfg, /Strict-Transport-Security/);
  assert.match(cfg, /includeSubDomains/);
  // Keep CSP out of this baseline — OAuth/Google risk
  assert.doesNotMatch(cfg, /Content-Security-Policy/);
});
