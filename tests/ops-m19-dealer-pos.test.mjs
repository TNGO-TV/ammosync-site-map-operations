import test from "node:test";
import assert from "node:assert/strict";
import { assertDealerHubDesks, assertOpsOwnerGated, readRel } from "./ops-desk-pages.mjs";

test("dealer POS page still exists and gates DEALER", async () => {
  const page = await readRel("app/dealer/pos/page.tsx");
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/pos"\)/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
});

test("dealer hub lists live desks; POS stays later", async () => {
  await assertDealerHubDesks();
  const dealer = await readRel("app/dealer/page.tsx");
  assert.doesNotMatch(dealer, /href: "\/dealer\/pos"/);
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
