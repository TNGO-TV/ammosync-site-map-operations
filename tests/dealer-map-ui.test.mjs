import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const ui = read("app/dealer-map/dealer-map-ui.tsx");
const page = read("app/dealer-map/page.tsx");
const css = read("app/dealer-map/dealer-map-ui.module.css");

test("dealer map renders a clean empty state with zero pins", () => {
  assert.match(ui, /DEALER_MAP_PINS: ReadonlyArray<never> = \[\]/);
  assert.match(ui, /pins\.length === 0/);
  assert.match(ui, /data-testid="dealer-map-empty"/);
  assert.match(ui, /No pins yet/);
  assert.match(ui, /basemap-geographic\.png/);
  assert.match(page, /DealerMapUi/);
  assert.match(page, /requireAudienceAccess\("DEALER", "\/dealer-map"\)/);
});

test("dealer map makes no network or data calls", () => {
  for (const src of [ui, page]) {
    assert.doesNotMatch(src, /\bfetch\s*\(|XMLHttpRequest|EventSource|WebSocket|sendBeacon/);
    assert.doesNotMatch(src, /\/api\/dealer-map|registry\.ammosync\.com/);
    assert.doesNotMatch(src, /drizzle|\bD1\b|getDb|lib\/db|DEMO_LOCATIONS|contracts/);
    assert.doesNotMatch(src, /"use client"/);
  }
  assert.match(ui, /DEALER_MAP_CAPTURE = false/);
});

test("dealer map uses glossary nav only, page background matches Figma", () => {
  for (const label of ["Signals", "Rescue", "Dealer Buy", "Bulk Batch", "Payouts", "Consign"]) assert.match(ui, new RegExp(`label: "${label}"`));
  for (const hidden of ["Dashboard", "Tiers", "POS", "Dealer map\", href"]) assert.ok(!ui.includes(`label: "${hidden}`), hidden);
  assert.match(css, /background:#f4f6f8/);
  for (const banned of [/Scoop/i, /\bStack\b/i, /\bFloat\b/i, /Group Buy/i, /Ammo Drop/i]) {
    assert.doesNotMatch(ui, banned);
    assert.doesNotMatch(page, banned);
  }
});
