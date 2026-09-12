import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { resolveShadowComparableApproval } from "../lib/market-comparability.ts";

const root = new URL("../", import.meta.url);
const hash = (character) => character.repeat(64);
const selectedProductId = "norma-620240050";
const alternativeProductId = "norma-620340050";
const classKey = "9mm-training-brass-fmj";

function sqlFor(name) {
  return readFileSync(new URL(`drizzle/${name}`, root), "utf8")
    .replaceAll("--> statement-breakpoint", "");
}

class D1StatementAdapter {
  constructor(statement) { this.statement = statement; this.parameters = []; }
  bind(...parameters) { this.parameters = parameters; return this; }
  first() { return this.statement.get(...this.parameters) ?? null; }
}

class D1DatabaseAdapter {
  constructor(database) { this.database = database; }
  prepare(sql) { return new D1StatementAdapter(this.database.prepare(sql)); }
}

function freshDatabase() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    sqlite.exec(sqlFor(name));
  }
  sqlite.prepare(`
    INSERT INTO team_members (id, email, display_name, role, status)
    VALUES ('ops-comparability', 'ops-comparability@example.test', 'Comparability operator', 'OPERATIONS', 'ACTIVE')
  `).run();
  return { sqlite, db: new D1DatabaseAdapter(sqlite) };
}

function insertClass(sqlite, { id, version, supersedesId, approvedAt, createdAt = approvedAt }) {
  sqlite.prepare(`
    INSERT INTO market_comparable_classes (
      id, scope, class_key, version, criteria_json, criteria_sha256,
      supersedes_id, approved_by_member_id, approval_evidence_sha256,
      approved_at, created_at
    ) VALUES (?, 'US_AZ_DELIVERED_BEFORE_TAX_V1', ?, ?, ?, ?, ?,
      'ops-comparability', ?, ?, ?)
  `).run(
    id,
    classKey,
    version,
    JSON.stringify({ caliber: "9mm", purpose: "training", version }),
    hash(String(version)),
    supersedesId,
    hash(version === 1 ? "a" : "b"),
    approvedAt,
    createdAt,
  );
}

function insertDecision(sqlite, {
  id,
  classId,
  productId,
  sequence,
  decision,
  supersedesId = null,
  occurredAt,
  createdAt = occurredAt,
}) {
  sqlite.prepare(`
    INSERT INTO market_comparable_class_decisions (
      id, comparable_class_id, product_id, decision_sequence, decision,
      supersedes_decision_id, decision_basis_json, evidence_sha256,
      decided_by_member_id, occurred_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, '{"specificationsVerified":true}', ?,
      'ops-comparability', ?, ?)
  `).run(
    id,
    classId,
    productId,
    sequence,
    decision,
    supersedesId,
    hash(id.includes("selected") ? "c" : "d"),
    occurredAt,
    createdAt,
  );
}

test("resolver derives both latest approved decision ids from the latest class version applicable as of time", async () => {
  const { sqlite, db } = freshDatabase();
  insertClass(sqlite, { id: "class-v1", version: 1, supersedesId: null, approvedAt: 100 });
  insertDecision(sqlite, {
    id: "selected-v1-approved", classId: "class-v1", productId: selectedProductId,
    sequence: 1, decision: "APPROVED", occurredAt: 120,
  });
  insertDecision(sqlite, {
    id: "alternative-v1-approved", classId: "class-v1", productId: alternativeProductId,
    sequence: 1, decision: "APPROVED", occurredAt: 130,
  });
  insertDecision(sqlite, {
    id: "selected-v1-revoked", classId: "class-v1", productId: selectedProductId,
    sequence: 2, decision: "REVOKED", supersedesId: "selected-v1-approved", occurredAt: 200,
  });
  insertDecision(sqlite, {
    id: "selected-v1-reapproved", classId: "class-v1", productId: selectedProductId,
    sequence: 3, decision: "APPROVED", supersedesId: "selected-v1-revoked", occurredAt: 300,
  });

  insertClass(sqlite, { id: "class-v2", version: 2, supersedesId: "class-v1", approvedAt: 400 });
  insertDecision(sqlite, {
    id: "selected-v2-approved", classId: "class-v2", productId: selectedProductId,
    sequence: 1, decision: "APPROVED", occurredAt: 410,
  });
  insertDecision(sqlite, {
    id: "alternative-v2-approved", classId: "class-v2", productId: alternativeProductId,
    sequence: 1, decision: "APPROVED", occurredAt: 420,
  });

  assert.deepEqual(await resolveShadowComparableApproval({
    db,
    selectedProductId,
    alternativeProductId,
    comparableClassKey: classKey,
    asOfAt: 350,
  }), {
    classId: "class-v1",
    selectedProductDecisionId: "selected-v1-reapproved",
    alternativeProductDecisionId: "alternative-v1-approved",
  });

  assert.deepEqual(await resolveShadowComparableApproval({
    db,
    selectedProductId,
    alternativeProductId,
    comparableClassKey: classKey,
    asOfAt: 450,
  }), {
    classId: "class-v2",
    selectedProductDecisionId: "selected-v2-approved",
    alternativeProductDecisionId: "alternative-v2-approved",
  });
});

test("resolver fails closed for revocation, missing membership, future approval, an unknown class or invalid input", async () => {
  const { sqlite, db } = freshDatabase();
  insertClass(sqlite, { id: "class-v1", version: 1, supersedesId: null, approvedAt: 100 });
  insertDecision(sqlite, {
    id: "selected-v1-approved", classId: "class-v1", productId: selectedProductId,
    sequence: 1, decision: "APPROVED", occurredAt: 120,
  });
  insertDecision(sqlite, {
    id: "alternative-v1-approved", classId: "class-v1", productId: alternativeProductId,
    sequence: 1, decision: "APPROVED", occurredAt: 130,
  });
  insertDecision(sqlite, {
    id: "alternative-v1-revoked", classId: "class-v1", productId: alternativeProductId,
    sequence: 2, decision: "REVOKED", supersedesId: "alternative-v1-approved", occurredAt: 200,
  });

  const base = { db, selectedProductId, alternativeProductId, comparableClassKey: classKey };
  assert.equal(await resolveShadowComparableApproval({ ...base, asOfAt: 99 }), null);
  assert.equal(await resolveShadowComparableApproval({ ...base, asOfAt: 125 }), null);
  assert.equal(await resolveShadowComparableApproval({ ...base, asOfAt: 250 }), null);
  assert.equal(await resolveShadowComparableApproval({ ...base, comparableClassKey: "unknown-class", asOfAt: 150 }), null);
  assert.equal(await resolveShadowComparableApproval({ ...base, alternativeProductId: selectedProductId, asOfAt: 150 }), null);
  assert.equal(await resolveShadowComparableApproval({ ...base, comparableClassKey: ` ${classKey}`, asOfAt: 150 }), null);
  assert.equal(await resolveShadowComparableApproval({ ...base, asOfAt: Number.NaN }), null);
});

test("resolver ignores forged caller decision ids and returns only ledger-derived evidence", async () => {
  const { sqlite, db } = freshDatabase();
  insertClass(sqlite, { id: "class-v1", version: 1, supersedesId: null, approvedAt: 100 });
  insertDecision(sqlite, {
    id: "selected-ledger-approved", classId: "class-v1", productId: selectedProductId,
    sequence: 1, decision: "APPROVED", occurredAt: 120,
  });
  insertDecision(sqlite, {
    id: "alternative-ledger-approved", classId: "class-v1", productId: alternativeProductId,
    sequence: 1, decision: "APPROVED", occurredAt: 130,
  });

  const result = await resolveShadowComparableApproval({
    db,
    selectedProductId,
    alternativeProductId,
    comparableClassKey: classKey,
    asOfAt: 150,
    selectedProductDecisionId: "forged-selected-id",
    alternativeProductDecisionId: "forged-alternative-id",
  });
  assert.deepEqual(result, {
    classId: "class-v1",
    selectedProductDecisionId: "selected-ledger-approved",
    alternativeProductDecisionId: "alternative-ledger-approved",
  });
});

test("resolver excludes backdated classes and decisions that were recorded after the as-of cutoff", async () => {
  const { sqlite, db } = freshDatabase();
  insertClass(sqlite, {
    id: "class-v1",
    version: 1,
    supersedesId: null,
    approvedAt: 100,
    createdAt: 300,
  });
  insertDecision(sqlite, {
    id: "selected-backdated-approved",
    classId: "class-v1",
    productId: selectedProductId,
    sequence: 1,
    decision: "APPROVED",
    occurredAt: 120,
    createdAt: 400,
  });
  insertDecision(sqlite, {
    id: "alternative-backdated-approved",
    classId: "class-v1",
    productId: alternativeProductId,
    sequence: 1,
    decision: "APPROVED",
    occurredAt: 130,
    createdAt: 500,
  });

  const base = { db, selectedProductId, alternativeProductId, comparableClassKey: classKey };
  assert.equal(await resolveShadowComparableApproval({ ...base, asOfAt: 200 }), null);
  assert.equal(await resolveShadowComparableApproval({ ...base, asOfAt: 350 }), null);
  assert.equal(await resolveShadowComparableApproval({ ...base, asOfAt: 450 }), null);
  assert.deepEqual(await resolveShadowComparableApproval({ ...base, asOfAt: 500 }), {
    classId: "class-v1",
    selectedProductDecisionId: "selected-backdated-approved",
    alternativeProductDecisionId: "alternative-backdated-approved",
  });
});
