import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { recordProviderOutcomeEvidence } from "../lib/provider-outcome-evidence.ts";
import {
  applyWorkflowOutcome,
  claimWorkflowCommand,
  enqueueWorkflowCommand,
  markWorkflowCommandDispatched,
} from "../lib/workflow-commands.ts";
import { getWorkflowHealth } from "../lib/workflow-health.ts";

const root = new URL("../", import.meta.url);

class NodeD1Statement {
  constructor(database, sql, bindings = []) {
    this.database = database;
    this.sql = sql;
    this.bindings = bindings;
  }

  bind(...bindings) {
    return new NodeD1Statement(this.database, this.sql, bindings);
  }

  async first() {
    return this.database.prepare(this.sql).get(...this.bindings) ?? null;
  }

  async all() {
    const rows = this.database.prepare(this.sql).all(...this.bindings);
    return { success: true, results: rows, meta: { changes: rows.length } };
  }

  async run() {
    return this.execute();
  }

  execute() {
    const statement = this.database.prepare(this.sql);
    if (/\bRETURNING\b/i.test(this.sql) || /^\s*(SELECT|WITH)\b/i.test(this.sql)) {
      const rows = statement.all(...this.bindings);
      return { success: true, results: rows, meta: { changes: rows.length } };
    }
    const result = statement.run(...this.bindings);
    return {
      success: true,
      results: [],
      meta: { changes: Number(result.changes ?? 0) },
    };
  }
}

class NodeD1Database {
  constructor(database) {
    this.database = database;
  }

  prepare(sql) {
    return new NodeD1Statement(this.database, sql);
  }

  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = statements.map((statement) => statement.execute());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

function makeDb() {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  const migrationNames = readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const name of migrationNames) {
    const sql = readFileSync(new URL(`drizzle/${name}`, root), "utf8")
      .replaceAll("--> statement-breakpoint", "");
    database.exec(sql);
  }
  return { raw: database, db: new NodeD1Database(database) };
}

function seedDueBuyback(raw, suffix, options = {}) {
  const amountCents = options.amountCents ?? 1800;
  const memberId = options.memberId ?? `usr_payout_${suffix}`;
  const buybackId = `buyback_payout_${suffix}`;
  const settlementId = `settlement_payout_${suffix}`;
  const scheduledReleaseAt = options.scheduledReleaseAt ?? 900;
  raw.prepare(`
    INSERT OR IGNORE INTO team_members (id, email, display_name)
    VALUES (?, ?, ?)
  `).run(memberId, `${memberId}@example.test`, `Payout ${suffix}`);
  const balance = raw.prepare(`
    SELECT member_id FROM member_balances WHERE member_id = ?
  `).get(memberId);
  if (balance) {
    raw.prepare(`
      UPDATE member_balances
      SET cash_pending_cents = cash_pending_cents + ?
      WHERE member_id = ?
    `).run(amountCents, memberId);
  } else {
    raw.prepare(`
      INSERT INTO member_balances (member_id, cash_pending_cents)
      VALUES (?, ?)
    `).run(memberId, amountCents);
  }
  raw.prepare(`
    INSERT INTO buyback_requests (
      id, member_id, product_id, client_request_id, quantity,
      indicative_unit_price_cents, indicative_total_cents,
      offer_unit_price_cents, offer_total_cents,
      settlement_method, status
    ) VALUES (?, ?, 'federal-ae9ap', ?, 1, ?, ?, ?, ?, 'CASH_PAYOUT', 'PAYOUT_SCHEDULED')
  `).run(
    buybackId,
    memberId,
    `client-buyback-payout-${suffix}`,
    amountCents,
    amountCents,
    amountCents,
    amountCents,
  );
  raw.prepare(`
    INSERT INTO buyback_settlements (
      id, buyback_id, member_id, merchant_id, settlement_method,
      amount_cents, released_cost_cents, cash_delay_days,
      scheduled_release_at, status, provider, provider_reference
    ) VALUES (?, ?, ?, 'mrc_0001', 'CASH_PAYOUT', ?, ?, 14, ?,
      'CASH_PENDING', 'SIMULATION', ?)
  `).run(
    settlementId,
    buybackId,
    memberId,
    amountCents,
    Math.max(0, amountCents - 300),
    scheduledReleaseAt,
    `simulation-buyback-${suffix}`,
  );
  if (!options.omitScheduledLedger) {
    raw.prepare(`
      INSERT INTO value_ledger_entries (
        id, member_id, buyback_id, settlement_id, order_id,
        dedupe_key, entry_type, bucket, amount_delta_cents
      ) VALUES (?, ?, ?, ?, NULL, ?, 'CASH_SCHEDULED', 'CASH_PENDING', ?)
    `).run(
      `ledger-payout-${suffix}`,
      memberId,
      buybackId,
      settlementId,
      `ledger:buyback-payout:${suffix}`,
      options.ledgerAmountCents ?? amountCents,
    );
  }
  return {
    amountCents,
    buybackId,
    memberId,
    scheduledReleaseAt,
    settlementId,
  };
}

function buybackCommandInput(fixture, overrides = {}) {
  return {
    workflowType: "BUYBACK_SETTLEMENT",
    aggregateId: fixture.buybackId,
    actorMemberId: fixture.memberId,
    clientRequestId: `client-command-${fixture.buybackId}`,
    requestId: `request-command-${fixture.buybackId}`,
    runtimeMode: "DEMO",
    businessDate: "2026-08-28",
    dedupeKey: `workflow:${fixture.buybackId}:cash-release`,
    commandType: "BUYBACK_CASH_RELEASE",
    payload: {
      amountCents: fixture.amountCents,
      beneficiaryMemberId: fixture.memberId,
      buybackId: fixture.buybackId,
      currency: "USD",
      scheduledReleaseAt: fixture.scheduledReleaseAt,
      settlementId: fixture.settlementId,
    },
    sensitiveInputRef: null,
    fromState: "NONE",
    expectedState: "CASH_PENDING",
    successState: "PAYOUT_LIABILITY_RECORDED",
    rejectionState: "MANUAL_REVIEW",
    amountCents: fixture.amountCents,
    currency: "USD",
    maxAttempts: 2,
    availableAt: 1000,
    now: 1000,
    requestSource: "SYSTEM",
    requestReasonCode: "BUYBACK_CASH_RELEASE_REQUESTED",
    ...overrides,
  };
}

async function projectTerminalCommand(raw, commandId) {
  const command = raw.prepare(`
    SELECT id, workflow_type, aggregate_id, status,
      last_attempt_evidence_sha256, updated_at
    FROM workflow_commands WHERE id = ?
  `).get(commandId);
  raw.prepare(`
    INSERT INTO workflow_domain_projections (
      command_id, workflow_type, aggregate_id, command_status,
      evidence_sha256, projection_token, projected_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    command.id,
    command.workflow_type,
    command.aggregate_id,
    command.status,
    command.last_attempt_evidence_sha256,
    `projection:${command.id}`,
    command.updated_at,
  );
  return command;
}

async function createApprovedBuybackLiability(raw, db, fixture, clock = 1000) {
  const enqueued = await enqueueWorkflowCommand(db, buybackCommandInput(fixture, {
    availableAt: clock,
    now: clock,
  }));
  const lease = await claimWorkflowCommand(db, {
    providerKey: "INTERNAL",
    runtimeMode: "DEMO",
    workerId: `worker-${fixture.buybackId}`,
    now: clock + 1,
  });
  assert.equal(lease?.command.id, enqueued.command.id);
  const fence = await markWorkflowCommandDispatched(db, lease, { now: clock + 2 });
  assert.ok(fence);
  const completed = await applyWorkflowOutcome(
    db,
    fence,
    {
      kind: "SUCCEEDED",
      result: { liabilityStatus: "RECORDED", settlementId: fixture.settlementId },
      reasonCode: "BUYBACK_PAYOUT_LIABILITY_RECORDED",
    },
    { sourceType: "SYSTEM" },
    { now: clock + 3 },
  );
  assert.deepEqual(completed, { applied: true, status: "SUCCEEDED" });
  const origin = await projectTerminalCommand(raw, enqueued.command.id);
  const liabilityId = `payout-liability:${fixture.buybackId}`;
  raw.prepare(`
    INSERT INTO payout_liabilities (
      id, source_type, source_id, beneficiary_kind,
      beneficiary_member_id, beneficiary_reference,
      buyer_amount_cents, gross_amount_cents, commission_cents,
      payment_cost_cents, tax_cents, handling_cents, amount_cents,
      currency, runtime_mode, status, originating_command_id,
      payout_command_id, evidence_sha256, created_at, updated_at
    ) VALUES (?, 'BUYBACK', ?, 'MEMBER', ?, ?, NULL, ?, 0, 0, 0, 0, ?,
      'USD', 'DEMO', 'RECORDED', ?, NULL, ?, ?, ?)
  `).run(
    liabilityId,
    fixture.buybackId,
    fixture.memberId,
    fixture.memberId,
    fixture.amountCents,
    fixture.amountCents,
    enqueued.command.id,
    origin.last_attempt_evidence_sha256,
    clock + 4,
    clock + 4,
  );
  raw.prepare(`
    UPDATE payout_liabilities SET status = 'APPROVED', updated_at = ?
    WHERE id = ?
  `).run(clock + 5, liabilityId);
  return { ...fixture, liabilityId, originCommandId: enqueued.command.id };
}

function payoutCommandInput(liability, clock, overrides = {}) {
  return {
    workflowType: "MEMBER_PAYOUT",
    aggregateId: liability.liabilityId,
    actorMemberId: liability.memberId,
    clientRequestId: `client-command-${liability.liabilityId}`,
    requestId: `request-command-${liability.liabilityId}`,
    runtimeMode: "DEMO",
    businessDate: "2026-08-28",
    dedupeKey: `workflow:${liability.liabilityId}:payout-create`,
    commandType: "PAYOUT_CREATE",
    payload: {
      amountCents: liability.amountCents,
      beneficiaryKind: "MEMBER",
      beneficiaryMemberId: liability.memberId,
      beneficiaryReference: liability.memberId,
      currency: "USD",
      liabilityEvidenceSha256: liability.evidenceSha256,
      liabilityId: liability.liabilityId,
      sourceId: liability.buybackId,
      sourceType: "BUYBACK",
    },
    sensitiveInputRef: `payout-profile:${liability.memberId}`,
    fromState: "NONE",
    expectedState: "PAYOUT_APPROVED",
    successState: "RELEASED",
    rejectionState: "MANUAL_REVIEW",
    amountCents: liability.amountCents,
    currency: "USD",
    maxAttempts: 2,
    availableAt: clock,
    now: clock,
    requestSource: "SYSTEM",
    requestReasonCode: "MEMBER_PAYOUT_REQUESTED",
    ...overrides,
  };
}

function loadLiability(raw, liabilityId) {
  const row = raw.prepare(`
    SELECT liability.*, origin.business_date AS origin_business_date
    FROM payout_liabilities liability
    JOIN workflow_commands origin ON origin.id = liability.originating_command_id
    WHERE liability.id = ?
  `).get(liabilityId);
  return {
    amountCents: row.amount_cents,
    beneficiaryReference: row.beneficiary_reference,
    businessDate: row.origin_business_date,
    buybackId: row.source_id,
    evidenceSha256: row.evidence_sha256,
    liabilityId: row.id,
    memberId: row.beneficiary_member_id,
  };
}

test("payout foundation migration installs aggregate, assignment and release guards", () => {
  const { raw } = makeDb();
  const triggers = raw.prepare(`
    SELECT name FROM sqlite_master WHERE type = 'trigger'
  `).all().map((row) => row.name);
  for (const name of [
    "workflow_commands_payout_foundation_type_binding",
    "workflow_commands_buyback_settlement_aggregate_binding",
    "workflow_commands_member_payout_aggregate_binding",
    "payout_liabilities_payout_command_assignment_binding",
    "payout_liabilities_release_binding",
  ]) {
    assert.ok(triggers.includes(name), `missing ${name}`);
  }
  const indexes = raw.prepare(`
    SELECT name FROM sqlite_master WHERE type = 'index'
  `).all().map((row) => row.name);
  for (const name of [
    "workflow_commands_buyback_cash_release_aggregate_unique",
    "workflow_commands_payout_create_aggregate_unique",
    "payout_liabilities_payout_command_unique",
  ]) {
    assert.ok(indexes.includes(name), `missing ${name}`);
  }
});

test("buyback cash release is bound to the exact due settlement, member, amount and ledger", async () => {
  const { raw, db } = makeDb();
  const fixture = seedDueBuyback(raw, "binding");
  raw.prepare(`
    INSERT INTO team_members (id, email, display_name)
    VALUES ('usr_payout_intruder', 'payout-intruder@example.test', 'Payout intruder')
  `).run();

  await assert.rejects(
    enqueueWorkflowCommand(db, buybackCommandInput(fixture, {
      payload: { ...buybackCommandInput(fixture).payload, settlementId: "settlement_payout_other" },
    })),
    /workflow buyback settlement binding mismatch/,
  );
  await assert.rejects(
    enqueueWorkflowCommand(db, buybackCommandInput(fixture, {
      actorMemberId: "usr_payout_intruder",
    })),
    /workflow buyback settlement binding mismatch/,
  );
  await assert.rejects(
    enqueueWorkflowCommand(db, buybackCommandInput(fixture, {
      amountCents: fixture.amountCents + 1,
      payload: { ...buybackCommandInput(fixture).payload, amountCents: fixture.amountCents + 1 },
    })),
    /workflow buyback settlement binding mismatch/,
  );
  await assert.rejects(
    enqueueWorkflowCommand(db, buybackCommandInput(fixture, { runtimeMode: "PRODUCTION" })),
    /workflow buyback settlement binding mismatch/,
  );

  const missingLedger = seedDueBuyback(raw, "missing-ledger", { omitScheduledLedger: true });
  await assert.rejects(
    enqueueWorkflowCommand(db, buybackCommandInput(missingLedger)),
    /workflow buyback settlement binding mismatch/,
  );
  const wrongLedger = seedDueBuyback(raw, "wrong-ledger", {
    ledgerAmountCents: fixture.amountCents + 1,
  });
  await assert.rejects(
    enqueueWorkflowCommand(db, buybackCommandInput(wrongLedger)),
    /workflow buyback settlement binding mismatch/,
  );

  const valid = await enqueueWorkflowCommand(db, buybackCommandInput(fixture));
  assert.equal(valid.replayed, false);
  assert.equal(valid.command.providerKey, "INTERNAL");
  assert.equal(valid.command.status, "PENDING");
  await assert.rejects(
    enqueueWorkflowCommand(db, buybackCommandInput(fixture, {
      clientRequestId: `client-command-${fixture.buybackId}-second`,
      dedupeKey: `workflow:${fixture.buybackId}:cash-release:second`,
      requestId: `request-command-${fixture.buybackId}-second`,
    })),
    /UNIQUE constraint failed: workflow_commands.aggregate_id/,
  );
});

test("one payout command cannot substitute for another liability and release needs provider evidence", async () => {
  const { raw, db } = makeDb();
  const memberId = "usr_shared_payout_member";
  const seededA = seedDueBuyback(raw, "substitution-a", { memberId, amountCents: 2400 });
  const liabilityA = await createApprovedBuybackLiability(raw, db, seededA, 1000);
  const seededB = seedDueBuyback(raw, "substitution-b", { memberId, amountCents: 2400 });
  const liabilityB = await createApprovedBuybackLiability(raw, db, seededB, 1010);
  const payoutAData = loadLiability(raw, liabilityA.liabilityId);
  const payoutBData = loadLiability(raw, liabilityB.liabilityId);

  await assert.rejects(
    enqueueWorkflowCommand(db, payoutCommandInput(payoutAData, 1020, {
      payload: {
        ...payoutCommandInput(payoutAData, 1020).payload,
        beneficiaryReference: "usr_wrong_beneficiary",
      },
    })),
    /workflow member payout binding mismatch/,
  );
  await assert.rejects(
    enqueueWorkflowCommand(db, payoutCommandInput(payoutAData, 1020, {
      amountCents: payoutAData.amountCents + 1,
      payload: {
        ...payoutCommandInput(payoutAData, 1020).payload,
        amountCents: payoutAData.amountCents + 1,
      },
    })),
    /workflow member payout binding mismatch/,
  );
  await assert.rejects(
    enqueueWorkflowCommand(db, payoutCommandInput(payoutAData, 1020, {
      payload: { ...payoutCommandInput(payoutAData, 1020).payload, currency: "EUR" },
    })),
    /workflow member payout binding mismatch/,
  );

  const payoutA = await enqueueWorkflowCommand(db, payoutCommandInput(payoutAData, 1020));
  assert.throws(() => raw.prepare(`
    UPDATE payout_liabilities SET payout_command_id = ?, updated_at = 1021
    WHERE id = ?
  `).run(payoutA.command.id, payoutAData.liabilityId),
  /payout liability command assignment mismatch/);
  raw.prepare(`
    UPDATE payout_liabilities
    SET status = 'RELEASE_PENDING', payout_command_id = ?, updated_at = 1021
    WHERE id = ?
  `).run(payoutA.command.id, payoutAData.liabilityId);

  assert.throws(() => raw.prepare(`
    UPDATE payout_liabilities
    SET status = 'RELEASE_PENDING', payout_command_id = ?, updated_at = 1021
    WHERE id = ?
  `).run(payoutA.command.id, payoutBData.liabilityId),
  /payout liability command assignment mismatch|UNIQUE constraint failed/);
  assert.deepEqual({ ...raw.prepare(`
    SELECT status, payout_command_id AS payoutCommandId
    FROM payout_liabilities WHERE id = ?
  `).get(payoutBData.liabilityId) }, { status: "APPROVED", payoutCommandId: null });

  await assert.rejects(
    enqueueWorkflowCommand(db, payoutCommandInput(payoutBData, 1020, {
      payload: payoutCommandInput(payoutAData, 1020).payload,
    })),
    /workflow member payout binding mismatch/,
  );

  const leaseA = await claimWorkflowCommand(db, {
    providerKey: "PAYOUTS",
    runtimeMode: "DEMO",
    workerId: "worker-payout-substitution-a",
    now: 1022,
  });
  assert.equal(leaseA?.command.id, payoutA.command.id);
  const fenceA = await markWorkflowCommandDispatched(db, leaseA, { now: 1023 });
  assert.ok(fenceA);
  const outcomeA = {
    kind: "SUCCEEDED",
    providerReference: "payout-provider-substitution-a",
    result: { status: "PAID", transferReference: "transfer-substitution-a" },
    reasonCode: "MEMBER_PAYOUT_SUCCEEDED",
  };
  const providerEvidenceA = await recordProviderOutcomeEvidence({
    db,
    fence: fenceA,
    outcome: outcomeA,
    receivedAt: 1024,
  });
  assert.equal(providerEvidenceA.replayed, false);
  assert.deepEqual(await applyWorkflowOutcome(
    db,
    fenceA,
    outcomeA,
    { sourceType: "PROVIDER" },
    { now: 1024 },
  ), { applied: true, status: "SUCCEEDED" });
  await projectTerminalCommand(raw, payoutA.command.id);
  raw.prepare(`
    UPDATE payout_liabilities SET status = 'RELEASED', updated_at = 1025
    WHERE id = ?
  `).run(payoutAData.liabilityId);
  assert.equal(raw.prepare(`
    SELECT status FROM payout_liabilities WHERE id = ?
  `).get(payoutAData.liabilityId).status, "RELEASED");
  const releasedHealth = await getWorkflowHealth(db, { now: 1025 });
  assert.equal(releasedHealth.providerOutcomeEvidenceMismatchCount, 0);
  assert.equal(releasedHealth.providerEvidenceMismatchCount, 0);

  const payoutB = await enqueueWorkflowCommand(db, payoutCommandInput(payoutBData, 1030));
  raw.prepare(`
    UPDATE payout_liabilities
    SET status = 'RELEASE_PENDING', payout_command_id = ?, updated_at = 1031
    WHERE id = ?
  `).run(payoutB.command.id, payoutBData.liabilityId);
  const leaseB = await claimWorkflowCommand(db, {
    providerKey: "PAYOUTS",
    runtimeMode: "DEMO",
    workerId: "worker-payout-substitution-b",
    now: 1032,
  });
  assert.equal(leaseB?.command.id, payoutB.command.id);
  const fenceB = await markWorkflowCommandDispatched(db, leaseB, { now: 1033 });
  assert.ok(fenceB);
  const outcomeB = {
    kind: "SUCCEEDED",
    providerReference: "payout-provider-substitution-b",
    result: { status: "PAID", transferReference: "transfer-substitution-b" },
    reasonCode: "MEMBER_PAYOUT_SUCCEEDED",
  };
  assert.deepEqual(await applyWorkflowOutcome(
    db,
    fenceB,
    outcomeB,
    { sourceType: "PROVIDER" },
    { now: 1034 },
  ), { applied: true, status: "SUCCEEDED" });
  await projectTerminalCommand(raw, payoutB.command.id);
  assert.throws(() => raw.prepare(`
    UPDATE payout_liabilities SET status = 'RELEASED', updated_at = 1035
    WHERE id = ?
  `).run(payoutBData.liabilityId),
  /released payout liability lacks its exact evidenced payout command/);
  assert.equal(raw.prepare(`
    SELECT status FROM payout_liabilities WHERE id = ?
  `).get(payoutBData.liabilityId).status, "RELEASE_PENDING");
  // One mismatch records the missing immutable provider outcome and one records
  // that the exact liability cannot be released from that unevidenced command.
  assert.equal((await getWorkflowHealth(db, { now: 1035 })).providerEvidenceMismatchCount, 2);
});
