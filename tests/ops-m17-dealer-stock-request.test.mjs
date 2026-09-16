import test from "node:test";
import assert from "node:assert/strict";
import { assertDealerHubDesks, assertOpsOwnerGated, readRel } from "./ops-desk-pages.mjs";

test("dealer stock-request page still exists and gates DEALER", async () => {
  const page = await readRel("app/dealer/requests/page.tsx");
  assert.match(page, /requireAudienceAccess\("DEALER"/);
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/requests"\)/);
  assert.doesNotMatch(page, /Stub — workflow wires later/i);
});

test("dealer hub lists live desks; stock-request stays later", async () => {
  await assertDealerHubDesks();
  const dealer = await readRel("app/dealer/page.tsx");
  assert.doesNotMatch(dealer, /href: "\/dealer\/requests"/);
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
