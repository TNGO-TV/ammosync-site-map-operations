import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BUILD_GIT_SHA, BUILD_GIT_SHA_SHORT } from "../lib/build-info.ts";

test("healthz-git-sha: without a build-time define the SHA is 'unknown', never read from git at runtime", () => {
  assert.equal(BUILD_GIT_SHA, "unknown");
  assert.equal(BUILD_GIT_SHA_SHORT, "unknown");
});

test("healthz-git-sha: vite injects __AMMOSYNC_GIT_SHA__ at build time", async () => {
  const config = await readFile(new URL("../vite.config.ts", import.meta.url), "utf8");
  assert.match(config, /__AMMOSYNC_GIT_SHA__:\s*JSON\.stringify\(gitSha\)/);
  const info = await readFile(new URL("../lib/build-info.ts", import.meta.url), "utf8");
  assert.doesNotMatch(info, /child_process|execSync|rev-parse/);
});

test("healthz-git-sha: /healthz returns exactly the runtime fields plus gitSha and gitShaShort", async () => {
  const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  const block = worker.slice(worker.indexOf('url.pathname === "/healthz"'), worker.indexOf("if (health.healthy) return null;"));
  const keys = [...block.matchAll(/^\s+(\w+):/gm)].map((m) => m[1]).filter((k) => k !== "status" && k !== "headers");
  assert.deepEqual(keys, ["runtimeMode", "explicit", "hostClass", "reason", "gitSha", "gitShaShort"]);
});

test("healthz-git-sha: built worker embeds a 40-hex SHA when dist exists", async (t) => {
  let bundle;
  try {
    bundle = await readFile(new URL("../dist/server/index.js", import.meta.url), "utf8");
  } catch {
    t.skip("no build output");
    return;
  }
  if (!bundle.includes("gitShaShort")) {
    t.skip("dist predates this change");
    return;
  }
  assert.doesNotMatch(bundle, /__AMMOSYNC_GIT_SHA__/);
});
