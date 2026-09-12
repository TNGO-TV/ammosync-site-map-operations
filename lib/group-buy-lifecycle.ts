import { isPaymentVaultReference, isUuid } from "./commerce.ts";
import type { CommerceAudience, PurchasingContext } from "./commerce-audience.ts";
import {
  evaluateIntegrationReadiness,
  IntegrationConfigurationError,
  type RuntimeMode,
} from "./integrations/readiness.ts";
import {
  quoteEligibilityEvidenceSha256,
  signQuotePayload,
  type SignedQuotePayloadV3,
} from "./signed-quote.ts";
import { canonicalJsonWithSha256, sha256Hex } from "./workflow-commands.ts";

const DEFAULT_ACCEPTANCE_TTL_SECONDS = 48 * 60 * 60;
const GROUP_BUY_QUOTE_TTL_SECONDS = 7 * 24 * 60 * 60;
const MAX_ORDER_CHUNK_BOXES = 50;
const MAX_CONVERSION_CHUNKS_PER_INVOCATION = 8;
const DEMO_GROUP_BUY_FIXTURE_VERSION = "group-buy-v23-background";

type MemberIdentity = { id: string };

type SnapshotStatus = "ACCEPTING" | "READY" | "CONVERTING" | "CONVERTED" | "CANCELLED" | "MANUAL_REVIEW";
type AcceptanceStatus = "PENDING" | "ACCEPTED" | "DECLINED" | "EXPIRED" | "CANCELLED" | "CONVERTED";

type StoredSnapshot = {
  id: string;
  campaignId: string;
  offerId: string;
  productId: string;
  merchantId: string;
  audience: CommerceAudience;
  runtimeMode: RuntimeMode;
  status: SnapshotStatus;
  lockedBoxes: number;
  selectedTierThresholdBoxes: number;
  unitPriceCents: number;
  marketReferenceCents: number;
  stockAvailableBoxes: number;
  warehouseCode: string;
  acceptanceExpiresAt: number;
  termsSha256: string;
  reasonCode: string | null;
  version: number;
};

type StoredAcceptance = {
  id: string;
  snapshotId: string;
  campaignId: string;
  commitmentId: string;
  accountId: string;
  memberId: string;
  audience: CommerceAudience;
  committedQuantityBoxes: number;
  acceptedQuantityBoxes: number | null;
  unitPriceCents: number;
  subtotalCents: number | null;
  fulfillment: "STORAGE" | "PICKUP" | null;
  paymentMethod: "PAYMENTCO" | null;
  paymentInputRef: string | null;
  status: AcceptanceStatus;
  decisionExpiresAt: number;
  version: number;
  minimumCommitmentBoxes: number;
  commitmentIncrementBoxes: number;
};

type StoredDecisionAction = {
  acceptanceId: string;
  campaignId: string;
  payloadSha256: string;
  resultStatus: "ACCEPTED" | "DECLINED" | "CANCELLED";
};

export class GroupBuyLifecycleError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "GroupBuyLifecycleError";
    this.status = status;
    this.code = code;
  }
}

export async function lockCampaignAndCreateSnapshot(input: {
  db: D1Database;
  campaignId: string;
  now: number;
  acceptanceTtlSeconds?: number;
  closeActor?: {
    memberId: string;
    clientRequestId: string;
    accountId: string;
    audience: CommerceAudience;
    payloadSha256: string;
  };
}): Promise<{ locked: boolean; replayed: boolean; snapshotId: string | null; status: SnapshotStatus | null }> {
  const existing = await findSnapshotByCampaign(input.db, input.campaignId);
  if (existing) {
    await recordCloseActorReplay(input.db, existing, input.closeActor);
    return { locked: true, replayed: true, snapshotId: existing.id, status: existing.status };
  }

  const campaign = await input.db.prepare(`
    SELECT campaign.id, campaign.status, campaign.offer_id AS offerId,
      campaign.product_id AS productId, campaign.merchant_id AS merchantId,
      campaign.audience, campaign.runtime_mode AS runtimeMode,
      campaign.opening_threshold_boxes AS openingThresholdBoxes,
      offer.price_per_box_cents AS offerPricePerBoxCents,
      inventory.available_boxes AS stockAvailableBoxes,
      inventory.warehouse_code AS warehouseCode,
      COALESCE((
        SELECT market.index_price_cents FROM market_snapshots market
        WHERE market.product_id = campaign.product_id
        ORDER BY market.observed_at DESC, market.id DESC LIMIT 1
      ), offer.price_per_box_cents) AS marketReferenceCents,
      COALESCE(SUM(CASE WHEN commitment.status = 'ACTIVE' THEN commitment.quantity_boxes ELSE 0 END), 0) AS lockedBoxes
    FROM group_buy_campaigns campaign
    JOIN commerce_offers offer ON offer.id = campaign.offer_id
      AND offer.product_id = campaign.product_id
      AND offer.merchant_id = campaign.merchant_id
      AND offer.audience = campaign.audience
      AND offer.runtime_mode = campaign.runtime_mode
    JOIN inventory_balances inventory ON inventory.product_id = campaign.product_id
      AND inventory.merchant_id = campaign.merchant_id
    LEFT JOIN group_buy_commitments commitment ON commitment.campaign_id = campaign.id
      AND commitment.audience = campaign.audience
    WHERE campaign.id = ? AND campaign.status IN ('OPEN', 'LOCKED')
    GROUP BY campaign.id
    LIMIT 1
  `).bind(input.campaignId).first<{
    id: string;
    status: "OPEN" | "LOCKED";
    offerId: string;
    productId: string;
    merchantId: string;
    audience: CommerceAudience;
    runtimeMode: RuntimeMode;
    openingThresholdBoxes: number;
    offerPricePerBoxCents: number;
    stockAvailableBoxes: number;
    warehouseCode: string;
    marketReferenceCents: number;
    lockedBoxes: number;
  }>();
  if (!campaign || Number(campaign.lockedBoxes) < Number(campaign.openingThresholdBoxes)) {
    return { locked: false, replayed: false, snapshotId: null, status: null };
  }

  const tier = await input.db.prepare(`
    SELECT threshold_boxes AS thresholdBoxes, price_per_box_cents AS unitPriceCents
    FROM group_buy_tiers
    WHERE campaign_id = ? AND threshold_boxes <= ?
    ORDER BY threshold_boxes DESC, sequence DESC
    LIMIT 1
  `).bind(input.campaignId, campaign.lockedBoxes).first<{ thresholdBoxes: number; unitPriceCents: number }>();
  const lockedBoxes = Number(campaign.lockedBoxes);
  const selectedTierThresholdBoxes = Number(tier?.thresholdBoxes ?? campaign.openingThresholdBoxes);
  const unitPriceCents = Number(tier?.unitPriceCents ?? campaign.offerPricePerBoxCents);
  const stockAvailableBoxes = Number(campaign.stockAvailableBoxes);
  const acceptanceTtlSeconds = Math.max(300, Math.min(7 * 24 * 60 * 60, Math.floor(input.acceptanceTtlSeconds ?? DEFAULT_ACCEPTANCE_TTL_SECONDS)));
  const acceptanceExpiresAt = input.now + acceptanceTtlSeconds;
  const snapshotId = crypto.randomUUID();
  const status: SnapshotStatus = stockAvailableBoxes >= lockedBoxes ? "ACCEPTING" : "MANUAL_REVIEW";
  const reasonCode = status === "MANUAL_REVIEW" ? "INSUFFICIENT_CONFIRMED_STOCK" : null;
  const terms = await canonicalJsonWithSha256({
    acceptanceExpiresAt,
    audience: campaign.audience,
    campaignId: campaign.id,
    lockedBoxes,
    marketReferenceCents: Number(campaign.marketReferenceCents),
    merchantId: campaign.merchantId,
    offerId: campaign.offerId,
    productId: campaign.productId,
    runtimeMode: campaign.runtimeMode,
    selectedTierThresholdBoxes,
    stockAvailableBoxes,
    unitPriceCents,
    version: 1,
    warehouseCode: campaign.warehouseCode,
  });

  try {
    const batchResults = await input.db.batch([
      input.db.prepare(`
        UPDATE group_buy_campaigns
        SET status = 'LOCKED', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status IN ('OPEN', 'LOCKED')
      `).bind(campaign.id),
      input.db.prepare(`
        INSERT INTO group_buy_close_snapshots (
          id, campaign_id, offer_id, product_id, merchant_id, audience,
          runtime_mode, status, locked_boxes, selected_tier_threshold_boxes,
          unit_price_cents, market_reference_cents, stock_available_boxes,
          warehouse_code, acceptance_expires_at, terms_sha256, reason_code,
          version, created_at, updated_at
        ) SELECT ?, id, offer_id, product_id, merchant_id, audience,
          runtime_mode, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?
        FROM group_buy_campaigns
        WHERE id = ? AND status = 'LOCKED'
      `).bind(
        snapshotId, status, lockedBoxes, selectedTierThresholdBoxes,
        unitPriceCents, campaign.marketReferenceCents, stockAvailableBoxes,
        campaign.warehouseCode, acceptanceExpiresAt, terms.sha256, reasonCode,
        input.now, input.now, campaign.id,
      ),
      input.db.prepare(`
        INSERT INTO group_buy_participant_acceptances (
          id, snapshot_id, campaign_id, commitment_id, account_id, member_id,
          audience, committed_quantity_boxes, accepted_quantity_boxes,
          unit_price_cents, subtotal_cents, fulfillment, payment_method,
          payment_input_ref, last_action_request_id, status,
          decision_expires_at, decided_at,
          converted_at, version, created_at, updated_at
        )
        SELECT 'gba:' || commitment.id, snapshot.id, commitment.campaign_id,
          commitment.id, commitment.account_id, commitment.created_by_member_id,
          commitment.audience, commitment.quantity_boxes,
          CASE WHEN snapshot.runtime_mode = 'DEMO' AND demo.member_id IS NOT NULL THEN commitment.quantity_boxes ELSE NULL END,
          snapshot.unit_price_cents,
          CASE WHEN snapshot.runtime_mode = 'DEMO' AND demo.member_id IS NOT NULL THEN commitment.quantity_boxes * snapshot.unit_price_cents ELSE NULL END,
          CASE WHEN snapshot.runtime_mode = 'DEMO' AND demo.member_id IS NOT NULL THEN CASE commitment.audience WHEN 'DEALER' THEN 'PICKUP' ELSE 'STORAGE' END ELSE NULL END,
          CASE WHEN snapshot.runtime_mode = 'DEMO' AND demo.member_id IS NOT NULL THEN 'PAYMENTCO' ELSE NULL END,
          NULL,
          CASE WHEN snapshot.runtime_mode = 'DEMO' AND demo.member_id IS NOT NULL THEN 'demo-auto:' || snapshot.id ELSE NULL END,
          CASE WHEN snapshot.runtime_mode = 'DEMO' AND demo.member_id IS NOT NULL THEN 'ACCEPTED' ELSE 'PENDING' END,
          snapshot.acceptance_expires_at,
          CASE WHEN snapshot.runtime_mode = 'DEMO' AND demo.member_id IS NOT NULL THEN ? ELSE NULL END,
          NULL, 1, ?, ?
        FROM group_buy_commitments commitment
        JOIN group_buy_close_snapshots snapshot ON snapshot.campaign_id = commitment.campaign_id
        LEFT JOIN demo_accounts demo ON demo.member_id = commitment.created_by_member_id
          AND demo.fixture_version = ?
        WHERE commitment.campaign_id = ? AND commitment.status = 'ACTIVE'
          AND snapshot.status = 'ACCEPTING'
      `).bind(
        input.now, input.now, input.now,
        DEMO_GROUP_BUY_FIXTURE_VERSION, campaign.id,
      ),
      input.db.prepare(`
        INSERT INTO group_buy_acceptance_actions (
          id, acceptance_id, snapshot_id, campaign_id, account_id,
          actor_member_id, audience, client_request_id, action_type,
          payload_sha256, result_status, created_at
        )
        SELECT 'gbaa:auto:' || acceptance.id, acceptance.id, acceptance.snapshot_id,
          acceptance.campaign_id, acceptance.account_id, acceptance.member_id,
          acceptance.audience, acceptance.last_action_request_id, 'ACCEPT',
          snapshot.terms_sha256, 'ACCEPTED', ?
        FROM group_buy_participant_acceptances acceptance
        JOIN group_buy_close_snapshots snapshot ON snapshot.id = acceptance.snapshot_id
        JOIN demo_accounts demo ON demo.member_id = acceptance.member_id
          AND demo.fixture_version = ?
        WHERE snapshot.id = ? AND acceptance.status = 'ACCEPTED'
      `).bind(input.now, DEMO_GROUP_BUY_FIXTURE_VERSION, snapshotId),
      input.db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        )
        SELECT 'audit:demo-auto:' || acceptance.id,
          acceptance.last_action_request_id, NULL, 'SYSTEM',
          'GROUP_BUY_DEMO_AUTO_ACCEPTED', 'group_buy_acceptance',
          acceptance.id, 'SUCCEEDED', ?
        FROM group_buy_participant_acceptances acceptance
        JOIN group_buy_close_snapshots snapshot ON snapshot.id = acceptance.snapshot_id
        JOIN demo_accounts demo ON demo.member_id = acceptance.member_id
          AND demo.fixture_version = ?
        WHERE snapshot.id = ? AND acceptance.status = 'ACCEPTED'
      `).bind(
        JSON.stringify({ fixtureVersion: DEMO_GROUP_BUY_FIXTURE_VERSION }),
        DEMO_GROUP_BUY_FIXTURE_VERSION,
        snapshotId,
      ),
      input.db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, ?, ?, 'GROUP_BUY_TERMS_LOCKED',
          'group_buy_snapshot', id, 'SUCCEEDED', ?
        FROM group_buy_close_snapshots WHERE id = ?
      `).bind(
        input.closeActor ? `audit:group-buy-close:${input.closeActor.clientRequestId}` : crypto.randomUUID(),
        input.closeActor?.clientRequestId ?? `group-buy-close:${campaign.id}`,
        input.closeActor?.memberId ?? null, input.closeActor ? "MEMBER" : "SYSTEM",
        JSON.stringify({
          accountId: input.closeActor?.accountId ?? null,
          audience: input.closeActor?.audience ?? campaign.audience,
          lockedBoxes,
          payloadSha256: input.closeActor?.payloadSha256 ?? null,
          selectedTierThresholdBoxes,
          termsSha256: terms.sha256,
          status,
        }),
        snapshotId,
      ),
    ]);
    if (changeCount(batchResults[1]) !== 1) {
      const raced = await findSnapshotByCampaign(input.db, input.campaignId);
      if (raced) {
        await recordCloseActorReplay(input.db, raced, input.closeActor);
        return { locked: true, replayed: true, snapshotId: raced.id, status: raced.status };
      }
      throw lifecycleError(409, "GROUP_BUY_CLOSE_CHANGED", "The Group Buy close state changed. Reload before trying again.");
    }
  } catch (error) {
    const raced = await findSnapshotByCampaign(input.db, input.campaignId);
    if (raced) {
      await recordCloseActorReplay(input.db, raced, input.closeActor);
      return { locked: true, replayed: true, snapshotId: raced.id, status: raced.status };
    }
    throw error;
  }
  return { locked: true, replayed: false, snapshotId, status };
}

export async function recordGroupBuyDecision(input: {
  db: D1Database;
  member: MemberIdentity;
  account: PurchasingContext & { accountId: string };
  runtimeMode: RuntimeMode;
  campaignId: string;
  clientRequestId: string;
  decision: "ACCEPT" | "DECLINE" | "CANCEL";
  acceptedQuantityBoxes?: number;
  fulfillment?: "STORAGE" | "PICKUP";
  paymentMethod?: "PAYMENTCO";
  paymentInputRef?: string;
  now: number;
}): Promise<{ acceptance: StoredAcceptance; snapshotId: string; replayed: boolean; readyToFinalize: boolean }> {
  if (!isUuid(input.clientRequestId)) throw lifecycleError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
  if (!(["ACCEPT", "DECLINE", "CANCEL"] as const).includes(input.decision)) {
    throw lifecycleError(400, "INVALID_GROUP_BUY_DECISION", "Choose accept, decline, or cancel.");
  }
  const acceptance = await findAcceptanceForActor(input.db, input.campaignId, input.account, input.member.id, input.runtimeMode);
  if (!acceptance) throw lifecycleError(404, "GROUP_BUY_ACCEPTANCE_NOT_FOUND", "The Group Buy invitation was not found.");
  if (acceptance.memberId !== input.member.id) {
    throw lifecycleError(404, "GROUP_BUY_ACCEPTANCE_NOT_FOUND", "The Group Buy invitation was not found.");
  }

  const quantity = input.decision === "ACCEPT" ? input.acceptedQuantityBoxes : null;
  const fulfillment = input.decision === "ACCEPT" ? input.fulfillment : undefined;
  const paymentMethod = input.decision === "ACCEPT" ? input.paymentMethod : undefined;
  const paymentInputRef = input.decision === "ACCEPT" ? (input.paymentInputRef?.trim() ?? "") : "";
  const payloadSha256 = await decisionFingerprint({
    acceptanceId: acceptance.id,
    accountId: input.account.accountId,
    campaignId: input.campaignId,
    decision: input.decision,
    fulfillment: fulfillment ?? null,
    paymentInputRefSha256: paymentInputRef ? await sha256Hex(paymentInputRef) : null,
    paymentMethod: paymentMethod ?? null,
    quantity,
  });
  const prior = await findDecisionAction(input.db, input.account.accountId, input.clientRequestId);
  if (prior) {
    if (prior.acceptanceId !== acceptance.id || prior.campaignId !== input.campaignId || prior.payloadSha256 !== payloadSha256) {
      throw lifecycleError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different Group Buy decision.");
    }
    const replayedAcceptance = await requireAcceptance(input.db, acceptance.id);
    return {
      acceptance: replayedAcceptance,
      snapshotId: replayedAcceptance.snapshotId,
      replayed: true,
      readyToFinalize: await snapshotHasNoPendingAcceptances(input.db, replayedAcceptance.snapshotId),
    };
  }

  if (input.decision === "CANCEL") {
    if (acceptance.status !== "ACCEPTED") throw lifecycleError(409, "GROUP_BUY_DECISION_FINAL", "This response can no longer be cancelled.");
    const conversionStarted = await input.db.prepare(`
      SELECT 1 AS present FROM group_buy_conversion_items WHERE acceptance_id = ? LIMIT 1
    `).bind(acceptance.id).first<{ present: number }>();
    if (conversionStarted) throw lifecycleError(409, "GROUP_BUY_CONVERSION_STARTED", "The purchase conversion has already started.");
  } else if (acceptance.status !== "PENDING") {
    throw lifecycleError(409, "GROUP_BUY_DECISION_FINAL", "This invitation already has a final response.");
  }
  if (input.now >= Number(acceptance.decisionExpiresAt)) {
    if (acceptance.status === "PENDING") {
      await expireAcceptance(input.db, acceptance.id, input.now);
    }
    throw lifecycleError(410, "GROUP_BUY_ACCEPTANCE_EXPIRED", "The response window has expired; no order was created.");
  }

  if (input.decision === "ACCEPT") {
    if (!Number.isInteger(quantity)
      || Number(quantity) < Number(acceptance.minimumCommitmentBoxes)
      || Number(quantity) > Number(acceptance.committedQuantityBoxes)
      || (Number(quantity) - Number(acceptance.minimumCommitmentBoxes)) % Number(acceptance.commitmentIncrementBoxes) !== 0) {
      throw lifecycleError(400, "INVALID_ACCEPTED_QUANTITY", "The accepted quantity must follow the campaign increment and cannot exceed the commitment.");
    }
    if (fulfillment !== "STORAGE" && fulfillment !== "PICKUP") {
      throw lifecycleError(400, "FULFILLMENT_REQUIRED", "Choose storage or pickup for the confirmed quantity.");
    }
    if (input.account.accountType === "DEALER" && fulfillment !== "PICKUP") {
      throw lifecycleError(409, "DEALER_STORAGE_NOT_ENABLED", "Dealer Pool orders require pickup until the dealer custody rail is connected.");
    }
    if (paymentMethod !== "PAYMENTCO") {
      throw lifecycleError(409, "GROUP_BUY_PAYMENT_RAIL_REQUIRED", "Confirmed Group Buy orders use the PaymentCo authorization rail.");
    }
    if (input.runtimeMode !== "DEMO" && !isPaymentVaultReference(paymentInputRef)) {
      throw lifecycleError(400, "PAYMENT_INPUT_REQUIRED", "Use an opaque payment-vault reference for acceptance.");
    }
  } else if (input.acceptedQuantityBoxes !== undefined || input.fulfillment !== undefined || input.paymentMethod !== undefined || input.paymentInputRef !== undefined) {
    throw lifecycleError(400, "UNEXPECTED_DECISION_FIELDS", "Decline and cancel decisions cannot include purchase terms.");
  }

  const resultStatus = input.decision === "ACCEPT" ? "ACCEPTED" : input.decision === "DECLINE" ? "DECLINED" : "CANCELLED";
  try {
    const batchResults = await input.db.batch([
      input.db.prepare(`
        UPDATE group_buy_participant_acceptances
        SET status = ?, accepted_quantity_boxes = ?, subtotal_cents = ?,
          fulfillment = ?, payment_method = ?, payment_input_ref = ?,
          last_action_request_id = ?,
          decided_at = ?, converted_at = NULL, version = version + 1,
          updated_at = ?
        WHERE id = ? AND version = ? AND status = ?
      `).bind(
        resultStatus,
        input.decision === "ACCEPT" ? quantity : null,
        input.decision === "ACCEPT" ? Number(quantity) * Number(acceptance.unitPriceCents) : null,
        input.decision === "ACCEPT" ? fulfillment : null,
        input.decision === "ACCEPT" ? paymentMethod : null,
        input.decision === "ACCEPT" && paymentInputRef ? paymentInputRef : null,
        input.clientRequestId, input.now, input.now, acceptance.id, acceptance.version,
        input.decision === "CANCEL" ? "ACCEPTED" : "PENDING",
      ),
      input.db.prepare(`
        INSERT INTO group_buy_acceptance_actions (
          id, acceptance_id, snapshot_id, campaign_id, account_id,
          actor_member_id, audience, client_request_id, action_type,
          payload_sha256, result_status, created_at
        ) SELECT ?, id, snapshot_id, campaign_id, account_id, ?, audience,
          ?, ?, ?, ?, ?
        FROM group_buy_participant_acceptances
        WHERE id = ? AND status = ? AND last_action_request_id = ?
      `).bind(
        crypto.randomUUID(), input.member.id, input.clientRequestId,
        input.decision, payloadSha256, resultStatus, input.now,
        acceptance.id, resultStatus, input.clientRequestId,
      ),
      input.db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, ?, 'MEMBER', ?, 'group_buy_acceptance', id,
          'SUCCEEDED', ? FROM group_buy_participant_acceptances
        WHERE id = ? AND status = ? AND last_action_request_id = ?
      `).bind(
        crypto.randomUUID(), input.clientRequestId, input.member.id,
        `GROUP_BUY_${resultStatus}`,
        JSON.stringify({ campaignId: input.campaignId, payloadSha256, resultStatus }),
        acceptance.id, resultStatus, input.clientRequestId,
      ),
      input.db.prepare(`
        UPDATE group_buy_close_snapshots
        SET status = 'READY', version = version + 1, updated_at = ?
        WHERE id = ? AND status = 'ACCEPTING'
          AND NOT EXISTS (
            SELECT 1 FROM group_buy_participant_acceptances pending
            WHERE pending.snapshot_id = group_buy_close_snapshots.id
              AND pending.status = 'PENDING'
          )
      `).bind(input.now, acceptance.snapshotId),
    ]);
    if (changeCount(batchResults[0]) !== 1
      || changeCount(batchResults[1]) !== 1
      || changeCount(batchResults[2]) !== 1) {
      const raced = await findDecisionAction(input.db, input.account.accountId, input.clientRequestId);
      if (raced && raced.acceptanceId === acceptance.id
        && raced.campaignId === input.campaignId
        && raced.payloadSha256 === payloadSha256) {
        const replayedAcceptance = await requireAcceptance(input.db, acceptance.id);
        return {
          acceptance: replayedAcceptance,
          snapshotId: replayedAcceptance.snapshotId,
          replayed: true,
          readyToFinalize: await snapshotHasNoPendingAcceptances(input.db, replayedAcceptance.snapshotId),
        };
      }
      throw lifecycleError(409, "GROUP_BUY_DECISION_CHANGED", "Another response was recorded first. Reload the Group Buy before trying again.");
    }
  } catch (error) {
    const raced = await findDecisionAction(input.db, input.account.accountId, input.clientRequestId);
    if (raced) {
      if (raced.acceptanceId !== acceptance.id || raced.campaignId !== input.campaignId || raced.payloadSha256 !== payloadSha256) {
        throw lifecycleError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different Group Buy decision.");
      }
      const replayedAcceptance = await requireAcceptance(input.db, acceptance.id);
      return {
        acceptance: replayedAcceptance,
        snapshotId: replayedAcceptance.snapshotId,
        replayed: true,
        readyToFinalize: await snapshotHasNoPendingAcceptances(input.db, replayedAcceptance.snapshotId),
      };
    }
    throw error;
  }

  const updated = await requireAcceptance(input.db, acceptance.id);
  return {
    acceptance: updated,
    snapshotId: updated.snapshotId,
    replayed: false,
    readyToFinalize: await snapshotHasNoPendingAcceptances(input.db, updated.snapshotId),
  };
}

export async function expireGroupBuyAcceptances(input: {
  db: D1Database;
  now: number;
  limit?: number;
}): Promise<{ expiredCount: number; affectedSnapshotIds: string[] }> {
  const due = await input.db.prepare(`
    SELECT id, snapshot_id AS snapshotId, version
    FROM group_buy_participant_acceptances
    WHERE status = 'PENDING' AND decision_expires_at <= ?
    ORDER BY decision_expires_at, id
    LIMIT ?
  `).bind(input.now, Math.max(1, Math.min(10, input.limit ?? 10))).all<{ id: string; snapshotId: string; version: number }>();
  if (due.results.length === 0) return { expiredCount: 0, affectedSnapshotIds: [] };
  let expiredCount = 0;
  const affectedSnapshotIds = new Set<string>();
  for (const item of due.results) {
    const actionRequestId = `expire:${item.id}:${Number(item.version) + 1}`;
    const results = await input.db.batch([
      input.db.prepare(`
        UPDATE group_buy_participant_acceptances
        SET status = 'EXPIRED', last_action_request_id = ?,
          decided_at = ?, updated_at = ?, version = version + 1
        WHERE id = ? AND version = ? AND status = 'PENDING'
          AND decision_expires_at <= ?
      `).bind(actionRequestId, input.now, input.now, item.id, item.version, input.now),
      input.db.prepare(`
        INSERT OR IGNORE INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, NULL, 'SYSTEM', 'GROUP_BUY_ACCEPTANCE_EXPIRED',
          'group_buy_acceptance', id, 'SUCCEEDED', ?
        FROM group_buy_participant_acceptances
        WHERE id = ? AND status = 'EXPIRED' AND last_action_request_id = ?
      `).bind(
        `audit:${actionRequestId}`, actionRequestId,
        JSON.stringify({ expiredAt: input.now }), item.id, actionRequestId,
      ),
    ]);
    if (changeCount(results[0]) === 1) {
      expiredCount += 1;
      affectedSnapshotIds.add(item.snapshotId);
    }
  }
  if (affectedSnapshotIds.size) {
    await input.db.batch([...affectedSnapshotIds].map((snapshotId) => input.db.prepare(`
      UPDATE group_buy_close_snapshots
      SET status = 'READY', version = version + 1, updated_at = ?
      WHERE id = ? AND status = 'ACCEPTING'
        AND NOT EXISTS (
          SELECT 1 FROM group_buy_participant_acceptances pending
          WHERE pending.snapshot_id = group_buy_close_snapshots.id
            AND pending.status = 'PENDING'
        )
    `).bind(input.now, snapshotId)));
  }
  return {
    expiredCount,
    affectedSnapshotIds: [...affectedSnapshotIds],
  };
}

export async function runGroupBuyLifecycleMaintenance(input: {
  db: D1Database;
  environment: Record<string, unknown>;
  now?: number;
  limit?: number;
}): Promise<{
  lockedCampaignCount: number;
  expiredCampaignCount: number;
  expiredAcceptanceCount: number;
  finalizedSnapshotCount: number;
  deferredSnapshotCount: number;
}> {
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const limit = Math.max(1, Math.min(10, Math.floor(input.limit ?? 10)));
  const dueCampaigns = await input.db.prepare(`
    SELECT campaign.id,
      COALESCE((
        SELECT SUM(commitment.quantity_boxes)
        FROM group_buy_commitments commitment
        WHERE commitment.campaign_id = campaign.id
          AND commitment.audience = campaign.audience
          AND commitment.status = 'ACTIVE'
      ), 0) AS committedBoxes,
      campaign.opening_threshold_boxes AS openingThresholdBoxes
    FROM group_buy_campaigns campaign
    WHERE campaign.status = 'OPEN' AND campaign.closes_at <= ?
    ORDER BY campaign.closes_at, campaign.id
    LIMIT ?
  `).bind(now, limit).all<{ id: string; committedBoxes: number; openingThresholdBoxes: number }>();
  let lockedCampaignCount = 0;
  let expiredCampaignCount = 0;
  for (const campaign of dueCampaigns.results) {
    if (Number(campaign.committedBoxes) >= Number(campaign.openingThresholdBoxes)) {
      const closed = await lockCampaignAndCreateSnapshot({ db: input.db, campaignId: campaign.id, now });
      if (closed.locked && !closed.replayed) lockedCampaignCount += 1;
      continue;
    }
    const results = await input.db.batch([
      input.db.prepare(`
        UPDATE group_buy_campaigns
        SET status = 'EXPIRED', updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'OPEN' AND closes_at <= ?
      `).bind(campaign.id, now),
      input.db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json
        ) SELECT ?, ?, NULL, 'SYSTEM', 'GROUP_BUY_EXPIRED_BELOW_THRESHOLD',
          'group_buy_campaign', id, 'SUCCEEDED', ?
        FROM group_buy_campaigns WHERE id = ? AND status = 'EXPIRED'
      `).bind(
        crypto.randomUUID(), `group-buy-expire:${campaign.id}`,
        JSON.stringify({ committedBoxes: Number(campaign.committedBoxes), openingThresholdBoxes: Number(campaign.openingThresholdBoxes) }),
        campaign.id,
      ),
    ]);
    if (changeCount(results[0]) === 1) expiredCampaignCount += 1;
  }

  const expired = await expireGroupBuyAcceptances({ db: input.db, now, limit });
  const readyCandidates = await input.db.prepare(`
    SELECT snapshot.id
    FROM group_buy_close_snapshots snapshot INDEXED BY group_buy_close_snapshots_finalization_idx
    WHERE snapshot.status IN ('ACCEPTING', 'READY')
      AND NOT EXISTS (
        SELECT 1 FROM group_buy_participant_acceptances acceptance
        WHERE acceptance.snapshot_id = snapshot.id AND acceptance.status = 'PENDING'
      )
    ORDER BY snapshot.updated_at, snapshot.id
    LIMIT ?
  `).bind(limit).all<{ id: string }>();
  let finalizedSnapshotCount = 0;
  let deferredSnapshotCount = 0;
  for (const snapshot of readyCandidates.results) {
    await input.db.prepare(`
      UPDATE group_buy_close_snapshots
      SET status = 'READY', version = version + 1, updated_at = ?
      WHERE id = ? AND status = 'ACCEPTING'
        AND NOT EXISTS (
          SELECT 1 FROM group_buy_participant_acceptances acceptance
          WHERE acceptance.snapshot_id = group_buy_close_snapshots.id AND acceptance.status = 'PENDING'
        )
    `).bind(now, snapshot.id).run();
    try {
      const result = await finalizeGroupBuyConversion({
        db: input.db,
        environment: input.environment,
        snapshotId: snapshot.id,
        now,
      });
      if (result.pending) deferredSnapshotCount += 1;
      else finalizedSnapshotCount += 1;
    } catch (error) {
      if (error instanceof IntegrationConfigurationError) {
        deferredSnapshotCount += 1;
        continue;
      }
      throw error;
    }
  }
  return {
    lockedCampaignCount,
    expiredCampaignCount,
    expiredAcceptanceCount: expired.expiredCount,
    finalizedSnapshotCount,
    deferredSnapshotCount,
  };
}

export async function finalizeGroupBuyConversion(input: {
  db: D1Database;
  environment: Record<string, unknown>;
  snapshotId: string;
  now: number;
}): Promise<{
  snapshotId: string;
  snapshotStatus: SnapshotStatus;
  quoteIds: string[];
  replayed: boolean;
  pending: boolean;
}> {
  const snapshot = await findSnapshotById(input.db, input.snapshotId);
  if (!snapshot) throw lifecycleError(404, "GROUP_BUY_SNAPSHOT_NOT_FOUND", "The Group Buy conversion snapshot was not found.");
  if (snapshot.status === "CONVERTED") {
    const progress = await readConversionProgress(input.db, snapshot.id);
    return {
      snapshotId: snapshot.id,
      snapshotStatus: snapshot.status,
      quoteIds: progress.quoteIds,
      replayed: true,
      pending: false,
    };
  }
  if (["CANCELLED", "MANUAL_REVIEW"].includes(snapshot.status)) {
    return { snapshotId: snapshot.id, snapshotStatus: snapshot.status, quoteIds: [], replayed: true, pending: false };
  }
  if (!await snapshotHasNoPendingAcceptances(input.db, snapshot.id)) {
    throw lifecycleError(409, "GROUP_BUY_DECISIONS_PENDING", "Every participant must respond or expire before conversion can begin.");
  }

  const totals = await input.db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN acceptance.status = 'ACCEPTED'
      THEN acceptance.accepted_quantity_boxes ELSE 0 END), 0) AS acceptedBoxes,
      inventory.available_boxes AS liveStockBoxes
    FROM group_buy_close_snapshots locked
    JOIN inventory_balances inventory ON inventory.product_id = locked.product_id
      AND inventory.merchant_id = locked.merchant_id
      AND inventory.warehouse_code = locked.warehouse_code
    LEFT JOIN group_buy_participant_acceptances acceptance
      ON acceptance.snapshot_id = locked.id
    WHERE locked.id = ?
    GROUP BY locked.id, inventory.available_boxes
  `).bind(snapshot.id).first<{ acceptedBoxes: number; liveStockBoxes: number }>();
  if (!totals) throw lifecycleError(409, "GROUP_BUY_STOCK_UNAVAILABLE", "The Group Buy stock position could not be verified.");
  const acceptedBoxes = Number(totals.acceptedBoxes);
  if (acceptedBoxes < Number(snapshot.selectedTierThresholdBoxes)) {
    await cancelConversionBelowThreshold(input.db, snapshot, input.now, Number(totals?.acceptedBoxes ?? 0));
    const cancelled = await findSnapshotById(input.db, snapshot.id);
    if (cancelled?.status !== "CANCELLED") {
      throw lifecycleError(409, "GROUP_BUY_CONVERSION_CHANGED", "The Group Buy conversion state changed. Reload before trying again.");
    }
    return { snapshotId: snapshot.id, snapshotStatus: "CANCELLED", quoteIds: [], replayed: false, pending: false };
  }

  assertGroupBuyExecutionAllowed(snapshot.runtimeMode, input.environment);
  if (snapshot.status !== "CONVERTING" && Number(totals.liveStockBoxes) < acceptedBoxes) {
    await moveSnapshotToManualReview(input.db, snapshot, input.now, {
      acceptedBoxes,
      liveStockBoxes: Number(totals.liveStockBoxes),
    });
    return { snapshotId: snapshot.id, snapshotStatus: "MANUAL_REVIEW", quoteIds: [], replayed: false, pending: false };
  }
  const accepted = await input.db.prepare(`
    SELECT acceptance.id AS id, commitment_id AS commitmentId, account_id AS accountId,
      member_id AS memberId, audience,
      accepted_quantity_boxes AS acceptedQuantityBoxes,
      fulfillment, payment_method AS paymentMethod,
      COALESCE(SUM(item.quantity_boxes), 0) AS allocatedBoxes,
      COALESCE(MAX(item.sequence), 0) AS lastSequence
    FROM group_buy_participant_acceptances acceptance
    LEFT JOIN group_buy_conversion_items item ON item.acceptance_id = acceptance.id
    WHERE acceptance.snapshot_id = ? AND acceptance.status = 'ACCEPTED'
    GROUP BY acceptance.id
    HAVING COALESCE(SUM(item.quantity_boxes), 0) < acceptance.accepted_quantity_boxes
    ORDER BY acceptance.account_id, acceptance.id
  `).bind(snapshot.id).all<{
    id: string;
    commitmentId: string;
    accountId: string;
    memberId: string;
    audience: CommerceAudience;
    acceptedQuantityBoxes: number;
    fulfillment: "STORAGE" | "PICKUP";
    paymentMethod: "PAYMENTCO";
    allocatedBoxes: number;
    lastSequence: number;
  }>();
  const eligibilityEvidenceSha256 = await quoteEligibilityEvidenceSha256({
    simulation: snapshot.runtimeMode === "DEMO",
    grants: [],
  });
  const statements: D1PreparedStatement[] = [];
  const claimsSnapshot = snapshot.status !== "CONVERTING";
  if (claimsSnapshot) {
    statements.push(input.db.prepare(`
        UPDATE group_buy_close_snapshots
        SET status = 'CONVERTING', version = version + 1, updated_at = ?
        WHERE id = ? AND status IN ('ACCEPTING', 'READY')
      `).bind(input.now, snapshot.id));
  }
  let createdChunkCount = 0;

  for (const participant of accepted.results) {
    let remaining = Number(participant.acceptedQuantityBoxes) - Number(participant.allocatedBoxes);
    let sequence = Number(participant.lastSequence) + 1;
    while (remaining > 0 && createdChunkCount < MAX_CONVERSION_CHUNKS_PER_INVOCATION) {
      const quantity = Math.min(MAX_ORDER_CHUNK_BOXES, remaining);
      const identity = `${snapshot.id}:${participant.id}:${sequence}`;
      const itemId = await deterministicUuid(`group-buy-item:${identity}`);
      const quoteId = await deterministicUuid(`group-buy-quote:${identity}`);
      const clientRequestId = await deterministicUuid(`group-buy-quote-request:${identity}`);
      const expiresAt = input.now + GROUP_BUY_QUOTE_TTL_SECONDS;
      const amountCents = quantity * Number(snapshot.unitPriceCents);
      const conversionKey = `gb:${await sha256Hex(identity)}`;
      const payload: SignedQuotePayloadV3 = {
        version: 3,
        quoteId,
        memberId: participant.memberId,
        purchasingAccountId: participant.accountId,
        audience: participant.audience,
        offerId: snapshot.offerId,
        productId: snapshot.productId,
        merchantId: snapshot.merchantId,
        quantity,
        fulfillment: participant.fulfillment,
        unitPriceCents: Number(snapshot.unitPriceCents),
        subtotalCents: amountCents,
        marketReferenceCents: Number(snapshot.marketReferenceCents),
        runtimeMode: snapshot.runtimeMode,
        eligibilityEvidenceSha256,
        expiresAt,
        signedAt: input.now,
        groupBuySnapshotId: snapshot.id,
        groupBuyCampaignId: snapshot.campaignId,
        groupBuyCommitmentId: participant.commitmentId,
        groupBuyAcceptanceId: participant.id,
        groupBuyConversionItemId: itemId,
        groupBuyTermsSha256: snapshot.termsSha256,
        paymentMethod: participant.paymentMethod,
      };
      const signed = await signQuotePayload({ payload, environment: input.environment });
      statements.push(
        input.db.prepare(`
          INSERT INTO group_buy_conversion_items (
            id, snapshot_id, acceptance_id, sequence, conversion_key,
            quantity_boxes, amount_cents, quote_id, order_id, status,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, 'PENDING', ?, ?)
        `).bind(itemId, snapshot.id, participant.id, sequence, conversionKey, quantity, amountCents, input.now, input.now),
        input.db.prepare(`
          INSERT INTO commerce_quotes (
            id, member_id, purchasing_account_id, audience, offer_id,
            product_id, merchant_id, client_request_id, quantity, fulfillment,
            unit_price_cents, subtotal_cents, market_reference_cents, status,
            expires_at, runtime_mode, signed_payload_json, signed_payload_sha256,
            signature_sha256, signing_key_id, signed_at,
            eligibility_evidence_sha256, group_buy_conversion_item_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          quoteId, participant.memberId, participant.accountId, participant.audience,
          snapshot.offerId, snapshot.productId, snapshot.merchantId,
          clientRequestId, quantity, participant.fulfillment,
          snapshot.unitPriceCents, amountCents, snapshot.marketReferenceCents,
          expiresAt, snapshot.runtimeMode, signed.signedPayloadJson,
          signed.signedPayloadSha256, signed.signatureSha256, signed.signingKeyId,
          input.now, eligibilityEvidenceSha256, itemId,
        ),
        input.db.prepare(`
          UPDATE group_buy_conversion_items
          SET quote_id = ?, status = 'QUOTE_CREATED', updated_at = ?
          WHERE id = ? AND status = 'PENDING'
            AND EXISTS (SELECT 1 FROM commerce_quotes WHERE id = ? AND group_buy_conversion_item_id = ?)
        `).bind(quoteId, input.now, itemId, quoteId, itemId),
      );
      remaining -= quantity;
      sequence += 1;
      createdChunkCount += 1;
    }
    if (createdChunkCount >= MAX_CONVERSION_CHUNKS_PER_INVOCATION) break;
  }

  if (statements.length) {
    try {
      const results = await input.db.batch(statements);
      if (claimsSnapshot && changeCount(results[0]) !== 1) {
        throw lifecycleError(409, "GROUP_BUY_CONVERSION_CLAIMED", "Another conversion request was recorded first.");
      }
    } catch (error) {
      const reconciled = await reconcileConversionRace(input.db, snapshot.id);
      if (reconciled) return reconciled;
      throw error instanceof GroupBuyLifecycleError
        ? error
        : lifecycleError(409, "GROUP_BUY_CONVERSION_CHANGED", "The Group Buy conversion changed while it was being processed. Retry safely.");
    }
  }

  const progress = await readConversionProgress(input.db, snapshot.id);
  if (progress.remainingBoxes > 0) {
    return {
      snapshotId: snapshot.id,
      snapshotStatus: "CONVERTING",
      quoteIds: progress.quoteIds,
      replayed: false,
      pending: true,
    };
  }

  let terminalResults: unknown[];
  try {
    terminalResults = await input.db.batch([
    input.db.prepare(`
      UPDATE group_buy_participant_acceptances
      SET status = 'CONVERTED', last_action_request_id = 'conversion:' || ?,
        converted_at = ?, updated_at = ?, version = version + 1
      WHERE snapshot_id = ? AND status = 'ACCEPTED'
        AND COALESCE((
          SELECT SUM(item.quantity_boxes)
          FROM group_buy_conversion_items item
          WHERE item.acceptance_id = group_buy_participant_acceptances.id
            AND item.status = 'QUOTE_CREATED'
        ), 0) = accepted_quantity_boxes
        AND NOT EXISTS (
          SELECT 1 FROM group_buy_conversion_items item
          WHERE item.acceptance_id = group_buy_participant_acceptances.id
            AND item.status <> 'QUOTE_CREATED'
        )
    `).bind(snapshot.id, input.now, input.now, snapshot.id),
    input.db.prepare(`
      UPDATE group_buy_commitments
      SET status = 'CONVERTED', version = version + 1,
        last_action_request_id = 'conversion:' || ?, updated_at = ?, withdrawn_at = NULL
      WHERE id IN (
        SELECT acceptance.commitment_id
        FROM group_buy_participant_acceptances acceptance
        WHERE acceptance.snapshot_id = ? AND acceptance.status = 'CONVERTED'
      ) AND status = 'ACTIVE'
    `).bind(snapshot.id, input.now, snapshot.id),
    input.db.prepare(`
      UPDATE group_buy_commitments
      SET status = 'EXPIRED', version = version + 1,
        last_action_request_id = 'terminal:' || ?, updated_at = ?, withdrawn_at = NULL
      WHERE id IN (
        SELECT acceptance.commitment_id
        FROM group_buy_participant_acceptances acceptance
        WHERE acceptance.snapshot_id = ?
          AND acceptance.status IN ('DECLINED', 'EXPIRED', 'CANCELLED')
      ) AND status = 'ACTIVE'
    `).bind(snapshot.id, input.now, snapshot.id),
    input.db.prepare(`
      UPDATE group_buy_close_snapshots
      SET status = 'CONVERTED', version = version + 1, updated_at = ?, reason_code = NULL
      WHERE id = ? AND status = 'CONVERTING'
        AND NOT EXISTS (
          SELECT 1 FROM group_buy_participant_acceptances acceptance
          WHERE acceptance.snapshot_id = group_buy_close_snapshots.id
            AND acceptance.status IN ('PENDING', 'ACCEPTED')
        )
    `).bind(input.now, snapshot.id),
    input.db.prepare(`
      UPDATE group_buy_campaigns SET status = 'CONVERTED', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'LOCKED'
        AND EXISTS (SELECT 1 FROM group_buy_close_snapshots WHERE id = ? AND status = 'CONVERTED')
    `).bind(snapshot.campaignId, snapshot.id),
    input.db.prepare(`
      INSERT INTO audit_events (
        id, request_id, actor_member_id, actor_type, action,
        entity_type, entity_id, outcome, detail_json
      ) SELECT ?, ?, NULL, 'SYSTEM', 'GROUP_BUY_QUOTES_CREATED',
        'group_buy_snapshot', id, 'SUCCEEDED', ?
      FROM group_buy_close_snapshots WHERE id = ? AND status = 'CONVERTED'
    `).bind(
      crypto.randomUUID(), `group-buy-convert:${snapshot.id}`,
      JSON.stringify({ quoteCount: progress.quoteIds.length, termsSha256: snapshot.termsSha256 }),
      snapshot.id,
    ),
    ]);
  } catch {
    const reconciled = await reconcileConversionRace(input.db, snapshot.id);
    if (reconciled) return reconciled;
    throw lifecycleError(409, "GROUP_BUY_CONVERSION_CHANGED", "The Group Buy conversion changed before completion. Retry safely.");
  }
  if (changeCount(terminalResults[3]) !== 1) {
    const reconciled = await reconcileConversionRace(input.db, snapshot.id);
    if (reconciled) return reconciled;
    throw lifecycleError(409, "GROUP_BUY_CONVERSION_INCOMPLETE", "The Group Buy conversion did not complete atomically.");
  }
  const converted = await findSnapshotById(input.db, snapshot.id);
  if (!converted || converted.status !== "CONVERTED") {
    throw lifecycleError(409, "GROUP_BUY_CONVERSION_INCOMPLETE", "The Group Buy conversion did not complete atomically.");
  }
  const completed = await readConversionProgress(input.db, snapshot.id);
  return {
    snapshotId: snapshot.id,
    snapshotStatus: converted.status,
    quoteIds: completed.quoteIds,
    replayed: false,
    pending: false,
  };
}

async function readConversionProgress(db: D1Database, snapshotId: string) {
  const quotes = await db.prepare(`
    SELECT quote_id AS quoteId
    FROM group_buy_conversion_items
    WHERE snapshot_id = ? AND quote_id IS NOT NULL
    ORDER BY acceptance_id, sequence
  `).bind(snapshotId).all<{ quoteId: string }>();
  const remaining = await db.prepare(`
    SELECT COALESCE(SUM(
      CASE WHEN acceptance.status = 'ACCEPTED' THEN
        acceptance.accepted_quantity_boxes - COALESCE((
          SELECT SUM(item.quantity_boxes)
          FROM group_buy_conversion_items item
          WHERE item.acceptance_id = acceptance.id
        ), 0)
      ELSE 0 END
    ), 0) AS remainingBoxes
    FROM group_buy_participant_acceptances acceptance
    WHERE acceptance.snapshot_id = ?
  `).bind(snapshotId).first<{ remainingBoxes: number }>();
  return {
    quoteIds: quotes.results.map((item) => item.quoteId),
    remainingBoxes: Math.max(0, Number(remaining?.remainingBoxes ?? 0)),
  };
}

async function reconcileConversionRace(db: D1Database, snapshotId: string) {
  const current = await findSnapshotById(db, snapshotId);
  if (!current) return null;
  const progress = await readConversionProgress(db, snapshotId);
  if (current.status === "CONVERTED") {
    return {
      snapshotId,
      snapshotStatus: current.status,
      quoteIds: progress.quoteIds,
      replayed: true,
      pending: false,
    };
  }
  if (current.status === "CONVERTING") {
    return {
      snapshotId,
      snapshotStatus: current.status,
      quoteIds: progress.quoteIds,
      replayed: true,
      pending: true,
    };
  }
  if (current.status === "CANCELLED" || current.status === "MANUAL_REVIEW") {
    return {
      snapshotId,
      snapshotStatus: current.status,
      quoteIds: progress.quoteIds,
      replayed: true,
      pending: false,
    };
  }
  return null;
}

async function deterministicUuid(value: string) {
  const hash = await sha256Hex(value);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function moveSnapshotToManualReview(
  db: D1Database,
  snapshot: StoredSnapshot,
  now: number,
  detail: { acceptedBoxes: number; liveStockBoxes: number },
) {
  const results = await db.batch([
    db.prepare(`
      UPDATE group_buy_close_snapshots
      SET status = 'MANUAL_REVIEW', reason_code = 'INSUFFICIENT_STOCK_AT_CONVERSION',
        version = version + 1, updated_at = ?
      WHERE id = ? AND status IN ('ACCEPTING', 'READY')
    `).bind(now, snapshot.id),
    db.prepare(`
      INSERT INTO audit_events (
        id, request_id, actor_member_id, actor_type, action,
        entity_type, entity_id, outcome, detail_json
      ) SELECT ?, ?, NULL, 'SYSTEM', 'GROUP_BUY_STOCK_REVIEW_REQUIRED',
        'group_buy_snapshot', id, 'SUCCEEDED', ?
      FROM group_buy_close_snapshots
      WHERE id = ? AND status = 'MANUAL_REVIEW'
    `).bind(
      crypto.randomUUID(), `group-buy-stock-review:${snapshot.id}`,
      JSON.stringify(detail), snapshot.id,
    ),
  ]);
  if (changeCount(results[0]) !== 1) {
    const current = await findSnapshotById(db, snapshot.id);
    if (current?.status !== "MANUAL_REVIEW") {
      throw lifecycleError(409, "GROUP_BUY_CONVERSION_CHANGED", "The Group Buy conversion changed before stock review could be recorded.");
    }
  }
}

function assertGroupBuyExecutionAllowed(runtimeMode: RuntimeMode, environment: Record<string, unknown>) {
  if (runtimeMode === "DEMO") return;
  const readiness = evaluateIntegrationReadiness(environment);
  if (!readiness.externalWritesEnabled) {
    throw new IntegrationConfigurationError(
      "GROUP_BUY_EXECUTION_LOCKED",
      "Group Buy conversion is locked until identity, compliance, payment, warehouse, notification and launch gates are all ready.",
    );
  }
  throw new IntegrationConfigurationError(
    "GROUP_BUY_ADAPTER_CERTIFICATION_REQUIRED",
    "Group Buy conversion remains locked until its provider certification suite is enabled in code.",
  );
}

async function cancelConversionBelowThreshold(db: D1Database, snapshot: StoredSnapshot, now: number, acceptedBoxes: number) {
  const actionRequestId = `cancelled:${snapshot.id}`;
  const results = await db.batch([
    db.prepare(`
      UPDATE group_buy_participant_acceptances
      SET status = 'CANCELLED', accepted_quantity_boxes = NULL,
        subtotal_cents = NULL, fulfillment = NULL, payment_method = NULL,
        payment_input_ref = NULL, last_action_request_id = ?, converted_at = NULL,
        decided_at = COALESCE(decided_at, ?), updated_at = ?, version = version + 1
      WHERE snapshot_id = ? AND status IN ('PENDING', 'ACCEPTED')
    `).bind(actionRequestId, now, now, snapshot.id),
    db.prepare(`
      UPDATE group_buy_commitments
      SET status = 'EXPIRED', version = version + 1,
        last_action_request_id = 'cancelled:' || ?, updated_at = ?, withdrawn_at = NULL
      WHERE id IN (
        SELECT commitment_id FROM group_buy_participant_acceptances WHERE snapshot_id = ?
      ) AND status = 'ACTIVE'
    `).bind(snapshot.id, now, snapshot.id),
    db.prepare(`
      UPDATE group_buy_close_snapshots
      SET status = 'CANCELLED', reason_code = 'ACCEPTED_QUANTITY_BELOW_THRESHOLD',
        version = version + 1, updated_at = ?
      WHERE id = ? AND status IN ('ACCEPTING', 'READY')
    `).bind(now, snapshot.id),
    db.prepare(`
      UPDATE group_buy_campaigns SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND status = 'LOCKED'
    `).bind(snapshot.campaignId),
    db.prepare(`
      INSERT INTO audit_events (
        id, request_id, actor_member_id, actor_type, action,
        entity_type, entity_id, outcome, detail_json
      ) SELECT ?, ?, NULL, 'SYSTEM', 'GROUP_BUY_CANCELLED_BELOW_THRESHOLD',
        'group_buy_snapshot', id, 'SUCCEEDED', ?
      FROM group_buy_close_snapshots WHERE id = ? AND status = 'CANCELLED'
    `).bind(
      crypto.randomUUID(), `group-buy-cancel:${snapshot.id}`,
      JSON.stringify({ acceptedBoxes, openingThresholdPreserved: true }), snapshot.id,
    ),
  ]);
  if (changeCount(results[2]) !== 1) {
    const current = await findSnapshotById(db, snapshot.id);
    if (current?.status !== "CANCELLED") {
      throw lifecycleError(409, "GROUP_BUY_CONVERSION_CHANGED", "The Group Buy cancellation state changed. Reload before trying again.");
    }
  }
}

async function expireAcceptance(db: D1Database, acceptanceId: string, now: number) {
  const current = await db.prepare(`
    SELECT version FROM group_buy_participant_acceptances
    WHERE id = ? AND status = 'PENDING' LIMIT 1
  `).bind(acceptanceId).first<{ version: number }>();
  if (!current) return;
  const actionRequestId = `expire:${acceptanceId}:${Number(current.version) + 1}`;
  await db.batch([
    db.prepare(`
      UPDATE group_buy_participant_acceptances
      SET status = 'EXPIRED', last_action_request_id = ?,
        decided_at = ?, updated_at = ?, version = version + 1
      WHERE id = ? AND version = ? AND status = 'PENDING'
        AND decision_expires_at <= ?
    `).bind(actionRequestId, now, now, acceptanceId, current.version, now),
    db.prepare(`
      INSERT OR IGNORE INTO audit_events (
        id, request_id, actor_member_id, actor_type, action,
        entity_type, entity_id, outcome, detail_json
      ) SELECT ?, ?, NULL, 'SYSTEM', 'GROUP_BUY_ACCEPTANCE_EXPIRED',
        'group_buy_acceptance', id, 'SUCCEEDED', ?
      FROM group_buy_participant_acceptances
      WHERE id = ? AND status = 'EXPIRED' AND last_action_request_id = ?
    `).bind(
      `audit:${actionRequestId}`, actionRequestId,
      JSON.stringify({ expiredAt: now }), acceptanceId, actionRequestId,
    ),
  ]);
  await db.prepare(`
    UPDATE group_buy_close_snapshots
    SET status = 'READY', version = version + 1, updated_at = ?
    WHERE id = (SELECT snapshot_id FROM group_buy_participant_acceptances WHERE id = ?)
      AND status = 'ACCEPTING'
      AND NOT EXISTS (
        SELECT 1 FROM group_buy_participant_acceptances pending
        WHERE pending.snapshot_id = group_buy_close_snapshots.id AND pending.status = 'PENDING'
      )
  `).bind(now, acceptanceId).run();
}

async function recordCloseActorReplay(
  db: D1Database,
  snapshot: StoredSnapshot,
  actor?: {
    memberId: string;
    clientRequestId: string;
    accountId: string;
    audience: CommerceAudience;
    payloadSha256: string;
  },
) {
  if (!actor) return;
  const auditId = `audit:group-buy-close:${actor.clientRequestId}`;
  await db.prepare(`
    INSERT OR IGNORE INTO audit_events (
      id, request_id, actor_member_id, actor_type, action,
      entity_type, entity_id, outcome, detail_json
    ) VALUES (?, ?, ?, 'MEMBER', 'GROUP_BUY_TERMS_LOCKED',
      'group_buy_snapshot', ?, 'SUCCEEDED', ?)
  `).bind(
    auditId,
    actor.clientRequestId,
    actor.memberId,
    snapshot.id,
    JSON.stringify({
      accountId: actor.accountId,
      audience: actor.audience,
      lockedBoxes: Number(snapshot.lockedBoxes),
      payloadSha256: actor.payloadSha256,
      selectedTierThresholdBoxes: Number(snapshot.selectedTierThresholdBoxes),
      termsSha256: snapshot.termsSha256,
      status: snapshot.status,
    }),
  ).run();
  const marker = await db.prepare(`
    SELECT 1 AS present FROM audit_events
    WHERE id = ? AND request_id = ? AND actor_member_id = ?
      AND action = 'GROUP_BUY_TERMS_LOCKED'
      AND entity_type = 'group_buy_snapshot' AND entity_id = ?
    LIMIT 1
  `).bind(auditId, actor.clientRequestId, actor.memberId, snapshot.id).first<{ present: number }>();
  if (!marker) {
    throw lifecycleError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different Group Buy close action.");
  }
}

async function findSnapshotByCampaign(db: D1Database, campaignId: string) {
  return await db.prepare(snapshotSelect("campaign_id = ?")).bind(campaignId).first<StoredSnapshot>();
}

async function findSnapshotById(db: D1Database, snapshotId: string) {
  return await db.prepare(snapshotSelect("id = ?")).bind(snapshotId).first<StoredSnapshot>();
}

function snapshotSelect(where: string) {
  return `
    SELECT id, campaign_id AS campaignId, offer_id AS offerId,
      product_id AS productId, merchant_id AS merchantId, audience,
      runtime_mode AS runtimeMode, status, locked_boxes AS lockedBoxes,
      selected_tier_threshold_boxes AS selectedTierThresholdBoxes,
      unit_price_cents AS unitPriceCents,
      market_reference_cents AS marketReferenceCents,
      stock_available_boxes AS stockAvailableBoxes,
      warehouse_code AS warehouseCode,
      acceptance_expires_at AS acceptanceExpiresAt,
      terms_sha256 AS termsSha256, reason_code AS reasonCode, version
    FROM group_buy_close_snapshots WHERE ${where} LIMIT 1
  `;
}

async function findAcceptanceForActor(
  db: D1Database,
  campaignId: string,
  account: PurchasingContext & { accountId: string },
  memberId: string,
  runtimeMode: RuntimeMode,
) {
  return await db.prepare(`
    SELECT acceptance.id, acceptance.snapshot_id AS snapshotId,
      acceptance.campaign_id AS campaignId,
      acceptance.commitment_id AS commitmentId,
      acceptance.account_id AS accountId, acceptance.member_id AS memberId,
      acceptance.audience,
      acceptance.committed_quantity_boxes AS committedQuantityBoxes,
      acceptance.accepted_quantity_boxes AS acceptedQuantityBoxes,
      acceptance.unit_price_cents AS unitPriceCents,
      acceptance.subtotal_cents AS subtotalCents,
      acceptance.fulfillment, acceptance.payment_method AS paymentMethod,
      acceptance.payment_input_ref AS paymentInputRef, acceptance.status,
      acceptance.decision_expires_at AS decisionExpiresAt, acceptance.version,
      campaign.minimum_commitment_boxes AS minimumCommitmentBoxes,
      campaign.commitment_increment_boxes AS commitmentIncrementBoxes
    FROM group_buy_participant_acceptances acceptance
    JOIN group_buy_close_snapshots snapshot ON snapshot.id = acceptance.snapshot_id
      AND snapshot.campaign_id = acceptance.campaign_id
    JOIN group_buy_campaigns campaign ON campaign.id = acceptance.campaign_id
      AND campaign.audience = acceptance.audience
      AND campaign.runtime_mode = snapshot.runtime_mode
    JOIN purchasing_account_members membership ON membership.account_id = acceptance.account_id
      AND membership.account_type = acceptance.audience
      AND membership.member_id = ? AND membership.status = 'ACTIVE'
    JOIN purchasing_accounts account ON account.id = membership.account_id
      AND account.account_type = membership.account_type AND account.status = 'ACTIVE'
    WHERE acceptance.campaign_id = ? AND acceptance.account_id = ?
      AND acceptance.audience = ? AND snapshot.runtime_mode = ?
    LIMIT 1
  `).bind(memberId, campaignId, account.accountId, account.accountType, runtimeMode).first<StoredAcceptance>();
}

async function requireAcceptance(db: D1Database, acceptanceId: string) {
  const acceptance = await db.prepare(`
    SELECT acceptance.id, acceptance.snapshot_id AS snapshotId,
      acceptance.campaign_id AS campaignId,
      acceptance.commitment_id AS commitmentId,
      acceptance.account_id AS accountId, acceptance.member_id AS memberId,
      acceptance.audience,
      acceptance.committed_quantity_boxes AS committedQuantityBoxes,
      acceptance.accepted_quantity_boxes AS acceptedQuantityBoxes,
      acceptance.unit_price_cents AS unitPriceCents,
      acceptance.subtotal_cents AS subtotalCents,
      acceptance.fulfillment, acceptance.payment_method AS paymentMethod,
      acceptance.payment_input_ref AS paymentInputRef, acceptance.status,
      acceptance.decision_expires_at AS decisionExpiresAt, acceptance.version,
      campaign.minimum_commitment_boxes AS minimumCommitmentBoxes,
      campaign.commitment_increment_boxes AS commitmentIncrementBoxes
    FROM group_buy_participant_acceptances acceptance
    JOIN group_buy_campaigns campaign ON campaign.id = acceptance.campaign_id
    WHERE acceptance.id = ? LIMIT 1
  `).bind(acceptanceId).first<StoredAcceptance>();
  if (!acceptance) throw lifecycleError(409, "GROUP_BUY_DECISION_NOT_PERSISTED", "The Group Buy response could not be read after persistence.");
  return acceptance;
}

async function findDecisionAction(db: D1Database, accountId: string, clientRequestId: string) {
  return await db.prepare(`
    SELECT acceptance_id AS acceptanceId, campaign_id AS campaignId,
      payload_sha256 AS payloadSha256, result_status AS resultStatus
    FROM group_buy_acceptance_actions
    WHERE account_id = ? AND client_request_id = ? LIMIT 1
  `).bind(accountId, clientRequestId).first<StoredDecisionAction>();
}

async function snapshotHasNoPendingAcceptances(db: D1Database, snapshotId: string) {
  const pending = await db.prepare(`
    SELECT 1 AS present FROM group_buy_participant_acceptances
    WHERE snapshot_id = ? AND status = 'PENDING' LIMIT 1
  `).bind(snapshotId).first<{ present: number }>();
  return !pending;
}

function lifecycleError(status: number, code: string, message: string) {
  return new GroupBuyLifecycleError(status, code, message);
}

async function decisionFingerprint(value: Record<string, unknown>) {
  return (await canonicalJsonWithSha256(value as never)).sha256;
}

function changeCount(result: unknown) {
  return Number((result as { meta?: { changes?: number } } | null)?.meta?.changes ?? 0);
}
