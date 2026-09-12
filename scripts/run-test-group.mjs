import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const testsDirectory = join(projectRoot, "tests");
const artifactTest = "rendered-html.test.mjs";
const group = process.argv[2] ?? "fast";

const allTests = (await readdir(testsDirectory))
  .filter((name) => name.endsWith(".test.mjs"))
  .sort();

const groups = {
  all: allTests,
  artifact: allTests.filter((name) => name === artifactTest),
  fast: allTests.filter((name) => name !== artifactTest),
};

const selectedTests = groups[group];
if (!selectedTests) {
  console.error(`Unknown test group: ${group}`);
  process.exitCode = 2;
} else if (selectedTests.length === 0) {
  console.error(`No tests found for group: ${group}`);
  process.exitCode = 2;
} else {
  const child = spawn(
    process.execPath,
    [
      "--experimental-strip-types",
      "--test",
      "--test-concurrency=4",
      ...selectedTests.map((name) => join(testsDirectory, name)),
    ],
    {
      cwd: projectRoot,
      env: process.env,
      stdio: "inherit",
    },
  );

  child.once("error", (error) => {
    console.error(error);
    process.exitCode = 1;
  });
  child.once("exit", (code, signal) => {
    if (signal) {
      console.error(`Test runner stopped by ${signal}`);
      process.exitCode = 1;
      return;
    }
    process.exitCode = code ?? 1;
  });
}
