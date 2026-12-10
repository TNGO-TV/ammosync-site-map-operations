import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  expireGroupBuyAcceptances,
  finalizeGroupBuyConversion,
  lockCampaignAndCreateSnapshot,
  recordGroupBuyDecision,
  runGroupBuyLifecycleMaintenance,
} from "../lib/group-buy-lifecycle.ts";
import {
  addDemoBackgroundGroupBuyCommitment,
  closeDemoGroupBuyCampaign,
  commitToGroupBuy,
  listGroupBuyCampaigns,
  respondToGroupBuy,
} from "../lib/group-buy-store.ts";
import { verifySignedQuote } from "../lib/signed-quote.ts";

const root = new URL("../", import.meta.url);
const PRODUCT_ID = "norma-620340050";
const MERCHANT_ID = "mrc_0001";
let requestSequence = 100;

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
    return {
      success: true,
      results: this.database.prepare(this.sql).all(...this.bindings),
    };
  }

  async run() {
    const result = this.database.prepare(this.sql).run(...this.bindings);
    return { success: true, meta: { changes: Number(result.changes) } };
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
      const results = [];
      for (const statement of statements) results.push(await statement.run());
      this.database.exec("COMMIT");
      return results;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }
}

function makeDb() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((entry) => entry.endsWith(".sql"))
    .sort()) {
    raw.exec(
      readFileSync(new URL(`drizzle/${name}`, root), "utf8")
        .replaceAll("--> statement-breakpoint", ""),
    );
  }
  return { raw, db: new NodeD1Database(raw) };
}

function requestId() {
  const suffix = String(requestSequence++).padStart(12, "0");
  return `00000000-0000-4000-8000-${suffix}`;
}

function offerId(audience, runtimeMode) {
  return `offer:v23:${runtimeMode.toLowerCase()}:${audience.toLowerCase()}`;
}

function ensureOffer(raw, audience, runtimeMode) {
  if (runtimeMode === "DEMO") {
    return `offer:demo:${audience.toLowerCase()}:${PRODUCT_ID}`;
  }
  const id = offerId(audience, runtimeMode);
  raw.prepare(`
    INSERT INTO commerce_offers (
      id, product_id, merchant_id, audience, price_per_box_cents,
      minimum_boxes, quantity_increment_boxes, maximum_boxes,
      display_unit, boxes_per_display_unit, fulfillment_summary,
      lead_time_summary, runtime_mode, status, starts_at, ends_at
    )
    SELECT ?, product_id, merchant_id, audience, price_per_box_cents,
      minimum_boxes, quantity_increment_boxes, maximum_boxes,
      display_unit, boxes_per_display_unit, fulfillment_summary,
      lead_time_summary, ?, status, starts_at, ends_at
    FROM commerce_offers
    WHERE id = ?
  `).run(
    id,
    runtimeMode,
    `offer:demo:${audience.toLowerCase()}:${PRODUCT_ID}`,
  );
  return id;
}

function addAccount(raw, memberId, audience = "CONSUMER") {
  const accountId = `${audience.toLowerCase()}:v23:${memberId}`;
  raw.prepare(`
    INSERT INTO team_members (id, email, display_name)
    VALUES (?, ?, ?)
  `).run(memberId, `${memberId}@example.test`, memberId);
  raw.prepare(`
    INSERT INTO purchasing_accounts (
      id, account_type, display_name, state_code, status,
      verification_basis, verified_at, version
    ) VALUES (?, ?, ?, 'AZ', 'ACTIVE', ?, ?, 1)
  `).run(
    accountId,
    audience,
    memberId,
    audience === "DEALER" ? "DEALER_VERIFIED" : "SELF_SERVICE",
    Math.floor(Date.now() / 1000),
  );
  raw.prepare(`
    INSERT INTO purchasing_account_members (
      account_id, account_type, member_id, role, status
    ) VALUES (?, ?, ?, 'OWNER', 'ACTIVE')
  `).run(accountId, audience, memberId);
  return {
    member: { id: memberId },
    account: {
      accountId,
      accountType: audience,
      accountDisplayName: memberId,
      accountStatus: "ACTIVE",
      canTransact: true,
      operationsPreview: false,
    },
  };
}

function seedCampaign(raw, {
  id,
  now,
  audience = "CONSUMER",
  runtimeMode = "DEMO",
  quantities,
  openingThresholdBoxes,
  minimumCommitmentBoxes = audience === "DEALER" ? 20 : 10,
  commitmentIncrementBoxes = audience === "DEALER" ? 20 : 10,
  maximumCommitmentBoxes = audience === "DEALER" ? 200 : 50,
  closesAt = now + 3_600,
  tiers,
}) {
  const campaignOfferId = ensureOffer(raw, audience, runtimeMode);
  raw.prepare(`
    INSERT INTO group_buy_campaigns (
      id, offer_id, product_id, merchant_id, audience, title, status,
      opening_threshold_boxes, minimum_commitment_boxes,
      commitment_increment_boxes, maximum_commitment_boxes,
      opens_at, closes_at, runtime_mode
    ) VALUES (?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    campaignOfferId,
    PRODUCT_ID,
    MERCHANT_ID,
    audience,
    `V23 ${audience} lifecycle fixture`,
    openingThresholdBoxes,
    minimumCommitmentBoxes,
    commitmentIncrementBoxes,
    maximumCommitmentBoxes,
    now,
    closesAt,
    runtimeMode,
  );
  const insertTier = raw.prepare(`
    INSERT INTO group_buy_tiers (
      campaign_id, sequence, threshold_boxes, price_per_box_cents
    ) VALUES (?, ?, ?, ?)
  `);
  tiers.forEach((tier, index) => {
    insertTier.run(id, index + 1, tier.thresholdBoxes, tier.unitPriceCents);
  });
  raw.prepare("UPDATE group_buy_campaigns SET status = 'OPEN' WHERE id = ?").run(id);

  const participants = quantities.map((quantity, index) => {
    const participant = addAccount(raw, `usr_v23_${id.replaceAll(":", "_")}_${index + 1}`, audience);
    raw.prepare(`
      INSERT INTO group_buy_commitments (
        id, campaign_id, account_id, created_by_member_id, audience,
        quantity_boxes, status, version, last_action_request_id,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 1, ?, ?, ?)
    `).run(
      `commit:v23:${id}:${index + 1}`,
      id,
      participant.account.accountId,
      participant.member.id,
      audience,
      quantity,
      requestId(),
      now,
      now,
    );
    return participant;
  });
  return { campaignId: id, participants };
}

async function accept(db, fixture, index, now, overrides = {}) {
  const participant = fixture.participants[index];
  return await recordGroupBuyDecision({
    db,
    member: participant.member,
    account: participant.account,
    runtimeMode: overrides.runtimeMode ?? "DEMO",
    campaignId: fixture.campaignId,
    clientRequestId: overrides.clientRequestId ?? requestId(),
    decision: "ACCEPT",
    acceptedQuantityBoxes: overrides.quantity,
    fulfillment: overrides.fulfillment ?? (participant.account.accountType === "DEALER" ? "PICKUP" : "STORAGE"),
    paymentMethod: "PAYMENTCO",
    paymentInputRef: overrides.paymentInputRef,
    now,
  });
}

test("Group Buy close freezes the earned tier, stock and one invitation per commitment", async () => {
  const { raw, db } = makeDb();
  const now = Math.floor(Date.now() / 1000);
  const fixture = seedCampaign(raw, {
    id: "group:v23:freeze",
    now,
    quantities: [20, 20, 20],
    openingThresholdBoxes: 40,
    tiers: [
      { thresholdBoxes: 40, unitPriceCents: 1300 },
      { thresholdBoxes: 60, unitPriceCents: 1200 },
    ],
  });

  const closed = await lockCampaignAndCreateSnapshot({
    db,
    campaignId: fixture.campaignId,
    now,
    acceptanceTtlSeconds: 300,
  });
  assert.deepEqual(
    { locked: closed.locked, replayed: closed.replayed, status: closed.status },
    { locked: true, replayed: false, status: "ACCEPTING" },
  );

  const snapshot = raw.prepare(`
    SELECT status, locked_boxes AS lockedBoxes,
      selected_tier_threshold_boxes AS tierBoxes,
      unit_price_cents AS unitPriceCents,
      stock_available_boxes AS stockAvailableBoxes,
      acceptance_expires_at AS expiresAt
    FROM group_buy_close_snapshots WHERE id = ?
  `).get(closed.snapshotId);
  assert.deepEqual({ ...snapshot }, {
    status: "ACCEPTING",
    lockedBoxes: 60,
    tierBoxes: 60,
    unitPriceCents: 1200,
    stockAvailableBoxes: 360,
    expiresAt: now + 300,
  });
  assert.equal(
    raw.prepare(`
      SELECT COUNT(*) AS count FROM group_buy_participant_acceptances
      WHERE snapshot_id = ? AND status = 'PENDING'
    `).get(closed.snapshotId).count,
    3,
  );

  raw.prepare("UPDATE commerce_offers SET price_per_box_cents = 9999 WHERE id = ?")
    .run(`offer:demo:consumer:${PRODUCT_ID}`);
  raw.prepare("UPDATE inventory_balances SET available_boxes = 1 WHERE product_id = ? AND merchant_id = ?")
    .run(PRODUCT_ID, MERCHANT_ID);
  assert.equal(
    raw.prepare("SELECT unit_price_cents FROM group_buy_close_snapshots WHERE id = ?")
      .get(closed.snapshotId).unit_price_cents,
    1200,
  );
  assert.throws(
    () => raw.prepare("UPDATE group_buy_close_snapshots SET unit_price_cents = 1 WHERE id = ?")
      .run(closed.snapshotId),
    /immutable/i,
  );
  assert.equal(
    (await lockCampaignAndCreateSnapshot({ db, campaignId: fixture.campaignId, now: now + 1 })).replayed,
    true,
  );
});

test("participant decisions are account-isolated, payload-bound and replay-safe", async () => {
  const { raw, db } = makeDb();
  const now = Math.floor(Date.now() / 1000);
  const fixture = seedCampaign(raw, {
    id: "group:v23:decisions",
    now,
    quantities: [20, 20],
    openingThresholdBoxes: 40,
    tiers: [{ thresholdBoxes: 40, unitPriceCents: 1250 }],
  });
  const closed = await lockCampaignAndCreateSnapshot({ db, campaignId: fixture.campaignId, now });
  const clientRequestId = requestId();
  const first = await accept(db, fixture, 0, now + 1, { clientRequestId, quantity: 20 });
  assert.equal(first.replayed, false);
  assert.equal((await accept(db, fixture, 0, now + 1, { clientRequestId, quantity: 20 })).replayed, true);

  await assert.rejects(
    () => recordGroupBuyDecision({
      db,
      member: fixture.participants[0].member,
      account: fixture.participants[0].account,
      runtimeMode: "DEMO",
      campaignId: fixture.campaignId,
      clientRequestId,
      decision: "DECLINE",
      now: now + 2,
    }),
    (error) => error?.code === "IDEMPOTENCY_CONFLICT",
  );
  const outsider = addAccount(raw, "usr_v23_outsider", "CONSUMER");
  await assert.rejects(
    () => recordGroupBuyDecision({
      db,
      member: outsider.member,
      account: outsider.account,
      runtimeMode: "DEMO",
      campaignId: fixture.campaignId,
      clientRequestId: requestId(),
      decision: "DECLINE",
      now: now + 2,
    }),
    (error) => error?.code === "GROUP_BUY_ACCEPTANCE_NOT_FOUND",
  );
  await assert.rejects(
    () => finalizeGroupBuyConversion({ db, environment: {}, snapshotId: closed.snapshotId, now: now + 2 }),
    (error) => error?.code === "GROUP_BUY_DECISIONS_PENDING",
  );
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM group_buy_acceptance_actions").get().count, 1);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM commerce_quotes WHERE group_buy_conversion_item_id IS NOT NULL").get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM commerce_orders").get().count, 0);
});

test("all accepted Demo commitments produce signed V3 checkout quotes exactly once", async () => {
  const { raw, db } = makeDb();
  const now = Math.floor(Date.now() / 1000);
  const fixture = seedCampaign(raw, {
    id: "group:v23:convert",
    now,
    quantities: [20, 20],
    openingThresholdBoxes: 40,
    tiers: [{ thresholdBoxes: 40, unitPriceCents: 1195 }],
  });
  const closed = await lockCampaignAndCreateSnapshot({ db, campaignId: fixture.campaignId, now });
  await accept(db, fixture, 0, now + 1, { quantity: 20 });
  await accept(db, fixture, 1, now + 1, { quantity: 20 });

  const converted = await finalizeGroupBuyConversion({
    db,
    environment: {},
    snapshotId: closed.snapshotId,
    now: now + 2,
  });
  assert.equal(converted.snapshotStatus, "CONVERTED");
  assert.equal(converted.quoteIds.length, 2);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM commerce_orders").get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM integration_outbox").get().count, 0);

  for (const quoteId of converted.quoteIds) {
    const stored = raw.prepare(`
      SELECT runtime_mode AS runtimeMode,
        signed_payload_json AS signedPayloadJson,
        signed_payload_sha256 AS signedPayloadSha256,
        signature_sha256 AS signatureSha256,
        signing_key_id AS signingKeyId,
        signed_at AS signedAt,
        eligibility_evidence_sha256 AS eligibilityEvidenceSha256,
        0 AS legacyUnsignedV17
      FROM commerce_quotes WHERE id = ?
    `).get(quoteId);
    const payload = JSON.parse(stored.signedPayloadJson);
    assert.equal(payload.version, 3);
    assert.equal(payload.groupBuySnapshotId, closed.snapshotId);
    assert.equal(payload.groupBuyCampaignId, fixture.campaignId);
    await verifySignedQuote({ stored, expectedPayload: payload, environment: {}, now: now + 3 });
  }

  const counts = {
    items: raw.prepare("SELECT COUNT(*) AS count FROM group_buy_conversion_items WHERE snapshot_id = ?").get(closed.snapshotId).count,
    quotes: raw.prepare("SELECT COUNT(*) AS count FROM commerce_quotes WHERE group_buy_conversion_item_id IS NOT NULL").get().count,
  };
  const replay = await finalizeGroupBuyConversion({ db, environment: {}, snapshotId: closed.snapshotId, now: now + 3 });
  assert.equal(replay.replayed, true);
  assert.deepEqual({
    items: raw.prepare("SELECT COUNT(*) AS count FROM group_buy_conversion_items WHERE snapshot_id = ?").get(closed.snapshotId).count,
    quotes: raw.prepare("SELECT COUNT(*) AS count FROM commerce_quotes WHERE group_buy_conversion_item_id IS NOT NULL").get().count,
  }, counts);
});

test("a 120-box Dealer Pool acceptance is split into 50, 50 and 20-box checkout quotes", async () => {
  const { raw, db } = makeDb();
  const now = Math.floor(Date.now() / 1000);
  const fixture = seedCampaign(raw, {
    id: "group:v23:dealer-chunks",
    now,
    audience: "DEALER",
    quantities: [120],
    openingThresholdBoxes: 120,
    minimumCommitmentBoxes: 20,
    commitmentIncrementBoxes: 20,
    maximumCommitmentBoxes: 200,
    tiers: [{ thresholdBoxes: 120, unitPriceCents: 990 }],
  });
  const closed = await lockCampaignAndCreateSnapshot({ db, campaignId: fixture.campaignId, now });
  await accept(db, fixture, 0, now + 1, { quantity: 120, fulfillment: "PICKUP" });
  const converted = await finalizeGroupBuyConversion({ db, environment: {}, snapshotId: closed.snapshotId, now: now + 2 });
  assert.equal(converted.snapshotStatus, "CONVERTED");
  assert.deepEqual(
    raw.prepare(`
      SELECT quantity_boxes AS quantity FROM group_buy_conversion_items
      WHERE snapshot_id = ? ORDER BY sequence
    `).all(closed.snapshotId).map((item) => item.quantity),
    [50, 50, 20],
  );
  assert.equal(
    raw.prepare("SELECT SUM(quantity_boxes) AS quantity FROM group_buy_conversion_items WHERE snapshot_id = ?")
      .get(closed.snapshotId).quantity,
    120,
  );
  assert.equal(converted.quoteIds.length, 3);
});

test("expired responses cancel a below-threshold Group Buy without quotes or orders", async () => {
  const { raw, db } = makeDb();
  const now = Math.floor(Date.now() / 1000);
  const fixture = seedCampaign(raw, {
    id: "group:v23:expiry",
    now,
    quantities: [20, 20],
    openingThresholdBoxes: 40,
    tiers: [{ thresholdBoxes: 40, unitPriceCents: 1210 }],
  });
  const closed = await lockCampaignAndCreateSnapshot({
    db,
    campaignId: fixture.campaignId,
    now,
    acceptanceTtlSeconds: 300,
  });
  await accept(db, fixture, 0, now + 1, { quantity: 20 });
  const expired = await expireGroupBuyAcceptances({ db, now: now + 300 });
  assert.equal(expired.expiredCount, 1);
  assert.deepEqual(expired.affectedSnapshotIds, [closed.snapshotId]);
  const cancelled = await finalizeGroupBuyConversion({ db, environment: {}, snapshotId: closed.snapshotId, now: now + 301 });
  assert.equal(cancelled.snapshotStatus, "CANCELLED");
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM commerce_quotes WHERE group_buy_conversion_item_id IS NOT NULL").get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM commerce_orders").get().count, 0);
  assert.equal(
    raw.prepare("SELECT status FROM group_buy_campaigns WHERE id = ?").get(fixture.campaignId).status,
    "CANCELLED",
  );
  assert.equal((await expireGroupBuyAcceptances({ db, now: now + 302 })).expiredCount, 0);
});

test("non-Demo Group Buy conversion remains fail-closed before provider certification", async () => {
  const { raw, db } = makeDb();
  const now = Math.floor(Date.now() / 1000);
  const fixture = seedCampaign(raw, {
    id: "group:v23:pilot-locked",
    now,
    runtimeMode: "PILOT",
    quantities: [40],
    openingThresholdBoxes: 40,
    tiers: [{ thresholdBoxes: 40, unitPriceCents: 1180 }],
  });
  const closed = await lockCampaignAndCreateSnapshot({ db, campaignId: fixture.campaignId, now });
  await accept(db, fixture, 0, now + 1, {
    runtimeMode: "PILOT",
    quantity: 40,
    paymentInputRef: "vaultref:paymentco:v23pilotpayment",
  });
  await assert.rejects(
    () => finalizeGroupBuyConversion({
      db,
      environment: { AMMOSYNC_RUNTIME_MODE: "PILOT" },
      snapshotId: closed.snapshotId,
      now: now + 2,
    }),
    (error) => error?.code === "GROUP_BUY_EXECUTION_LOCKED" || error?.code === "GROUP_BUY_ADAPTER_CERTIFICATION_REQUIRED",
  );
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM group_buy_conversion_items WHERE snapshot_id = ?").get(closed.snapshotId).count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM commerce_quotes WHERE group_buy_conversion_item_id IS NOT NULL").get().count, 0);
  assert.equal(raw.prepare("SELECT status FROM group_buy_close_snapshots WHERE id = ?").get(closed.snapshotId).status, "READY");
});

test("opening quantity stays open for higher tiers until an idempotent Demo close", async () => {
  const { raw, db } = makeDb();
  const now = Math.floor(Date.now() / 1000);
  const owner = addAccount(raw, "usr_v23_demo_owner", "CONSUMER");
  const fixture = seedCampaign(raw, {
    id: "group:v23:explicit-close",
    now,
    quantities: [],
    openingThresholdBoxes: 40,
    minimumCommitmentBoxes: 10,
    commitmentIncrementBoxes: 10,
    maximumCommitmentBoxes: 50,
    tiers: [
      { thresholdBoxes: 40, unitPriceCents: 1300 },
      { thresholdBoxes: 100, unitPriceCents: 1200 },
    ],
  });
  const accountInput = {
    db,
    memberId: owner.member.id,
    account: owner.account,
    runtimeMode: "DEMO",
    campaignId: fixture.campaignId,
    now,
  };

  const committed = await commitToGroupBuy({
    ...accountInput,
    clientRequestId: requestId(),
    quantityBoxes: 40,
  });
  assert.equal(committed.campaign.status, "OPEN");
  assert.equal(committed.campaign.thresholdReached, true);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM group_buy_close_snapshots WHERE campaign_id = ?").get(fixture.campaignId).count, 0);

  const backgroundRequest = requestId();
  const firstBackground = await addDemoBackgroundGroupBuyCommitment({
    ...accountInput,
    clientRequestId: backgroundRequest,
  });
  assert.equal(firstBackground.quantityBoxes, 50);
  assert.equal(firstBackground.campaign.status, "OPEN");
  const replay = await addDemoBackgroundGroupBuyCommitment({
    ...accountInput,
    clientRequestId: backgroundRequest,
  });
  assert.equal(replay.replayed, true);
  assert.equal(replay.quantityBoxes, 50);
  const secondBackground = await addDemoBackgroundGroupBuyCommitment({
    ...accountInput,
    clientRequestId: requestId(),
  });
  assert.equal(secondBackground.quantityBoxes, 10);
  assert.equal(secondBackground.campaign.committedBoxes, 100);
  assert.equal(secondBackground.campaign.offerPricePerBoxCents, 1200);
  assert.equal(secondBackground.campaign.demoControls.canAddBackgroundCommitment, false);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM commerce_orders").get().count, 0);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payment_events").get().count, 0);

  const syntheticCount = raw.prepare("SELECT COUNT(*) AS count FROM demo_accounts WHERE fixture_version = 'group-buy-v23-background'").get().count;
  await assert.rejects(
    () => addDemoBackgroundGroupBuyCommitment({
      ...accountInput,
      runtimeMode: "PILOT",
      clientRequestId: requestId(),
    }),
    (error) => error?.code === "DEMO_ACTION_REQUIRED",
  );
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM demo_accounts WHERE fixture_version = 'group-buy-v23-background'").get().count, syntheticCount);

  const closeRequest = requestId();
  const closerId = "usr_v23_demo_account_closer";
  raw.prepare("INSERT INTO team_members (id, email, display_name) VALUES (?, ?, ?)")
    .run(closerId, `${closerId}@example.test`, closerId);
  raw.prepare(`
    INSERT INTO purchasing_account_members (
      account_id, account_type, member_id, role, status
    ) VALUES (?, 'CONSUMER', ?, 'OWNER', 'ACTIVE')
  `).run(owner.account.accountId, closerId);
  const closeInput = { ...accountInput, memberId: closerId };
  const closed = await closeDemoGroupBuyCampaign({
    ...closeInput,
    clientRequestId: closeRequest,
  });
  assert.equal(closed.campaign.status, "LOCKED");
  assert.equal(closed.campaign.conversion.lockedBoxes, 100);
  assert.equal(closed.campaign.conversion.lockedUnitPricePerBoxCents, 1200);
  assert.equal(closed.campaign.myAcceptance.status, "PENDING");
  assert.equal(
    raw.prepare("SELECT COUNT(*) AS count FROM group_buy_participant_acceptances WHERE snapshot_id = ? AND status = 'ACCEPTED'")
      .get(closed.campaign.conversion.snapshotId).count,
    2,
  );
  assert.equal((await closeDemoGroupBuyCampaign({
    ...closeInput,
    clientRequestId: closeRequest,
  })).replayed, true);
});

test("scheduled lifecycle closes due non-Demo campaigns and recovers abandoned Demo invitations", async () => {
  const { raw, db } = makeDb();
  const now = Math.floor(Date.now() / 1000);
  const pilot = seedCampaign(raw, {
    id: "group:v23:scheduled-pilot",
    now,
    runtimeMode: "PILOT",
    quantities: [10, 10],
    openingThresholdBoxes: 20,
    closesAt: now + 1,
    tiers: [{ thresholdBoxes: 20, unitPriceCents: 1100 }],
  });
  const abandoned = seedCampaign(raw, {
    id: "group:v23:abandoned-demo",
    now,
    quantities: [10],
    openingThresholdBoxes: 10,
    tiers: [{ thresholdBoxes: 10, unitPriceCents: 1200 }],
  });
  const abandonedClose = await lockCampaignAndCreateSnapshot({
    db,
    campaignId: abandoned.campaignId,
    now,
    acceptanceTtlSeconds: 300,
  });
  const first = await runGroupBuyLifecycleMaintenance({ db, environment: {}, now: now + 2 });
  assert.equal(first.lockedCampaignCount, 1);
  assert.equal(raw.prepare("SELECT status FROM group_buy_campaigns WHERE id = ?").get(pilot.campaignId).status, "LOCKED");
  const recovered = await runGroupBuyLifecycleMaintenance({ db, environment: {}, now: now + 301 });
  assert.equal(recovered.expiredAcceptanceCount, 1);
  assert.equal(recovered.finalizedSnapshotCount, 1);
  assert.equal(raw.prepare("SELECT status FROM group_buy_close_snapshots WHERE id = ?").get(abandonedClose.snapshotId).status, "CANCELLED");
  assert.equal(raw.prepare("SELECT status FROM group_buy_campaigns WHERE id = ?").get(abandoned.campaignId).status, "CANCELLED");
});

test("the acceptance store propagates bounded conversion and replays the same request to terminal", async () => {
  const { raw, db } = makeDb();
  const now = Math.floor(Date.now() / 1000);
  raw.prepare("UPDATE inventory_balances SET available_boxes = 1000 WHERE product_id = ? AND merchant_id = ?")
    .run(PRODUCT_ID, MERCHANT_ID);
  const fixture = seedCampaign(raw, {
    id: "group:v23:bounded-store",
    now,
    audience: "DEALER",
    quantities: [200, 200, 200],
    openingThresholdBoxes: 600,
    minimumCommitmentBoxes: 20,
    commitmentIncrementBoxes: 20,
    maximumCommitmentBoxes: 200,
    tiers: [{ thresholdBoxes: 600, unitPriceCents: 975 }],
  });
  await lockCampaignAndCreateSnapshot({ db, campaignId: fixture.campaignId, now });
  await accept(db, fixture, 0, now + 1, { quantity: 200, fulfillment: "PICKUP" });
  await accept(db, fixture, 1, now + 1, { quantity: 200, fulfillment: "PICKUP" });
  const finalParticipant = fixture.participants[2];
  const clientRequestId = requestId();
  const input = {
    db,
    environment: {},
    memberId: finalParticipant.member.id,
    account: finalParticipant.account,
    runtimeMode: "DEMO",
    campaignId: fixture.campaignId,
    clientRequestId,
    decision: "ACCEPT",
    acceptedQuantityBoxes: 200,
    fulfillment: "PICKUP",
    paymentMethod: "PAYMENTCO",
    now: now + 2,
  };
  const first = await respondToGroupBuy(input);
  assert.equal(first.conversionPending, true);
  assert.equal(first.campaign.conversion.status, "CONVERTING");
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM group_buy_conversion_items WHERE snapshot_id = ?").get(first.campaign.conversion.snapshotId).count, 8);
  assert.throws(() => raw.prepare(`
    UPDATE group_buy_participant_acceptances
    SET status = 'CANCELLED', accepted_quantity_boxes = NULL, subtotal_cents = NULL,
      fulfillment = NULL, payment_method = NULL, payment_input_ref = NULL,
      last_action_request_id = ?, decided_at = ?, updated_at = ?, version = version + 1
    WHERE campaign_id = ? AND account_id = ? AND status = 'ACCEPTED'
  `).run(requestId(), now + 3, now + 3, fixture.campaignId, fixture.participants[0].account.accountId), /acceptance transition/i);

  const terminal = await respondToGroupBuy({ ...input, now: now + 3 });
  assert.equal(terminal.replayed, true);
  assert.equal(terminal.conversionPending, false);
  assert.equal(terminal.campaign.conversion.status, "CONVERTED");
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM group_buy_conversion_items WHERE snapshot_id = ?").get(terminal.campaign.conversion.snapshotId).count, 12);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM commerce_quotes WHERE group_buy_conversion_item_id IS NOT NULL").get().count, 12);
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM group_buy_acceptance_actions WHERE account_id = ?").get(finalParticipant.account.accountId).count, 1);
});

test("Group Buy reads are write-free and accepted totals are not multiplied by quote fanout", async () => {
  const { raw, db } = makeDb();
  const now = Math.floor(Date.now() / 1000);
  const fixture = seedCampaign(raw, {
    id: "group:v23:pure-read",
    now,
    audience: "DEALER",
    quantities: [120],
    openingThresholdBoxes: 120,
    minimumCommitmentBoxes: 20,
    commitmentIncrementBoxes: 20,
    maximumCommitmentBoxes: 200,
    tiers: [{ thresholdBoxes: 120, unitPriceCents: 990 }],
  });
  const closed = await lockCampaignAndCreateSnapshot({ db, campaignId: fixture.campaignId, now });
  await accept(db, fixture, 0, now + 1, { quantity: 120, fulfillment: "PICKUP" });
  await finalizeGroupBuyConversion({ db, environment: {}, snapshotId: closed.snapshotId, now: now + 2 });
  const before = [
    "group_buy_campaigns", "group_buy_commitments", "group_buy_close_snapshots",
    "group_buy_participant_acceptances", "group_buy_acceptance_actions",
    "group_buy_conversion_items", "commerce_quotes", "commerce_orders", "payment_events", "audit_events",
  ].map((table) => [table, raw.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count,
    JSON.stringify(raw.prepare(`SELECT * FROM ${table} ORDER BY 1`).all())]);

  const campaigns = await listGroupBuyCampaigns({
    db,
    account: fixture.participants[0].account,
    runtimeMode: "DEMO",
    now: now + 3,
  });
  const projected = campaigns.find((campaign) => campaign.id === fixture.campaignId);
  assert.equal(projected.conversion.acceptedBoxes, 120);
  assert.equal(projected.conversion.quoteCount, 3);
  const after = before.map(([table]) => [table, raw.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count,
    JSON.stringify(raw.prepare(`SELECT * FROM ${table} ORDER BY 1`).all())]);
  assert.deepEqual(after, before);
});

test("signed Group Buy checkout rejects mismatched orders and payment provenance atomically", async () => {
  const { raw, db } = makeDb();
  const now = Math.floor(Date.now() / 1000);
  const fixture = seedCampaign(raw, {
    id: "group:v23:order-binding",
    now,
    quantities: [20],
    openingThresholdBoxes: 20,
    tiers: [{ thresholdBoxes: 20, unitPriceCents: 1100 }],
  });
  const closed = await lockCampaignAndCreateSnapshot({ db, campaignId: fixture.campaignId, now });
  await accept(db, fixture, 0, now + 1, { quantity: 20 });
  await finalizeGroupBuyConversion({ db, environment: {}, snapshotId: closed.snapshotId, now: now + 2 });
  const quote = raw.prepare(`
    SELECT quote.*, item.id AS item_id
    FROM commerce_quotes quote
    JOIN group_buy_conversion_items item ON item.quote_id = quote.id
    WHERE item.snapshot_id = ? LIMIT 1
  `).get(closed.snapshotId);
  assert.throws(
    () => raw.prepare("UPDATE commerce_quotes SET group_buy_conversion_item_id = NULL WHERE id = ?").run(quote.id),
    /account scope is immutable/i,
  );
  assert.throws(
    () => raw.prepare("UPDATE inventory_balances SET merchant_id = 'merchant:reassigned' WHERE product_id = ?").run(PRODUCT_ID),
    /inventory provenance is immutable|inventory warehouse merchant mismatch/i,
  );

  assert.throws(
    () => raw.prepare("UPDATE commerce_quotes SET status = 'USED' WHERE id = ?").run(quote.id),
    /status transition/i,
  );
  for (const mismatch of [
    { merchant: "merchant:missing", amount: quote.subtotal_cents, payment: "PAYMENTCO" },
    { merchant: quote.merchant_id, amount: quote.subtotal_cents + 1, payment: "PAYMENTCO" },
    { merchant: quote.merchant_id, amount: quote.subtotal_cents, payment: "AMMOSYNC_CREDIT" },
  ]) {
    assert.throws(() => raw.prepare(`
      INSERT INTO commerce_orders (
        id, member_id, quote_id, product_id, merchant_id, client_request_id,
        quantity, fulfillment, amount_cents, payment_method, status,
        payment_authorization_ref, runtime_mode
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AUTHORIZED', ?, 'DEMO')
    `).run(
      `order:bad:${requestId()}`,
      quote.member_id,
      quote.id,
      quote.product_id,
      mismatch.merchant,
      requestId(),
      quote.quantity,
      quote.fulfillment,
      mismatch.amount,
      mismatch.payment,
      `sim-auth:${requestId()}`,
    ), /does not match active quote/i);
  }
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM commerce_orders").get().count, 0);

  const orderId = `order:good:${requestId()}`;
  raw.exec("BEGIN IMMEDIATE");
  try {
    raw.prepare(`
      INSERT INTO commerce_orders (
        id, member_id, quote_id, product_id, merchant_id, client_request_id,
        quantity, fulfillment, amount_cents, payment_method, status,
        payment_authorization_ref, runtime_mode
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PAYMENTCO', 'AUTHORIZED', ?, 'DEMO')
    `).run(
      orderId, quote.member_id, quote.id, quote.product_id, quote.merchant_id,
      requestId(), quote.quantity, quote.fulfillment, quote.subtotal_cents,
      `sim-auth:${requestId()}`,
    );
    assert.equal(raw.prepare("SELECT status FROM commerce_quotes WHERE id = ?").get(quote.id).status, "USED");
    assert.equal(raw.prepare("SELECT status FROM group_buy_conversion_items WHERE id = ?").get(quote.item_id).status, "ORDER_CREATED");
    raw.prepare(`
      INSERT INTO payment_events (
        id, order_id, member_id, merchant_id, event_type,
        amount_cents, provider, provider_reference
      ) VALUES (?, ?, ?, ?, 'AUTHORIZED', ?, 'SIMULATION', ?)
    `).run(requestId(), orderId, quote.member_id, quote.merchant_id, quote.subtotal_cents, `sim-auth:${requestId()}`);
    raw.exec("COMMIT");
  } catch (error) {
    raw.exec("ROLLBACK");
    throw error;
  }
  assert.equal(raw.prepare("SELECT status FROM commerce_quotes WHERE id = ?").get(quote.id).status, "USED");
  assert.equal(raw.prepare("SELECT status FROM group_buy_conversion_items WHERE id = ?").get(quote.item_id).status, "ORDER_CREATED");

  for (const mismatch of [
    { merchant: "merchant:missing", amount: quote.subtotal_cents, provider: "SIMULATION" },
    { merchant: quote.merchant_id, amount: quote.subtotal_cents + 1, provider: "SIMULATION" },
    { merchant: quote.merchant_id, amount: quote.subtotal_cents, provider: "UNTRUSTED" },
  ]) {
    assert.throws(() => raw.prepare(`
      INSERT INTO payment_events (
        id, order_id, member_id, merchant_id, event_type,
        amount_cents, provider, provider_reference
      ) VALUES (?, ?, ?, ?, 'CAPTURED', ?, ?, ?)
    `).run(requestId(), orderId, quote.member_id, mismatch.merchant, mismatch.amount, mismatch.provider, `sim-capture:${requestId()}`), /does not match order provenance/i);
  }
  assert.equal(raw.prepare("SELECT COUNT(*) AS count FROM payment_events WHERE order_id = ?").get(orderId).count, 1);
  assert.throws(() => raw.prepare("DELETE FROM commerce_quotes WHERE id = ?").run(quote.id), /cannot be deleted/i);
});
