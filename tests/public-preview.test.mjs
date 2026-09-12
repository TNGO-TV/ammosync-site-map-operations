import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  isPublicPreviewEnabled,
  isPublicPreviewOwnerEmail,
  publicPreviewRestrictionForRequest,
} from "../lib/public-preview.ts";

const root = new URL("../", import.meta.url);
const enabled = { AMMOSYNC_PUBLIC_PREVIEW_MODE: "ISOLATED_DEMO" };

test("public preview is explicit and preserves the owner bypass", () => {
  assert.equal(isPublicPreviewEnabled({}), false);
  assert.equal(isPublicPreviewEnabled({}, "ammosync.co.za"), true);
  assert.equal(isPublicPreviewEnabled({}, "www.ammosync.co.za"), true);
  assert.equal(isPublicPreviewEnabled({}, "ammosync.com"), true);
  assert.equal(isPublicPreviewEnabled({}, "www.ammosync.com"), true);
  assert.equal(isPublicPreviewEnabled({}, "AMMOSYNC.COM."), true);
  assert.equal(isPublicPreviewEnabled({}, "localhost"), false);
  assert.equal(
    isPublicPreviewEnabled({}, "ammosync-site-staging.zenas-capetown.workers.dev"),
    true,
  );
  assert.equal(isPublicPreviewEnabled({}, "other.workers.dev"), false);
  assert.equal(isPublicPreviewEnabled({ AMMOSYNC_PUBLIC_PREVIEW_MODE: "isolated_demo" }), true);
  assert.equal(isPublicPreviewOwnerEmail(" ZENAS.CAPETOWN@GMAIL.COM "), true);

  const ownerRequest = new Request("https://ammosync.co.za/api/model", {
    headers: { "oai-authenticated-user-email": "zenas.capetown@gmail.com" },
  });
  assert.equal(publicPreviewRestrictionForRequest(ownerRequest, enabled), null);
});

test("public visitors can load pages but cannot reach any API or server write", () => {
  const page = new Request("https://ammosync.co.za/", { method: "GET" });
  const asset = new Request("https://ammosync.co.za/ammosync-mark.svg", { method: "HEAD" });
  assert.equal(publicPreviewRestrictionForRequest(page, enabled), null);
  assert.equal(publicPreviewRestrictionForRequest(asset, enabled), null);

  for (const [method, path] of [
    ["GET", "/api/model"],
    ["GET", "/api%2Fmodel"],
    ["GET", "/%2561pi%252Fmodel"],
    ["GET", "/%252561pi%25252Fmodel"],
    ["GET", "/api/review"],
    ["GET", "/api/orders/example"],
    ["POST", "/api/quotes"],
    ["POST", "/api/exchange/trades"],
    ["POST", "/api/integrations/webhooks/provider"],
    ["PUT", "/api/features/example/vote"],
    ["POST", "/"],
  ]) {
    const restriction = publicPreviewRestrictionForRequest(
      new Request(`https://ammosync.co.za${path}`, { method }),
      enabled,
    );
    assert.equal(restriction?.status, 403, `${method} ${path} must be isolated`);
    assert.equal(restriction?.code, "PUBLIC_PREVIEW_ISOLATED");
  }
});

test("public experience is browser-session-only and covers the full private trade circle", async () => {
  const component = await readFile(new URL("app/public-demo-experience.tsx", root), "utf8");
  const page = await readFile(new URL("app/page.tsx", root), "utf8");
  const worker = await readFile(new URL("worker/index.ts", root), "utf8");
  const review = await readFile(new URL("lib/review.ts", root), "utf8");

  assert.match(page, /isPublicPreviewVisitor/);
  assert.match(page, /getOwnerUser/);
  assert.ok(
    page.indexOf("if (isPublicPreviewVisitor") <
      page.indexOf("signedInUser ?? await requireOwnerUser"),
  );
  // M3: anonymous / uses MarketingLanding; PublicDemoExperience remains in-repo unused by /.
  assert.match(page, /MarketingLanding/);
  assert.doesNotMatch(page, /PublicDemoExperience/);
  assert.match(worker, /publicPreviewRestrictionForRequest/);
  assert.match(review, /PUBLIC_PREVIEW_ISOLATED/);

  assert.match(component, /sessionStorage/);
  assert.match(component, /restored\.stage >= 9 && !restored\.settlementId/);
  assert.doesNotMatch(component, /fetch\s*\(/);
  assert.match(component, /Buy ammo smarter/);
  assert.match(component, /PUBLIC PRODUCT PREVIEW · MOBILE APP IN DEVELOPMENT/);
  assert.doesNotMatch(component, /unoptimized/);
  assert.match(component, /Offers are ranked by price and availability—not advertising spend/);
  assert.match(component, /Committed boxes—not a fixed number of people/);
  assert.match(component, /Mobile app coming/);
  assert.ok(
    component.indexOf("Buy ammo smarter") < component.indexOf("DUMMY TRANSACTION"),
    "the consumer value must appear before the technical demo warning",
  );
  assert.doesNotMatch(component, /App Store|Google Play|Download the app/);
  assert.match(component, /DUMMY TRANSACTION/);
  assert.match(component, /NO REAL MONEY/);
  assert.match(component, /NO INVENTORY MOVE/);
  assert.match(component, /Private to each other/);
  assert.match(component, /Verified by AmmoSync/);
  assert.match(component, /Better offers available/);
  assert.match(component, /Great opportunity/);
  assert.match(component, /Within market price/);
  assert.match(component, /Private Counterparty Trade/);
  assert.match(component, /No meetup, direct shipment, messaging channel or exchange of private details/);
  assert.match(component, /COMMISSION_BPS = 300/);
  assert.match(component, /Self-trade guard/);
  assert.match(component, /reservation was released in full/);
  assert.match(component, /Full circle complete/);
  assert.match(component, /Reset and run another dummy transaction/);
});


test("only explicit dealer directory and claim routes cross the public demo gate", () => {
  for (const [method, path] of [["GET", "/api/dealer-map"], ["POST", "/api/dealer-map/claim"], ["GET", "/api/dealer-map/claim"]]) {
    assert.equal(publicPreviewRestrictionForRequest(new Request("https://ammosync.co.za" + path, { method }), {}), null);
  }
  for (const [method, path] of [["POST", "/api/dealer-map"], ["GET", "/api/dealer-map/manage"], ["GET", "/api/dealer-map/claims"], ["POST", "/api/dealer-map/claims"], ["POST", "/api/dealer-map/manage"], ["GET", "/api/tervory/registry"], ["GET", "/api/commerce/model"], ["GET", "/api/dealer-map/"], ["GET", "/api/%64ealer-map"]]) {
    assert.equal(publicPreviewRestrictionForRequest(new Request("https://ammosync.co.za" + path, { method }), {})?.status, 403);
  }
});


test("staging workers.dev is public-preview without env binding", () => {
  const page = new Request("https://ammosync-site-staging.zenas-capetown.workers.dev/", { method: "GET" });
  assert.equal(publicPreviewRestrictionForRequest(page, {}), null);
  const api = new Request("https://ammosync-site-staging.zenas-capetown.workers.dev/api/model", { method: "GET" });
  assert.equal(publicPreviewRestrictionForRequest(api, {})?.code, "PUBLIC_PREVIEW_ISOLATED");
});

test("ammosync.com apex and www are public-preview without env binding", () => {
  for (const host of ["ammosync.com", "www.ammosync.com"]) {
    const page = new Request(`https://${host}/`, { method: "GET" });
    assert.equal(publicPreviewRestrictionForRequest(page, {}), null);
    const api = new Request(`https://${host}/api/model`, { method: "GET" });
    assert.equal(publicPreviewRestrictionForRequest(api, {})?.code, "PUBLIC_PREVIEW_ISOLATED");
  }
});

test("portal hosts are excluded from marketing public-preview allowlist", () => {
  const enabled = { AMMOSYNC_PUBLIC_PREVIEW_MODE: "ISOLATED_DEMO" };
  for (const host of ["clients.ammosync.com", "dealers.ammosync.com", "operations.ammosync.com"]) {
    assert.equal(isPublicPreviewEnabled({}, host), false);
    assert.equal(isPublicPreviewEnabled(enabled, host), false);
  }
  // Marketing hosts remain allowlisted.
  assert.equal(isPublicPreviewEnabled({}, "ammosync.com"), true);
  assert.equal(isPublicPreviewEnabled({}, "www.ammosync.com"), true);
});
