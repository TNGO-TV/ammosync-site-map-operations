import test from "node:test";
import assert from "node:assert/strict";
import { fixtureDealerSearch, DEALER_MAP_FIXTURE_SOURCE_PERIOD } from "../lib/dealer-map/fixtures.ts";
import { dealerDbLive, listFixtureSignals } from "../lib/dealer-path-fixtures.ts";

test("dealer map fixtures serve AZ names with no street or ZIP", () => {
  const res = fixtureDealerSearch({ state: "AZ", q: "", limit: 100 });
  assert.equal(res.sourcePeriod, DEALER_MAP_FIXTURE_SOURCE_PERIOD);
  assert.ok(res.dealers.length >= 3);
  assert.ok(res.dealers.some((d) => d.name === "POF USA"));
  assert.doesNotMatch(JSON.stringify(res), /street|zip|premise|Victory|BROADWAY/i);
  const filtered = fixtureDealerSearch({ state: "AZ", q: "tucson", limit: 100 });
  assert.ok(filtered.dealers.every((d) => /tucson|diamondback/i.test(`${d.name} ${d.city}`)));
  assert.equal(fixtureDealerSearch({ state: "NV", q: "", limit: 100 }).dealers.length, 0);
});

test("dealer portal fixtures are live by default until DEALER_DB_LIVE=1", () => {
  assert.equal(dealerDbLive(undefined), false);
  assert.equal(dealerDbLive({}), false);
  assert.equal(dealerDbLive({ DEALER_DB_LIVE: "1" }), true);
  const signals = listFixtureSignals();
  assert.ok(signals.length >= 2);
  assert.ok(signals.every((s) => s.status === "OPEN"));
});
