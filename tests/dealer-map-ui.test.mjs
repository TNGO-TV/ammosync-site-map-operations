import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const ui = read("app/dealer-map/dealer-map-ui.tsx");
const page = read("app/dealer-map/page.tsx");
const css = read("app/dealer-map/dealer-map-ui.module.css");
const route = read("app/api/dealer-map/search/route.ts");

test("dealer map page is ops/owner-only closest-dealer tool (not DEALER/CONSUMER)", () => {
  assert.match(page, /requireOwnerUser\("\/dealer-map"\)/);
  assert.doesNotMatch(page, /requireAudienceAccess\("DEALER"/);
  assert.doesNotMatch(page, /requireAudienceAccess\("CONSUMER"/);
  assert.match(page, /DealerMapUi/);
  assert.match(route, /getOwnerUser/);
  assert.match(route, /OPERATIONS_REQUIRED/);
  assert.doesNotMatch(route, /requireDealerClaimActor/);
});

test("dealer map reads real dealers only through the server search route", () => {
  assert.match(ui, /\/api\/dealer-map\/search/);
  assert.doesNotMatch(ui, /registry\.ammosync\.com|REGISTRY_API_TOKEN|Authorization/i);
  for (const src of [ui, route]) assert.doesNotMatch(src, /drizzle|getD1|getDb|lib\/db|DEMO_LOCATIONS|listDeskDealerMap|demo-dealer/);
  assert.doesNotMatch(ui, /premiseStreet|premiseZip|\bstreet\s*:|\bzip\b/i);
  assert.match(route, /REGISTRY_API_TOKEN/);
  assert.match(route, /cloudflare:workers/);
  assert.doesNotMatch(route, /\.(prepare|run|exec)\(|method:\s*"(POST|PUT|PATCH|DELETE)"/);
  assert.match(ui, /DEALER_MAP_CAPTURE = false/);
  assert.doesNotMatch(ui + route, /stripe|checkout|payment/i);
});

test("dealer map covers empty, loading, no-match, error, selected and results states", () => {
  for (const id of ["dealer-map-empty", "dealer-map-loading", "dealer-map-no-match", "dealer-map-error", "dealer-card-selected", "dealer-results", "dealer-summary"]) {
    assert.match(ui, new RegExp(`data-testid=(\\{[^}]*)?"?${id}`), id);
  }
  assert.match(ui, /The dealer list is taking a breather\./);
  assert.match(ui, /DEALER_MAP_SEARCH_DEBOUNCE_MS = \d{3}/);
  assert.match(ui, /\{d\.name\} · \{d\.city\}, \{d\.state\}/);
  assert.match(ui, /No dealers match your search\./);
  assert.match(ui, /FINDING DEALERS…/);
});

test("Map Claim is not a Rescue: separate, disabled, never grouped", () => {
  assert.match(ui, />Map Claim<\/button>/);
  for (const m of ui.matchAll(/<button[^>]*className=\{styles\.claim\}[^>]*>/g)) assert.match(m[0], /disabled/);
  assert.doesNotMatch(ui, /label: "Map Claim"[^\n]*Rescue|Rescue[^\n]*label: "Map Claim"/);
});

test("copy matches the approved frames; no footer line", () => {
  const visible = ui.replace(/^\s*\/\/.*$/gm, "");
  assert.match(visible, /Map Claim is not a Rescue\./);
  assert.match(visible, /Search by street, city or dealer name\. Each dealer shows as a name and a dot\. Grey until claimed\. Claim turns green\./);
  assert.match(visible, /Map Claim isn’t open yet\. It opens when the dealer list goes live\./);
  for (const banned of [/Dots sit/, /never the street/, /Pulling licensed/, /Showing the first/, /styles\.foot/]) assert.doesNotMatch(visible, banned);
});

test("real OpenStreetMap basemap with attribution, no grid, no key", () => {
  assert.match(ui, /tile\.openstreetmap\.org\/\{z\}\/\{x\}\/\{y\}\.png/);
  assert.match(ui, /OpenStreetMap<\/a> contributors/);
  assert.match(ui, /from "leaflet"|import\("leaflet"\)/);
  assert.doesNotMatch(css, /linear-gradient/);
  assert.doesNotMatch(ui, /api[_-]?key|access_token/i);
});

test("dealer map uses glossary nav, light #f4f6f8 design, no pink and no TEST chrome", () => {
  for (const label of ["Signals", "Rescue", "Dealer Buy", "Bulk Batch", "Payouts", "Consign", "Dealer map"]) assert.match(ui, new RegExp(`label: "${label}"`));
  assert.match(css, /background:#f4f6f8/);
  assert.match(css, /font-family:Inter/);
  assert.doesNotMatch(css, /#f3ebe3/i);
  assert.doesNotMatch(ui, /TEST · capture|PLACEHOLDER/);
  for (const banned of [/Scoop/i, /\bStack\b/i, /\bFloat\b/i, /Group Buy/i, /Ammo Drop/i]) {
    assert.doesNotMatch(ui, banned);
    assert.doesNotMatch(page, banned);
  }
});
