import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readRel(rel) {
  return readFile(new URL(rel, root), "utf8");
}

test("Intercom Messenger is signed-in only and splits CONSUMER from DEALER", async () => {
  const messenger = await readRel("app/intercom-messenger.tsx");
  const clientChrome = await readRel("app/client-portal-chrome.tsx");
  const dealerChrome = await readRel("app/dealer/dealer-chrome.tsx");
  const portalShell = await readRel("app/portal-dashboard-shell.tsx");
  const opsChrome = await readRel("app/operations/operations-layout-chrome.tsx");
  const landing = await readRel("app/marketing-landing.tsx");
  const marketing = await readRel("app/marketing-chrome.tsx");
  const layout = await readRel("app/layout.tsx");
  const offers = await readRel("app/offers/page.tsx");
  const news = await readRel("app/news/page.tsx");
  const glossary = await readRel("docs/GLOSSARY.md");
  const intercom = await readRel("lib/intercom.ts");

  assert.match(intercom, /ma1583j3/);
  assert.match(intercom, /hide_default_launcher/);
  assert.match(intercom, /data-intercom-help/);
  assert.match(messenger, /audience: IntercomAudience/);
  assert.match(messenger, /data-intercom-audience=\{audience\}/);
  assert.match(messenger, /data-intercom-help/);
  assert.match(messenger, /current\("show"\)/);
  assert.match(messenger, /if \(!email\) return/);
  assert.match(clientChrome, /IntercomMessenger/);
  assert.match(clientChrome, /IntercomHelpButton/);
  assert.match(clientChrome, /audience="CONSUMER"/);
  assert.match(dealerChrome, /PortalDashboardShell/);
  // Dealer Intercom is parked; dealer Help is Chatwoot Shop (docs/CHATWOOT.md).
  assert.match(portalShell, /shellKind === "dealer"/);
  assert.doesNotMatch(portalShell, /IntercomMessenger|IntercomHelpButton/);
  assert.match(portalShell, /ChatwootShopHelpButton/);
  assert.doesNotMatch(opsChrome, /IntercomMessenger/);
  assert.doesNotMatch(landing, /Intercom|widget\.intercom/);
  assert.doesNotMatch(marketing, /Intercom|widget\.intercom/);
  assert.doesNotMatch(layout, /Intercom|widget\.intercom/);
  assert.doesNotMatch(offers, /Intercom|widget\.intercom/);
  assert.doesNotMatch(news, /Intercom|widget\.intercom/);
  assert.match(glossary, /Messenger boots only on signed-in/);
  assert.match(glossary, /Fin stays off/);
});
