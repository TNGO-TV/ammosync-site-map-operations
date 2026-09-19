import assert from "node:assert/strict";
import test from "node:test";

import {
  CONNECTION_CATALOG,
  CONNECTION_IDS,
  DEALER_ONLY_DESKS,
  DEALER_SELL_CUSTOMER_VISIBLE,
  FOUR_PEAKS_HUBS,
  TERVORY_ENGINE_SLOTS,
  TERVORY_HANDOFF_PATHS,
  adapterById,
  assembleCentralNodeSnapshot,
  buildGraphFeed,
  consumerMaySeeDealerMap,
  createMemoryHealthStore,
  createMemorySandboxEventStore,
  createStubAdapters,
  customerMaySeeDealerSell,
  dealerMapLayer,
  dealersPlugSnapshot,
  hubDisplayLayer,
  isConnectionId,
  isFourPeaksHubCode,
  listConnections,
  listTervorySlots,
  normalizeAdapterSeries,
  pullTervoryJobSnapshot,
  requireTervoryHttpsOrigin,
  resolvePublishedStatus,
  seriesForAudience,
  stripeProductionCaptureAllowed,
} from "../lib/central-node/index.ts";

const FIXED = new Date("2026-09-19T12:00:00.000Z");

test("registry lists the six plug-ready connections with planned|sandbox|live", () => {
  assert.deepEqual([...CONNECTION_IDS], [
    "stripe",
    "delivery",
    "tervory-base",
    "tervory-tiger",
    "tervory-market-lab",
    "dealers",
  ]);
  const rows = listConnections();
  assert.equal(rows.length, 6);
  for (const row of rows) {
    assert.equal(isConnectionId(row.id), true);
    assert.match(row.status, /^(planned|sandbox|live)$/);
    assert.ok(row.label.length > 2);
    assert.ok(row.opsSummary.length > 12);
    assert.ok(row.plug.attach.length > 12);
    assert.ok(row.plug.doNot.length > 12);
  }
  assert.equal(CONNECTION_CATALOG.stripe.status, "sandbox");
  assert.equal(CONNECTION_CATALOG.delivery.status, "sandbox");
  assert.equal(CONNECTION_CATALOG["tervory-base"].status, "planned");
  assert.equal(CONNECTION_CATALOG["tervory-tiger"].status, "planned");
  assert.equal(CONNECTION_CATALOG["tervory-market-lab"].status, "planned");
  assert.equal(CONNECTION_CATALOG.dealers.status, "sandbox");
});

test("environment-shaped strings cannot promote a stub to live", () => {
  assert.equal(resolvePublishedStatus("stripe", "live"), "sandbox");
  assert.equal(resolvePublishedStatus("delivery", "live"), "sandbox");
  assert.equal(resolvePublishedStatus("tervory-base", "PRODUCTION"), "planned");
  assert.equal(stripeProductionCaptureAllowed("live"), false);
  assert.equal(stripeProductionCaptureAllowed(), false);
});

test("stripe stub is sandbox-honest and never a live capture path", async () => {
  const adapter = adapterById("stripe", { now: FIXED, stripeSandboxConfigured: false });
  const series = await adapter.series(FIXED);
  assert.equal(series.honesty, "sandbox");
  assert.deepEqual(series.points, []);
  assert.match(series.emptyReason ?? "", /PRODUCTION capture is off/);
  assert.doesNotMatch(JSON.stringify(series), /sk_live_|sk_test_|STRIPE_SECRET/);
  const health = await adapter.health(FIXED);
  assert.equal(health.ok, true);
  assert.match(health.summary, /PRODUCTION capture is off/);
});

test("delivery sandbox exposes Four Peaks hub stubs and can feed custody graphs", async () => {
  const adapter = adapterById("delivery", { now: FIXED });
  const series = await adapter.series(FIXED);
  assert.equal(series.honesty, "sandbox");
  assert.equal(series.points.length, 0);
  assert.match(series.emptyReason ?? "", /Carrier dispatch is off/);
  const hubs = hubDisplayLayer();
  assert.equal(hubs.kind, "four-peaks-hubs");
  assert.equal(hubs.interactiveConsumerMap, false);
  assert.deepEqual(hubs.hubs.map((hub) => hub.code), FOUR_PEAKS_HUBS.map((hub) => hub.code));
  for (const code of ["FP-AZ-01", "FP-WY-01", "FP-FL-01", "FP-GA-01", "FP-CA-01"]) {
    assert.equal(isFourPeaksHubCode(code), true);
  }
  assert.equal(isFourPeaksHubCode("DEALER-NV-01"), false);
});

test("Tervory has three distinct HTTPS job-snapshot slots and never writes a national DB", async () => {
  const slots = listTervorySlots();
  assert.deepEqual(slots.map((row) => row.slot), [...TERVORY_ENGINE_SLOTS]);
  assert.deepEqual(slots.map((row) => row.connectionId), [
    "tervory-base",
    "tervory-tiger",
    "tervory-market-lab",
  ]);
  assert.equal(new Set(slots.map((row) => row.connectionId)).size, 3);
  for (const slot of slots) {
    assert.equal(slot.handoffPath, TERVORY_HANDOFF_PATHS.overview);
    const snapshot = await pullTervoryJobSnapshot({ slot: slot.slot, now: FIXED });
    assert.equal(snapshot.transport, "https-job-snapshot");
    assert.equal(snapshot.status, "UNATTACHED");
    assert.equal(snapshot.writeAuthority, "NONE");
    assert.equal(snapshot.nationalDbWrites, "forbidden");
    assert.equal(snapshot.payload, null);
  }
  assert.equal(requireTervoryHttpsOrigin("http://engine.example"), null);
  assert.equal(requireTervoryHttpsOrigin("https://user:pass@engine.example/"), null);
  assert.equal(requireTervoryHttpsOrigin("https://engine.example/v1"), null);
  assert.equal(requireTervoryHttpsOrigin("https://engine.example/"), "https://engine.example");
});

test("Tervory snapshot fetch is GET-only and refuses redirects", async () => {
  const calls = [];
  const snapshot = await pullTervoryJobSnapshot({
    slot: "tiger",
    engineOrigin: "https://tervory-api.example/",
    now: FIXED,
    fetcher: async (url, init) => {
      calls.push({ url: String(url), method: init?.method, redirect: init?.redirect });
      return Response.json({ status: "STANDBY", jobId: "job_tiger_1" });
    },
  });
  assert.deepEqual(calls, [{
    url: "https://tervory-api.example/v1/overview",
    method: "GET",
    redirect: "manual",
  }]);
  assert.equal(snapshot.status, "STANDBY");
  assert.equal(snapshot.jobId, "job_tiger_1");
  assert.equal(snapshot.nationalDbWrites, "forbidden");

  const redirected = await pullTervoryJobSnapshot({
    slot: "base",
    engineOrigin: "https://tervory-api.example/",
    now: FIXED,
    fetcher: async () => new Response(null, { status: 302, headers: { location: "https://other.example/" } }),
  });
  assert.equal(redirected.status, "UNATTACHED");
});

test("dealers plug is dealer-portal-only and hidden from customers", () => {
  const plug = dealersPlugSnapshot();
  assert.equal(plug.audience, "dealer");
  assert.equal(plug.customerVisible, false);
  assert.equal(plug.customerPays, "AmmoSync");
  assert.equal(plug.shopCheckout, false);
  assert.equal(plug.nearestShopRoutingLive, false);
  assert.equal(DEALER_SELL_CUSTOMER_VISIBLE, false);
  assert.equal(customerMaySeeDealerSell(), false);
  assert.deepEqual(DEALER_ONLY_DESKS.map((desk) => desk.id), ["signals", "signal-claim", "bulk-batch"]);
  assert.ok(DEALER_ONLY_DESKS.some((desk) => desk.path === "/dealer/bulk-batch"));
  assert.equal(consumerMaySeeDealerMap(), false);
  assert.equal(dealerMapLayer().audience, "dealer");
  assert.equal(dealerMapLayer().customerVisible, false);
});

test("graph pipeline normalizes adapter series and never leaks dealers to the client", async () => {
  const adapters = createStubAdapters({ now: FIXED });
  const rows = [];
  for (const adapter of adapters) {
    rows.push({ connectionId: adapter.id, series: await adapter.series(FIXED) });
  }
  const operations = buildGraphFeed(rows, "operations");
  const client = buildGraphFeed(rows, "client");
  const dealer = buildGraphFeed(rows, "dealer");

  assert.equal(operations.length, 6);
  assert.deepEqual(client.map((row) => row.connectionId).sort(), ["delivery", "stripe"]);
  assert.deepEqual(dealer.map((row) => row.connectionId), ["dealers"]);
  assert.equal(client.some((row) => row.connectionId === "dealers"), false);
  assert.equal(seriesForAudience(operations, "client").some((row) => row.connectionId === "dealers"), false);

  const junk = normalizeAdapterSeries("stripe", {
    metric: "checkout_events",
    unit: "count",
    label: "Sandbox Checkout events",
    audience: "client",
    honesty: "sandbox",
    points: [
      { t: "not-a-date", v: 4, unit: "count" },
      { t: "2026-09-19T11:00:00.000Z", v: Number.NaN, unit: "count" },
      { t: "2026-09-19T12:00:00.000Z", v: 2, unit: "count" },
    ],
  });
  assert.deepEqual(junk.points, [{ t: "2026-09-19T12:00:00.000Z", v: 2, unit: "count" }]);
  assert.equal(junk.honesty, "sandbox");
});

test("durable health store keeps last health without changing catalog status", async () => {
  const store = createMemoryHealthStore();
  const snapshot = await assembleCentralNodeSnapshot({ now: FIXED, healthStore: store });
  assert.equal(snapshot.connections.length, 6);
  assert.equal(snapshot.rules.stripeProductionCapture, false);
  assert.equal(snapshot.rules.nationalDbWrites, "forbidden");
  assert.equal(snapshot.rules.clientAndDealerPortalsMix, false);
  const stored = await store.readAll();
  assert.equal(stored.length, 6);
  assert.equal(snapshot.connections.find((row) => row.id === "stripe")?.status, "sandbox");
  assert.equal(snapshot.connections.find((row) => row.id === "stripe")?.lastHealth?.ok, true);
});

test("sandbox event stores feed stripe, delivery, and dealer series without leaking to the client", async () => {
  const store = createMemorySandboxEventStore();
  await store.append({
    connectionId: "stripe",
    t: "2026-09-19T11:00:00.000Z",
    v: 1,
    unit: "count",
    kind: "checkout_created",
    detail: { productionCapture: false },
  });
  await store.append({
    connectionId: "delivery",
    t: "2026-09-19T11:30:00.000Z",
    v: 1,
    unit: "shipments",
    kind: "deliver_staged",
    detail: { hubCode: "FP-AZ-01", carrierDispatch: false },
  });
  await store.append({
    connectionId: "dealers",
    t: "2026-09-19T11:45:00.000Z",
    v: 1,
    unit: "count",
    kind: "payout_sandbox_requested",
    detail: { paymentToShopLive: false, bankTransfer: false, statusKept: "ACCRUED" },
  });
  const snapshot = await assembleCentralNodeSnapshot({ now: FIXED, eventStore: store });
  const stripe = snapshot.series.find((row) => row.connectionId === "stripe");
  const delivery = snapshot.series.find((row) => row.connectionId === "delivery");
  const dealers = snapshot.series.find((row) => row.connectionId === "dealers");
  assert.equal(stripe?.honesty, "sandbox");
  assert.equal(stripe?.points.length, 1);
  assert.equal(delivery?.honesty, "sandbox");
  assert.equal(delivery?.points.at(-1)?.v, 1);
  assert.equal(dealers?.audience, "dealer");
  assert.equal(seriesForAudience(snapshot.series, "client").some((row) => row.connectionId === "dealers"), false);
  assert.equal(snapshot.rules.stripeProductionCapture, false);
  assert.match(JSON.stringify(snapshot.series), /sandbox/);
  assert.doesNotMatch(JSON.stringify(snapshot.series), /live money|carrier dispatched/i);
});
