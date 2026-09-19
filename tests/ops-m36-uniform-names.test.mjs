import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";

test("Bulk Batch API is not a Group Buy re-export", async () => {
  const commit = await readRel("app/api/bulk-batch/[campaignId]/commitments/route.ts");
  const accept = await readRel("app/api/bulk-batch/[campaignId]/acceptances/route.ts");
  assert.doesNotMatch(commit, /export \{ POST \} from "\.\.\/\.\.\/\.\.\/group-buys/);
  assert.doesNotMatch(accept, /export \{ POST \} from "\.\.\/\.\.\/\.\.\/group-buys/);
  assert.match(commit, /BULK_BATCH_REQUIRES_DEALER/);
  assert.match(accept, /BULK_BATCH_REQUIRES_DEALER/);
});

test("Group Buy commit refuses the dealer campaign", async () => {
  const commit = await readRel("app/api/group-buys/[campaignId]/commitments/route.ts");
  assert.match(commit, /USE_BULK_BATCH/);
  assert.match(commit, /GROUP_BUY_REQUIRES_CONSUMER/);
});

test("Signals URL matches the name", async () => {
  const chrome = await readRel("app/dealer/dealer-chrome.tsx");
  const home = await readRel("app/dealer-dashboard.tsx");
  const page = await readRel("app/dealer/signals/page.tsx");
  assert.match(chrome, /\/dealer\/signals/);
  assert.match(home, /signals: "\/dealer\/signals"/);
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/signals"\)/);
});

test("old dealer group-buy URL only redirects", async () => {
  const page = await readRel("app/dealer/group-buy/page.tsx");
  assert.match(page, /redirect\("\/dealer\/bulk-batch"\)/);
});
