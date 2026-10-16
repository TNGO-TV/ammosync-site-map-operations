import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import worker from "../src/index.js";
import { licenseId, licenseNumber } from "../src/license.js";

if (!crypto.subtle.timingSafeEqual) crypto.subtle.timingSafeEqual = (a, b) => timingSafeEqual(Buffer.from(a), Buffer.from(b));

const TOKEN = "t".repeat(43);
const ROWS = [
  { license_id: "tervory_lic_9880030106975", license_number: "9-88-003-01-7E-06975", license_name: "BASS PRO OUTDOOR WORLD, LLC", business_name: null, premise_street: "8200 DEAN MARTIN DR", premise_city: "LAS VEGAS", premise_state: "NV", premise_zip: "89139", website: null, voice_phone: "7025550100", mail_street: "PO BOX 1", lic_xprdte: "7E" },
  { license_id: "tervory_lic_x", license_number: "9-88-003-01-7B-00001", license_name: "AZ SHOP", business_name: null, premise_street: "1 MAIN", premise_city: "PHOENIX", premise_state: "AZ", premise_zip: "85001", website: null },
];
const SEARCHED = [["lower(license_name) LIKE", "license_name"], ["lower(coalesce(business_name,'')) LIKE", "business_name"], ["lower(premise_city) LIKE", "premise_city"], ["lower(premise_street) LIKE", "premise_street"], ["lower(license_number) LIKE", "license_number"]];
const db = { calls: [], prepare(sql) { const self = this; return { bind(...a) { self.calls.push({ sql, a }); return this; },
  async first() { return sql.includes("registry_snapshots") ? { source_period: "2026-09", record_count: 77438 } : { n: 1 }; },
  async all() { const c = self.calls.at(-1); let rows = ROWS.filter(r => r.premise_state === c.a[0]);
    if (c.sql.includes(" LIKE ")) { const needle = String(c.a[1]).replace(/^%|%$/g, "").replace(/\\([\\%_])/g, "$1"); const cols = SEARCHED.filter(([clause]) => c.sql.includes(clause)).map(([, col]) => col); rows = rows.filter(r => cols.some(col => String(r[col] ?? "").toLowerCase().includes(needle))); }
    return { results: rows.slice(0, c.a.at(-1)) }; } }; } };
const allow = { async limit() { return { success: true }; } };
const env = { REGISTRY_API_TOKEN: TOKEN, DB: db, REGISTRY_RL: allow };
const call = (path, init = {}) => worker.fetch(new Request("https://registry.ammosync.com" + path, init), env);
const auth = { headers: { authorization: `Bearer ${TOKEN}` } };

test("auth: missing token is 401", async () => { const r = await call("/v1/registry?state=NV"); assert.equal(r.status, 401); assert.equal(r.headers.get("cache-control"), "no-store"); });
test("auth: wrong token is 401", async () => { assert.equal((await call("/v1/registry?state=NV", { headers: { authorization: "Bearer nope" } })).status, 401); });
test("auth: non-Bearer scheme is 401", async () => { assert.equal((await call("/v1/registry?state=NV", { headers: { authorization: TOKEN } })).status, 401); });
test("auth: unset server token is 401", async () => { const r = await worker.fetch(new Request("https://x/v1/registry?state=NV", auth), { DB: db, REGISTRY_RL: allow }); assert.equal(r.status, 401); });
test("auth: right token is 200 with contract shape", async () => {
  const r = await call("/v1/registry?state=NV&limit=5", auth); assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store"); assert.equal(r.headers.get("access-control-allow-origin"), null);
  const d = await r.json(); assert.deepEqual(Object.keys(d), ["records", "snapshot"]); assert.deepEqual(d.snapshot, { sourcePeriod: "2026-09", recordCount: 1 });
  assert.equal(d.records.length, 1);
});
test("field allowlist: premiseStreet, no phone, mail, expiry or zip", async () => {
  const d = await (await call("/v1/registry?state=NV", auth)).json();
  assert.deepEqual(Object.keys(d.records[0]), ["licenseId", "licenseNumber", "licenseName", "businessName", "premiseStreet", "premiseCity", "premiseState", "website"]);
  assert.equal(d.records[0].premiseStreet, "8200 DEAN MARTIN DR"); assert.equal(d.records[0].premiseCity, "LAS VEGAS"); assert.equal(d.records[0].premiseState, "NV"); assert.equal("premiseZip" in d.records[0], false);
  const s = JSON.stringify(d); for (const bad of ["7025550100", "PO BOX", "phone", "mail", "xprdte", "expir", "89139", "premiseZip", "premise_zip"]) assert.ok(!s.toLowerCase().includes(bad.toLowerCase()), bad);
  const sql = db.calls.map(c => c.sql).join(";"); assert.match(sql, /premise_street/); assert.ok(!/SELECT[^;]*(phone|mail|xprdte|expir|zip)/i.test(sql));
});
test("state lock: every record matches requested state", async () => {
  const d = await (await call("/v1/registry?state=AZ", auth)).json(); assert.ok(d.records.length > 0); assert.ok(d.records.every(r => r.premiseState === "AZ"));
});
test("state lock: missing/invalid state is 400", async () => { for (const s of ["", "?state=nv", "?state=NEV", "?state=N1"]) assert.equal((await call("/v1/registry" + s, auth)).status, 400, s); });
test("q validation", async () => {
  assert.equal((await call("/v1/registry?state=NV&q=a", auth)).status, 400); assert.equal((await call(`/v1/registry?state=NV&q=${"a".repeat(101)}`, auth)).status, 400); assert.equal((await call("/v1/registry?state=NV&q=bass", auth)).status, 200);
  assert.ok(!db.calls.at(-2).sql.includes("premise_zip")); assert.match(db.calls.at(-2).sql, /premise_city/);
});
test("q matches premise street", async () => {
  const r = await call("/v1/registry?state=NV&q=" + encodeURIComponent("dean martin"), auth);
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.records.length, 1); assert.equal(d.records[0].premiseStreet, "8200 DEAN MARTIN DR"); assert.equal(d.records[0].licenseName, "BASS PRO OUTDOOR WORLD, LLC");
  const search = db.calls.at(-2); assert.match(search.sql, /lower\(premise_street\) LIKE \?2 ESCAPE '\\'/); assert.equal(search.a[1], "%dean martin%"); assert.ok(!search.sql.includes("premise_zip"));
  await call("/v1/registry?state=NV&q=" + encodeURIComponent("dean_martin%"), auth);
  assert.equal(db.calls.at(-2).a[1], "%dean\\_martin\\%%"); assert.equal(db.calls.at(-2).sql.includes("dean_martin"), false);
});
test("rate limit: stubbed limiter returns 429", async () => {
  const before = db.calls.length;
  const r = await worker.fetch(new Request("https://registry.ammosync.com/v1/registry?state=NV", { headers: { ...auth.headers, "cf-connecting-ip": "203.0.113.4" } }), { ...env, REGISTRY_RL: { async limit() { return { success: false }; } } });
  assert.equal(r.status, 429); assert.equal(r.headers.get("retry-after"), "60"); assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(await r.json(), { message: "Too many requests." }); assert.equal(db.calls.length, before);
});
test("rate limit: unauthenticated requests count toward the limit", async () => {
  const keys = [];
  const rl = { async limit({ key }) { keys.push(key); return { success: keys.length < 2 }; } };
  const hit = ip => worker.fetch(new Request("https://registry.ammosync.com/v1/registry?state=NV", { headers: { "cf-connecting-ip": ip } }), { ...env, REGISTRY_RL: rl });
  const first = await hit("203.0.113.9"); assert.equal(first.status, 401); assert.deepEqual(keys, ["203.0.113.9"]);
  const second = await hit("203.0.113.9"); assert.equal(second.status, 429); assert.equal(second.headers.get("retry-after"), "60");
  assert.deepEqual(await second.json(), { message: "Too many requests." }); assert.deepEqual(keys, ["203.0.113.9", "203.0.113.9"]);
});
test("limit: >100, 0, junk rejected; default and bound 100", async () => {
  for (const l of ["101", "0", "-1", "abc", "1e2"]) assert.equal((await call(`/v1/registry?state=NV&limit=${l}`, auth)).status, 400, l);
  await call("/v1/registry?state=NV", auth); assert.equal(db.calls.filter(c => c.a.length).at(-2).a.at(-1), 100);
  await call("/v1/registry?state=NV&limit=7", auth); assert.equal(db.calls.filter(c => c.a.length).at(-2).a.at(-1), 7);
});
test("method rejection: non-GET is 405", async () => { for (const m of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) assert.equal((await call("/v1/registry?state=NV", { method: m, ...auth })).status, 405, m); });
test("path rejection: anything else is 404", async () => { for (const p of ["/", "/v1", "/v1/registry/", "/v1/registry/x", "/v2/registry"]) assert.equal((await call(p + "?state=NV", auth)).status, 404, p); });
test("licenseId derivation matches NEVADA_PILOT ids", () => {
  const src = readFileSync(new URL("../../../lib/dealer-map/pilot.ts", import.meta.url), "utf8");
  const pairs = [...src.matchAll(/id:"(tervory_lic_\d+)", license:"([^"]+)"/g)]; assert.equal(pairs.length, 2);
  for (const [, id, num] of pairs) assert.equal(licenseId(num), id);
  assert.equal(licenseNumber({ lic_regn: "9", lic_dist: "88", lic_cnty: "003", lic_type: "01", lic_xprdte: "7E", lic_seqn: "06975" }), "9-88-003-01-7E-06975");
});
