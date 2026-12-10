import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { signQuotePayload, verifySignedQuote } from "../lib/signed-quote.ts";

const root = new URL("../", import.meta.url);
const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);
const HASH_C = "c".repeat(64);
const TERVORY_TABLES = [
  "tervory_cloud_heartbeat",
  "tervory_enrichment_events",
  "tervory_enrichment_facts",
  "tervory_job_events",
  "tervory_job_write_guards",
  "tervory_license_observations",
  "tervory_licenses",
  "tervory_locations",
  "tervory_monthly_snapshots",
  "tervory_organizations",
  "tervory_processing_jobs",
  "tervory_reconciliation_exceptions",
  "tervory_reconciliation_type_totals",
  "tervory_reconciliations",
  "tervory_source_evidence",
  "tervory_source_files",
  "tervory_source_records",
  "tervory_worker_events",
];

function makeDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    const sql = readFileSync(new URL(`drizzle/${name}`, root), "utf8")
      .replaceAll("--> statement-breakpoint", "");
    db.exec(sql);
  }
  return db;
}

function makeDbBeforeV22() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql") && entry < "0018_")
    .sort()) {
    const sql = readFileSync(new URL(`drizzle/${name}`, root), "utf8")
      .replaceAll("--> statement-breakpoint", "");
    db.exec(sql);
  }
  return db;
}

function applyMigration(db, name) {
  db.exec(readFileSync(new URL(`drizzle/${name}`, root), "utf8")
    .replaceAll("--> statement-breakpoint", ""));
}

function addPurchasingAccount(db, memberId, audience) {
  const accountId = `${audience.toLowerCase()}:test:${memberId}`;
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)")
    .run(memberId, `${memberId}@example.test`, `${audience} ${memberId}`);
  db.prepare(`
    INSERT INTO purchasing_accounts (
      id, account_type, display_name, state_code, status,
      verification_basis, verified_at, version
    ) VALUES (?, ?, ?, 'AZ', 'ACTIVE', ?, ?, 1)
  `).run(
    accountId,
    audience,
    `${audience} ${memberId}`,
    audience === "DEALER" ? "DEALER_VERIFIED" : "SELF_SERVICE",
    Math.floor(Date.now() / 1000),
  );
  db.prepare(`
    INSERT INTO purchasing_account_members (
      account_id, account_type, member_id, role, status
    ) VALUES (?, ?, ?, 'OWNER', 'ACTIVE')
  `).run(accountId, audience, memberId);
  return accountId;
}

function insertScopedQuote(db, input) {
  const fulfillment = input.fulfillment ?? (input.audience === "DEALER" ? "PICKUP" : "STORAGE");
  const subtotalCents = input.unitPriceCents * input.quantity;
  const signedPayloadJson = input.signedPayloadJson ?? JSON.stringify({
    version: 2,
    quoteId: input.id,
    memberId: input.memberId,
    purchasingAccountId: input.accountId,
    audience: input.audience,
    offerId: input.offerId,
    productId: input.productId,
    merchantId: "mrc_0001",
    quantity: input.quantity,
    fulfillment,
    unitPriceCents: input.unitPriceCents,
    subtotalCents,
    marketReferenceCents: input.marketReferenceCents,
    runtimeMode: "DEMO",
    eligibilityEvidenceSha256: HASH_C,
    expiresAt: 9999999999,
    signedAt: 1,
  });
  db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, purchasing_account_id, audience, offer_id,
      product_id, merchant_id, client_request_id, quantity, fulfillment,
      unit_price_cents, subtotal_cents, market_reference_cents, status,
      expires_at, runtime_mode, signed_payload_json, signed_payload_sha256,
      signature_sha256, signing_key_id, signed_at, eligibility_evidence_sha256
    ) VALUES (?, ?, ?, ?, ?, ?, 'mrc_0001', ?, ?, ?, ?, ?, ?, 'ACTIVE',
      9999999999, 'DEMO', ?, ?, ?, 'v22-test-key', 1, ?)
  `).run(
    input.id,
    input.memberId,
    input.accountId,
    input.audience,
    input.offerId,
    input.productId,
    input.clientRequestId,
    input.quantity,
    fulfillment,
    input.unitPriceCents,
    subtotalCents,
    input.marketReferenceCents,
    signedPayloadJson,
    HASH_A,
    HASH_B,
    HASH_C,
  );
}

test("V23 migrations create strict, distinct consumer and dealer offer markets", () => {
  const db = makeDb();
  const tableNames = db.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
    ORDER BY name
  `).all().map((row) => row.name);
  assert.equal(tableNames.filter((name) => !name.startsWith("tervory_")).length, 115);
  assert.deepEqual(tableNames.filter((name) => name.startsWith("tervory_")), TERVORY_TABLES);
  assert.deepEqual(
    db.prepare(`
      SELECT name FROM sqlite_master
      WHERE type = 'table' AND name LIKE 'market_research_capture_%'
      ORDER BY name
    `).all().map((row) => row.name),
    [
      "market_research_capture_bridge_nonces",
      "market_research_capture_events",
      "market_research_capture_submissions",
    ],
  );

  const offers = db.prepare(`
    SELECT audience, price_per_box_cents AS pricePerBoxCents,
      minimum_boxes AS minimumBoxes, quantity_increment_boxes AS incrementBoxes,
      maximum_boxes AS maximumBoxes, display_unit AS displayUnit
    FROM commerce_offers
    WHERE product_id = 'norma-620340050' AND runtime_mode = 'DEMO'
    ORDER BY audience
  `).all();
  assert.deepEqual(offers.map((offer) => offer.audience), ["CONSUMER", "DEALER"]);
  const consumer = offers.find((offer) => offer.audience === "CONSUMER");
  const dealer = offers.find((offer) => offer.audience === "DEALER");
  assert.deepEqual(
    { minimum: consumer.minimumBoxes, increment: consumer.incrementBoxes, maximum: consumer.maximumBoxes, unit: consumer.displayUnit },
    { minimum: 1, increment: 1, maximum: 50, unit: "BOX" },
  );
  assert.deepEqual(
    { minimum: dealer.minimumBoxes, increment: dealer.incrementBoxes, maximum: dealer.maximumBoxes, unit: dealer.displayUnit },
    { minimum: 20, increment: 20, maximum: 40, unit: "CASE" },
  );
  assert.ok(dealer.pricePerBoxCents < consumer.pricePerBoxCents);
});

test("V22 upgrade skips optional demo campaigns when their seeded product is inactive", () => {
  const db = makeDbBeforeV22();
  db.prepare("UPDATE products SET status = 'INACTIVE' WHERE id = 'norma-620340050'").run();
  applyMigration(db, "0018_naive_lord_tyger.sql");
  applyMigration(db, "0019_jazzy_strong_guy.sql");
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM commerce_offers WHERE product_id = 'norma-620340050'").get().count,
    0,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM group_buy_campaigns WHERE product_id = 'norma-620340050'").get().count,
    0,
  );
});

test("a populated V21 database preserves authentic signed V1 quotes but requires V2 scope after cutover", async () => {
  const db = makeDbBeforeV22();
  db.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)")
    .run("usr_v21_upgrade", "v21-upgrade@example.test", "V21 Upgrade");
  const legacyPayload = {
    quoteId: "quote:v21:preserved",
    memberId: "usr_v21_upgrade",
    productId: "norma-620340050",
    merchantId: "mrc_0001",
    quantity: 2,
    fulfillment: "STORAGE",
    unitPriceCents: 1395,
    subtotalCents: 2790,
    marketReferenceCents: 1460,
    runtimeMode: "DEMO",
    eligibilityEvidenceSha256: HASH_C,
    expiresAt: 9999999999,
    signedAt: 1000,
    version: 1,
  };
  const signedLegacy = await signQuotePayload({ payload: legacyPayload, environment: {} });
  db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents,
      status, expires_at, runtime_mode, signed_payload_json,
      signed_payload_sha256, signature_sha256, signing_key_id, signed_at,
      eligibility_evidence_sha256
    ) VALUES (
      'quote:v21:preserved', 'usr_v21_upgrade', 'norma-620340050', 'mrc_0001',
      'quote-v21-preserved', 2, 'STORAGE', 1395, 2790, 1460,
      'ACTIVE', 9999999999, 'DEMO', ?, ?, ?, ?, ?, ?
    )
  `).run(
    signedLegacy.signedPayloadJson,
    signedLegacy.signedPayloadSha256,
    signedLegacy.signatureSha256,
    signedLegacy.signingKeyId,
    legacyPayload.signedAt,
    legacyPayload.eligibilityEvidenceSha256,
  );

  applyMigration(db, "0018_naive_lord_tyger.sql");
  applyMigration(db, "0019_jazzy_strong_guy.sql");

  const upgraded = db.prepare(`
    SELECT purchasing_account_id AS accountId, audience, offer_id AS offerId,
      runtime_mode AS runtimeMode, signed_payload_json AS signedPayloadJson,
      signed_payload_sha256 AS signedPayloadSha256,
      signature_sha256 AS signatureSha256, signing_key_id AS signingKeyId,
      signed_at AS signedAt, eligibility_evidence_sha256 AS eligibilityEvidenceSha256,
      status
    FROM commerce_quotes WHERE id = 'quote:v21:preserved'
  `).get();
  assert.equal(upgraded.accountId, null);
  assert.equal(upgraded.audience, null);
  assert.equal(upgraded.offerId, null);
  assert.equal(upgraded.signedPayloadJson, signedLegacy.signedPayloadJson);
  await verifySignedQuote({
    stored: { ...upgraded, legacyUnsignedV17: 0 },
    expectedPayload: legacyPayload,
    environment: {},
    now: 1500,
  });
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM purchasing_account_members WHERE member_id = 'usr_v21_upgrade' AND account_type = 'CONSUMER'").get().count,
    1,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'trigger' AND name IN ('commerce_quotes_signature_insert', 'commerce_quotes_identity_immutable')").get().count,
    2,
  );
  db.prepare("UPDATE commerce_quotes SET status = 'EXPIRED' WHERE id = 'quote:v21:preserved'").run();
  assert.equal(db.prepare("SELECT status FROM commerce_quotes WHERE id = 'quote:v21:preserved'").get().status, "EXPIRED");
  assert.throws(() => db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, product_id, merchant_id, client_request_id, quantity,
      fulfillment, unit_price_cents, subtotal_cents, market_reference_cents,
      status, expires_at, runtime_mode, signed_payload_json,
      signed_payload_sha256, signature_sha256, signing_key_id, signed_at,
      eligibility_evidence_sha256
    ) VALUES (
      'quote:v22:unscoped', 'usr_v21_upgrade', 'norma-620340050', 'mrc_0001',
      'quote-v22-unscoped', 2, 'STORAGE', 1395, 2790, 1460,
      'ACTIVE', 9999999999, 'DEMO', ?, ?, ?, ?, ?, ?
    )
  `).run(
    signedLegacy.signedPayloadJson,
    signedLegacy.signedPayloadSha256,
    signedLegacy.signatureSha256,
    signedLegacy.signingKeyId,
    legacyPayload.signedAt,
    legacyPayload.eligibilityEvidenceSha256,
  ), /account scope is required/);
});

test("database rejects audience spoofing for memberships, commitments, and quotes", () => {
  const db = makeDb();
  const consumerAccountId = addPurchasingAccount(db, "usr_v22_consumer", "CONSUMER");
  const dealerAccountId = addPurchasingAccount(db, "usr_v22_dealer", "DEALER");
  const now = Math.floor(Date.now() / 1000);

  assert.throws(() => db.prepare(`
    INSERT INTO purchasing_account_members (account_id, account_type, member_id, role, status)
    VALUES (?, 'DEALER', 'usr_v22_consumer', 'OWNER', 'ACTIVE')
  `).run(consumerAccountId), /audience mismatch/);

  assert.throws(() => db.prepare(`
    INSERT INTO group_buy_commitments (
      id, campaign_id, account_id, created_by_member_id, audience,
      quantity_boxes, status, version, last_action_request_id, created_at, updated_at
    ) VALUES (
      'commit:cross-audience', 'group:demo:dealer:norma-124', ?,
      'usr_v22_consumer', 'DEALER', 20, 'ACTIVE', 1,
      '00000000-0000-4000-8000-000000000001', ?, ?
    )
  `).run(consumerAccountId, now, now), /account, audience, window or quantity mismatch/);

  const marketReference = db.prepare(`
    SELECT index_price_cents AS price FROM market_snapshots
    WHERE product_id = 'norma-620340050' ORDER BY observed_at DESC LIMIT 1
  `).get().price;
  const consumerOffer = db.prepare("SELECT id, price_per_box_cents AS price FROM commerce_offers WHERE product_id = 'norma-620340050' AND audience = 'CONSUMER'").get();
  const dealerOffer = db.prepare("SELECT id, price_per_box_cents AS price FROM commerce_offers WHERE product_id = 'norma-620340050' AND audience = 'DEALER'").get();

  insertScopedQuote(db, {
    id: "quote:v22:consumer",
    memberId: "usr_v22_consumer",
    accountId: consumerAccountId,
    audience: "CONSUMER",
    offerId: consumerOffer.id,
    productId: "norma-620340050",
    clientRequestId: "quote-v22-consumer",
    quantity: 1,
    unitPriceCents: consumerOffer.price,
    marketReferenceCents: marketReference,
  });
  assert.equal(db.prepare("SELECT audience FROM commerce_quotes WHERE id = 'quote:v22:consumer'").get().audience, "CONSUMER");

  assert.throws(() => insertScopedQuote(db, {
    id: "quote:v22:missing-signed-offer",
    memberId: "usr_v22_consumer",
    accountId: consumerAccountId,
    audience: "CONSUMER",
    offerId: consumerOffer.id,
    productId: "norma-620340050",
    clientRequestId: "quote-v22-missing-signed-offer",
    quantity: 1,
    unitPriceCents: consumerOffer.price,
    marketReferenceCents: marketReference,
    signedPayloadJson: JSON.stringify({
      version: 2,
      purchasingAccountId: consumerAccountId,
      audience: "CONSUMER",
    }),
  }), /scope is not bound|signed account scope mismatch/);

  assert.throws(() => insertScopedQuote(db, {
    id: "quote:v22:spoofed",
    memberId: "usr_v22_consumer",
    accountId: consumerAccountId,
    audience: "DEALER",
    offerId: dealerOffer.id,
    productId: "norma-620340050",
    clientRequestId: "quote-v22-spoofed",
    quantity: 20,
    unitPriceCents: dealerOffer.price,
    marketReferenceCents: marketReference,
  }), /account or offer is unavailable/);

  assert.throws(() => insertScopedQuote(db, {
    id: "quote:v22:dealer-storage-blocked",
    memberId: "usr_v22_dealer",
    accountId: dealerAccountId,
    audience: "DEALER",
    offerId: dealerOffer.id,
    productId: "norma-620340050",
    clientRequestId: "quote-v22-dealer-storage-blocked",
    quantity: 20,
    fulfillment: "STORAGE",
    unitPriceCents: dealerOffer.price,
    marketReferenceCents: marketReference,
  }), /dealer storage requires/);

  insertScopedQuote(db, {
    id: "quote:v22:dealer",
    memberId: "usr_v22_dealer",
    accountId: dealerAccountId,
    audience: "DEALER",
    offerId: dealerOffer.id,
    productId: "norma-620340050",
    clientRequestId: "quote-v22-dealer",
    quantity: 20,
    unitPriceCents: dealerOffer.price,
    marketReferenceCents: marketReference,
  });
});

test("group opening is driven by committed boxes and creates a durable locked state", () => {
  const db = makeDb();
  const accountId = addPurchasingAccount(db, "usr_v22_quantity", "CONSUMER");
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    INSERT INTO group_buy_campaigns (
      id, offer_id, product_id, merchant_id, audience, title, status,
      opening_threshold_boxes, minimum_commitment_boxes,
      commitment_increment_boxes, maximum_commitment_boxes,
      opens_at, closes_at, runtime_mode
    ) VALUES (
      'group:test:quantity-not-headcount', 'offer:demo:consumer:norma-620340050',
      'norma-620340050', 'mrc_0001', 'CONSUMER', 'Quantity threshold test', 'DRAFT',
      30, 10, 10, 40, ?, ?, 'DEMO'
    )
  `).run(now, now + 1000);
  db.prepare(`
    INSERT INTO group_buy_tiers (campaign_id, sequence, threshold_boxes, price_per_box_cents)
    VALUES ('group:test:quantity-not-headcount', 1, 30, 1300)
  `).run();
  db.prepare(`
    UPDATE group_buy_campaigns SET status = 'OPEN', updated_at = CURRENT_TIMESTAMP
    WHERE id = 'group:test:quantity-not-headcount'
  `).run();
  db.prepare(`
    INSERT INTO group_buy_commitments (
      id, campaign_id, account_id, created_by_member_id, audience,
      quantity_boxes, status, version, last_action_request_id, created_at, updated_at
    ) VALUES (
      'commit:test:quantity', 'group:test:quantity-not-headcount', ?, ?,
      'CONSUMER', 40, 'ACTIVE', 1, '00000000-0000-4000-8000-000000000002', ?, ?
    )
  `).run(accountId, "usr_v22_quantity", now, now);
  db.prepare(`
    UPDATE group_buy_campaigns
    SET status = 'LOCKED', updated_at = CURRENT_TIMESTAMP
    WHERE id = 'group:test:quantity-not-headcount' AND status = 'OPEN'
      AND (SELECT COALESCE(SUM(quantity_boxes), 0) FROM group_buy_commitments
        WHERE campaign_id = group_buy_campaigns.id AND status = 'ACTIVE') >= opening_threshold_boxes
  `).run();
  const result = db.prepare(`
    SELECT campaign.status, COUNT(DISTINCT commitment.account_id) AS participants,
      SUM(commitment.quantity_boxes) AS boxes
    FROM group_buy_campaigns campaign
    JOIN group_buy_commitments commitment ON commitment.campaign_id = campaign.id
    WHERE campaign.id = 'group:test:quantity-not-headcount'
  `).get();
  assert.deepEqual({ ...result }, { status: "LOCKED", participants: 1, boxes: 40 });
  assert.throws(() => db.prepare(`
    UPDATE group_buy_campaigns SET status = 'OPEN'
    WHERE id = 'group:test:quantity-not-headcount'
  `).run(), /invalid group campaign status transition/);
  assert.throws(() => db.prepare(`
    UPDATE group_buy_campaigns SET status = 'DRAFT'
    WHERE id = 'group:test:quantity-not-headcount'
  `).run(), /invalid group campaign status transition/);
  assert.throws(() => db.prepare(`
    UPDATE group_buy_commitments
    SET status = 'WITHDRAWN', version = 2,
      last_action_request_id = '00000000-0000-4000-8000-000000000099',
      updated_at = ?, withdrawn_at = ?
    WHERE id = 'commit:test:quantity'
  `).run(now + 1, now + 1), /invalid group commitment transition/);
  assert.throws(() => db.prepare(`
    INSERT INTO group_buy_tiers (campaign_id, sequence, threshold_boxes, price_per_box_cents)
    VALUES ('group:test:quantity-not-headcount', 2, 60, 1200)
  `).run(), /only be added while the campaign is a draft/);
  assert.throws(() => db.prepare(`
    UPDATE group_buy_tiers SET price_per_box_cents = 1
    WHERE campaign_id = 'group:test:quantity-not-headcount'
  `).run(), /tiers are immutable/);
});

test("group commitment writes fail closed when the bound offer is deactivated", () => {
  const db = makeDb();
  const accountId = addPurchasingAccount(db, "usr_v22_offer_race", "CONSUMER");
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    UPDATE commerce_offers SET status = 'INACTIVE'
    WHERE id = 'offer:demo:consumer:norma-620340050'
  `).run();
  assert.throws(() => db.prepare(`
    INSERT INTO group_buy_commitments (
      id, campaign_id, account_id, created_by_member_id, audience,
      quantity_boxes, status, version, last_action_request_id, created_at, updated_at
    ) VALUES (
      'commit:test:inactive-offer', 'group:demo:consumer:norma-124', ?, ?,
      'CONSUMER', 2, 'ACTIVE', 1, '00000000-0000-4000-8000-000000000098', ?, ?
    )
  `).run(accountId, "usr_v22_offer_race", now, now), /account, audience, window or quantity mismatch/);
});

test("group commitment action history is append-only and withdrawals leave no active demand", () => {
  const db = makeDb();
  const accountId = addPurchasingAccount(db, "usr_v22_action", "CONSUMER");
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    INSERT INTO group_buy_commitments (
      id, campaign_id, account_id, created_by_member_id, audience,
      quantity_boxes, status, version, last_action_request_id, created_at, updated_at
    ) VALUES (
      'commit:test:action', 'group:demo:consumer:norma-124', ?, ?,
      'CONSUMER', 20, 'ACTIVE', 1, '00000000-0000-4000-8000-000000000003', ?, ?
    )
  `).run(accountId, "usr_v22_action", now, now);
  db.prepare(`
    INSERT INTO group_buy_actions (
      id, commitment_id, campaign_id, account_id, actor_member_id, audience,
      client_request_id, action_type, quantity_boxes, payload_sha256,
      result_status, created_at
    ) VALUES (
      'action:test:join', 'commit:test:action', 'group:demo:consumer:norma-124',
      ?, ?, 'CONSUMER', '00000000-0000-4000-8000-000000000003',
      'JOIN', 20, ?, 'ACTIVE', ?
    )
  `).run(accountId, "usr_v22_action", HASH_A, now);
  assert.throws(() => db.prepare("UPDATE group_buy_actions SET quantity_boxes = 2 WHERE id = 'action:test:join'").run(), /append-only/);

  const withdrawTime = now + 1;
  db.prepare(`
    UPDATE group_buy_commitments
    SET status = 'WITHDRAWN', version = 2,
      last_action_request_id = '00000000-0000-4000-8000-000000000004',
      updated_at = ?, withdrawn_at = ?
    WHERE id = 'commit:test:action'
  `).run(withdrawTime, withdrawTime);
  db.prepare(`
    INSERT INTO group_buy_actions (
      id, commitment_id, campaign_id, account_id, actor_member_id, audience,
      client_request_id, action_type, quantity_boxes, payload_sha256,
      result_status, created_at
    ) VALUES (
      'action:test:withdraw', 'commit:test:action', 'group:demo:consumer:norma-124',
      ?, ?, 'CONSUMER', '00000000-0000-4000-8000-000000000004',
      'WITHDRAW', 20, ?, 'WITHDRAWN', ?
    )
  `).run(accountId, "usr_v22_action", HASH_B, withdrawTime);
  assert.equal(db.prepare("SELECT COALESCE(SUM(quantity_boxes), 0) AS boxes FROM group_buy_commitments WHERE campaign_id = 'group:demo:consumer:norma-124' AND status = 'ACTIVE'").get().boxes, 0);
});

test("route and UI contracts do not accept client-supplied audience or expose a shared dealer group", () => {
  const quoteRoute = readFileSync(new URL("../app/api/quotes/route.ts", import.meta.url), "utf8");
  const groupRoute = readFileSync(new URL("../app/api/group-buys/[campaignId]/commitments/route.ts", import.meta.url), "utf8");
  const store = readFileSync(new URL("../lib/commerce-store.ts", import.meta.url), "utf8");
  const groupUi = readFileSync(new URL("../app/commercial-modules.tsx", import.meta.url), "utf8");
  const exchangeUi = readFileSync(new URL("../app/vault-exchange.tsx", import.meta.url), "utf8");

  assert.match(quoteRoute, /accountId.*offerId.*clientRequestId/);
  assert.match(quoteRoute, /purchasingAccountId: accountId/);
  assert.doesNotMatch(groupRoute, /payload\.audience|payload\.role|payload\.dealerId/);
  assert.match(store, /offer\.audience = \?/);
  assert.match(groupUi, /committedBoxes \/ selectedCampaign\.openingThresholdBoxes/);
  assert.doesNotMatch(groupUi, /Dealer 9mm group buy|3 \/ 5 fulfilled|Five verified dealers/);
  assert.match(exchangeUi, /audience === "DEALER"[\s\S]*Dealer consignment/);
});

test("V22 signed quotes bind purchasing account, audience, and offer", async () => {
  const expectedPayload = {
    quoteId: "quote-v22-signature",
    memberId: "usr-v22-signature",
    purchasingAccountId: "consumer:test:usr-v22-signature",
    audience: "CONSUMER",
    offerId: "offer:demo:consumer:norma-620340050",
    productId: "norma-620340050",
    merchantId: "mrc_0001",
    quantity: 2,
    fulfillment: "STORAGE",
    unitPriceCents: 1395,
    subtotalCents: 2790,
    marketReferenceCents: 1460,
    runtimeMode: "DEMO",
    eligibilityEvidenceSha256: HASH_C,
    expiresAt: 2000,
    signedAt: 1000,
    version: 2,
  };
  const signed = await signQuotePayload({ payload: expectedPayload, environment: {} });
  const stored = {
    runtimeMode: "DEMO",
    ...signed,
    signedAt: expectedPayload.signedAt,
    eligibilityEvidenceSha256: expectedPayload.eligibilityEvidenceSha256,
    legacyUnsignedV17: 0,
  };
  await verifySignedQuote({ stored, expectedPayload, environment: {}, now: 1500 });
  await assert.rejects(
    () => verifySignedQuote({
      stored,
      expectedPayload: { ...expectedPayload, purchasingAccountId: "consumer:test:tampered" },
      environment: {},
      now: 1500,
    }),
    /payload does not match|signature/i,
  );
});
