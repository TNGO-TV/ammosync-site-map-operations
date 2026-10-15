import test from "node:test";
import assert from "node:assert/strict";
import { readRel } from "./ops-desk-pages.mjs";
import { fanOutSignals, fanOutRing, hubDistanceMiles, redactForShop, MAX_FANOUT_MILES, SIGNALS_CAPTURE } from "../lib/signals-fanout.ts";

const row = (id, hub, status = "OPEN", extra = {}) => ({ id, warehouseCode: hub, status, createdAt: "2026-10-15", ...extra });

test("same-hub Flares list first, then nearest hub", () => {
  const out = fanOutSignals([row("ga", "FP-GA-01"), row("ca", "FP-CA-01"), row("az", "FP-AZ-01")], "FP-AZ-01");
  assert.deepEqual(out.map((r) => r.id), ["az", "ca"]);
  assert.equal(out[0].ring, 0);
  assert.equal(fanOutRing("FP-AZ-01", "FP-CA-01"), 1);
});

test("open Flares beyond the fan-out radius do not reach the shop; closed rows stay as history", () => {
  assert.ok(hubDistanceMiles("FP-AZ-01", "FP-FL-01") > MAX_FANOUT_MILES);
  const out = fanOutSignals([row("fl-open", "FP-FL-01"), row("fl-taken", "FP-FL-01", "TAKEN")], "FP-AZ-01");
  assert.deepEqual(out.map((r) => r.id), ["fl-taken"]);
  assert.equal(fanOutSignals([row("fl", "FP-FL-01")], "FP-GA-01").length, 1);
});

test("unknown hubs never fan out", () => {
  assert.equal(fanOutSignals([row("x", "ZZ-01")], "FP-AZ-01").length, 0);
});

test("geo leak: shop rows drop claimant and customer order ids", () => {
  const r = redactForShop(row("a", "FP-AZ-01", "RESERVED", { takenByMemberId: "m1", sourceOrderId: "o1" }), "m2");
  assert.equal("takenByMemberId" in r, false);
  assert.equal("sourceOrderId" in r, false);
  assert.equal(r.mine, false);
  assert.equal(redactForShop(row("a", "FP-AZ-01", "TAKEN", { takenByMemberId: "m1" }), "m1").mine, true);
});

test("fan-out module carries hub anchors only, no person geo", async () => {
  const lib = await readRel("lib/signals-fanout.ts");
  assert.doesNotMatch(lib, /\b(zip|postal|street|latitude|longitude)\b/i);
});

test("capture stays off and Rescue on a customer Flare stays ACCRUED", async () => {
  assert.equal(SIGNALS_CAPTURE, false);
  const route = await readRel("app/api/dealer/signals/route.ts");
  assert.match(route, /accrueShopPayout/);
  assert.match(route, /capture: SIGNALS_CAPTURE/);
  assert.doesNotMatch(route, /stripe|capture: true|paymentIntent/i);
  const payouts = await readRel("lib/shop-payouts.ts");
  assert.match(payouts, /'ACCRUED'/);
  const desk = await readRel("app/dealer/signals/signals-desk.tsx");
  assert.match(desk, /Accrued on Payouts/);
  assert.match(desk, /TEST · capture off/);
});

test("claim race: TAKE only updates rows still OPEN", async () => {
  const lib = await readRel("lib/dealer-signals.ts");
  assert.match(lib, /WHERE id = \? AND status = 'OPEN'/);
  assert.match(lib, /if \(!updated\.meta\.changes\)/);
});

test("customers cannot see Signals", async () => {
  const page = await readRel("app/dealer/signals/page.tsx");
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer\/signals"\)/);
  const route = await readRel("app/api/dealer/signals/route.ts");
  assert.equal((route.match(/requireDealerClaimActor\(\)/g) ?? []).length, 2);
});

test("Signals board matches Figma Dealer/Signals 2:445 with glossary words only", async () => {
  const desk = await readRel("app/dealer/signals/signals-desk.tsx");
  for (const s of ["Flares land here. Claim a Rescue.", "Customer Flare", "Listed for shops", "Shop Flare", "Sold from our vault",
    "OPEN", "RESERVED", "TAKEN", "<th>Flare</th><th>Hub</th><th>Boxes</th><th>Status</th><th>Actions</th>", "Help", "Rescue a Flare", "Flares fan to shops by location"]) {
    assert.ok(desk.includes(s), s);
  }
  assert.doesNotMatch(desk, /Scoop|Stack|Float|Group Buy|Ammo Drop|Nearest-shop routing is not live|<img|logo/i);
});
