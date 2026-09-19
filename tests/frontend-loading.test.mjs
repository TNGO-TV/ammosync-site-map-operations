import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("authenticated feature surfaces are split behind lazy boundaries", () => {
  const source = readFileSync(new URL("app/working-model.tsx", root), "utf8");
  const deferredModules = [
    "account-wallet",
    "commercial-modules",
    "norma-intelligence",
    "operations-console",
    "shadow-market-lab",
    "vault-exchange",
  ];

  assert.match(source, /import \{ CustomerDashboard \} from "@\/app\/customer-dashboard"/);
  for (const moduleName of deferredModules) {
    assert.match(source, new RegExp(`lazy\\(\\(\\) => import\\("@/app/${moduleName}"\\)`));
  }
  assert.match(source, /<Suspense fallback=\{<DeferredViewFallback \/>\}>/);
});

test("the public hero bypasses the broken vinext image optimizer", () => {
  const source = readFileSync(new URL("app/public-demo-experience.tsx", root), "utf8");
  const hero = source.match(/<Image[^>]*src=\{heroImage\}[^>]*\/>/);

  assert.ok(hero, "public hero image must remain present");
  assert.match(source, /import heroImage from "\.\.\/public\/ammosync-home-hero\.png"/);
  assert.match(hero[0], /priority/);
  assert.match(hero[0], /sizes=/);
  assert.match(hero[0], /unoptimized/);
  assert.doesNotMatch(hero[0], /\bfill\b/);
});
