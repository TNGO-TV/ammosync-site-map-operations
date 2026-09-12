import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("layout loads Google Fonts Inter stylesheet + preconnects", async () => {
  const layout = await readFile(new URL("app/layout.tsx", root), "utf8");
  assert.match(layout, /fonts\.googleapis\.com/);
  assert.match(layout, /family=Inter:wght@400;500;600;700;800/);
  assert.match(layout, /rel=["']preconnect["']/);
  assert.match(layout, /fonts\.gstatic\.com/);
  assert.match(layout, /crossOrigin=["']anonymous["']/);
  assert.match(layout, /const siteUrl = "https:\/\/ammosync\.com"/);
});

test("globals.css still declares font-family Inter", async () => {
  const css = await readFile(new URL("app/globals.css", root), "utf8");
  assert.match(css, /font-family:\s*Inter/);
});

test("wrangler.jsonc declares cron trigger; bindings/account unchanged", async () => {
  const wrangler = await readFile(new URL("wrangler.jsonc", root), "utf8");
  assert.match(wrangler, /"triggers"\s*:\s*\{\s*"crons"\s*:\s*\[\s*"\* \* \* \* \*"/);
  assert.match(wrangler, /"name": "ammosync-site-staging"/);
  assert.match(wrangler, /"main": "worker\/index\.ts"/);
  assert.match(wrangler, /"workers_dev": true/);
  assert.match(wrangler, /d7000a5708fdeb67be6e21ee40e9105e/);
  assert.match(wrangler, /"binding": "DB"/);
  assert.match(wrangler, /"binding": "RESEARCH_EVIDENCE"/);
});

test("portal-hosts mappings unchanged (.com clients/dealers/operations)", async () => {
  const helpers = await readFile(new URL("lib/portal-hosts.ts", root), "utf8");
  assert.match(helpers, /clients\.ammosync\.com/);
  assert.match(helpers, /dealers\.ammosync\.com/);
  assert.match(helpers, /operations\.ammosync\.com/);
  assert.doesNotMatch(helpers, /clients\.ammosync\.co\.za/);
});

test("SITE-IA / README-STAGING / smoke mention M35", async () => {
  await access(new URL("docs/coordination/SITE-IA-20260912.md", root));
  const ia = await readFile(
    new URL("docs/coordination/SITE-IA-20260912.md", root),
    "utf8",
  );
  const staging = await readFile(new URL("README-STAGING.md", root), "utf8");
  const smoke = await readFile(
    new URL("scripts/staging-anonymous-smoke.mjs", root),
    "utf8",
  );

  assert.match(ia, /Ops Web M35|M35/);
  assert.match(ia, /M34→M35/);
  assert.match(ia, /Inter|Google Fonts|cron/i);
  assert.match(ia, /OAuth|callback/i);
  assert.match(ia, /No Turnstile|no Turnstile/i);

  assert.match(staging, /M35/);
  assert.match(staging, /Inter|cron|triggers/i);
  assert.match(staging, /OAuth|redirect URI/i);

  assert.match(smoke, /Ops Web M35/);
  for (const path of ["/", "/dealers", "/app", "/dealer", "/operations", "/join"]) {
    assert.match(smoke, new RegExp(path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
});

test("M35 touched code files have no payment/Turnstile/Tunnel wiring", async () => {
  for (const rel of ["app/layout.tsx", "app/globals.css", "wrangler.jsonc"]) {
    const src = await readFile(new URL(rel, root), "utf8");
    assert.doesNotMatch(
      src,
      /stripe|paymentIntent|turnstile|cloudflare.?tunnel|openPOS|squareSDK|ALTER TABLE/i,
      rel,
    );
  }
});
