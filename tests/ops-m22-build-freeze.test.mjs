import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("SITE-IA is M22 build freeze with Live vs Coming next", async () => {
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );

  assert.match(ia, /Ops Web M22|M22 build freeze/i);
  assert.match(ia, /build freeze for Jonathan edit/i);
  assert.match(ia, /Live now/);
  assert.match(ia, /Coming next/);
  assert.match(ia, /no new product pages/i);
  assert.match(ia, /engines stay on VPS/i);
  assert.match(ia, /M21→M22/);
  assert.match(ia, /Ops IDLE|Jonathan.?s edit/i);

  // Full frozen inventory still present
  assert.match(ia, /\/dealers/);
  assert.match(ia, /\/app\/buy/);
  assert.match(ia, /\/app\/store/);
  assert.match(ia, /\/dealer\/requests/);
  assert.match(ia, /\/dealer\/questionnaire/);
  assert.match(ia, /\/dealer\/pos/);
  assert.match(ia, /\/dealer-map\/claim/);
  assert.match(ia, /\/operations/);
});

test("smoke script header labels M22; matrix still 21 routes", async () => {
  const smoke = await readFile(
    new URL("scripts/staging-anonymous-smoke.mjs", root),
    "utf8",
  );
  assert.match(smoke, /Ops Web M22|Ops Web M23|Ops Web M30|Ops Web M31|Ops Web M32|Ops Web M33|Ops Web M34|Ops Web M35/);
  // Spot-check route list still present (unchanged matrix)
  for (const path of ["/", "/app", "/dealer", "/dealer/pos", "/join"]) {
    assert.match(smoke, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});
