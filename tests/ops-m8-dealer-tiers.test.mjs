import test from "node:test";
import assert from "node:assert/strict";
import { assertDealerHubDesks, readRel } from "./ops-desk-pages.mjs";

const TIER_NAMES = ["Verified", "Buying Group", "Connected", "Performance", "Strategic"];

test("dealer tiers page exists, gates DEALER, lists five tiers", async () => {
  const page = await readRel("app/dealer/tiers/page.tsx");
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/tiers"\)/);
  assert.match(page, /AudienceShell/);
  for (const name of TIER_NAMES) {
    assert.match(page, new RegExp(name));
  }
});

test("dealer hub links tiers, map and claim", async () => {
  await assertDealerHubDesks();
});
