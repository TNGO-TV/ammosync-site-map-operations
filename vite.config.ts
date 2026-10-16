import vinext from "vinext";
import { defineConfig } from "vite";
import { execSync } from "node:child_process";
import { sites } from "./build/sites-vite-plugin";

export default defineConfig(async () => {
  // Keep Wrangler and Miniflare state project-local. These are non-secret tool
  // settings; application environment belongs in ignored `.env*` files.
  process.env.WRANGLER_WRITE_LOGS ??= "false";
  process.env.WRANGLER_LOG_PATH ??= ".wrangler/logs";
  process.env.MINIFLARE_REGISTRY_PATH ??= ".wrangler/registry";

  // Wrangler snapshots its log path while the Cloudflare plugin is imported.
  const { cloudflare } = await import("@cloudflare/vite-plugin");

  // Build-time git SHA for /healthz. AMMOSYNC_GIT_SHA overrides (CI); otherwise read from git at build time.
  let gitSha = (process.env.AMMOSYNC_GIT_SHA ?? "").trim();
  if (!/^[0-9a-f]{40}$/.test(gitSha)) {
    try {
      gitSha = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
    } catch {
      gitSha = "unknown";
    }
  }

  return {
    define: {
      __AMMOSYNC_GIT_SHA__: JSON.stringify(gitSha),
    },
    server: {
      host: "0.0.0.0",
      allowedHosts: ["terminal.local"],
    },
    plugins: [
      vinext(),
      sites(),
      cloudflare({
        viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
        inspectorPort: false,
        // Single source of truth for Worker name + D1/R2 (see wrangler.jsonc).
        // Avoids duplicate DB / RESEARCH_EVIDENCE when wrangler merges
        // dist/server/wrangler.json with the user config at deploy time.
        configPath: "./wrangler.jsonc",
      }),
    ],
  };
});
