import { spawn } from "node:child_process";
import { extname } from "node:path";

const packageManagerPath = process.env.npm_execpath;
const packageManagerIsJavaScript = packageManagerPath
  ? [".js", ".cjs", ".mjs"].includes(extname(packageManagerPath))
  : false;
const packageManagerCommand = packageManagerIsJavaScript
  ? process.execPath
  : (packageManagerPath ?? (process.platform === "win32" ? "npm.cmd" : "npm"));
const packageManagerPrefix = packageManagerIsJavaScript ? [packageManagerPath] : [];
const checks = ["lint", "typecheck", "test:fast"];

const results = await Promise.all(checks.map((script) => new Promise((resolve) => {
  const child = spawn(packageManagerCommand, [...packageManagerPrefix, "run", script], {
    cwd: process.cwd(),
    env: process.env,
    stdio: "inherit",
  });

  child.once("error", (error) => {
    console.error(`[${script}] ${error.message}`);
    resolve({ script, code: 1 });
  });
  child.once("exit", (code, signal) => {
    if (signal) console.error(`[${script}] stopped by ${signal}`);
    resolve({ script, code: signal ? 1 : (code ?? 1) });
  });
})));

const failures = results.filter(({ code }) => code !== 0);
if (failures.length > 0) {
  console.error(`Failed checks: ${failures.map(({ script }) => script).join(", ")}`);
  process.exitCode = 1;
}
