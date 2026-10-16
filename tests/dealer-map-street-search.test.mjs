import test from "node:test";
import assert from "node:assert/strict";
import {
  REGISTRY_ENDPOINT, centroidFor, clearDealerSearchCache, parseDealerSearch, projectDealer, projectRegistryResponse, searchDealers,
} from "../lib/dealer-map/street-search.ts";
import { stackByCity } from "../app/dealer-map/dealer-map-layout.ts";

const record = (over = {}) => ({
  licenseId: "9-86-005-01-AB-12345", licenseNumber: "9-86-005-01-AB-12345", licenseName: "SMITH, JOHN",
  businessName: "DESERT ARMS LLC", premiseStreet: "123 MAIN ST", premiseZip: "89101", premiseCity: "LAS VEGAS", premiseState: "NV",
  website: "desertarms.example", ...over,
});
const ok = (body) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

test("projection strips street, ZIP and license number before anything reaches the browser", () => {
  const d = projectDealer(record(), "NV");
  assert.deepEqual(Object.keys(d).sort(), ["city", "id", "lat", "lon", "name", "placement", "state", "status", "website"]);
  const json = JSON.stringify(d);
  assert.doesNotMatch(json, /123 MAIN|89101|premise/i);
  assert.equal(d.name, "Desert Arms Llc");
  assert.equal(d.city, "Las Vegas");
  assert.equal(d.placement, "city");
  assert.equal(d.website, "https://desertarms.example");
});

test("projection handles premiseStreet being absent and falls back to licenseName", () => {
  const { premiseStreet, ...noStreet } = record({ businessName: "" });
  void premiseStreet;
  const d = projectDealer(noStreet, "NV");
  assert.equal(d.name, "Smith, John");
});

test("records from another state or with junk are dropped; unknown cities fall back to the state centroid", () => {
  assert.equal(projectDealer(record({ premiseState: "AZ" }), "NV"), null);
  assert.equal(projectDealer(null, "NV"), null);
  assert.equal(projectDealer(record({ website: "javascript:alert(1)" }), "NV").website, null);
  assert.equal(centroidFor("Nowhereville Zzz", "NV").placement, "state");
  assert.equal(centroidFor("Flagstaff", "AZ").placement, "city");
});

test("query parsing validates state and q", () => {
  assert.deepEqual(parseDealerSearch(new URLSearchParams("state=az&q=%20Route%20%2066 ")), { state: "AZ", q: "Route 66", limit: 100 });
  assert.equal(parseDealerSearch(new URLSearchParams("")).state, "NV");
  assert.throws(() => parseDealerSearch(new URLSearchParams("state=ZZ")));
  assert.throws(() => parseDealerSearch(new URLSearchParams("q=a")));
});

test("search sends the bearer token server-side, caches results and never calls without a token", async () => {
  clearDealerSearchCache();
  await assert.rejects(searchDealers({ state: "NV", q: "", limit: 100 }, undefined, async () => { throw new Error("must not call"); }), /not configured/);
  let calls = 0, seen;
  const fetcher = async (url, init) => { calls++; seen = { url, init }; return ok({ records: [record()], snapshot: { sourcePeriod: "2026-09", recordCount: 812 } }); };
  const q = { state: "NV", q: "main st", limit: 100 };
  const a = await searchDealers(q, "tok", fetcher);
  const b = await searchDealers(q, "tok", fetcher);
  assert.equal(calls, 1);
  assert.equal(a, b);
  assert.ok(seen.url.startsWith(REGISTRY_ENDPOINT));
  assert.match(seen.url, /state=NV/);
  assert.match(seen.url, /q=main\+st/);
  assert.equal(seen.init.headers.authorization, "Bearer tok");
  assert.equal(a.stateRecordCount, 812);
  assert.doesNotMatch(JSON.stringify(a), /123 MAIN|89101/);
});

test("registry failures surface as errors with no fake data", async () => {
  clearDealerSearchCache();
  await assert.rejects(searchDealers({ state: "NV", q: "", limit: 100 }, "tok", async () => new Response("no", { status: 401 })), /unavailable/);
  await assert.rejects(searchDealers({ state: "NV", q: "", limit: 100 }, "tok", async () => new Response("{", { status: 200 })), /invalid/);
  await assert.rejects(searchDealers({ state: "NV", q: "", limit: 100 }, "tok", async () => { throw new TypeError("net"); }), /unavailable/);
  assert.throws(() => projectRegistryResponse({ nope: 1 }, "NV"));
});

test("same-city dealers stack as separate name + dot rows; solo dealers sit on the true point", () => {
  const slots = stackByCity([
    { id: "a", lat: 36.17, lon: -115.14 }, { id: "b", lat: 36.17, lon: -115.14 }, { id: "c", lat: 39.53, lon: -119.81 },
  ]);
  const by = Object.fromEntries(slots.map((s) => [s.id, s]));
  assert.notEqual(by.a.dy, by.b.dy);
  assert.equal(by.c.dx, 0);
  assert.equal(by.c.dy, 0);
  assert.equal(stackByCity([]).length, 0);
});
