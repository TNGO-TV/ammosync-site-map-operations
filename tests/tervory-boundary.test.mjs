import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { extname, join } from "node:path";
import test from "node:test";
import { TERVORY_ENRICHMENT_STATES } from "../lib/tervory/contracts.ts";

function filesBelow(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? filesBelow(path) : [path];
  });
}

test("Tervory is an isolated six-state implementation boundary", () => {
  assert.deepEqual(TERVORY_ENRICHMENT_STATES, ["AZ", "NV", "TX", "GA", "FL", "CA"]);
  const roots = [
    fileURLToPath(new URL("../lib/tervory", import.meta.url)),
    fileURLToPath(new URL("../app/api/tervory", import.meta.url)),
    fileURLToPath(new URL("../app/tervory", import.meta.url)),
  ];
  const forbidden = [/market[-_ ]lab/iu, /owner[-_]research/iu, /lib\/market/iu];
  for (const file of roots.flatMap(filesBelow).filter((path) => [".ts", ".tsx", ".css"].includes(extname(path)))) {
    const source = readFileSync(file, "utf8");
    for (const pattern of forbidden) assert.doesNotMatch(source, pattern, `${file} crossed the Tervory boundary`);
  }
});

test("AmmoSync owner navigation links directly to the Tervory route", () => {
  const workingModel = readFileSync(new URL("../app/working-model.tsx", import.meta.url), "utf8");
  assert.match(workingModel, /<Link href="\/tervory">Tervory<\/Link>/u);
  assert.match(workingModel, /<Link href="\/tervory"><span>T<\/span>Tervory<\/Link>/u);
});

test("the uploaded August source register records six clean independent state controls", () => {
  const register = JSON.parse(readFileSync(new URL("../docs/tervory/2026-08-source-register.json", import.meta.url), "utf8"));
  assert.equal(register.nationalSource.recordCount, 77150);
  assert.equal(register.nationalSource.rejectedRecords, 0);
  assert.equal(register.nationalSource.duplicateRecords, 0);
  assert.deepEqual(register.stateControls.map((item) => item.stateCode), ["AZ", "NV", "TX", "GA", "FL", "CA"]);
  assert.ok(register.stateControls.every((item) => item.status === "CLEAN" && item.recordCount === item.matchedRecords));
  assert.deepEqual(register.historicalEvidence.map((item) => [item.sourcePeriod, item.stateCode]), [["2026-01", "AZ"]]);
});
