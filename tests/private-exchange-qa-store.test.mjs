import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  PrivateExchangeQaStoreError,
  quarantinePrivateExchangeQaEscrow,
} from "../lib/private-exchange-qa-store.ts";

const root = new URL("../", import.meta.url);
const DIRECTIVE_ID = "11111111-1111-4111-8111-111111111111";
const REQUEST_ID = "22222222-2222-4222-8222-222222222222";
const TRADE_ID = "33333333-3333-4333-8333-333333333333";
const DEDUPE_KEY = `exchange-trade:${TRADE_ID}:qa-quarantine-v1`;
const ESCROW_ACCOUNT_ID = `custody:exchange-trade-escrow:${TRADE_ID}:FP-AZ-01`;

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
    const results = this.database.prepare(this.sql).all(...this.bindings);
    return { success: true, results, meta: { changes: results.length } };
  }

  async run() {
    return this.execute();
  }

  execute() {
    const result = this.database.prepare(this.sql).run(...this.bindings);
    return { success: true, results: [], meta: { changes: Number(result.changes ?? 0) } };
  }
}

class NodeD1Database {
  constructor(database, afterStatement = null) {
    this.database = database;
    this.afterStatement = afterStatement;
  }

  prepare(sql) {
    return new NodeD1Statement(this.database, sql);
  }

  async batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = [];
      for (const [index, statement] of statements.entries()) {
        results.push(statement.execute());
        this.afterStatement?.(this.database, index);
      }
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

class CommitThenUniqueFailureD1Database extends NodeD1Database {
  async batch(statements) {
    await super.batch(statements);
    throw new Error("UNIQUE constraint failed: sealed_inventory_lot_events.dedupe_key");
  }
}

function makeDb() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    raw.exec(readFileSync(new URL(`drizzle/${name}`, root), "utf8")
      .replaceAll("--> statement-breakpoint", ""));
  }
  return { raw, db: new NodeD1Database(raw) };
}

function insertAccount(raw, values) {
  raw.prepare(`
    INSERT INTO custody_accounts (
      id, account_type, warehouse_code, merchant_id, member_id, entity_type, entity_id
    ) VALUES (?, ?, 'FP-AZ-01', ?, ?, ?, ?)
  `).run(...values);
}

function insertTransfer(raw, input) {
  raw.prepare(`
    INSERT INTO custody_lot_transfers (
      id, dedupe_key, lot_id, from_account_id, to_account_id,
      quantity, released_cost_cents, received_cost_cents,
      correlation_type, correlation_id, request_id, actor_member_id,
      evidence_sha256, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    input.id,
    input.dedupe,
    input.lotId,
    input.from,
    input.to,
    input.quantity,
    input.released,
    input.received,
    input.type,
    input.correlation,
    `request:${input.id}`,
    input.actor ?? null,
    "d".repeat(64),
    input.occurredAt,
  );
}

function insertAudit(raw, input) {
  raw.prepare(`
    INSERT INTO audit_events (
      id, request_id, actor_member_id, actor_type, action,
      entity_type, entity_id, outcome, detail_json
    ) VALUES (?, ?, NULL, 'SYSTEM', ?, 'exchange_trade', ?, 'SUCCEEDED', ?)
  `).run(input.id, input.requestId, input.action, TRADE_ID, input.detail);
}

function seedPendingTrade(raw, options = {}) {
  const splitLots = options.splitLots ?? false;
  const otherPositive = options.otherPositive ?? 0;
  const escrowQuantity = options.escrowQuantity ?? 2;
  const lots = splitLots
    ? [
        { id: "lot_private_a", quantity: 1 },
        { id: "lot_private_b", quantity: 1 },
      ]
    : [{ id: "lot_private", quantity: 2 + otherPositive }];

  raw.prepare(`
    INSERT INTO team_members (id, platform_user_id, email, display_name)
    VALUES ('seller_private', 'platform-seller-private', 'seller-private@example.test', 'Private seller')
  `).run();
  raw.prepare(`
    INSERT INTO team_members (id, platform_user_id, email, display_name)
    VALUES ('buyer_private', 'platform-buyer-private', 'buyer-private@example.test', 'Private buyer')
  `).run();
  raw.prepare(`
    INSERT INTO custody_positions (
      member_id, product_id, sealed_boxes, total_cost_cents, status
    ) VALUES ('seller_private', 'federal-ae9ap', ?, ?, 'AVAILABLE')
  `).run(2 + otherPositive, (2 + otherPositive) * 1000);
  raw.prepare(`
    INSERT INTO exchange_listings (
      id, seller_member_id, client_request_id, seller_kind, seller_label,
      product_id, warehouse_code, state_code, quantity_listed,
      quantity_available, ask_unit_price_cents, status
    ) VALUES (
      'listing_private', 'seller_private', 'listing-private-request', 'MEMBER',
      'Private seller', 'federal-ae9ap', 'FP-AZ-01', 'AZ', 2, 2, 2000, 'ACTIVE'
    )
  `).run();

  insertAccount(raw, ["custody:external:FP-AZ-01", "EXTERNAL", null, null, null, null]);
  insertAccount(raw, [
    "custody:member:seller_private:FP-AZ-01",
    "MEMBER_AVAILABLE",
    null,
    "seller_private",
    null,
    null,
  ]);
  insertAccount(raw, [
    "custody:exchange:listing_private:FP-AZ-01",
    "EXCHANGE_RESERVED",
    null,
    "seller_private",
    "exchange_listing",
    "listing_private",
  ]);

  let reservedRemaining = 2;
  for (const [index, lot] of lots.entries()) {
    raw.prepare(`
      INSERT INTO sealed_inventory_lots (
        id, product_id, warehouse_code, manufacturer_lot_code, source_type,
        source_reference, verification_status, declared_boxes, rounds_per_box,
        evidence_sha256, received_at
      ) VALUES (?, 'federal-ae9ap', 'FP-AZ-01', ?, 'SUPPLIER_RECEIPT', ?,
        'VERIFIED', ?, 50, ?, 1)
    `).run(
      lot.id,
      `QA-LOT-${index + 1}`,
      `qa-fixture-receipt-${index + 1}`,
      lot.quantity,
      "b".repeat(64),
    );
    insertTransfer(raw, {
      id: `transfer_open_${index}`,
      dedupe: `qa:open:${index}`,
      lotId: lot.id,
      from: "custody:external:FP-AZ-01",
      to: "custody:member:seller_private:FP-AZ-01",
      quantity: lot.quantity,
      released: 0,
      received: lot.quantity * 1000,
      type: "DEMO_SEED",
      correlation: `qa-fixture-open-${index}`,
      occurredAt: 1,
    });
    const reserveQuantity = Math.min(lot.quantity, reservedRemaining);
    if (reserveQuantity > 0) {
      insertTransfer(raw, {
        id: `transfer_reserve_${index}`,
        dedupe: `qa:reserve:${index}`,
        lotId: lot.id,
        from: "custody:member:seller_private:FP-AZ-01",
        to: "custody:exchange:listing_private:FP-AZ-01",
        quantity: reserveQuantity,
        released: reserveQuantity * 1000,
        received: reserveQuantity * 1000,
        type: "EXCHANGE_RESERVE",
        correlation: "listing_private",
        actor: "seller_private",
        occurredAt: 2,
      });
      reservedRemaining -= reserveQuantity;
    }
  }

  raw.prepare(`
    INSERT INTO exchange_trades (
      id, listing_id, buyer_member_id, client_request_id, product_id,
      warehouse_code, state_code, quantity, unit_price_cents,
      merchandise_subtotal_cents, commission_cents, seller_proceeds_cents,
      total_cents, payment_provider, payment_reference, runtime_mode, status
    ) VALUES (
      ?, 'listing_private', 'buyer_private', 'trade-private-request',
      'federal-ae9ap', 'FP-AZ-01', 'AZ', 2, 2000, 4000, 120, 3880,
      4000, 'SIMULATION', 'sandbox_hold_trade_private', 'DEMO', 'PROCESSING'
    )
  `).run(TRADE_ID);
  raw.prepare(`
    INSERT INTO exchange_trade_sandbox_states (
      trade_id, state, payment_hold_reference, eligibility_evidence_sha256,
      verification_outcome, version, created_at, updated_at
    ) VALUES (
      ?, 'FUNDS_HELD_VERIFICATION_PENDING', 'sandbox_hold_trade_private',
      ?, 'PENDING', 1, 3, 3
    )
  `).run(TRADE_ID, "c".repeat(64));
  insertAccount(raw, [
    ESCROW_ACCOUNT_ID,
    "EXCHANGE_TRADE_ESCROW",
    null,
    null,
    "exchange_trade",
    TRADE_ID,
  ]);

  let escrowRemaining = escrowQuantity;
  for (const [index, lot] of lots.entries()) {
    const reservedForLot = Math.min(lot.quantity, index === 0 ? 2 : 1);
    const transferQuantity = Math.min(reservedForLot, escrowRemaining);
    if (transferQuantity > 0) {
      insertTransfer(raw, {
        id: `transfer_escrow_${index}`,
        dedupe: `qa:escrow:${index}`,
        lotId: lot.id,
        from: "custody:exchange:listing_private:FP-AZ-01",
        to: ESCROW_ACCOUNT_ID,
        quantity: transferQuantity,
        released: transferQuantity * 1000,
        received: transferQuantity * 1000,
        type: "ADJUSTMENT",
        correlation: `exchange-sandbox:${TRADE_ID}:escrow`,
        actor: "buyer_private",
        occurredAt: 3,
      });
      escrowRemaining -= transferQuantity;
    }
  }
  raw.prepare(`
    UPDATE exchange_listings
    SET quantity_available = ?, status = ?
    WHERE id = 'listing_private'
  `).run(2 - escrowQuantity, escrowQuantity === 2 ? "SOLD_OUT" : "ACTIVE");

  if (options.arm !== false) {
    insertAudit(raw, {
      id: "audit_qa_arm",
      requestId: "request-qa-arm-0001",
      action: "PRIVATE_EXCHANGE_QA_SCENARIO_ARMED",
      detail: JSON.stringify({
        scenario: options.scenario ?? "FORCE_VERIFICATION_EXCEPTION_WITH_QUARANTINE",
        directiveId: options.armDirective ?? DIRECTIVE_ID,
        runtimeMode: options.armRuntimeMode ?? "DEMO",
        realFundsMoved: options.armRealFundsMoved ?? false,
        externalProviderWrites: options.armExternalProviderWrites ?? false,
        version: options.armVersion ?? 1,
      }),
    });
  }
  if (options.exception !== false) {
    raw.prepare(`
      INSERT INTO exchange_trade_sandbox_exceptions (
        id, trade_id, failure_code, evidence_sha256, safe_summary, status, detected_at
      ) VALUES (
        'exception_private', ?, ?, ?,
        'A controlled QA verification exception keeps exact-lot custody held.',
        'OPEN', 4
      )
    `).run(
      TRADE_ID,
      options.exceptionFailureCode ?? "QA_CONTROLLED_AUTOMATED_EXCEPTION",
      "f".repeat(64),
    );
    if (options.exceptionAudit !== false) {
      insertAudit(raw, {
        id: "audit_exception",
        requestId: "request-exception-0001",
        action: "PRIVATE_EXCHANGE_EXCEPTION_RECORDED",
        detail: JSON.stringify({
          evidenceSha256: options.exceptionAuditEvidence ?? "f".repeat(64),
          failureCode: options.exceptionAuditFailureCode
            ?? options.exceptionFailureCode
            ?? "QA_CONTROLLED_AUTOMATED_EXCEPTION",
          realFundsMoved: options.exceptionAuditRealFundsMoved ?? false,
        }),
      });
    }
  }
}

async function applyQuarantine(db, overrides = {}) {
  return await quarantinePrivateExchangeQaEscrow({
    db,
    directiveId: overrides.directiveId ?? DIRECTIVE_ID,
    requestId: overrides.requestId ?? REQUEST_ID,
    tradeId: overrides.tradeId ?? TRADE_ID,
  });
}

test("controlled QA quarantine is exact, privacy-safe, and idempotent", async () => {
  const { raw, db } = makeDb();
  seedPendingTrade(raw);

  assert.deepEqual(await applyQuarantine(db), { quarantined: true, replayed: false });
  const event = raw.prepare(`
    SELECT lot_id AS lotId, dedupe_key AS dedupeKey,
      verification_status AS verificationStatus, source_type AS sourceType,
      evidence_sha256 AS evidenceSha256, reason_code AS reasonCode
    FROM sealed_inventory_lot_events WHERE dedupe_key = ?
  `).get(DEDUPE_KEY);
  assert.deepEqual(
    {
      lotId: event.lotId,
      dedupeKey: event.dedupeKey,
      verificationStatus: event.verificationStatus,
      sourceType: event.sourceType,
      reasonCode: event.reasonCode,
    },
    {
      lotId: "lot_private",
      dedupeKey: DEDUPE_KEY,
      verificationStatus: "QUARANTINED",
      sourceType: "SYSTEM",
      reasonCode: "QA_CONTROLLED_QUARANTINE",
    },
  );
  assert.match(event.evidenceSha256, /^[0-9a-f]{64}$/);

  const audit = raw.prepare(`
    SELECT actor_type AS actorType, actor_member_id AS actorMemberId,
      outcome, detail_json AS detailJson
    FROM audit_events
    WHERE action = 'PRIVATE_EXCHANGE_QA_ESCROW_QUARANTINED'
      AND entity_type = 'exchange_trade' AND entity_id = ?
  `).get(TRADE_ID);
  assert.equal(audit.actorType, "SYSTEM");
  assert.equal(audit.actorMemberId, null);
  assert.equal(audit.outcome, "SUCCEEDED");
  const detail = JSON.parse(audit.detailJson);
  assert.equal(detail.reasonCode, "QA_CONTROLLED_QUARANTINE");
  assert.equal(detail.realFundsMoved, false);
  assert.equal(detail.externalProviderWrites, false);
  assert.match(detail.directiveSha256, /^[0-9a-f]{64}$/);
  assert.doesNotMatch(audit.detailJson, /seller_private|buyer_private|example\.test|lot_private/);
  assert.equal(audit.detailJson.includes(DIRECTIVE_ID), false);

  assert.deepEqual(await applyQuarantine(db, { requestId: "44444444-4444-4444-8444-444444444444" }), {
    quarantined: true,
    replayed: true,
  });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM sealed_inventory_lot_events WHERE dedupe_key = ?
  `).get(DEDUPE_KEY).count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM audit_events
    WHERE action = 'PRIVATE_EXCHANGE_QA_ESCROW_QUARANTINED' AND entity_id = ?
  `).get(TRADE_ID).count, 1);

  raw.prepare(`
    INSERT INTO sealed_inventory_lot_events (
      id, lot_id, dedupe_key, verification_status, source_type,
      evidence_sha256, reason_code, occurred_at
    ) VALUES (
      'fixture_later_reverification', 'lot_private', 'qa:fixture:later-reverification',
      'VERIFIED', 'OPERATIONS', ?, 'QA_FIXTURE_REVERIFIED', ?
    )
  `).run("7".repeat(64), Math.floor(Date.now() / 1000));
  await assert.rejects(
    () => applyQuarantine(db, { requestId: "55555555-5555-4555-8555-555555555555" }),
    PrivateExchangeQaStoreError,
  );
});

test("controlled QA quarantine fails closed when any binding guard is absent", async (t) => {
  const cases = [
    ["durable arm marker", { arm: false }],
    ["exact directive", { armDirective: "directive-qa-other" }],
    ["fixed scenario", { scenario: "FORCE_VERIFICATION_EXCEPTION" }],
    ["Demo arm marker", { armRuntimeMode: "PILOT" }],
    ["no-real-funds arm marker", { armRealFundsMoved: true }],
    ["no-provider-writes arm marker", { armExternalProviderWrites: true }],
    ["versioned arm marker", { armVersion: 2 }],
    ["open system exception", { exception: false }],
    ["system exception audit", { exceptionAudit: false }],
    ["exact QA exception", { exceptionFailureCode: "AUTOMATED_CUSTODY_MISMATCH" }],
    ["exception-audit failure binding", { exceptionAuditFailureCode: "AUTOMATED_CUSTODY_MISMATCH" }],
    ["exception-audit evidence binding", { exceptionAuditEvidence: "e".repeat(64) }],
    ["exception-audit simulated-money binding", { exceptionAuditRealFundsMoved: true }],
    ["one positive escrow lot", { splitLots: true }],
    ["lot isolated to escrow", { otherPositive: 1 }],
    ["whole trade quantity", { escrowQuantity: 1 }],
  ];

  for (const [name, options] of cases) {
    await t.test(name, async () => {
      const { raw, db } = makeDb();
      seedPendingTrade(raw, options);
      await assert.rejects(() => applyQuarantine(db), PrivateExchangeQaStoreError);
      assert.equal(raw.prepare(`
        SELECT COUNT(*) AS count FROM sealed_inventory_lot_events WHERE dedupe_key = ?
      `).get(DEDUPE_KEY).count, 0);
      assert.equal(raw.prepare(`
        SELECT COUNT(*) AS count FROM audit_events
        WHERE action = 'PRIVATE_EXCHANGE_QA_ESCROW_QUARANTINED'
      `).get().count, 0);
    });
  }

  await t.test("effective VERIFIED status", async () => {
    const { raw, db } = makeDb();
    seedPendingTrade(raw);
    raw.prepare(`
      INSERT INTO sealed_inventory_lot_events (
        id, lot_id, dedupe_key, verification_status, source_type,
        evidence_sha256, reason_code, occurred_at
      ) VALUES (
        'fixture_quarantine', 'lot_private', 'qa:fixture:quarantine',
        'QUARANTINED', 'SYSTEM', ?, 'QA_FIXTURE_QUARANTINE', ?
      )
    `).run("9".repeat(64), Math.floor(Date.now() / 1000));
    await assert.rejects(() => applyQuarantine(db), PrivateExchangeQaStoreError);
    assert.equal(raw.prepare(`
      SELECT COUNT(*) AS count FROM sealed_inventory_lot_events WHERE dedupe_key = ?
    `).get(DEDUPE_KEY).count, 0);
  });

  await t.test("DEMO and SIMULATION runtime", async () => {
    const { raw, db } = makeDb();
    seedPendingTrade(raw);
    raw.exec("DROP TRIGGER exchange_trades_immutable_identity");
    raw.exec("DROP TRIGGER exchange_trades_provider_reference_set_once");
    raw.prepare(`
      UPDATE exchange_trades
      SET runtime_mode = 'PILOT', payment_provider = 'PAYMENTCO'
      WHERE id = ?
    `).run(TRADE_ID);
    await assert.rejects(() => applyQuarantine(db), PrivateExchangeQaStoreError);
    assert.equal(raw.prepare(`
      SELECT COUNT(*) AS count FROM sealed_inventory_lot_events WHERE dedupe_key = ?
    `).get(DEDUPE_KEY).count, 0);
  });

  await t.test("lot product binding", async () => {
    const { raw, db } = makeDb();
    seedPendingTrade(raw);
    raw.exec("DROP TRIGGER sealed_inventory_lots_no_update");
    raw.prepare(`
      UPDATE sealed_inventory_lots SET product_id = 'cci-0030' WHERE id = 'lot_private'
    `).run();
    await assert.rejects(() => applyQuarantine(db), PrivateExchangeQaStoreError);
    assert.equal(raw.prepare(`
      SELECT COUNT(*) AS count FROM sealed_inventory_lot_events WHERE dedupe_key = ?
    `).get(DEDUPE_KEY).count, 0);
  });

  await t.test("lot warehouse binding", async () => {
    const { raw, db } = makeDb();
    seedPendingTrade(raw);
    raw.prepare(`
      INSERT INTO warehouses (code, merchant_id, name, state_code, status)
      VALUES ('QA-AZ-02', 'mrc_0001', 'QA mismatch warehouse', 'AZ', 'ACTIVE')
    `).run();
    raw.exec("DROP TRIGGER sealed_inventory_lots_no_update");
    raw.prepare(`
      UPDATE sealed_inventory_lots SET warehouse_code = 'QA-AZ-02' WHERE id = 'lot_private'
    `).run();
    await assert.rejects(() => applyQuarantine(db), PrivateExchangeQaStoreError);
    assert.equal(raw.prepare(`
      SELECT COUNT(*) AS count FROM sealed_inventory_lot_events WHERE dedupe_key = ?
    `).get(DEDUPE_KEY).count, 0);
  });
});

test("the final guard rolls back the event when state changes inside the batch", async () => {
  const { raw } = makeDb();
  seedPendingTrade(raw);
  const db = new NodeD1Database(raw, (database, index) => {
    if (index === 0) {
      database.prepare(`
        UPDATE exchange_trades SET status = 'MANUAL_REVIEW' WHERE id = ?
      `).run(TRADE_ID);
    }
  });

  await assert.rejects(() => applyQuarantine(db), PrivateExchangeQaStoreError);
  assert.equal(raw.prepare(`
    SELECT status FROM exchange_trades WHERE id = ?
  `).get(TRADE_ID).status, "PROCESSING");
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM sealed_inventory_lot_events WHERE dedupe_key = ?
  `).get(DEDUPE_KEY).count, 0);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM audit_events
    WHERE action = 'PRIVATE_EXCHANGE_QA_ESCROW_QUARANTINED'
  `).get().count, 0);
});

test("a concurrent unique failure re-reads the exact committed effect as a replay", async () => {
  const { raw } = makeDb();
  seedPendingTrade(raw);
  const db = new CommitThenUniqueFailureD1Database(raw);

  assert.deepEqual(await applyQuarantine(db), { quarantined: true, replayed: true });
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM sealed_inventory_lot_events WHERE dedupe_key = ?
  `).get(DEDUPE_KEY).count, 1);
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM audit_events
    WHERE action = 'PRIVATE_EXCHANGE_QA_ESCROW_QUARANTINED'
  `).get().count, 1);
});

test("invalid caller identifiers are rejected before any database write", async () => {
  const { raw, db } = makeDb();
  seedPendingTrade(raw);
  await assert.rejects(
    () => applyQuarantine(db, { directiveId: "bad" }),
    (error) => error instanceof PrivateExchangeQaStoreError
      && error.code === "PRIVATE_EXCHANGE_QA_INPUT_INVALID"
      && error.status === 400,
  );
  assert.equal(raw.prepare(`
    SELECT COUNT(*) AS count FROM sealed_inventory_lot_events WHERE dedupe_key = ?
  `).get(DEDUPE_KEY).count, 0);
});
