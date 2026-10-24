import test from "node:test";
import assert from "node:assert/strict";
import {
  REGISTRY_ENDPOINT, centroidFor, clearDealerSearchCache, parseDealerSearch, projectDealer, projectRegistryResponse, searchDealers,
} from "../lib/dealer-map/street-search.ts";
import { nudgeApart } from "../app/dealer-map/dealer-map-layout.ts";
import { displayName } from "../lib/dealer-map/street-search.ts";
import { addressKey, censusBatch, clearGeocodeCache, geocodeAddresses } from "../lib/dealer-map/geocode.ts";

const noGeo = async () => new Map();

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
  assert.equal(d.name, "Desert Arms LLC");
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
  assert.equal(parseDealerSearch(new URLSearchParams("")).state, "AZ");
  assert.throws(() => parseDealerSearch(new URLSearchParams("state=ZZ")));
  assert.throws(() => parseDealerSearch(new URLSearchParams("q=a")));
});

test("search sends the bearer token server-side and caches results; without a token it serves fixtures and never calls the registry", async () => {
  clearDealerSearchCache();
  let fixtureCalls = 0;
  const fixture = await searchDealers({ state: "AZ", q: "", limit: 100 }, undefined, async () => { fixtureCalls++; throw new Error("must not call"); });
  assert.equal(fixtureCalls, 0);
  assert.ok(fixture.dealers.length >= 3);
  assert.equal(fixture.sourcePeriod, "fixture");
  assert.ok(fixture.dealers.some((d) => d.name === "POF USA"));
  assert.doesNotMatch(JSON.stringify(fixture), /street|zip|premise|Victory|BROADWAY/i);
  let calls = 0, seen;
  const fetcher = async (url, init) => { calls++; seen = { url, init }; return ok({ records: [record()], snapshot: { sourcePeriod: "2026-09", recordCount: 812 } }); };
  const q = { state: "NV", q: "main st", limit: 100 };
  const a = await searchDealers(q, "tok", fetcher, Date.now, noGeo);
  const b = await searchDealers(q, "tok", fetcher, Date.now, noGeo);
  assert.equal(calls, 1);
  assert.equal(a, b);
  assert.ok(seen.url.startsWith(REGISTRY_ENDPOINT));
  assert.match(seen.url, /state=NV/);
  assert.match(seen.url, /q=main\+st/);
  assert.equal(seen.init.headers.authorization, "Bearer tok");
  assert.equal(a.stateRecordCount, 812);
  assert.doesNotMatch(JSON.stringify(a), /123 MAIN|89101/);
});

test("registry failures fall back to fixtures; invalid projection still throws", async () => {
  clearDealerSearchCache();
  const a = await searchDealers({ state: "AZ", q: "POF", limit: 100 }, "tok", async () => new Response("no", { status: 401 }));
  assert.equal(a.sourcePeriod, "fixture");
  assert.ok(a.dealers.some((d) => d.name === "POF USA"));
  const b = await searchDealers({ state: "AZ", q: "", limit: 100 }, "tok", async () => new Response("{", { status: 200 }));
  assert.equal(b.sourcePeriod, "fixture");
  const c = await searchDealers({ state: "AZ", q: "", limit: 100 }, "tok", async () => { throw new TypeError("net"); });
  assert.equal(c.sourcePeriod, "fixture");
  assert.throws(() => projectRegistryResponse({ nope: 1 }, "NV"));
});

test("names stay as given; only all-caps names are title-cased, keeping USA, LLC, POF, FFL", () => {
  assert.equal(displayName("POF USA"), "POF USA");
  assert.equal(displayName("Diamondback Shooting Sports"), "Diamondback Shooting Sports");
  assert.equal(displayName("DIAMONDBACK SHOOTING SPORTS INC"), "Diamondback Shooting Sports Inc");
  assert.equal(displayName("SPORTSMAN'S WAREHOUSE #239"), "Sportsman's Warehouse #239");
  assert.equal(displayName("ACME FFL SERVICES LLC"), "Acme FFL Services LLC");
  assert.equal(displayName("POF USA"), "POF USA");
  assert.equal(projectDealer(record({ businessName: "POF USA", premiseState: "AZ", premiseCity: "PHOENIX" }), "AZ").name, "POF USA");
});

test("geocoded dealers sit at their real point; street never reaches the projection", () => {
  const r = record({ businessName: "POF USA", premiseStreet: "1492 W VICTORY LANE", premiseCity: "PHOENIX", premiseState: "AZ" });
  const points = new Map([[addressKey("1492 W VICTORY LANE", "PHOENIX", "AZ"), { lat: 33.69667, lon: -112.09159 }]]);
  const d = projectDealer(r, "AZ", points);
  assert.equal(d.placement, "address");
  assert.equal(d.lat, 33.69667);
  assert.equal(d.city, "Phoenix");
  assert.doesNotMatch(JSON.stringify(d), /VICTORY|1492|89101/i);
  assert.equal(projectDealer(r, "AZ", new Map()).placement, "city");
});

test("search geocodes street + city + state on the server and returns only lat/lon", async () => {
  clearDealerSearchCache();
  let got;
  const geo = async (items) => { got = items; return new Map(items.map((i) => [i.key, { lat: 32.22098, lon: -110.84247 }])); };
  const fetcher = async () => ok({ records: [record({ businessName: "Diamondback Shooting Sports", premiseStreet: "7030 E BROADWAY BLVD", premiseCity: "TUCSON", premiseState: "AZ" })] });
  const res = await searchDealers({ state: "AZ", q: "", limit: 100 }, "tok", fetcher, Date.now, geo);
  assert.equal(got[0].street, "7030 E BROADWAY BLVD");
  assert.equal(res.dealers[0].placement, "address");
  assert.doesNotMatch(JSON.stringify(res), /BROADWAY|7030|89101/);
  clearDealerSearchCache();
  const failing = await searchDealers({ state: "AZ", q: "", limit: 100 }, "tok", fetcher, Date.now, async () => { throw new Error("down"); });
  assert.equal(failing.dealers[0].placement, "city");
});

test("registry calls stay under 60 a minute", async () => {
  clearDealerSearchCache();
  const fetcher = async () => ok({ records: [] });
  for (let i = 0; i < 60; i++) await searchDealers({ state: "AZ", q: `q${i}x`, limit: 100 }, "tok", fetcher, () => 1000, noGeo);
  await assert.rejects(searchDealers({ state: "AZ", q: "over", limit: 100 }, "tok", fetcher, () => 1000, noGeo), /rate limit/);
  await searchDealers({ state: "AZ", q: "later", limit: 100 }, "tok", fetcher, () => 62_000, noGeo);
  clearDealerSearchCache();
});

test("Census batch parses matches; Nominatim fallback is identified, throttled, capped and cached", async () => {
  clearGeocodeCache();
  const items = [
    { key: "a", street: "1492 W Victory Lane", city: "Phoenix", state: "AZ", name: "POF USA" },
    { key: "b", street: "2231 E Route 66", city: "Flagstaff", state: "AZ", name: "Sportsman's Warehouse #239" },
  ];
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url: String(url), ua: init?.headers?.["user-agent"] });
    if (String(url).includes("census.gov")) {
      const csv = await init.body.get("addressFile").text();
      assert.match(csv, /Victory/);
      return new Response('"0","1492 W Victory Lane, Phoenix, AZ, ","Match","Exact","1492 W VICTORY LN, PHOENIX, AZ, 85027","-112.091592752937,33.696673007472","1","L"\n"1","2231 E Route 66, Flagstaff, AZ, ","No_Match"\n');
    }
    if (String(url).includes("street=")) return ok([]);
    return ok([{ lat: "35.2039149", lon: "-111.6145303", display_name: "Sportsman's Warehouse, 2231, East Santa Fe Avenue, Flagstaff" }]);
  };
  const sleeps = [];
  let t = 0;
  const opts = { fetcher, now: () => t, sleep: async (ms) => { sleeps.push(ms); t += ms; }, edgeCache: null };
  const out = await geocodeAddresses(items, opts);
  assert.deepEqual(out.get("a"), { lat: 33.696673007472, lon: -112.091592752937 });
  assert.deepEqual(out.get("b"), { lat: 35.2039149, lon: -111.6145303 });
  const nom = calls.filter((c) => c.url.includes("nominatim"));
  assert.equal(nom.length, 2);
  assert.ok(calls.every((c) => /AmmoSync/.test(c.ua)));
  assert.ok(sleeps.every((ms) => ms > 0) && sleeps.length === 1);
  const before = calls.length;
  await geocodeAddresses(items, opts);
  assert.equal(calls.length, before, "second lookup is served from cache");
  assert.equal((await censusBatch([], fetcher)).size, 0);
});

test("a name match on another street number is rejected", async () => {
  clearGeocodeCache();
  const fetcher = async (url) => String(url).includes("census.gov") ? new Response("") : String(url).includes("street=") ? ok([]) : ok([{ lat: "35", lon: "-111", display_name: "Shop, 999, Other Rd" }]);
  const out = await geocodeAddresses([{ key: "x", street: "12 Main St", city: "Flagstaff", state: "AZ", name: "Shop" }], { fetcher, now: () => 0, sleep: async () => {}, edgeCache: null });
  assert.equal(out.size, 0);
});

test("dots stay on their true point; only overlapping labels are nudged apart", () => {
  const far = nudgeApart([{ id: "pof", x: 528, y: 172, name: "POF USA" }, { id: "sw", x: 558, y: 55, name: "Sportsman's Warehouse #239" }, { id: "db", x: 608, y: 286, name: "Diamondback Shooting Sports" }]);
  assert.ok(far.every((s) => s.dx === 0 && s.dy === 0));
  const same = nudgeApart([{ id: "a", x: 100, y: 100, name: "Alpha Arms" }, { id: "b", x: 100, y: 100, name: "Bravo Guns" }, { id: "c", x: 104, y: 108, name: "Charlie" }]);
  const ys = same.map((s) => 100 + s.dy).sort((p, q) => p - q);
  for (let i = 1; i < ys.length; i++) assert.ok(ys[i] - ys[i - 1] >= 8);
  assert.equal(nudgeApart([]).length, 0);
});
