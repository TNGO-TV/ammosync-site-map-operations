// Builds batched INSERT SQL files for D1 from the Boston NDJSON export (psql COPY text format).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { licenseNumber, licenseId } from "../src/license.js";
const [input, outDir, period = "2026-09"] = process.argv.slice(2);
const unCopy = s => s.replace(/\\(.)/g, (_, c) => ({ n: "\n", t: "\t", r: "\r", "\\": "\\" })[c] ?? c);
const q = v => v === null || v === undefined || String(v).trim() === "" ? "NULL" : `'${String(v).trim().replace(/'/g, "''")}'`;
const rows = new Map(), problems = {}, byState = {};
for (const line of readFileSync(input, "utf8").split("\n")) {
  if (!line) continue;
  const r = JSON.parse(unCopy(line));
  const st = r.batch.split(" · ")[1];
  const num = licenseNumber(r);
  let id; try { id = licenseId(num); } catch { problems.badNumber = (problems.badNumber ?? 0) + 1; continue; }
  const state = (r.premise_state || st || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(state)) { problems.badState = (problems.badState ?? 0) + 1; continue; }
  if (state !== st) problems.stateMismatch = (problems.stateMismatch ?? 0) + 1;
  if (rows.has(id)) { problems.duplicateId = (problems.duplicateId ?? 0) + 1; continue; }
  rows.set(id, [id, num, r.license_name || r.business_name, r.business_name, r.premise_street || "", r.premise_city || "", state, r.premise_zip || "", r.website]);
  byState[state] = (byState[state] ?? 0) + 1;
}
mkdirSync(outDir, { recursive: true });
const all = [...rows.values()], size = 100; let n = 0;
for (let i = 0; i < all.length; i += size, n++) {
  const values = all.slice(i, i + size).map(v => `(${v.map(q).join(",")},'${period}')`).join(",\n");
  writeFileSync(`${outDir}/batch-${String(n).padStart(4, "0")}.sql`, `INSERT INTO registry_licenses (license_id,license_number,license_name,business_name,premise_street,premise_city,premise_state,premise_zip,website,source_period) VALUES\n${values};\n`);
}
console.log(JSON.stringify({ rows: all.length, files: n, NV: byState.NV, problems }));
