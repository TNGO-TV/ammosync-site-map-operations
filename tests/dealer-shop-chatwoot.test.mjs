import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  CHATWOOT_BASE_URL,
  CHATWOOT_SDK_SRC,
  buildChatwootShopIdentity,
  chatwootIdentifierHash,
  chatwootWidgetEnabled,
} from "../lib/chatwoot.ts";

const root = new URL("../", import.meta.url);
const readRel = (rel) => readFile(new URL(rel, root), "utf8");
const SECRET = "test-only-not-a-real-key";

test("dealer shell wires Chatwoot Shop Help; operations gets nothing", async () => {
  const shell = await readRel("app/portal-dashboard-shell.tsx");
  const messenger = await readRel("app/chatwoot-shop-messenger.tsx");
  const ops = await readRel("app/operations/operations-layout-chrome.tsx");
  assert.match(shell, /shellKind === "dealer" && accountEmail \? \(\s*<ChatwootShopHelpButton className=\{styles\.intercomHelp\} \/>/);
  assert.match(shell, /shellKind === "dealer" \? \(\s*<ChatwootShopMessenger email=\{accountEmail\} \/>/);
  assert.match(shell, /shellKind === "dealer" \? resetChatwootShop/);
  assert.match(messenger, /data-chatwoot-help="true"/);
  assert.match(messenger, />\s*Help\s*</);
  assert.match(messenger, /hideMessageBubble: true/);
  assert.match(messenger, /if \(!email\) return/);
  assert.match(messenger, /!cfg\.enabled/);
  assert.match(messenger, /setCustomAttributes\(\{ role: CHATWOOT_SHOP_ROLE \}\)/);
  assert.match(messenger, /identifier_hash: cfg\.identifierHash/);
  assert.match(messenger, /\.reset\(\)/);
  assert.doesNotMatch(messenger, /CHATWOOT_HMAC|CONSUMER/);
  assert.doesNotMatch(ops, /Chatwoot|chat\.ammosync/);
  assert.equal(CHATWOOT_SDK_SRC, `${CHATWOOT_BASE_URL}/packs/js/sdk.js`);
});

test("no Chatwoot on marketing, operations, or Client /app", async () => {
  for (const rel of [
    "app/layout.tsx", "app/marketing-landing.tsx", "app/marketing-chrome.tsx",
    "app/offers/page.tsx", "app/news/page.tsx", "app/client-portal-chrome.tsx",
    "app/operations/operations-layout-chrome.tsx",
  ]) {
    assert.doesNotMatch(await readRel(rel), /Chatwoot|chat\.ammosync/i, rel);
  }
  assert.match(await readRel("app/client-portal-chrome.tsx"), /audience="CONSUMER"/);
});

test("flag is off by default and only exact 'true' enables", () => {
  assert.equal(chatwootWidgetEnabled({}), false);
  assert.equal(chatwootWidgetEnabled({ CHATWOOT_WIDGET_ENABLED: "false" }), false);
  assert.equal(chatwootWidgetEnabled({ CHATWOOT_WIDGET_ENABLED: "1" }), false);
  assert.equal(chatwootWidgetEnabled({ CHATWOOT_WIDGET_ENABLED: "true" }), true);
});

test("identity payload: off → disabled, on without secret → fail closed", async () => {
  const session = { identifier: "member-123" };
  assert.deepEqual(await buildChatwootShopIdentity({ CHATWOOT_HMAC_SHOP: SECRET, CHATWOOT_WEBSITE_TOKEN_SHOP: "tok" }, session), { enabled: false });
  await assert.rejects(buildChatwootShopIdentity({ CHATWOOT_WIDGET_ENABLED: "true", CHATWOOT_WEBSITE_TOKEN_SHOP: "tok" }, session), /MISCONFIGURED/);
  await assert.rejects(buildChatwootShopIdentity({ CHATWOOT_WIDGET_ENABLED: "true", CHATWOOT_HMAC_SHOP: SECRET }, session), /MISCONFIGURED/);
  await assert.rejects(chatwootIdentifierHash("", "x"), /MISSING/);
});

test("identifier_hash = hex(HMAC_SHA256(secret, identifier)), role DEALER, secret never returned", async () => {
  const env = { CHATWOOT_WIDGET_ENABLED: "true", CHATWOOT_HMAC_SHOP: SECRET, CHATWOOT_WEBSITE_TOKEN_SHOP: "tok" };
  const out = await buildChatwootShopIdentity(env, { identifier: "member-123" });
  assert.equal(out.identifierHash, createHmac("sha256", SECRET).update("member-123").digest("hex"));
  assert.equal(out.role, "DEALER");
  assert.equal(out.websiteToken, "tok");
  assert.doesNotMatch(JSON.stringify(out), new RegExp(SECRET));
  // A real key from the box (local only) also round-trips.
  if (process.env.CHATWOOT_HMAC_SHOP) {
    const real = await chatwootIdentifierHash(process.env.CHATWOOT_HMAC_SHOP, "member-123");
    assert.equal(real, createHmac("sha256", process.env.CHATWOOT_HMAC_SHOP).update("member-123").digest("hex"));
  }
});

test("identity route binds session, requires dealer + same-origin, no client id", async () => {
  const route = await readRel("app/api/dealer/chatwoot-identity/route.ts");
  assert.match(route, /requireSameOriginJson\(request\)/);
  assert.match(route, /requireDealerClaimActor\(\)/);
  assert.match(route, /identifier: String\(actor\.member\.id\)/);
  assert.doesNotMatch(route, /request\.json|body\./);
  assert.match(route, /"Misconfigured"/);
  assert.match(route, /jsonResponse/); // private, no-store
});

test("docs: dealer Intercom parked, env names only, money off", async () => {
  const intercom = await readRel("docs/INTERCOM.md");
  const chatwoot = await readRel("docs/CHATWOOT.md");
  assert.match(intercom, /DEALER PARKED/);
  assert.match(intercom, /docs\/CHATWOOT\.md/);
  for (const name of ["CHATWOOT_WIDGET_ENABLED", "CHATWOOT_WEBSITE_TOKEN_SHOP", "CHATWOOT_HMAC_SHOP"]) assert.match(chatwoot, new RegExp(name));
  assert.match(chatwoot, /Thread 1/);
  assert.match(chatwoot, /OFF by default/);
  const shell = await readRel("app/portal-dashboard-shell.tsx");
  assert.match(shell, /PRODUCTION capture stays off/);
});
