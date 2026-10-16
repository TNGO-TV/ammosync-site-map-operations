import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {
  assertSimulatedMoneyMovementAllowed,
  evaluateIntegrationReadiness,
  parseRuntimeMode,
  resolveRuntimeMode,
  resolveRuntimeModeOrBlocked,
  runtimeModeHealth,
} from "../lib/integrations/readiness.ts";
import { runtimeBannerCopy } from "../lib/runtime-banner-copy.ts";
import { stripeProductionCaptureAllowed } from "../lib/central-node/contracts.ts";

const PRODUCTION_HOSTS = ["ammosync.com", "www.ammosync.com", "clients.ammosync.com", "dealers.ammosync.com", "operations.ammosync.com"];
const NON_PRODUCTION_HOSTS = ["ammosync-site-staging.zenas-capetown.workers.dev", "localhost", "127.0.0.1"];
const MODES = [undefined, "", "DEMO", "PILOT", "PRODUCTION", "production", "Production", " PILOT ", "PILOTX", "demo"];

for (const host of PRODUCTION_HOSTS) {
  for (const raw of MODES) {
    test(`live-runtime-mode-explicit: ${host} with ${JSON.stringify(raw)}`, () => {
      const env = raw === undefined ? {} : { AMMOSYNC_RUNTIME_MODE: raw };
      const resolved = resolveRuntimeModeOrBlocked(env, { host });
      assert.notEqual(resolved, "DEMO", "DEMO is never allowed on production hosts");
      const expected = raw?.trim() === "PILOT" ? "PILOT" : raw?.trim() === "PRODUCTION" ? "PRODUCTION" : "LIVE_BLOCKED";
      assert.equal(resolved, expected);
      if (expected === "LIVE_BLOCKED") {
        assert.throws(() => resolveRuntimeMode(env, { host }), { code: "RUNTIME_MODE_NOT_EXPLICIT" });
        assert.equal(runtimeModeHealth(env, { host }).healthy, false);
      } else {
        assert.equal(runtimeModeHealth(env, { host }).healthy, true);
      }
      assert.throws(() => assertSimulatedMoneyMovementAllowed(env, { host }));
      assert.equal(evaluateIntegrationReadiness(env, { host }).externalWritesEnabled, false);
      const copy = runtimeBannerCopy(resolved, true);
      if (copy) assert.doesNotMatch(copy.text, /demo/i, "no 'demo' copy on production hosts");
    });
  }
}

for (const host of NON_PRODUCTION_HOSTS) {
  test(`live-runtime-mode-explicit: ${host} allows only explicit DEMO`, () => {
    assert.equal(resolveRuntimeMode({ AMMOSYNC_RUNTIME_MODE: "DEMO" }, { host }), "DEMO");
    assert.doesNotThrow(() => assertSimulatedMoneyMovementAllowed({ AMMOSYNC_RUNTIME_MODE: "DEMO" }, { host }));
    assert.throws(() => assertSimulatedMoneyMovementAllowed({}, { host }), { code: "RUNTIME_MODE_NOT_EXPLICIT" });
    assert.equal(resolveRuntimeModeOrBlocked({}, { host }), "LIVE_BLOCKED");
    assert.equal(parseRuntimeMode({ AMMOSYNC_RUNTIME_MODE: "production" }, { host }).reason, "RUNTIME_MODE_INVALID");
  });
}

test("live-runtime-mode-explicit: WORKER_NAME=ammosync-site forces production class with no host", () => {
  const env = { WORKER_NAME: "ammosync-site", AMMOSYNC_RUNTIME_MODE: "DEMO" };
  assert.equal(resolveRuntimeModeOrBlocked(env), "LIVE_BLOCKED");
  assert.equal(parseRuntimeMode(env).reason, "RUNTIME_MODE_DEMO_REFUSED");
  assert.equal(runtimeModeHealth(env).hostClass, "production");
  assert.equal(resolveRuntimeModeOrBlocked({ WORKER_NAME: "ammosync-site", AMMOSYNC_RUNTIME_MODE: "PRODUCTION" }), "PRODUCTION");
});

test("live-runtime-mode-explicit: healthz shape on production host with var unset", () => {
  const health = runtimeModeHealth({}, { host: "ammosync.com" });
  assert.deepEqual(
    { runtimeMode: health.runtimeMode, explicit: health.explicit, hostClass: health.hostClass, healthy: health.healthy },
    { runtimeMode: "LIVE_BLOCKED", explicit: false, hostClass: "production", healthy: false },
  );
});

test("live-runtime-mode-explicit: wrangler env.production sets PRODUCTION, WORKER_NAME and observability", async () => {
  const text = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  const config = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
  assert.equal(config.env.production.vars.AMMOSYNC_RUNTIME_MODE, "PRODUCTION");
  assert.equal(config.env.production.vars.WORKER_NAME, "ammosync-site");
  assert.equal(config.env.production.observability.enabled, true);
  assert.equal(config.vars.AMMOSYNC_RUNTIME_MODE, "DEMO");
});

test("live-runtime-mode-explicit: no file outside readiness.ts reads AMMOSYNC_RUNTIME_MODE", async () => {
  const root = new URL("..", import.meta.url).pathname;
  const offenders = [];
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) {
        const src = await readFile(full, "utf8");
        if (/\.AMMOSYNC_RUNTIME_MODE\b|\["AMMOSYNC_RUNTIME_MODE"\]/.test(src)) offenders.push(path.relative(root, full));
      }
    }
  }
  for (const dir of ["app", "lib", "worker"]) await walk(path.join(root, dir));
  assert.deepEqual(offenders.filter((f) => f !== path.join("lib", "integrations", "readiness.ts")), []);
});

test("live-runtime-mode-explicit: banner copy per mode", () => {
  assert.equal(runtimeBannerCopy("PRODUCTION", true), null);
  assert.equal(runtimeBannerCopy("PILOT", true).text, "Payments locked: no money moves yet");
  assert.equal(runtimeBannerCopy("LIVE_BLOCKED", true).text, "Configuration error: transactions disabled");
  assert.equal(runtimeBannerCopy("DEMO", true).text, "Configuration error: transactions disabled");
  assert.match(runtimeBannerCopy("DEMO", false).text, /^Demo:/);
});

test("live-capture-lock: stripeProductionCaptureAllowed() is false in every mode", () => {
  assert.equal(stripeProductionCaptureAllowed(), false);
});
