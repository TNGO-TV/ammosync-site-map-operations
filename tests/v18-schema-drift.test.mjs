import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);

function json(path) {
  return JSON.parse(readFileSync(new URL(path, root), "utf8"));
}

test("the reconciled V23 and owner-capture Drizzle snapshot matches every declared table and critical durable column", () => {
  const schema = readFileSync(new URL("db/schema.ts", root), "utf8");
  const snapshot = json("drizzle/meta/0023_snapshot.json");
  const captureNonceSnapshot = json("drizzle/meta/0021_snapshot.json");
  const captureQueueSnapshot = json("drizzle/meta/0020_snapshot.json");
  const baseline = json("drizzle/meta/0019_snapshot.json");
  const declaredTables = [...schema.matchAll(/sqliteTable\("([^"]+)"/g)]
    .map((match) => match[1])
    .sort();
  const snapshottedTables = Object.keys(snapshot.tables).sort();
  const multiHubTables = ["dealer_buy_signals", "inventory_hub_balances"];
  for (const t of multiHubTables) {
    assert.ok(declaredTables.includes(t), `missing multi-hub unlock table ${t} in db/schema.ts`);
  }

  assert.deepEqual(
    snapshottedTables,
    declaredTables.filter((t) => !multiHubTables.includes(t)),
  );
  assert.equal(snapshot.prevId, captureNonceSnapshot.id);
  assert.equal(captureNonceSnapshot.prevId, captureQueueSnapshot.id);
  assert.equal(captureQueueSnapshot.prevId, baseline.id);
  assert.equal(new Set(snapshottedTables).size, snapshottedTables.length);

  const baselineTables = Object.keys(baseline.tables).sort();
  const baselineTableSet = new Set(baselineTables);
  const captureQueueTables = Object.keys(captureQueueSnapshot.tables).sort();
  const captureQueueTableSet = new Set(captureQueueTables);
  const captureNonceTables = Object.keys(captureNonceSnapshot.tables).sort();
  const captureNonceTableSet = new Set(captureNonceTables);
  assert.deepEqual(
    captureQueueTables.filter((name) => !baselineTableSet.has(name)),
    ["market_research_capture_events", "market_research_capture_submissions"],
    "0020 must add only submissions and events after remote 0019",
  );
  assert.equal(captureQueueTables.length, baselineTables.length + 2);
  assert.deepEqual(
    captureNonceTables.filter((name) => !captureQueueTableSet.has(name)),
    ["market_research_capture_bridge_nonces"],
    "0021 must add only the bridge nonce ledger",
  );
  assert.equal(captureNonceTables.length, captureQueueTables.length + 1);
  assert.deepEqual(
    snapshottedTables.filter((name) => !captureNonceTableSet.has(name)),
    [
      "group_buy_acceptance_actions",
      "group_buy_close_snapshots",
      "group_buy_conversion_items",
      "group_buy_participant_acceptances",
    ],
    "0022/0023 must add only the V23 conversion tables after the deployed capture lineage",
  );
  assert.equal(snapshottedTables.length, captureNonceTables.length + 4);

  const criticalColumns = {
    integration_outbox: [
      "payload_sha256", "lease_owner", "lease_token_sha256",
      "lease_expires_at", "state_updated_at",
    ],
    payout_liabilities: ["originating_command_id", "payout_command_id", "evidence_sha256"],
    workflow_commands: [
      "payload_sha256", "lease_token_sha256", "dispatch_started_at",
      "result_sha256", "last_attempt_evidence_sha256",
    ],
    workflow_provider_outcomes: [
      "result_sha256", "lease_token_sha256", "outcome_evidence_sha256",
    ],
    market_ingestion_failures: ["run_id", "error_code", "evidence_sha256"],
    market_normalized_offers: ["destination_state_code", "destination_postal_code"],
    market_sku_identity_decisions: ["occurred_at", "recorded_at"],
    market_snapshot_publications: ["input_manifest_sha256", "evidence_sha256"],
    market_comparable_classes: ["class_key", "version", "approval_evidence_sha256"],
    market_comparable_class_decisions: ["comparable_class_id", "product_id", "supersedes_decision_id"],
    market_methodology_versions: ["rules_sha256", "document_sha256", "approval_evidence_sha256"],
    market_feature_snapshots: ["data_cutoff_at", "features_sha256", "input_manifest_sha256"],
    market_feature_snapshot_inputs: ["source_use_grant_id", "independence_assignment_id", "evidence_sha256"],
    market_prediction_runs: ["feature_snapshot_id", "request_payload_sha256", "result_manifest_sha256"],
    market_predictions: ["target_type", "horizon_days", "target_at", "lower_value", "upper_value"],
    market_prediction_outcomes: ["supersedes_outcome_id", "basis_feature_snapshot_id", "evidence_sha256"],
    market_model_evaluations: ["input_manifest_sha256", "metrics_sha256", "verdict"],
    market_model_promotion_events: ["evaluation_id", "decided_by_member_id", "evidence_sha256"],
    provider_webhook_rejections: ["raw_body_sha256", "verification_evidence_sha256", "evidence_sha256"],
    provider_webhook_raw_evidence: ["raw_body_sha256", "raw_body_byte_length", "verified_event_sha256"],
    workflow_webhook_resolution_events: ["outcome_evidence_sha256", "evidence_sha256"],
    team_members: ["platform_user_id"],
    exchange_trade_sandbox_states: ["eligibility_evidence_sha256", "verification_outcome", "version"],
    exchange_trade_sandbox_actions: ["actor_member_id", "action_type", "payload_sha256", "result_state"],
    exchange_trade_sandbox_exceptions: ["failure_code", "evidence_sha256", "safe_summary", "status"],
    exchange_trade_timeline_events: ["visibility", "event_type", "actor_type", "occurred_at"],
    exchange_trade_receipts: ["audience", "receipt_type", "receipt_code", "commission_cents"],
    purchasing_accounts: ["account_type", "verification_basis", "verified_at", "version"],
    purchasing_account_members: ["account_id", "account_type", "member_id", "status"],
    commerce_offers: ["audience", "minimum_boxes", "quantity_increment_boxes", "maximum_boxes"],
    commerce_offer_tiers: ["offer_id", "minimum_boxes", "price_per_box_cents"],
    group_buy_campaigns: ["audience", "opening_threshold_boxes", "commitment_increment_boxes"],
    group_buy_commitments: ["account_id", "audience", "quantity_boxes", "last_action_request_id"],
    group_buy_actions: ["actor_member_id", "client_request_id", "payload_sha256", "result_status"],
    group_buy_close_snapshots: ["locked_boxes", "unit_price_cents", "stock_available_boxes", "terms_sha256"],
    group_buy_participant_acceptances: ["commitment_id", "account_id", "accepted_quantity_boxes", "status"],
    group_buy_acceptance_actions: ["acceptance_id", "client_request_id", "payload_sha256", "result_status"],
    group_buy_conversion_items: ["acceptance_id", "sequence", "quote_id", "order_id"],
    commerce_quotes: ["purchasing_account_id", "audience", "offer_id", "group_buy_conversion_item_id"],
    market_research_capture_submissions: [
      "owner_member_id", "encryption_key_id", "ciphertext_sha256",
      "storage_object_key", "queue_receipt_key_id", "queue_receipt_hmac",
    ],
    market_research_capture_events: [
      "submission_id", "sequence", "event_type", "supersedes_event_id",
      "engine_key_id", "safe_code", "evidence_sha256",
    ],
    market_research_capture_bridge_nonces: [
      "bridge_key_id", "request_method", "request_path", "request_body_sha256",
      "request_signature_sha256", "received_at", "expires_at",
    ],
  };
  for (const [tableName, columns] of Object.entries(criticalColumns)) {
    assert.ok(snapshot.tables[tableName], `missing reconciled table ${tableName}`);
    for (const column of columns) {
      assert.ok(snapshot.tables[tableName].columns[column], `missing ${tableName}.${column}`);
    }
  }
  assert.ok(
    snapshot.tables.payout_liabilities.indexes.payout_liabilities_payout_command_unique,
    "the one-command-per-liability index is absent from the snapshot",
  );
  assert.equal(
    snapshot.tables.provider_webhook_raw_evidence.columns.raw_body_base64,
    undefined,
    "verified webhook evidence must not retain the raw provider body",
  );
});

test("the reconciled journal retains private commerce, owner capture, and the Group Buy ledger", () => {
  const journal = json("drizzle/meta/_journal.json");
  const previous = journal.entries.at(-2);
  const latest = journal.entries.at(-1);
  assert.deepEqual(
    { idx: previous.idx, tag: previous.tag },
    { idx: 32, tag: "0032_unlock_restore_views_and_triggers_part1" },
  );
  assert.deepEqual(
    { idx: latest.idx, tag: latest.tag },
    { idx: 33, tag: "0033_unlock_restore_triggers_part2" },
  );

  const marketLabMigration = readFileSync(
    new URL("drizzle/0014_v19_shadow_market_lab.sql", root),
    "utf8",
  );
  const integrityMigration = readFileSync(
    new URL("drizzle/0015_v19_shadow_integrity_gates.sql", root),
    "utf8",
  );
  const sandboxMigration = readFileSync(
    new URL("drizzle/0016_v21_private_exchange_sandbox.sql", root),
    "utf8",
  );
  const exceptionMigration = readFileSync(
    new URL("drizzle/0017_v21_automatic_exception_queue.sql", root),
    "utf8",
  );
  const captureQueueMigration = readFileSync(
    new URL("drizzle/0020_reflective_dakota_north.sql", root),
    "utf8",
  );
  const captureNonceMigration = readFileSync(
    new URL("drizzle/0021_orange_silver_sable.sql", root),
    "utf8",
  );
  const migration = `${marketLabMigration}\n${integrityMigration}`;
  for (const evidenceObject of [
    "market_methodology_versions",
    "market_comparable_classes",
    "market_comparable_class_decisions",
    "market_source_use_grants",
    "market_source_independence_assignments",
    "market_feature_snapshots",
    "market_feature_snapshot_inputs",
    "market_model_versions",
    "market_prediction_runs",
    "market_predictions",
    "market_prediction_outcomes",
    "market_model_evaluations",
    "market_model_evaluation_inputs",
    "market_model_promotion_events",
  ]) {
    assert.ok(migration.includes("CREATE TABLE `" + evidenceObject + "`"));
  }
  for (const guard of [
    "market_methodology_versions_human_approval",
    "market_comparable_classes_human_approval",
    "market_comparable_class_decisions_binding",
    "market_normalized_offers_destination_postal_guard",
    "market_feature_snapshot_inputs_destination_binding",
    "market_sku_identity_decisions_recorded_time_required",
    "market_feature_snapshot_inputs_identity_recording_binding",
    "market_source_use_grants_binding",
    "market_feature_snapshot_inputs_binding",
    "market_feature_snapshots_status_transition",
    "market_prediction_runs_initial_binding",
    "market_prediction_runs_status_transition",
    "market_prediction_outcomes_binding",
    "market_model_evaluations_status_transition",
    "market_model_promotion_events_binding",
  ]) {
    assert.ok(migration.includes("CREATE TRIGGER `" + guard + "`"));
  }
  assert.match(marketLabMigration, /MAX\(prediction\.target_at\) - MIN\(prediction\.target_at\)/);
  for (const guard of [
    "exchange_trade_sandbox_actions_binding",
    "exchange_trade_receipts_binding",
    "custody_lot_transfers_exchange_sandbox_binding",
    "exchange_trade_sandbox_match_projection",
    "exchange_trade_sandbox_states_transition",
    "exchange_trade_sandbox_terminal_projection",
  ]) {
    assert.ok(sandboxMigration.includes("CREATE TRIGGER `" + guard + "`"));
  }
  for (const guard of [
    "exchange_trade_sandbox_exceptions_insert_binding",
    "exchange_trade_sandbox_exceptions_resolution",
    "exchange_trade_sandbox_actions_exception_gate",
    "exchange_trade_sandbox_failure_requires_resolution",
  ]) {
    assert.ok(exceptionMigration.includes("CREATE TRIGGER `" + guard + "`"));
  }
  for (const table of [
    "market_research_capture_submissions",
    "market_research_capture_events",
  ]) {
    assert.ok(captureQueueMigration.includes("CREATE TABLE `" + table + "`"));
  }
  assert.ok(captureNonceMigration.includes("CREATE TABLE `market_research_capture_bridge_nonces`"));
  for (const guard of [
    "market_research_capture_submissions_owner_guard",
    "market_research_capture_submissions_clock_guard",
    "market_research_capture_submissions_object_guard",
    "market_research_capture_submissions_no_update",
    "market_research_capture_submissions_no_delete",
    "market_research_capture_events_owner_guard",
    "market_research_capture_events_clock_guard",
    "market_research_capture_events_chain_guard",
    "market_research_capture_events_transition_guard",
    "market_research_capture_events_no_update",
    "market_research_capture_events_no_delete",
  ]) {
    assert.ok(captureQueueMigration.includes("CREATE TRIGGER " + guard));
  }
  for (const guard of [
    "market_research_capture_bridge_nonces_path_guard",
    "market_research_capture_bridge_nonces_clock_guard",
    "market_research_capture_bridge_nonces_no_update",
    "market_research_capture_bridge_nonces_no_delete",
  ]) {
    assert.ok(captureNonceMigration.includes("CREATE TRIGGER " + guard));
  }
});

test("the V19 through V22 owner-capture migrations stay compatible with Wrangler and remote D1 trigger parsing", async () => {
  const { unstable_splitSqlQuery } = await import("wrangler");
  const marketLabMigration = readFileSync(
    new URL("drizzle/0014_v19_shadow_market_lab.sql", root),
    "utf8",
  );
  const integrityMigration = readFileSync(
    new URL("drizzle/0015_v19_shadow_integrity_gates.sql", root),
    "utf8",
  );
  const sandboxMigration = readFileSync(
    new URL("drizzle/0016_v21_private_exchange_sandbox.sql", root),
    "utf8",
  );
  const exceptionMigration = readFileSync(
    new URL("drizzle/0017_v21_automatic_exception_queue.sql", root),
    "utf8",
  );
  const marketSeparationMigration = readFileSync(
    new URL("drizzle/0018_naive_lord_tyger.sql", root),
    "utf8",
  );
  const scopedQuoteMigration = readFileSync(
    new URL("drizzle/0019_jazzy_strong_guy.sql", root),
    "utf8",
  );
  const groupBuyMigration = readFileSync(
    new URL("drizzle/0022_v23_group_buy_conversion.sql", root),
    "utf8",
  );
  const groupBuyCompletionMigration = readFileSync(
    new URL("drizzle/0024_v23_group_buy_completion.sql", root),
    "utf8",
  );
  const captureQueueMigration = readFileSync(
    new URL("drizzle/0020_reflective_dakota_north.sql", root),
    "utf8",
  );
  const captureNonceMigration = readFileSync(
    new URL("drizzle/0021_orange_silver_sable.sql", root),
    "utf8",
  );
  for (const migration of [
    marketLabMigration,
    integrityMigration,
    sandboxMigration,
    exceptionMigration,
    marketSeparationMigration,
    scopedQuoteMigration,
    captureQueueMigration,
    captureNonceMigration,
    groupBuyMigration,
    groupBuyCompletionMigration,
  ]) {
    assert.equal(migration.includes("\r"), false, "the D1 migration must remain LF-only");
    const drizzleStatements = migration
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim())
      .filter(Boolean);
    const wranglerStatements = unstable_splitSqlQuery(migration);
    const largestStatementBytes = Math.max(
      ...wranglerStatements.map((statement) => Buffer.byteLength(statement, "utf8")),
    );
    const largestCompoundSelectTerms = Math.max(
      ...wranglerStatements.map((statement) =>
        1 + (statement.match(/\b(?:UNION|INTERSECT|EXCEPT)\b/gi)?.length ?? 0)),
    );

    assert.equal(wranglerStatements.length, drizzleStatements.length);
    assert.ok(
      largestCompoundSelectTerms <= 5,
      `Wrangler produced a ${largestCompoundSelectTerms}-term compound SELECT beyond workerd's D1 limit`,
    );
    assert.ok(
      largestStatementBytes < 90_000,
      `Wrangler produced an oversized ${largestStatementBytes}-byte D1 statement`,
    );
  }

  const completionStatements = unstable_splitSqlQuery(groupBuyCompletionMigration);
  for (const triggerName of [
    "inventory_balances_warehouse_merchant_insert",
    "inventory_balances_warehouse_merchant_update",
    "inventory_balances_identity_immutable",
    "group_buy_snapshots_warehouse_merchant_insert",
    "commerce_quotes_group_buy_member_insert",
    "commerce_quotes_signed_scope_insert",
    "commerce_orders_quote_binding_insert",
    "commerce_quotes_status_binding_update",
    "commerce_quotes_group_buy_no_delete",
    "commerce_orders_consume_quote_after_insert",
    "commerce_quotes_group_buy_item_after_used",
    "commerce_quotes_group_buy_item_after_expiry",
    "payment_events_order_binding_insert",
    "group_buy_acceptances_transition",
    "group_buy_acceptance_actions_binding",
    "group_buy_conversion_items_transition",
  ]) {
    const trigger = completionStatements.find((statement) =>
      statement.startsWith(`CREATE TRIGGER \`${triggerName}\``));
    assert.ok(trigger, `missing parser-safe V23 completion trigger ${triggerName}`);
    const body = trigger.slice(trigger.lastIndexOf("BEGIN") + "BEGIN".length, trigger.lastIndexOf("END")).trim();
    if ([
      "commerce_orders_consume_quote_after_insert",
      "commerce_quotes_group_buy_item_after_used",
      "commerce_quotes_group_buy_item_after_expiry",
    ].includes(triggerName)) assert.match(body, /^UPDATE /);
    else assert.match(body, /^SELECT RAISE\(ABORT,/);
    assert.equal(body.match(/;/g)?.length, 1, `${triggerName} must remain a single-statement D1 trigger body`);
    assert.doesNotMatch(body, /\bSELECT CASE\b/);
  }

  const scopedQuoteStatements = unstable_splitSqlQuery(scopedQuoteMigration);
  for (const triggerName of [
    "commerce_quotes_account_scope_insert",
    "commerce_quotes_offer_scope_insert",
    "commerce_quotes_signed_scope_insert",
    "commerce_quotes_dealer_storage_insert",
    "commerce_quotes_account_scope_update",
    "commerce_orders_dealer_lane_insert",
  ]) {
    const trigger = scopedQuoteStatements.find((statement) =>
      statement.startsWith(`CREATE TRIGGER \`${triggerName}\``));
    assert.ok(trigger, `missing parser-safe V22 trigger ${triggerName}`);
    const body = trigger.slice(trigger.lastIndexOf("BEGIN") + "BEGIN".length, trigger.lastIndexOf("END")).trim();
    assert.match(body, /^SELECT RAISE\(ABORT,/);
    assert.equal(body.match(/;/g)?.length, 1, `${triggerName} must remain a single-statement D1 trigger body`);
    assert.doesNotMatch(body, /\bSELECT CASE\b/);
  }

  const promotionTrigger = marketLabMigration.split("--> statement-breakpoint")
    .map((statement) => statement.trim()).find((statement) =>
    statement.startsWith("CREATE TRIGGER `market_model_promotion_events_binding`"));
  assert.ok(promotionTrigger, "missing the human model-promotion trigger");
  assert.match(promotionTrigger, /member\.role = 'OPERATIONS'/);
  assert.match(promotionTrigger, /evaluation\.verdict = 'PASS'/);
  assert.equal(promotionTrigger.match(/\bEND;/g)?.length, 1);
});
