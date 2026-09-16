import test from "node:test";
import assert from "node:assert/strict";
import { assertDealerHubDesks, assertOpsOwnerGated, readRel } from "./ops-desk-pages.mjs";

test("dealer questionnaire page still exists and gates DEALER", async () => {
  const page = await readRel("app/dealer/questionnaire/page.tsx");
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/questionnaire"\)/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
});

test("dealer hub lists live desks; questionnaire stays later", async () => {
  await assertDealerHubDesks();
  const dealer = await readRel("app/dealer/page.tsx");
  assert.doesNotMatch(dealer, /href: "\/dealer\/questionnaire"/);
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
