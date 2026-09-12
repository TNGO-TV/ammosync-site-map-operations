import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  isPortalHost,
  listPortalHosts,
  normalizeHostname,
  portalEntryPathForHost,
  portalMappingForHost,
} from "../lib/portal-hosts.ts";
import {
  isPublicPreviewEnabled,
  publicPreviewRestrictionForRequest,
} from "../lib/public-preview.ts";

const root = new URL("../", import.meta.url);

test("normalizeHostname strips port, case, trailing dot, and forwarded lists", () => {
  assert.equal(normalizeHostname("Clients.AmmoSync.COM."), "clients.ammosync.com");
  assert.equal(normalizeHostname("clients.ammosync.com:443"), "clients.ammosync.com");
  assert.equal(normalizeHostname(" clients.ammosync.com , other"), "clients.ammosync.com");
  assert.equal(normalizeHostname(""), null);
  assert.equal(normalizeHostname(null), null);
  assert.equal(normalizeHostname(undefined), null);
});

test("portal host map: clients first; dealers and operations wired", () => {
  assert.deepEqual(portalMappingForHost("clients.ammosync.com"), {
    kind: "client",
    entryPath: "/app",
  });
  assert.deepEqual(portalMappingForHost("DEALERS.AMMOSYNC.COM"), {
    kind: "dealer",
    entryPath: "/dealer",
  });
  assert.deepEqual(portalMappingForHost("operations.ammosync.com."), {
    kind: "operations",
    entryPath: "/operations",
  });
  assert.equal(portalEntryPathForHost("clients.ammosync.com"), "/app");
  assert.equal(portalEntryPathForHost("dealers.ammosync.com"), "/dealer");
  assert.equal(portalEntryPathForHost("operations.ammosync.com"), "/operations");
  assert.equal(isPortalHost("clients.ammosync.com"), true);
  assert.equal(isPortalHost("ammosync.com"), false);
  assert.equal(isPortalHost("www.ammosync.com"), false);
  assert.equal(isPortalHost("clients.ammosync.co.za"), false);
  assert.equal(isPortalHost("ammosync-site-staging.zenas-capetown.workers.dev"), false);
  assert.deepEqual(
    [...listPortalHosts()].sort(),
    ["clients.ammosync.com", "dealers.ammosync.com", "operations.ammosync.com"],
  );
});

test("portal hosts are never marketing public-preview (even with env mode)", () => {
  const enabled = { AMMOSYNC_PUBLIC_PREVIEW_MODE: "ISOLATED_DEMO" };
  for (const host of [
    "clients.ammosync.com",
    "dealers.ammosync.com",
    "operations.ammosync.com",
  ]) {
    assert.equal(isPublicPreviewEnabled({}, host), false, host);
    assert.equal(isPublicPreviewEnabled(enabled, host), false, `${host} with env`);
    // Without preview isolation, API restriction helper returns null (gates apply later).
    assert.equal(
      publicPreviewRestrictionForRequest(
        new Request(`https://${host}/api/model`, { method: "GET" }),
        enabled,
      ),
      null,
    );
  }
  // Marketing hosts still public-preview.
  assert.equal(isPublicPreviewEnabled({}, "ammosync.com"), true);
  assert.equal(isPublicPreviewEnabled({}, "www.ammosync.com"), true);
  assert.equal(isPublicPreviewEnabled({}, "ammosync.co.za"), true);
  assert.equal(
    isPublicPreviewEnabled({}, "ammosync-site-staging.zenas-capetown.workers.dev"),
    true,
  );
});

test("home and worker redirect portal / into gated entry paths", async () => {
  const page = await readFile(new URL("app/page.tsx", root), "utf8");
  const worker = await readFile(new URL("worker/index.ts", root), "utf8");
  const helpers = await readFile(new URL("lib/portal-hosts.ts", root), "utf8");

  assert.match(helpers, /clients\.ammosync\.com/);
  assert.match(helpers, /dealers\.ammosync\.com/);
  assert.match(helpers, /operations\.ammosync\.com/);
  assert.doesNotMatch(helpers, /clients\.ammosync\.co\.za/);

  assert.match(page, /portalEntryPathForHost/);
  assert.match(page, /redirect\(portalEntry\)/);
  assert.ok(
    page.indexOf("portalEntryPathForHost") < page.indexOf("isPublicPreviewVisitor"),
    "portal redirect must run before MarketingLanding gate",
  );

  assert.match(worker, /portalEntryPathForHost/);
  assert.match(worker, /status:\s*307/);
  assert.match(worker, /location:\s*portalEntry/);
});

test("SITE-IA and staging notes document .com portal hosts + OAuth ADD", async () => {
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );
  const staging = await readFile(new URL("README-STAGING.md", root), "utf8");

  assert.match(ia, /Ops Web M29|M29/);
  assert.match(ia, /clients\.ammosync\.com/);
  assert.match(ia, /dealers\.ammosync\.com/);
  assert.match(ia, /operations\.ammosync\.com/);
  assert.match(ia, /https:\/\/clients\.ammosync\.com\/auth\/callback/);
  assert.match(staging, /https:\/\/clients\.ammosync\.com\/auth\/callback/);
  assert.match(staging, /workers\.dev\/auth\/callback/);
});
