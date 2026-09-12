import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { ingestMarketEvidence } from "../lib/market-ingestion.ts";

const root = new URL("../", import.meta.url);
const hash = (character) => character.repeat(64);

function sqlFor(name) {
  return readFileSync(new URL(`drizzle/${name}`, root), "utf8")
    .replaceAll("--> statement-breakpoint", "");
}

class D1StatementAdapter {
  constructor(statement) { this.statement = statement; this.parameters = []; }
  bind(...parameters) { this.parameters = parameters; return this; }
  first() { return this.statement.get(...this.parameters) ?? null; }
  all() { return { results: this.statement.all(...this.parameters) }; }
  run() {
    const result = this.statement.run(...this.parameters);
    return { success: true, meta: { changes: Number(result.changes) } };
  }
}

class D1DatabaseAdapter {
  constructor(database) { this.database = database; }
  prepare(sql) { return new D1StatementAdapter(this.database.prepare(sql)); }
  batch(statements) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const results = statements.map((statement) => statement.run());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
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
    VALUES ('ops-shadow-lab', 'ops-shadow-lab@example.test', 'Shadow lab operator', 'OPERATIONS', 'ACTIVE')
  `).run();
  sqlite.prepare(`
    INSERT INTO market_sources (
      id, display_name, base_url, access_method, approval_status,
      authentication_policy, robots_policy, rate_limit_per_minute,
      approved_by_member_id, approval_evidence_sha256, created_at
    ) VALUES (
      'source-shadow-lab', 'Licensed shadow source', 'https://licensed.example.test/catalog',
      'LICENSED_API', 'APPROVED', 'APPROVED_CREDENTIAL', 'VERIFIED_COMPLIANT', 60,
      'ops-shadow-lab', ?, 100
    )
  `).run(hash("a"));
  sqlite.prepare(`
    INSERT INTO market_source_rights (
      id, source_id, decision, rights_basis, permitted_use, effective_at,
      expires_at, terms_evidence_sha256, approved_by_member_id, created_at
    ) VALUES (
      'rights-shadow-lab', 'source-shadow-lab', 'APPROVED', 'LICENSED_API',
      'INDEX_ELIGIBLE', 100, NULL, ?, 'ops-shadow-lab', 100
    )
  `).run(hash("b"));
  return { sqlite, db: new D1DatabaseAdapter(sqlite) };
}

function seedGovernance(sqlite) {
  sqlite.prepare(`
    INSERT INTO market_methodology_versions (
      id, version, scope, feature_schema_version, rules_json, rules_sha256,
      document_sha256, minimum_observations, minimum_independent_groups,
      minimum_completeness_bps, maximum_group_share_bps, minimum_savings_bps,
      reference_stale_after_seconds, supersedes_id, approved_by_member_id,
      approval_evidence_sha256, approved_at, effective_at, created_at
    ) VALUES (
      'method-shadow-v1', 'az-market-standard-v1-test', 'US_AZ_DELIVERED_BEFORE_TAX_V1',
      'shadow-features-v1', '{"minimumEvaluationOutcomes":1,"minimumEvaluationWindowSeconds":86400}',
      ?, ?, 1, 1, 10000, 10000, 500, 86400,
      NULL, 'ops-shadow-lab', ?, 100, 100, 100
    )
  `).run(hash("c"), hash("d"), hash("e"));
  const insertGrant = sqlite.prepare(`
    INSERT INTO market_source_use_grants (
      id, source_id, rights_record_id, use_type, decision, effective_at,
      expires_at, terms_evidence_sha256, approved_by_member_id, created_at
    ) VALUES (?, 'source-shadow-lab', 'rights-shadow-lab', ?, 'APPROVED', 100,
      NULL, ?, 'ops-shadow-lab', 100)
  `);
  insertGrant.run("grant-shadow-training", "MODEL_TRAINING", hash("f"));
  insertGrant.run("grant-shadow-evaluation", "MODEL_EVALUATION", hash("1"));
  insertGrant.run("grant-shadow-neutral", "NEUTRAL_RECOMMENDATION", hash("2"));
  sqlite.prepare(`
    INSERT INTO market_source_independence_assignments (
      id, source_id, group_key, decision, effective_at, evidence_sha256,
      approved_by_member_id, created_at
    ) VALUES (
      'independence-shadow-lab', 'source-shadow-lab', 'controller-shadow-lab',
      'ASSIGNED', 100, ?, 'ops-shadow-lab', 100
    )
  `).run(hash("3"));
}

function insertMethodology(sqlite, {
  id,
  version,
  supersedesId,
  effectiveAt,
  minimumObservations = 1,
  minimumIndependentGroups = 1,
  minimumCompletenessBps = 10_000,
  maximumGroupShareBps = 10_000,
  rulesJson = '{"minimumEvaluationOutcomes":1,"minimumEvaluationWindowSeconds":86400}',
}) {
  sqlite.prepare(`
    INSERT INTO market_methodology_versions (
      id, version, scope, feature_schema_version, rules_json, rules_sha256,
      document_sha256, minimum_observations, minimum_independent_groups,
      minimum_completeness_bps, maximum_group_share_bps, minimum_savings_bps,
      reference_stale_after_seconds, supersedes_id, approved_by_member_id,
      approval_evidence_sha256, approved_at, effective_at, created_at
    ) VALUES (
      ?, ?, 'US_AZ_DELIVERED_BEFORE_TAX_V1', 'shadow-features-v1', ?, ?, ?,
      ?, ?, ?, ?, 500, 86400, ?, 'ops-shadow-lab', ?, ?, ?, ?
    )
  `).run(
    id, version, rulesJson, hash("d"), hash("e"), minimumObservations,
    minimumIndependentGroups, minimumCompletenessBps, maximumGroupShareBps,
    supersedesId, hash("f"), effectiveAt, effectiveAt, effectiveAt,
  );
}

function product(sqlite) {
  return sqlite.prepare(`
    SELECT id, gtin, manufacturer, manufacturer_sku AS manufacturerSku,
      rounds_per_box AS roundsPerBox
    FROM intelligence_products WHERE status = 'ACTIVE' ORDER BY id LIMIT 1
  `).get();
}

async function ingestOffer(sqlite, db, { requestId, externalOfferId, observedAt, now }) {
  const item = product(sqlite);
  const offer = {
    externalOfferId,
    observedAt,
    sourceUrl: `https://licensed.example.test/catalog/${externalOfferId}`,
    retailer: "Licensed retailer",
    title: "Factory sealed ammunition",
    description: "Whole pack",
    gtin: item.gtin,
    manufacturer: item.manufacturer,
    manufacturerSku: item.manufacturerSku,
    packageCondition: "FACTORY_SEALED",
    packCount: 1,
    roundsPerPack: Number(item.roundsPerBox),
    itemPriceCents: 1_400,
    shipping: { cents: 100, status: "INCLUDED" },
    hazmat: { cents: 50, status: "INCLUDED" },
    handling: { cents: 0, status: "NOT_APPLICABLE" },
    currency: "USD",
    destinationStateCode: "AZ",
    destinationPostalCode: "85004",
    availability: "IN_STOCK",
  };
  const result = await ingestMarketEvidence({
    db,
    sourceId: "source-shadow-lab",
    requestId,
    requestUrl: "https://licensed.example.test/catalog/feed",
    rawBody: JSON.stringify(offer),
    mediaType: "application/json",
    checkpointAfter: `${externalOfferId}-checkpoint`,
    now,
    parse: (body) => JSON.parse(typeof body === "string"
      ? body
      : new TextDecoder().decode(body instanceof Uint8Array ? body : new Uint8Array(body))),
  });
  assert.equal(
    result.status,
    "SUCCEEDED",
    JSON.stringify(sqlite.prepare("SELECT error_code, detail_json FROM market_ingestion_failures ORDER BY occurred_at DESC LIMIT 1").get() ?? {}),
  );
  return result.offerId;
}

function seedTerminalRunOffer(sqlite, { suffix, status, completedAt }) {
  const item = product(sqlite);
  const runId = `run-${suffix}`;
  const fetchId = `fetch-${suffix}`;
  const rawId = `raw-${suffix}`;
  const offerId = `offer-${suffix}`;
  const dedupeHash = hash(status === "FAILED" ? "c" : "d");
  sqlite.prepare(`
    INSERT INTO market_ingestion_runs (
      id, source_id, rights_record_id, request_id, request_payload_sha256,
      data_mode, parser_version, rules_version, status, started_at
    ) VALUES (?, 'source-shadow-lab', 'rights-shadow-lab', ?, ?,
      'SHADOW', 'parser-terminal-test', 'rules-terminal-test', 'RUNNING', 1700)
  `).run(runId, `request-${suffix}`, hash("7"));
  sqlite.prepare(`
    INSERT INTO market_fetch_attempts (
      id, run_id, attempt_number, request_url, request_evidence_sha256,
      outcome, http_status, occurred_at
    ) VALUES (?, ?, 1, 'https://licensed.example.test/catalog/feed', ?,
      'RECEIVED', 200, 1800)
  `).run(fetchId, runId, hash("8"));
  sqlite.prepare(`
    INSERT INTO market_raw_evidence (
      id, run_id, fetch_attempt_id, source_id, data_mode, media_type,
      raw_body_base64, content_sha256, byte_length, retrieved_at
    ) VALUES (?, ?, ?, 'source-shadow-lab', 'SHADOW', 'application/json',
      'e30=', ?, 2, 1900)
  `).run(rawId, runId, fetchId, hash("9"));
  const landedPriceCents = 1_550;
  const roundsPerPack = Number(item.roundsPerBox);
  sqlite.prepare(`
    INSERT INTO market_normalized_offers (
      id, run_id, raw_evidence_id, source_id, external_offer_id, data_mode,
      observed_at, source_url, retailer, gtin, manufacturer, manufacturer_sku,
      package_condition, pack_count, rounds_per_pack, total_rounds,
      item_price_cents, mandatory_shipping_cents, mandatory_hazmat_cents,
      mandatory_handling_cents, currency, destination_state_code,
      destination_postal_code, mandatory_fees_confirmed, landed_price_cents,
      landed_price_per_round_micros, availability, disposition,
      prompt_injection_status, dedupe_sha256, parser_version, rules_version,
      created_at
    ) VALUES (?, ?, ?, 'source-shadow-lab', ?, 'SHADOW', 1800,
      ?, 'Licensed retailer', ?, ?, ?, 'FACTORY_SEALED', 1, ?, ?,
      1400, 100, 50, 0, 'USD', 'AZ', '85004', 1, ?, ?, 'IN_STOCK',
      'NORMALIZED', 'CLEAR', ?, 'parser-terminal-test', 'rules-terminal-test', 2000)
  `).run(
    offerId, runId, rawId, `external-${suffix}`,
    `https://licensed.example.test/catalog/${suffix}`,
    item.gtin, item.manufacturer, item.manufacturerSku, roundsPerPack, roundsPerPack,
    landedPriceCents, Math.round(landedPriceCents * 1_000_000 / roundsPerPack), dedupeHash,
  );
  sqlite.prepare(`
    INSERT INTO market_sku_identity_decisions (
      id, offer_id, decision_sequence, decision, match_basis, product_id,
      actor_type, evidence_sha256, occurred_at, recorded_at
    ) VALUES (?, ?, 1, 'APPROVED', 'EXACT_GTIN', ?, 'RULES', ?, 2050, 2050)
  `).run(`identity-${suffix}`, offerId, item.id, hash("b"));
  sqlite.prepare(`
    UPDATE market_ingestion_runs SET status = ?, completed_at = ? WHERE id = ?
  `).run(status, completedAt, runId);
  return offerId;
}

function startFeature(sqlite, {
  id,
  purpose,
  cutoff,
  builtAt,
  inputCount = 1,
  includedInputCount = inputCount,
  independentGroupCount = includedInputCount,
  maximumGroupShareBps = includedInputCount ? 10_000 : 0,
  methodologyId = "method-shadow-v1",
}) {
  sqlite.prepare(`
    INSERT INTO market_feature_snapshots (
      id, product_id, methodology_id, purpose, scope, data_mode,
      feature_schema_version, data_cutoff_at, built_at, features_json,
      features_sha256, input_manifest_sha256, input_count,
      included_input_count, independent_group_count, maximum_group_share_bps,
      status, created_at
    ) VALUES (
      ?, ?, ?, ?, 'US_AZ_DELIVERED_BEFORE_TAX_V1', 'SHADOW',
      'shadow-features-v1', ?, ?, '{}', ?, ?, ?, ?, ?, ?, 'BUILDING', ?
    )
  `).run(
    id, product(sqlite).id, methodologyId, purpose, cutoff, builtAt, hash("4"), hash("5"),
    inputCount, includedInputCount, independentGroupCount, maximumGroupShareBps, builtAt,
  );
}

function addFeatureInput(sqlite, {
  featureId,
  offerId,
  grantId,
  createdAt,
  inputOrder = 1,
  included = true,
}) {
  const identityId = sqlite.prepare(`
    SELECT id FROM market_sku_identity_decisions
    WHERE offer_id = ? AND decision = 'APPROVED'
  `).get(offerId).id;
  sqlite.prepare(`
    INSERT INTO market_feature_snapshot_inputs (
      feature_snapshot_id, offer_id, rights_record_id, source_use_grant_id,
      identity_decision_id, independence_assignment_id, input_order, included,
      price_eligible, availability_eligible, contribution_weight_bps,
      exclusion_reason, evidence_sha256, created_at
    ) VALUES (
      ?, ?, 'rights-shadow-lab', ?, ?, 'independence-shadow-lab', ?, ?,
      ?, ?, ?, ?, ?, ?
    )
  `).run(
    featureId, offerId, grantId, identityId, inputOrder, included ? 1 : 0,
    included ? 1 : 0, included ? 1 : 0, included ? 10_000 : 0,
    included ? null : "NOT_INCLUDED_IN_REFERENCE", hash("6"), createdAt,
  );
}

function sealFeature(sqlite, id, completedAt) {
  sqlite.prepare(`
    UPDATE market_feature_snapshots
    SET status = 'SEALED', terminal_evidence_sha256 = ?, completed_at = ?
    WHERE id = ?
  `).run(hash("7"), completedAt, id);
}

function registerModel(sqlite, { id, role, registeredAt }) {
  sqlite.prepare(`
    INSERT INTO market_model_versions (
      id, role, model_class, provider_key, model_name, model_version,
      methodology_id, feature_schema_version, targets_json, code_sha256,
      artifact_sha256, training_manifest_sha256, training_cutoff_at,
      hyperparameters_json, hyperparameters_sha256, registered_by_member_id,
      registration_evidence_sha256, registered_at
    ) VALUES (
      ?, ?, 'DETERMINISTIC', 'ammosync-shadow', ?, 'v1', 'method-shadow-v1',
      'shadow-features-v1', '["PRICE_PER_ROUND"]', ?, ?, ?, 2000, '{}', ?,
      'ops-shadow-lab', ?, ?
    )
  `).run(id, role, id, hash("8"), hash("9"), hash("a"), hash("b"), hash("c"), registeredAt);
}

test("the as-of feature ledger requires separate use rights, blocks late-known inputs and freezes sealed evidence", async () => {
  const { sqlite, db } = freshDatabase();
  seedGovernance(sqlite);
  const onTimeOfferId = await ingestOffer(sqlite, db, {
    requestId: "shadow-on-time-request",
    externalOfferId: "shadow-on-time-offer",
    observedAt: 1_000,
    now: 2_000,
  });
  const lateOfferId = await ingestOffer(sqlite, db, {
    requestId: "shadow-late-request",
    externalOfferId: "shadow-late-offer",
    observedAt: 1_100,
    now: 3_000,
  });

  startFeature(sqlite, { id: "feature-on-time", purpose: "MODEL_EVALUATION", cutoff: 2_500, builtAt: 2_600 });
  addFeatureInput(sqlite, { featureId: "feature-on-time", offerId: onTimeOfferId, grantId: "grant-shadow-evaluation", createdAt: 2_600 });
  sealFeature(sqlite, "feature-on-time", 2_700);
  assert.equal(sqlite.prepare("SELECT status FROM market_feature_snapshots WHERE id = 'feature-on-time'").get().status, "SEALED");
  assert.throws(() => sqlite.prepare("DELETE FROM market_feature_snapshots WHERE id = 'feature-on-time'").run(), /immutable/);
  assert.throws(() => sqlite.prepare("UPDATE market_feature_snapshot_inputs SET contribution_weight_bps = 9999 WHERE feature_snapshot_id = 'feature-on-time'").run(), /immutable/);

  sqlite.prepare(`
    INSERT INTO market_sku_identity_decisions (
      id, offer_id, decision_sequence, decision, match_basis, product_id,
      actor_type, evidence_sha256, decided_by_member_id, occurred_at, recorded_at
    ) VALUES (
      'identity-shadow-rejected', ?, 2, 'REJECTED', 'NONE', NULL,
      'HUMAN', ?, 'ops-shadow-lab', 2400, 2600
    )
  `).run(onTimeOfferId, hash("8"));
  startFeature(sqlite, { id: "feature-before-recorded-rejection", purpose: "BENCHMARK", cutoff: 2_450, builtAt: 2_800 });
  addFeatureInput(sqlite, {
    featureId: "feature-before-recorded-rejection", offerId: onTimeOfferId,
    grantId: "grant-shadow-neutral", createdAt: 2_800,
  });
  sealFeature(sqlite, "feature-before-recorded-rejection", 2_810);

  startFeature(sqlite, { id: "feature-after-recorded-rejection", purpose: "BENCHMARK", cutoff: 2_650, builtAt: 2_820 });
  assert.throws(() => addFeatureInput(sqlite, {
    featureId: "feature-after-recorded-rejection", offerId: onTimeOfferId,
    grantId: "grant-shadow-neutral", createdAt: 2_820,
  }), /as-of exact rights-cleared shadow offer/);

  startFeature(sqlite, { id: "feature-late", purpose: "BENCHMARK", cutoff: 2_500, builtAt: 3_100 });
  assert.throws(() => addFeatureInput(sqlite, {
    featureId: "feature-late", offerId: lateOfferId, grantId: "grant-shadow-neutral", createdAt: 3_100,
  }), /as-of exact rights-cleared shadow offer|identity decision recorded by the data cutoff/);

  startFeature(sqlite, { id: "feature-wrong-use", purpose: "MODEL_TRAINING", cutoff: 2_500, builtAt: 2_800 });
  assert.throws(() => addFeatureInput(sqlite, {
    featureId: "feature-wrong-use", offerId: onTimeOfferId, grantId: "grant-shadow-evaluation", createdAt: 2_800,
  }), /as-of exact rights-cleared shadow offer/);
});

test("feature inputs reject failed runs and evidence completed after the cutoff", () => {
  const { sqlite } = freshDatabase();
  seedGovernance(sqlite);
  const failedOfferId = seedTerminalRunOffer(sqlite, {
    suffix: "failed-feature-input", status: "FAILED", completedAt: 2200,
  });
  const lateOfferId = seedTerminalRunOffer(sqlite, {
    suffix: "late-feature-input", status: "SUCCEEDED", completedAt: 3000,
  });

  startFeature(sqlite, {
    id: "feature-failed-run", purpose: "BENCHMARK", cutoff: 2500, builtAt: 3100,
  });
  assert.throws(() => addFeatureInput(sqlite, {
    featureId: "feature-failed-run", offerId: failedOfferId,
    grantId: "grant-shadow-neutral", createdAt: 3100,
  }), /as-of exact rights-cleared shadow offer/);

  startFeature(sqlite, {
    id: "feature-late-completion", purpose: "BENCHMARK", cutoff: 2501, builtAt: 3100,
  });
  assert.throws(() => addFeatureInput(sqlite, {
    featureId: "feature-late-completion", offerId: lateOfferId,
    grantId: "grant-shadow-neutral", createdAt: 3100,
  }), /as-of exact rights-cleared shadow offer/);
});

test("feature sealing enforces each approved evidence gate", async () => {
  const { sqlite, db } = freshDatabase();
  seedGovernance(sqlite);
  const offerId = await ingestOffer(sqlite, db, {
    requestId: "shadow-gates-request-1",
    externalOfferId: "shadow-gates-offer-1",
    observedAt: 1_000,
    now: 2_000,
  });
  const secondOfferId = await ingestOffer(sqlite, db, {
    requestId: "shadow-gates-request-2",
    externalOfferId: "shadow-gates-offer-2",
    observedAt: 1_100,
    now: 2_100,
  });

  const cases = [
    {
      id: "method-gate-observations", version: "gate-observations", supersedesId: "method-shadow-v1",
      effectiveAt: 200, minimumObservations: 2,
    },
    {
      id: "method-gate-groups", version: "gate-groups", supersedesId: "method-gate-observations",
      effectiveAt: 300, minimumIndependentGroups: 2,
    },
    {
      id: "method-gate-concentration", version: "gate-concentration", supersedesId: "method-gate-groups",
      effectiveAt: 400, maximumGroupShareBps: 5_000,
    },
  ];
  for (const methodology of cases) {
    insertMethodology(sqlite, methodology);
    const featureId = `feature-${methodology.version}`;
    startFeature(sqlite, {
      id: featureId, purpose: "BENCHMARK", cutoff: 2_500, builtAt: 2_600,
      methodologyId: methodology.id,
    });
    addFeatureInput(sqlite, {
      featureId, offerId, grantId: "grant-shadow-neutral", createdAt: 2_600,
    });
    assert.throws(() => sealFeature(sqlite, featureId, 2_700), /invalid feature snapshot terminal transition/);
  }

  insertMethodology(sqlite, {
    id: "method-gate-completeness",
    version: "gate-completeness",
    supersedesId: "method-gate-concentration",
    effectiveAt: 500,
    minimumCompletenessBps: 8_000,
  });
  startFeature(sqlite, {
    id: "feature-gate-completeness", purpose: "BENCHMARK", cutoff: 2_500,
    builtAt: 2_600, inputCount: 2, includedInputCount: 1,
    independentGroupCount: 1, maximumGroupShareBps: 10_000,
    methodologyId: "method-gate-completeness",
  });
  addFeatureInput(sqlite, {
    featureId: "feature-gate-completeness", offerId,
    grantId: "grant-shadow-neutral", createdAt: 2_600,
  });
  addFeatureInput(sqlite, {
    featureId: "feature-gate-completeness", offerId: secondOfferId,
    grantId: "grant-shadow-neutral", createdAt: 2_600, inputOrder: 2, included: false,
  });
  assert.throws(
    () => sealFeature(sqlite, "feature-gate-completeness", 2_700),
    /invalid feature snapshot terminal transition/,
  );

  assert.throws(() => insertMethodology(sqlite, {
    id: "method-missing-evaluation-gates",
    version: "missing-evaluation-gates",
    supersedesId: "method-gate-completeness",
    effectiveAt: 600,
    rulesJson: "{}",
  }), /explicit evaluation gates/);
});

test("cross-brand comparability is an immutable human-approved class and two-product decision chain", () => {
  const { sqlite } = freshDatabase();
  seedGovernance(sqlite);
  const productId = product(sqlite).id;
  sqlite.prepare(`
    INSERT INTO team_members (id, email, display_name, role, status)
    VALUES ('customer-shadow-lab', 'customer-shadow-lab@example.test', 'Customer', 'CUSTOMER', 'ACTIVE')
  `).run();
  const insertClass = sqlite.prepare(`
    INSERT INTO market_comparable_classes (
      id, scope, class_key, version, criteria_json, criteria_sha256,
      supersedes_id, approved_by_member_id, approval_evidence_sha256,
      approved_at, created_at
    ) VALUES (?, 'US_AZ_DELIVERED_BEFORE_TAX_V1', '9mm-training-115gr-brass', ?,
      '{"calibre":"9mm","purpose":"training"}', ?, ?, ?, ?, ?, ?)
  `);
  assert.throws(() => insertClass.run(
    "comparable-class-customer", 1, hash("1"), null,
    "customer-shadow-lab", hash("2"), 100, 100,
  ), /Operations approval/);
  insertClass.run(
    "comparable-class-v1", 1, hash("1"), null,
    "ops-shadow-lab", hash("2"), 100, 100,
  );

  const insertDecision = sqlite.prepare(`
    INSERT INTO market_comparable_class_decisions (
      id, comparable_class_id, product_id, decision_sequence, decision,
      supersedes_decision_id, decision_basis_json, evidence_sha256,
      decided_by_member_id, occurred_at, created_at
    ) VALUES (?, 'comparable-class-v1', ?, ?, ?, ?,
      '{"specificationsVerified":true}', ?, ?, ?, ?)
  `);
  assert.throws(() => insertDecision.run(
    "comparable-decision-customer", productId, 1, "APPROVED", null,
    hash("3"), "customer-shadow-lab", 200, 200,
  ), /Operations approval/);
  insertDecision.run(
    "comparable-decision-v1", productId, 1, "APPROVED", null,
    hash("3"), "ops-shadow-lab", 200, 200,
  );
  insertDecision.run(
    "comparable-decision-v2", productId, 2, "REVOKED", "comparable-decision-v1",
    hash("4"), "ops-shadow-lab", 300, 300,
  );
  assert.throws(() => insertDecision.run(
    "comparable-decision-broken", productId, 3, "APPROVED", "comparable-decision-v1",
    hash("5"), "ops-shadow-lab", 400, 400,
  ), /unbroken decision chain/);
  assert.throws(() => sqlite.prepare(`
    UPDATE market_comparable_class_decisions SET decision = 'APPROVED'
    WHERE id = 'comparable-decision-v2'
  `).run(), /immutable/);
  assert.throws(() => sqlite.prepare(`
    DELETE FROM market_comparable_classes WHERE id = 'comparable-class-v1'
  `).run(), /immutable/);
});

test("predictions, matured outcomes, evaluation manifests and human promotions form an immutable chain", async () => {
  const { sqlite, db } = freshDatabase();
  seedGovernance(sqlite);
  const offerId = await ingestOffer(sqlite, db, {
    requestId: "shadow-learning-request",
    externalOfferId: "shadow-learning-offer",
    observedAt: 1_000,
    now: 2_000,
  });

  const cutoff = 2_500;
  startFeature(sqlite, { id: "feature-evaluation", purpose: "MODEL_EVALUATION", cutoff, builtAt: 2_600 });
  addFeatureInput(sqlite, { featureId: "feature-evaluation", offerId, grantId: "grant-shadow-evaluation", createdAt: 2_600 });
  sealFeature(sqlite, "feature-evaluation", 2_700);
  registerModel(sqlite, { id: "model-baseline", role: "BASELINE", registeredAt: 2_800 });
  registerModel(sqlite, { id: "model-challenger", role: "CHALLENGER", registeredAt: 2_800 });

  sqlite.prepare(`
    INSERT INTO market_prediction_runs (
      id, request_id, model_version_id, feature_snapshot_id, purpose, data_mode,
      request_payload_sha256, status, started_at, created_at
    ) VALUES (
      'run-challenger', 'prediction-request-shadow-001', 'model-challenger',
      'feature-evaluation', 'CHALLENGER', 'SHADOW', ?, 'RUNNING', 2900, 2900
    )
  `).run(hash("d"));
  const insertPrediction = sqlite.prepare(`
    INSERT INTO market_predictions (
      id, run_id, target_type, horizon_days, target_at, unit, point_value,
      lower_value, upper_value, interval_level_bps, evidence_sha256, created_at
    ) VALUES (?, 'run-challenger', 'PRICE_PER_ROUND', ?, ?,
      'MICROCENTS_PER_ROUND', ?, ?, ?, 9000, ?, 3000)
  `);
  for (const [days, point] of [[7, 31_000_000], [30, 30_000_000], [90, 29_000_000]]) {
    insertPrediction.run(
      `prediction-${days}`, days, cutoff + days * 86_400,
      point, point - 2_000_000, point + 2_000_000, hash(String(days).slice(0, 1)),
    );
  }
  const target7 = cutoff + 7 * 86_400;
  assert.throws(() => sqlite.prepare(`
    INSERT INTO market_predictions (
      id, run_id, target_type, horizon_days, target_at, unit, point_value,
      lower_value, upper_value, interval_level_bps, evidence_sha256, created_at
    ) VALUES ('prediction-hindsight', 'run-challenger', 'PRICE_PER_ROUND', 7, ?,
      'MICROCENTS_PER_ROUND', 31000000, 29000000, 33000000, 9000, ?, ?)
  `).run(target7, hash("0"), target7 + 1), /active run and exact horizon/);
  assert.throws(() => sqlite.prepare(`
    INSERT INTO market_predictions (
      id, run_id, target_type, horizon_days, target_at, unit, point_value,
      lower_value, upper_value, interval_level_bps, evidence_sha256, created_at
    ) VALUES ('prediction-unregistered-target', 'run-challenger', 'SUPPLY_PRESSURE', 7, ?,
      'BASIS_POINTS', 5000, 4000, 6000, 9000, ?, 3000)
  `).run(target7, hash("0")), /active run and exact horizon/);
  assert.throws(() => sqlite.prepare(`
    UPDATE market_prediction_runs
    SET status = 'SUCCEEDED', result_manifest_sha256 = ?,
      terminal_evidence_sha256 = ?, completed_at = ?
    WHERE id = 'run-challenger'
  `).run(hash("e"), hash("f"), target7 + 1), /invalid prediction run terminal transition/);
  sqlite.prepare(`
    UPDATE market_prediction_runs
    SET status = 'SUCCEEDED', result_manifest_sha256 = ?,
      terminal_evidence_sha256 = ?, completed_at = 3100
    WHERE id = 'run-challenger'
  `).run(hash("e"), hash("f"));
  assert.throws(() => sqlite.prepare("UPDATE market_predictions SET point_value = point_value + 1 WHERE id = 'prediction-7'").run(), /immutable/);

  const target30 = cutoff + 30 * 86_400;
  startFeature(sqlite, { id: "feature-outcome", purpose: "MODEL_EVALUATION", cutoff: target7, builtAt: target7 + 110 });
  addFeatureInput(sqlite, { featureId: "feature-outcome", offerId, grantId: "grant-shadow-evaluation", createdAt: target7 + 110 });
  sealFeature(sqlite, "feature-outcome", target7 + 120);

  assert.throws(() => sqlite.prepare(`
    INSERT INTO market_prediction_outcomes (
      id, prediction_id, sequence, event_type, basis_feature_snapshot_id,
      realized_value, unit, reason_code, evidence_sha256, recorded_at
    ) VALUES ('outcome-premature', 'prediction-30', 1, 'RECORDED',
      'feature-outcome', 30000000, 'MICROCENTS_PER_ROUND', 'REALIZED_MEDIAN', ?, ?)
  `).run(hash("1"), target30 - 1), /premature, mismatched or breaks/);

  sqlite.prepare(`
    INSERT INTO market_prediction_outcomes (
      id, prediction_id, sequence, event_type, basis_feature_snapshot_id,
      realized_value, unit, reason_code, evidence_sha256, recorded_at
    ) VALUES ('outcome-7-v1', 'prediction-7', 1, 'RECORDED',
      'feature-outcome', 30500000, 'MICROCENTS_PER_ROUND', 'REALIZED_MEDIAN', ?, ?)
  `).run(hash("2"), target7 + 200);

  const laterCutoff = cutoff + 86_400;
  const laterRunStartedAt = laterCutoff + 300;
  const laterTarget7 = laterCutoff + 7 * 86_400;
  startFeature(sqlite, {
    id: "feature-evaluation-later", purpose: "MODEL_EVALUATION",
    cutoff: laterCutoff, builtAt: laterCutoff + 100,
  });
  addFeatureInput(sqlite, {
    featureId: "feature-evaluation-later", offerId,
    grantId: "grant-shadow-evaluation", createdAt: laterCutoff + 100,
  });
  sealFeature(sqlite, "feature-evaluation-later", laterCutoff + 200);
  sqlite.prepare(`
    INSERT INTO market_prediction_runs (
      id, request_id, model_version_id, feature_snapshot_id, purpose, data_mode,
      request_payload_sha256, status, started_at, created_at
    ) VALUES (
      'run-challenger-later', 'prediction-request-shadow-002', 'model-challenger',
      'feature-evaluation-later', 'CHALLENGER', 'SHADOW', ?, 'RUNNING', ?, ?
    )
  `).run(hash("d"), laterRunStartedAt, laterRunStartedAt);
  const insertLaterPrediction = sqlite.prepare(`
    INSERT INTO market_predictions (
      id, run_id, target_type, horizon_days, target_at, unit, point_value,
      lower_value, upper_value, interval_level_bps, evidence_sha256, created_at
    ) VALUES (?, 'run-challenger-later', 'PRICE_PER_ROUND', ?, ?,
      'MICROCENTS_PER_ROUND', ?, ?, ?, 9000, ?, ?)
  `);
  for (const [days, point] of [[7, 30_500_000], [30, 29_500_000], [90, 28_500_000]]) {
    insertLaterPrediction.run(
      `prediction-later-${days}`, days, laterCutoff + days * 86_400,
      point, point - 2_000_000, point + 2_000_000,
      hash(String(days).slice(0, 1)), laterRunStartedAt + 10,
    );
  }
  sqlite.prepare(`
    UPDATE market_prediction_runs
    SET status = 'SUCCEEDED', result_manifest_sha256 = ?,
      terminal_evidence_sha256 = ?, completed_at = ?
    WHERE id = 'run-challenger-later'
  `).run(hash("e"), hash("f"), laterRunStartedAt + 20);
  startFeature(sqlite, {
    id: "feature-outcome-later", purpose: "MODEL_EVALUATION",
    cutoff: laterTarget7, builtAt: laterTarget7 + 110,
  });
  addFeatureInput(sqlite, {
    featureId: "feature-outcome-later", offerId,
    grantId: "grant-shadow-evaluation", createdAt: laterTarget7 + 110,
  });
  sealFeature(sqlite, "feature-outcome-later", laterTarget7 + 120);
  sqlite.prepare(`
    INSERT INTO market_prediction_outcomes (
      id, prediction_id, sequence, event_type, basis_feature_snapshot_id,
      realized_value, unit, reason_code, evidence_sha256, recorded_at
    ) VALUES ('outcome-later-7-v1', 'prediction-later-7', 1, 'RECORDED',
      'feature-outcome-later', 30200000, 'MICROCENTS_PER_ROUND',
      'REALIZED_MEDIAN', ?, ?)
  `).run(hash("2"), laterTarget7 + 200);

  const windowStart = target7 - 1;
  const windowEnd = windowStart + 90 * 86_400;
  assert.throws(() => sqlite.prepare(`
    INSERT INTO market_model_evaluations (
      id, model_version_id, baseline_model_version_id, methodology_id,
      target_type, horizon_days, window_start_at, window_end_at, sample_count,
      included_outcome_count, metrics_json, metrics_sha256, input_manifest_sha256,
      status, verdict, created_by_member_id, started_at
    ) VALUES (
      'evaluation-open-window', 'model-challenger', 'model-baseline', 'method-shadow-v1',
      'PRICE_PER_ROUND', 7, ?, ?, 1, 1, '{"weightedAbsoluteError":1000}',
      ?, ?, 'BUILDING', 'PENDING', 'ops-shadow-lab', ?
    )
  `).run(windowStart, windowEnd, hash("a"), hash("b"), windowEnd - 1), /evaluation must start BUILDING/);
  sqlite.prepare(`
    INSERT INTO market_model_evaluations (
      id, model_version_id, baseline_model_version_id, methodology_id,
      target_type, horizon_days, window_start_at, window_end_at, sample_count,
      included_outcome_count, metrics_json, metrics_sha256, input_manifest_sha256,
      status, verdict, created_by_member_id, started_at
    ) VALUES (
      'evaluation-short-window', 'model-challenger', 'model-baseline', 'method-shadow-v1',
      'PRICE_PER_ROUND', 7, ?, ?, 1, 1, '{"weightedAbsoluteError":1000}',
      ?, ?, 'BUILDING', 'PENDING', 'ops-shadow-lab', ?
    )
  `).run(windowStart, target7 + 1, hash("a"), hash("b"), target7 + 250);
  sqlite.prepare(`
    INSERT INTO market_model_evaluation_inputs (
      evaluation_id, prediction_id, outcome_id, input_order, included,
      exclusion_reason, evidence_sha256, created_at
    ) VALUES (
      'evaluation-short-window', 'prediction-7', 'outcome-7-v1', 1, 1, NULL, ?, ?
    )
  `).run(hash("c"), target7 + 250);
  assert.throws(() => sqlite.prepare(`
    UPDATE market_model_evaluations
    SET status = 'COMPLETED', verdict = 'PASS', terminal_evidence_sha256 = ?, completed_at = ?
    WHERE id = 'evaluation-short-window'
  `).run(hash("d"), target7 + 260), /invalid evaluation terminal transition/);

  sqlite.prepare(`
    INSERT INTO market_model_evaluations (
      id, model_version_id, baseline_model_version_id, methodology_id,
      target_type, horizon_days, window_start_at, window_end_at, sample_count,
      included_outcome_count, metrics_json, metrics_sha256, input_manifest_sha256,
      status, verdict, created_by_member_id, started_at
    ) VALUES (
      'evaluation-low-count', 'model-challenger', 'model-baseline', 'method-shadow-v1',
      'PRICE_PER_ROUND', 7, ?, ?, 1, 0, '{"weightedAbsoluteError":1000}',
      ?, ?, 'BUILDING', 'PENDING', 'ops-shadow-lab', ?
    )
  `).run(windowStart, windowEnd, hash("e"), hash("f"), windowEnd + 100);
  sqlite.prepare(`
    INSERT INTO market_model_evaluation_inputs (
      evaluation_id, prediction_id, outcome_id, input_order, included,
      exclusion_reason, evidence_sha256, created_at
    ) VALUES (
      'evaluation-low-count', 'prediction-7', 'outcome-7-v1', 1, 0,
      'EXCLUDED_FROM_PASSING_SAMPLE', ?, ?
    )
  `).run(hash("1"), windowEnd + 100);
  assert.throws(() => sqlite.prepare(`
    UPDATE market_model_evaluations
    SET status = 'COMPLETED', verdict = 'PASS', terminal_evidence_sha256 = ?, completed_at = ?
    WHERE id = 'evaluation-low-count'
  `).run(hash("2"), windowEnd + 110), /invalid evaluation terminal transition/);

  sqlite.prepare(`
    INSERT INTO market_model_evaluations (
      id, model_version_id, baseline_model_version_id, methodology_id,
      target_type, horizon_days, window_start_at, window_end_at, sample_count,
      included_outcome_count, metrics_json, metrics_sha256, input_manifest_sha256,
      status, verdict, created_by_member_id, started_at
    ) VALUES (
      'evaluation-fake-span', 'model-challenger', 'model-baseline', 'method-shadow-v1',
      'PRICE_PER_ROUND', 7, ?, ?, 1, 1, '{"weightedAbsoluteError":1000}',
      ?, ?, 'BUILDING', 'PENDING', 'ops-shadow-lab', ?
    )
  `).run(windowStart, windowEnd, hash("e"), hash("f"), windowEnd + 200);
  sqlite.prepare(`
    INSERT INTO market_model_evaluation_inputs (
      evaluation_id, prediction_id, outcome_id, input_order, included,
      exclusion_reason, evidence_sha256, created_at
    ) VALUES (
      'evaluation-fake-span', 'prediction-7', 'outcome-7-v1', 1, 1, NULL, ?, ?
    )
  `).run(hash("1"), windowEnd + 200);
  assert.throws(() => sqlite.prepare(`
    UPDATE market_model_evaluations
    SET status = 'COMPLETED', verdict = 'PASS', terminal_evidence_sha256 = ?, completed_at = ?
    WHERE id = 'evaluation-fake-span'
  `).run(hash("2"), windowEnd + 210), /invalid evaluation terminal transition/);

  sqlite.prepare(`
    INSERT INTO market_model_evaluations (
      id, model_version_id, baseline_model_version_id, methodology_id,
      target_type, horizon_days, window_start_at, window_end_at, sample_count,
      included_outcome_count, metrics_json, metrics_sha256, input_manifest_sha256,
      status, verdict, created_by_member_id, started_at
    ) VALUES (
      'evaluation-pass', 'model-challenger', 'model-baseline', 'method-shadow-v1',
      'PRICE_PER_ROUND', 7, ?, ?, 2, 2, '{"weightedAbsoluteError":1000}',
      ?, ?, 'BUILDING', 'PENDING', 'ops-shadow-lab', ?
    )
  `).run(windowStart, windowEnd, hash("3"), hash("4"), windowEnd + 300);
  sqlite.prepare(`
    INSERT INTO market_model_evaluation_inputs (
      evaluation_id, prediction_id, outcome_id, input_order, included,
      exclusion_reason, evidence_sha256, created_at
    ) VALUES (
      'evaluation-pass', 'prediction-7', 'outcome-7-v1', 1, 1, NULL, ?, ?
    )
  `).run(hash("5"), windowEnd + 300);
  sqlite.prepare(`
    INSERT INTO market_model_evaluation_inputs (
      evaluation_id, prediction_id, outcome_id, input_order, included,
      exclusion_reason, evidence_sha256, created_at
    ) VALUES (
      'evaluation-pass', 'prediction-later-7', 'outcome-later-7-v1', 2, 1, NULL, ?, ?
    )
  `).run(hash("0"), windowEnd + 300);
  sqlite.prepare(`
    UPDATE market_model_evaluations
    SET status = 'COMPLETED', verdict = 'PASS', terminal_evidence_sha256 = ?, completed_at = ?
    WHERE id = 'evaluation-pass'
  `).run(hash("6"), windowEnd + 400);
  assert.throws(() => sqlite.prepare(`
    INSERT INTO market_model_promotion_events (
      id, scope, target_type, sequence, event_type, from_model_version_id,
      to_model_version_id, evaluation_id, actor_type, decided_by_member_id,
      evidence_sha256, effective_at, created_at
    ) VALUES (
      'promotion-before-evaluation', 'US_AZ_DELIVERED_BEFORE_TAX_V1',
      'PRICE_PER_ROUND', 1, 'PROMOTED', NULL, 'model-challenger',
      'evaluation-pass', 'HUMAN', 'ops-shadow-lab', ?, ?, ?
    )
  `).run(hash("7"), windowEnd + 399, windowEnd + 400), /current passing evaluation/);
  sqlite.prepare(`
    INSERT INTO market_model_promotion_events (
      id, scope, target_type, sequence, event_type, from_model_version_id,
      to_model_version_id, evaluation_id, actor_type, decided_by_member_id,
      evidence_sha256, effective_at, created_at
    ) VALUES (
      'promotion-1', 'US_AZ_DELIVERED_BEFORE_TAX_V1', 'PRICE_PER_ROUND', 1,
      'PROMOTED', NULL, 'model-challenger', 'evaluation-pass', 'HUMAN',
      'ops-shadow-lab', ?, ?, ?
    )
  `).run(hash("7"), windowEnd + 500, windowEnd + 500);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM market_model_promotion_events").get().count, 1);
  assert.throws(() => sqlite.prepare("UPDATE market_model_evaluations SET metrics_json = '{}' WHERE id = 'evaluation-pass'").run(), /invalid evaluation terminal transition/);
  assert.throws(() => sqlite.prepare("DELETE FROM market_model_promotion_events WHERE id = 'promotion-1'").run(), /immutable/);
  assert.throws(() => sqlite.prepare(`
    INSERT INTO market_model_promotion_events (
      id, scope, target_type, sequence, event_type, from_model_version_id,
      to_model_version_id, evaluation_id, actor_type, decided_by_member_id,
      evidence_sha256, effective_at, created_at
    ) VALUES (
      'promotion-ai', 'US_AZ_DELIVERED_BEFORE_TAX_V1', 'PRICE_PER_ROUND', 2,
      'PROMOTED', 'model-challenger', 'model-challenger', 'evaluation-pass', 'AI',
      'ops-shadow-lab', ?, ?, ?
    )
  `).run(hash("8"), windowEnd + 600, windowEnd + 600), /CHECK constraint failed|Operations authority/);

  sqlite.prepare(`
    INSERT INTO market_prediction_outcomes (
      id, prediction_id, sequence, event_type, supersedes_outcome_id,
      basis_feature_snapshot_id, realized_value, unit, reason_code,
      evidence_sha256, recorded_at
    ) VALUES (
      'outcome-7-v2', 'prediction-7', 2, 'CORRECTED', 'outcome-7-v1',
      'feature-outcome', 30400000, 'MICROCENTS_PER_ROUND', 'SOURCE_CORRECTION', ?, ?
    )
  `).run(hash("9"), windowEnd + 700);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM market_prediction_outcomes WHERE prediction_id = 'prediction-7'").get().count, 2);
  assert.throws(() => sqlite.prepare("DELETE FROM market_prediction_outcomes WHERE id = 'outcome-7-v1'").run(), /immutable/);
  assert.deepEqual(sqlite.prepare("PRAGMA foreign_key_check").all(), []);
});
