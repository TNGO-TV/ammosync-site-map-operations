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

  assert.doesNotMatch(client, /DESK_CAPTURE_BADGE/);
  assert.doesNotMatch(client, /TEST · capture off/);
  assert.match(pathChrome, /\/app\/market-lab/);
  assert.match(pathChrome, /label: "RangeSync"/);
  assert.doesNotMatch(pathChrome, /label: "Buyback"/);
  assert.doesNotMatch(pathChrome, /href: "\/app\/buyback"/);
  assert.doesNotMatch(pathChrome, /TEST ·/);
  assert.doesNotMatch(customer, /href="\/news"/);
  assert.match(customer, /Client Portal/);
  assert.match(dealerDash, /Dealer Portal/);
  assert.doesNotMatch(customer, /Member book/);
  assert.doesNotMatch(dealerDash, /Dealer book/);
  assert.doesNotMatch(customer, /DEMO account book/);
  assert.doesNotMatch(dealerDash, /DEMO dealer book/);
  assert.doesNotMatch(pathChrome, /Signed in as/);
});

test("product chrome names the path, not a desk", async () => {
  const pathChrome = await readRel("app/app/path-chrome.tsx");
  const dealerChrome = await readRel("app/dealer/dealer-chrome.tsx");
  const opsChrome = await readRel("app/operations/operations-layout-chrome.tsx");
  const customer = await readRel("app/customer-dashboard.tsx");
  const dealerDash = await readRel("app/dealer-dashboard.tsx");
  const opsDash = await readRel("app/operations-dashboard.tsx");
  const buy = await readRel("app/app/buy/buy-desk.tsx");
  const offers = await readRel("app/offers/page.tsx");
  const account = await readRel("app/app/account/account-desk.tsx");
  const store = await readRel("app/app/store/store-desk.tsx");
  const consign = await readRel("app/dealer/consign/consign-desk.tsx");
  const mission = await readRel("app/operations-mission-control-panels.tsx");

  for (const source of [pathChrome, dealerChrome, customer, dealerDash, opsDash, opsChrome, buy, offers, mission]) {
    assert.doesNotMatch(source, /Open [A-Za-z ]+ desk/);
    assert.doesNotMatch(source, /Owner ops book/);
    assert.doesNotMatch(source, /Dealer desk/);
    assert.doesNotMatch(source, /\$\{title\} desk/);
    assert.doesNotMatch(source, /Desk ·/);
    assert.doesNotMatch(source, /signed-in desk/);
  }
  assert.doesNotMatch(mission, /navy desk/);
  assert.match(mission, /Control room/);
  assert.match(opsChrome, /bookLabel="Control room"/);
  assert.match(opsDash, /bookLabel = dataLabel \?\? "Control room"/);
  assert.match(dealerDash, /commandEyebrow\}>Dealer Portal/);
  assert.doesNotMatch(account, /Vault lots/);
  assert.doesNotMatch(store, /Sealed lots/);
  assert.doesNotMatch(consign, /sealed lots/);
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

test("Share Box and Share Can are parked \u2014 Group Buy and box stay", async () => {
  const landing = await readRel("app/marketing-landing.tsx");
  const desk = await readRel("app/app/group-buy/group-buy-desk.tsx");
  const dash = await readRel("app/customer-dashboard.tsx");
  const glossary = await readRel("docs/GLOSSARY.md");

  for (const source of [landing, desk, dash]) {
    assert.doesNotMatch(source, /Share Box/);
    assert.doesNotMatch(source, /Share Can/);
  }
  assert.match(glossary, /\| Share Box \| Share is the wrong verb/);
  assert.match(glossary, /\| Share Can \| Can is a SKU, not a product word/);
  assert.match(glossary, /The unit is already box/);
  assert.match(glossary, /The path is already Group Buy/);
  assert.doesNotMatch(glossary, /Start a Share Box/);
});

test("sections are Client Portal, Dealer Portal, and Control room", async () => {
  const glossary = await readRel("docs/GLOSSARY.md");
  const client = await readRel("app/client-portal-chrome.tsx");
  const dealer = await readRel("app/dealer/dealer-chrome.tsx");
  const ops = await readRel("app/operations/operations-layout-chrome.tsx");
  const opsDash = await readRel("app/operations-dashboard.tsx");

  assert.match(glossary, /\| Client Portal \| CONSUMER \| \/app \|/);
  assert.match(glossary, /\| Dealer Portal \| DEALER \| \/dealer \|/);
  assert.match(glossary, /\| Control room \| Owner \/ staff \| \/operations \|/);
  assert.match(glossary, /Control room is staff\. It is never a portal/);
  assert.match(client, /Client Portal/);
  assert.match(dealer, /Dealer Portal/);
  assert.match(ops, /portalLabel="Control room"/);
  assert.match(opsDash, /portalLabel="Control room"/);
  assert.doesNotMatch(client, /Control room/);
  assert.doesNotMatch(dealer, /Control room/);
  assert.doesNotMatch(ops, /portalLabel="Operations"/);
});

test("live money stays last and does not block the rest", async () => {
  const glossary = await readRel("docs/GLOSSARY.md");
  const capture = await readRel("lib/central-node/contracts.ts");
  assert.match(glossary, /Live money stays off until the site is fully ready/);
  assert.match(glossary, /That is last/);
  assert.match(glossary, /Do not wait on money to finish/);
  assert.match(capture, /export function stripeProductionCaptureAllowed\(_status\?: ConnectionStatus\): false/);
});

test("client dashboard opens on a next move, not a blank positions sheet", async () => {
  const dash = await readRel("app/customer-dashboard.tsx");
  const dealer = await readRel("app/dealer-dashboard.tsx");
  const css = await readRel("app/customer-dashboard.module.css");
  const buy = await readRel("app/app/buy/buy-desk.tsx");
  assert.match(dash, /Your Vault/);
  assert.doesNotMatch(dash, /Purchase complete/);
  assert.match(buy, /Purchase complete\. The boxes are now in your Vault\./);
  assert.match(dash, /className=\{styles\.command\}/);
  assert.match(dash, /Buy boxes/);
  assert.match(dash, /Release a Flare/);
  assert.match(dash, /Join a roster/);
  assert.match(dash, /Send a Float/);
  assert.doesNotMatch(dash, /Scoop/);
  assert.doesNotMatch(dash, /href="\/app\/buyback"/);
  assert.doesNotMatch(dash, /Buy\. Stack\. Float\./);
  assert.match(dash, /What you can do/);
  assert.doesNotMatch(dash, /Your positions/);
  assert.doesNotMatch(dash, /Then explore/);
  assert.match(dealer, /Signals are open\./);
  assert.doesNotMatch(dealer, /Welcome back/);
  assert.doesNotMatch(dealer, /consign lots/);
  assert.match(css, /\.command \{/);
  assert.match(css, /--copper/);
});
