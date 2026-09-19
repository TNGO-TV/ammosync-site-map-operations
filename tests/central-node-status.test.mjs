import assert from "node:assert/strict";
import test from "node:test";

import {
  CONNECTION_CATALOG,
  assembleCentralNodeSnapshot,
  createMemoryHealthStore,
  listConnections,
} from "../lib/central-node/index.ts";

test("every connection carries last-health + plain-language ops labels", async () => {
  const store = createMemoryHealthStore();
  const snapshot = await assembleCentralNodeSnapshot({
    now: new Date("2026-09-19T15:00:00.000Z"),
    healthStore: store,
    stripeSandboxConfigured: true,
  });

  for (const row of snapshot.connections) {
    assert.ok(row.lastHealth, row.id);
    assert.equal(row.lastHealth.connectionId, row.id);
    assert.match(row.lastHealth.checkedAt, /^2026-09-19T15:00:00.000Z$/);
    assert.equal(typeof row.lastHealth.ok, "boolean");
    assert.ok(row.lastHealth.summary.length > 8);
    assert.doesNotMatch(row.lastHealth.summary, /sk_live_|STRIPE_SECRET|api[_-]?token/i);
  }

  const stripe = snapshot.connections.find((row) => row.id === "stripe");
  assert.match(stripe?.lastHealth?.summary ?? "", /Test key is present/);
  assert.match(stripe?.opsSummary ?? "", /Customer pays AmmoSync only/);

  const dealers = snapshot.connections.find((row) => row.id === "dealers");
  assert.equal(dealers?.customerVisible, false);
  assert.equal(dealers?.audience, "dealer");
  assert.match(dealers?.opsSummary ?? "", /Customers never see dealer sell/);
});

test("catalog labels stay stable for ops and do not mix portal audiences", () => {
  const rows = listConnections();
  const clientIds = rows.filter((row) => row.audience === "client").map((row) => row.id);
  const dealerIds = rows.filter((row) => row.audience === "dealer").map((row) => row.id);
  const opsIds = rows.filter((row) => row.audience === "operations").map((row) => row.id);
  assert.deepEqual(clientIds, ["stripe", "delivery"]);
  assert.deepEqual(dealerIds, ["dealers"]);
  assert.deepEqual(opsIds, ["tervory-base", "tervory-tiger", "tervory-market-lab"]);
  assert.equal(CONNECTION_CATALOG.dealers.customerVisible, false);
  assert.equal(CONNECTION_CATALOG["tervory-market-lab"].customerVisible, false);
});
