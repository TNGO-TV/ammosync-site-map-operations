import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("SITE-IA mentions M16 / shell freeze / Live now / Coming next", async () => {
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );

  assert.match(ia, /Ops Web M16|M16 shell freeze|Ops Web M17|Ops Web M18|Ops Web M19|Ops Web M20|Ops Web M21|Ops Web M22|M22 build freeze|Ops Web M23|M23 pages-first/i);
  assert.match(ia, /shell freeze|M16→M17|M17→M18|M18→M19|M19→M20|M20→M21|M21→M22|M22→M23|stock-request|questionnaire|POS read-only|dealer hub|consumer hub|build freeze|pages-first/i);
  assert.match(ia, /Live now/);
  assert.match(ia, /Coming next/);
  assert.match(ia, /no new product pages|exactly one new dealer first-path|build freeze for Jonathan edit|pages-first polish|no new routes/i);
  assert.match(ia, /engines stay on VPS/i);

  // Frozen inventory covers public / consumer / dealer / owner shells
  // (M17–M19 add intentional post-freeze dealer first-paths; M20 consolidates /dealer hub; M21 consolidates /app hub; M22 freezes map for Jonathan edit; M23 pages-first polish)
  assert.match(ia, /\/dealers/);
  assert.match(ia, /\/app\/buy/);
  assert.match(ia, /\/app\/store/);
  assert.match(ia, /\/dealer\/group-buy/);
  assert.match(ia, /\/dealer-map\/claim/);
  assert.match(ia, /\/operations/);
  assert.match(ia, /Working Model/);
  assert.match(ia, /requireAudienceAccess|Google identity session/);
});

test("smoke script exists and lists key routes", async () => {
  const rel = "scripts/staging-anonymous-smoke.mjs";
  await access(new URL(rel, root));
  const smoke = await readFile(new URL(rel, root), "utf8");

  assert.match(smoke, /STAGING_BASE_URL/);
  assert.match(smoke, /ammosync-site-staging\.zenas-capetown\.workers\.dev/);
  assert.match(smoke, /redirect:\s*["']manual["']/);

  for (const path of [
    "/",
    "/dealers",
    "/assets",
    "/dealer-map",
    "/app",
    "/app/buy",
    "/app/group-buy",
    "/app/trade",
    "/app/buyback",
    "/app/deliver",
    "/app/store",
    "/dealer",
    "/dealer/tiers",
    "/dealer/questionnaire",
    "/dealer/pos",
    "/dealer/group-buy",
    "/dealer/requests",
    "/dealer-map/claim",
    "/operations",
    "/auth/sign-in",
    "/auth/sign-in/google",
    "/join",
  ]) {
    assert.match(smoke, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  assert.match(smoke, /accounts\.google\.com/);
  assert.match(smoke, /process\.exit\(1\)/);
});

test("package.json exposes smoke:staging", async () => {
  const pkg = JSON.parse(
    await readFile(new URL("package.json", root), "utf8"),
  );
  assert.equal(
    pkg.scripts["smoke:staging"],
    "node scripts/staging-anonymous-smoke.mjs",
  );
});
