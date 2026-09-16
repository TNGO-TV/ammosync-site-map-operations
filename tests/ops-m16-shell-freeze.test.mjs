import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { assertConsumerHomeDesks, assertDealerHubDesks, readRel } from "./ops-desk-pages.mjs";

const root = new URL("../", import.meta.url);

test("smoke script exists and lists live desk routes", async () => {
  const rel = "scripts/staging-anonymous-smoke.mjs";
  await access(new URL(rel, root));
  const smoke = await readFile(new URL(rel, root), "utf8");
  assert.match(smoke, /STAGING_BASE_URL/);
  for (const path of [
    "/",
    "/dealers",
    "/app",
    "/app/buy",
    "/app/group-buy",
    "/app/trade",
    "/app/buyback",
    "/app/deliver",
    "/dealer",
    "/dealer/group-buy",
    "/dealer-map/claim",
    "/operations",
  ]) {
    assert.match(smoke, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("package.json exposes smoke:staging", async () => {
  const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
  assert.equal(pkg.scripts["smoke:staging"], "node scripts/staging-anonymous-smoke.mjs");
});

test("hubs list the live desks", async () => {
  await assertConsumerHomeDesks();
  await assertDealerHubDesks();
  const vault = await readRel("app/app/vault/page.tsx");
  assert.match(vault, /StoreDesk/);
});
