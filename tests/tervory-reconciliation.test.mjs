import assert from "node:assert/strict";
import test from "node:test";
import {
  reconcileTervoryStateRecords,
  tervoryAccountingBalances,
} from "../lib/tervory/reconciliation.ts";

const a = { licenseId: "lic-a", licenseNumber: "9-86-001-01-7L-00001", licenseType: "01", canonicalSha256: "a".repeat(64) };
const b = { licenseId: "lic-b", licenseNumber: "9-86-001-07-7L-00002", licenseType: "07", canonicalSha256: "b".repeat(64) };

test("publishes a clean result only for exact identity, fields, counts, and type totals", () => {
  const result = reconcileTervoryStateRecords([a, b], [{ ...b }, { ...a }]);
  assert.equal(result.status, "CLEAN");
  assert.equal(result.matchedCount, 2);
  assert.equal(result.exceptionCount, 0);
  assert.deepEqual(result.typeTotals, [
    { licenseType: "01", nationalCount: 1, stateCount: 1, delta: 0, status: "MATCH" },
    { licenseType: "07", nationalCount: 1, stateCount: 1, delta: 0, status: "MATCH" },
  ]);
});

test("blocks publication for missing, extra, or changed state evidence", () => {
  const changed = { ...a, canonicalSha256: "c".repeat(64) };
  const extra = { licenseId: "lic-c", licenseNumber: "9-86-001-02-7L-00003", licenseType: "02", canonicalSha256: "d".repeat(64) };
  const result = reconcileTervoryStateRecords([a, b], [changed, extra]);
  assert.equal(result.status, "EXCEPTIONS");
  assert.deepEqual(result.exceptions.map((item) => item.status).sort(), ["EXTRA_IN_STATE", "FIELD_MISMATCH", "MISSING_FROM_STATE"]);
  assert.ok(result.typeTotals.some((total) => total.status === "MISMATCH"));
});

test("duplicate licence identities are an explicit reconciliation failure", () => {
  assert.throws(
    () => reconcileTervoryStateRecords([a, { ...a }], [a]),
    /duplicate licence identity/u,
  );
});

test("source accounting requires every row and every accepted observation", () => {
  assert.equal(tervoryAccountingBalances({ totalRecords: 10, acceptedRecords: 8, rejectedRecords: 1, duplicateRecords: 1, observationRecords: 8 }), true);
  assert.equal(tervoryAccountingBalances({ totalRecords: 10, acceptedRecords: 8, rejectedRecords: 1, duplicateRecords: 0, observationRecords: 8 }), false);
  assert.equal(tervoryAccountingBalances({ totalRecords: 10, acceptedRecords: 8, rejectedRecords: 1, duplicateRecords: 1, observationRecords: 7 }), false);
});
