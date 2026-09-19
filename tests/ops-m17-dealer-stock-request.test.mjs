import test from "node:test";
import assert from "node:assert/strict";
import { assertDealerHubDesks, assertOpsOwnerGated, readRel } from "./ops-desk-pages.mjs";

test("old dealer stock-request URL only redirects to Signals", async () => {
  const page = await readRel("app/dealer/requests/page.tsx");
  assert.match(page, /redirect\("\/dealer\/signals"\)/);
});

test("dealer hub lists live desks; stock-request stays later", async () => {
  await assertDealerHubDesks();
  const dealer = await readRel("app/dealer/page.tsx");
  assert.doesNotMatch(dealer, /href: "\/dealer\/requests"/);
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
