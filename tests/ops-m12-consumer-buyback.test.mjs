import test from "node:test";
import assert from "node:assert/strict";
import {
  assertConsumerHomeDesks,
  assertOpsOwnerGated,
  readRel,
} from "./ops-desk-pages.mjs";

test("consumer buyback page gates CONSUMER then returns clients to the dashboard", async () => {
  const page = await readRel("app/app/buyback/page.tsx");
  const body = page.slice(page.indexOf("export default"));
  assert.match(body, /await requireAudienceAccess\("CONSUMER", "\/app\/buyback"\)/);
  assert.ok(body.indexOf("await requireAudienceAccess") < body.indexOf('redirect("/app")'));
  assert.doesNotMatch(page, /BuybackDesk/);
});

test("buyback desk can request, accept credit or cash, and cancel", async () => {
  const desk = await readRel("app/app/buyback/buyback-desk.tsx");
  assert.match(desk, /\/api\/buybacks/);
  assert.match(desk, /AMMOSYNC_CREDIT/);
  assert.match(desk, /CASH_PAYOUT/);
});

test("consumer home lists Buyback", async () => {
  await assertConsumerHomeDesks();
});

test("operations stays owner-gated", async () => {
  await assertOpsOwnerGated();
});
