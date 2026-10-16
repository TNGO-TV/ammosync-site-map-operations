import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  CONNECTION_CATALOG,
  DEALER_ONLY_DESKS,
  createMemorySandboxEventStore,
  requireSandboxReturnOrigin,
  stripeProductionCaptureAllowed,
} from "../lib/central-node/index.ts";
import { recordDeliverySandboxEvent } from "../lib/delivery-sandbox.ts";
import { ReviewHttpError } from "../lib/review-error.ts";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("audience split: client sandbox APIs stay off /dealer and dealer payout stays off /app", async () => {
  const clientDash = await readRel("app/customer-dashboard.tsx");
  const clientHome = await readRel("app/app/customer-dashboard-home.tsx");
  const dealerDash = await readRel("app/dealer-dashboard.tsx");
  const deposit = await readRel("app/api/app/sandbox/deposit/route.ts");
  const delivery = await readRel("app/api/app/sandbox/delivery/route.ts");
  const payout = await readRel("app/api/dealer/payouts/request/route.ts");

  assert.match(clientDash, /\/api\/app\/sandbox\/deposit/);
  assert.match(clientDash, /\/api\/app\/sandbox\/delivery/);
  assert.doesNotMatch(clientDash, /\/api\/dealer\/payouts/);
  assert.doesNotMatch(clientHome, /\/dealer\//);
  assert.match(dealerDash, /\/api\/dealer\/payouts\/request/);
  assert.match(dealerDash, /\/api\/dealer\/signals/);
  assert.match(dealerDash, /action: "TAKE"/);
  assert.doesNotMatch(dealerDash, /\/api\/app\/sandbox/);
  assert.doesNotMatch(dealerDash, /Deposit Ammo/);

  assert.match(deposit, /requireConsumerPortalActor/);
  assert.match(delivery, /requireConsumerPortalActor/);
  assert.match(payout, /requireDealerClaimActor/);
  assert.doesNotMatch(deposit, /requireDealerClaimActor/);
  assert.doesNotMatch(delivery, /requireDealerClaimActor/);
  assert.doesNotMatch(payout, /requireConsumerPortalActor/);
});

test("PRODUCTION capture stays off and sandbox honesty never claims live money", async () => {
  assert.equal(stripeProductionCaptureAllowed("live"), false);
  assert.equal(stripeProductionCaptureAllowed(), false);
  assert.equal(CONNECTION_CATALOG.stripe.status, "sandbox");
  assert.equal(CONNECTION_CATALOG.delivery.status, "sandbox");

  const deposit = await readRel("lib/central-node/stripe-deposit.ts");
  const delivery = await readRel("lib/delivery-sandbox.ts");
  const payout = await readRel("lib/dealer-payout-sandbox.ts");
  const clientDash = await readRel("app/customer-dashboard.tsx");
  const dealerDash = await readRel("app/dealer-dashboard.tsx");

  assert.match(deposit, /productionCapture: false/);
  assert.match(deposit, /not live money/);
  assert.match(delivery, /carrierDispatch: false/);
  assert.match(payout, /paymentToShopLive: false/);
  assert.match(payout, /statusKept: "ACCRUED"/);
  assert.doesNotMatch(clientDash, /PRODUCTION capture|Not live money|not live money|Carrier dispatch is off/);
  assert.match(dealerDash, /Payment to you is not live/);
  assert.doesNotMatch(clientDash, /live capture enabled|money has moved|DEMO success/i);
  assert.doesNotMatch(dealerDash, /bank transfer complete|marked PAID|Pay the shop/i);
});

test("Flare/Rescue labels stay on client and dealer shells", async () => {
  const client = await readRel("app/customer-dashboard.tsx");
  const dealer = await readRel("app/dealer-dashboard.tsx");
  assert.match(client, /Release a Flare/);
  assert.match(dealer, /Rescue a Flare/);
  assert.match(dealer, /Customer Flare/);
  assert.match(dealer, /Listed for shops/);
  assert.match(dealer, /Shop Flare/);
  assert.match(dealer, /Sold from our vault/);
  assert.deepEqual(DEALER_ONLY_DESKS[0].lanes, [
    "Customer Flare",
    "Listed for shops",
    "Shop Flare",
    "Sold from our vault",
  ]);
});

test("delivery hub/custody stubs write sandbox events that feed the graph", async () => {
  const store = createMemorySandboxEventStore();
  const result = await recordDeliverySandboxEvent({
    store,
    action: "REQUEST_DELIVERY",
    memberId: "member-client-1",
    mpn: "AA-9MM",
    now: new Date("2026-09-19T12:00:00.000Z"),
  });
  assert.equal(result.honesty, "sandbox");
  assert.equal(result.carrierDispatch, false);
  assert.equal(result.productionShipment, false);
  assert.equal(result.hubCode, "FP-AZ-01");
  assert.match(result.message, /Carrier dispatch is off/);
  const rows = await store.list("delivery");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "deliver_staged");
  assert.equal(rows[0].detail.carrierDispatch, false);
});

test("sandbox checkout origin allows https and localhost http only", () => {
  assert.equal(
    requireSandboxReturnOrigin("https://clients.ammosync.com", "https://clients.ammosync.com/api/app/sandbox/deposit"),
    "https://clients.ammosync.com",
  );
  assert.equal(
    requireSandboxReturnOrigin("http://localhost:5173", "http://localhost:5173/api/app/sandbox/deposit"),
    "http://localhost:5173",
  );
  assert.throws(
    () => requireSandboxReturnOrigin("https://evil.example", "https://clients.ammosync.com/api/x"),
    ReviewHttpError,
  );
});
