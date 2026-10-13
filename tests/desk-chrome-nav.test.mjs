import assert from "node:assert/strict";
import test from "node:test";
import { DESK_CAPTURE_BADGE, deskModeLabel } from "../lib/desk-chrome-labels.ts";
import { readRel } from "./ops-desk-pages.mjs";

test("visible desk status is TEST, PILOT, or LIVE — never DEMO", () => {
  assert.equal(deskModeLabel("DEMO"), "TEST");
  assert.equal(deskModeLabel("PILOT"), "PILOT");
  assert.equal(deskModeLabel("PRODUCTION"), "LIVE");
  assert.equal(DESK_CAPTURE_BADGE, "TEST · capture off");
});

test("signed-in chrome uses the page name and More, not Overview or DEMO", async () => {
  const client = await readRel("app/client-portal-chrome.tsx");
  const dealer = await readRel("app/portal-dashboard-shell.tsx");
  const pathChrome = await readRel("app/app/path-chrome.tsx");
  const customer = await readRel("app/customer-dashboard.tsx");
  const dealerDash = await readRel("app/dealer-dashboard.tsx");

  for (const source of [client, dealer]) {
    assert.match(source, /pageTitle/);
    assert.match(source, /deskModeLabel/);
    assert.match(source, /navKicker\}>More/);
    assert.doesNotMatch(source, /Overview \//);
    assert.doesNotMatch(source, /DEMO · /);
    assert.doesNotMatch(source, /Sandbox · capture off/);
  }

  assert.match(client, /DESK_CAPTURE_BADGE/);
  assert.match(pathChrome, /TEST · Customer pays AmmoSync only/);
  assert.match(customer, /Member book/);
  assert.match(dealerDash, /Dealer book/);
  assert.doesNotMatch(customer, /DEMO account book/);
  assert.doesNotMatch(dealerDash, /DEMO dealer book/);
  assert.doesNotMatch(pathChrome, /Signed in as/);
});

test("Inner Circle is parked and does not sit on Group Buy", async () => {
  const landing = await readRel("app/marketing-landing.tsx");
  const desk = await readRel("app/app/group-buy/group-buy-desk.tsx");
  const dash = await readRel("app/customer-dashboard.tsx");
  const glossary = await readRel("docs/GLOSSARY.md");

  for (const source of [landing, desk, dash]) {
    assert.doesNotMatch(source, /Inner Circle/);
  }
  assert.match(landing, /when the roster is full/);
  assert.match(glossary, /## Parked/);
  assert.match(glossary, /It does not fit Group Buy/);
  assert.match(glossary, /Start a Group Buy\./);
  assert.doesNotMatch(glossary, /Start a Group Buy with your Inner Circle/);
});
