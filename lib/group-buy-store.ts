import { isUuid } from "./commerce.ts";
import type { CommerceAudience, PurchasingContext } from "./commerce-audience.ts";
import {
  finalizeGroupBuyConversion,
  GroupBuyLifecycleError,
  lockCampaignAndCreateSnapshot,
  recordGroupBuyDecision,
} from "./group-buy-lifecycle.ts";
import type { RuntimeMode } from "./integrations/readiness.ts";
import { IntegrationConfigurationError } from "./integrations/readiness.ts";
import { ReviewHttpError } from "./review-error.ts";

type StoredCampaign = {
  id: string;
  audience: CommerceAudience;
  title: string;
  status: "DRAFT" | "OPEN" | "LOCKED" | "EXPIRED" | "CANCELLED" | "CONVERTED";
  openingThresholdBoxes: number;
  minimumCommitmentBoxes: number;
  commitmentIncrementBoxes: number;
  maximumCommitmentBoxes: number;
  opensAt: number;
  closesAt: number;
  runtimeMode: RuntimeMode;
  offerId: string;
  offerPricePerBoxCents: number;
  productId: string;
  manufacturer: string;
  productName: string;
  caliber: string;
  specification: string;
  packSize: number;
  mpn: string;
  stockAvailableBoxes: number;
  committedBoxes: number;
  participantCount: number;
};

type StoredCommitment = {
  id: string;
  campaignId: string;
  accountId: string;
  audience: CommerceAudience;
  quantityBoxes: number;
  status: "ACTIVE" | "WITHDRAWN" | "EXPIRED" | "CONVERTED";
  version: number;
  createdAt: number;
  updatedAt: number;
  withdrawnAt: number | null;
};

type StoredAction = {
  commitmentId: string;
  campaignId: string;
  accountId: string;
  audience: CommerceAudience;
  actionType: "JOIN" | "UPDATE" | "WITHDRAW";
  quantityBoxes: number;
  payloadSha256: string;
  resultStatus: "ACTIVE" | "WITHDRAWN";
  createdAt: number;
};

export type GroupBuyCampaign = {
  id: string;
  audience: CommerceAudience;
  experienceLabel: "Community Buy" | "Group Buy" | "Bulk Batch";
  title: string;
  status: StoredCampaign["status"] | "SCHEDULED";
  product: {
    id: string;
    manufacturer: string;
    productName: string;
    caliber: string;
    specification: string;
    packSize: number;
    mpn: string;
  };
  openingThresholdBoxes: number;
  committedBoxes: number;
  boxesRemaining: number;
  participantCount: number;
  thresholdReached: boolean;
  minimumCommitmentBoxes: number;
  commitmentIncrementBoxes: number;
  maximumCommitmentBoxes: number;
  opensAt: number;
  closesAt: number;
  offerPricePerBoxCents: number;
  tiers: Array<{
    sequence: number;
    thresholdBoxes: number;
    pricePerBoxCents: number;
    unlocked: boolean;
  }>;
  myCommitment: null | {
    id: string;
    quantityBoxes: number;
    status: StoredCommitment["status"];
    version: number;
    updatedAt: number;
  };
  conversion: null | {
    snapshotId: string;
    status: "ACCEPTING" | "READY" | "CONVERTING" | "CONVERTED" | "CANCELLED" | "MANUAL_REVIEW";
    lockedBoxes: number;
    lockedUnitPricePerBoxCents: number;
    acceptanceExpiresAt: number;
    acceptedBoxes: number;
    pendingParticipantCount: number;
    participantCount: number;
    quoteCount: number;
    orderCount: number;
    reasonCode: string | null;
  };
  myAcceptance: null | {
    id: string;
    status: "PENDING" | "ACCEPTED" | "DECLINED" | "EXPIRED" | "CANCELLED" | "CONVERTED";
    committedQuantityBoxes: number;
    acceptedQuantityBoxes: number | null;
    fulfillment: "STORAGE" | "PICKUP" | null;
    expiresAt: number;
    quoteCount: number;
    orderIds: string[];
    nextQuote: null | {
      id: string;
      productId: string;
      merchantId: string;
      quantity: number;
      fulfillment: "STORAGE" | "PICKUP";
      unitPriceCents: number;
      subtotalCents: number;
      marketReferenceCents: number;
      status: string;
      expiresAt: number;
      createdAt: string;
      source: "GROUP_BUY";
      paymentMethod: "PAYMENTCO";
      termsLocked: true;
    };
  };
  demoControls: null | {
    backgroundCommitmentBoxes: number;
    demandCapacityBoxes: number;
    stockAvailableBoxes: number;
    canAddBackgroundCommitment: boolean;
    canClose: boolean;
    closeWillRequireReview: boolean;
  };
  commitmentOnly: boolean;
  fundsCaptured: boolean;
  stockReserved: boolean;
  orderCreated: boolean;
};

export async function listGroupBuyCampaigns(input: {
  account: PurchasingContext;
  runtimeMode: RuntimeMode;
  now?: number;
  db?: D1Database;
}): Promise<GroupBuyCampaign[]> {
  const db = await resolveD1(input.db);
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const campaignsResult = await db.prepare(`
    SELECT campaign.id, campaign.audience, campaign.title, campaign.status,
      campaign.opening_threshold_boxes AS openingThresholdBoxes,
      campaign.minimum_commitment_boxes AS minimumCommitmentBoxes,
      campaign.commitment_increment_boxes AS commitmentIncrementBoxes,
      campaign.maximum_commitment_boxes AS maximumCommitmentBoxes,
      campaign.opens_at AS opensAt, campaign.closes_at AS closesAt,
      campaign.runtime_mode AS runtimeMode, offer.id AS offerId,
      COALESCE((
        SELECT opening_tier.price_per_box_cents
        FROM group_buy_tiers opening_tier
        WHERE opening_tier.campaign_id = campaign.id
        ORDER BY opening_tier.threshold_boxes ASC LIMIT 1
      ), offer.price_per_box_cents) AS offerPricePerBoxCents,
      product.id AS productId, product.manufacturer,
      product.product_name AS productName, product.caliber, product.specification,
      product.pack_size AS packSize, product.mpn,
      inventory.available_boxes AS stockAvailableBoxes,
      COALESCE(SUM(CASE WHEN commitment.status IN ('ACTIVE', 'CONVERTED', 'EXPIRED') THEN commitment.quantity_boxes ELSE 0 END), 0) AS committedBoxes,
      COUNT(DISTINCT CASE WHEN commitment.status IN ('ACTIVE', 'CONVERTED', 'EXPIRED') THEN commitment.account_id END) AS participantCount
    FROM group_buy_campaigns campaign
    JOIN commerce_offers offer ON offer.id = campaign.offer_id
      AND offer.audience = campaign.audience
      AND offer.product_id = campaign.product_id
      AND offer.merchant_id = campaign.merchant_id
      AND offer.runtime_mode = campaign.runtime_mode
      AND offer.status = 'ACTIVE'
      AND offer.starts_at <= ?
      AND (offer.ends_at IS NULL OR offer.ends_at > ?)
    JOIN products product ON product.id = campaign.product_id
    JOIN inventory_balances inventory ON inventory.product_id = campaign.product_id
      AND inventory.merchant_id = campaign.merchant_id
    LEFT JOIN group_buy_commitments commitment ON commitment.campaign_id = campaign.id
      AND commitment.audience = campaign.audience
    WHERE campaign.audience = ? AND campaign.runtime_mode = ?
      AND (
        campaign.status IN ('OPEN', 'LOCKED')
        OR (? IS NOT NULL AND EXISTS (
          SELECT 1 FROM group_buy_commitments mine
          WHERE mine.campaign_id = campaign.id AND mine.account_id = ?
        ))
      )
    GROUP BY campaign.id
    ORDER BY campaign.closes_at ASC, campaign.id ASC
  `).bind(
    now, now, input.account.accountType, input.runtimeMode,
    input.account.accountId, input.account.accountId,
  ).all<StoredCampaign>();

  const tiersResult = await db.prepare(`
    SELECT tier.campaign_id AS campaignId, tier.sequence,
      tier.threshold_boxes AS thresholdBoxes, tier.price_per_box_cents AS pricePerBoxCents
    FROM group_buy_tiers tier
    JOIN group_buy_campaigns campaign ON campaign.id = tier.campaign_id
    WHERE campaign.audience = ? AND campaign.runtime_mode = ?
    ORDER BY tier.campaign_id, tier.sequence
  `).bind(input.account.accountType, input.runtimeMode).all<{
    campaignId: string;
    sequence: number;
    thresholdBoxes: number;
    pricePerBoxCents: number;
  }>();
  const myCommitments = input.account.accountId
    ? await db.prepare(`
        SELECT commitment.id, commitment.campaign_id AS campaignId,
          commitment.account_id AS accountId, commitment.audience,
          commitment.quantity_boxes AS quantityBoxes, commitment.status,
          commitment.version, commitment.created_at AS createdAt,
          commitment.updated_at AS updatedAt, commitment.withdrawn_at AS withdrawnAt
        FROM group_buy_commitments commitment
        JOIN group_buy_campaigns campaign ON campaign.id = commitment.campaign_id
          AND campaign.audience = commitment.audience
        WHERE commitment.account_id = ? AND commitment.audience = ?
          AND campaign.runtime_mode = ?
      `).bind(input.account.accountId, input.account.accountType, input.runtimeMode).all<StoredCommitment>()
    : { results: [] as StoredCommitment[] };

  const snapshotsResult = await db.prepare(`
    SELECT snapshot.id AS snapshotId, snapshot.campaign_id AS campaignId,
      snapshot.status, snapshot.locked_boxes AS lockedBoxes,
      snapshot.unit_price_cents AS lockedUnitPricePerBoxCents,
      snapshot.acceptance_expires_at AS acceptanceExpiresAt,
      snapshot.reason_code AS reasonCode,
      COALESCE((
        SELECT SUM(acceptance.accepted_quantity_boxes)
        FROM group_buy_participant_acceptances acceptance
        WHERE acceptance.snapshot_id = snapshot.id
          AND acceptance.status IN ('ACCEPTED', 'CONVERTED')
      ), 0) AS acceptedBoxes,
      (SELECT COUNT(*) FROM group_buy_participant_acceptances acceptance
        WHERE acceptance.snapshot_id = snapshot.id) AS participantCount,
      (SELECT COUNT(*) FROM group_buy_participant_acceptances acceptance
        WHERE acceptance.snapshot_id = snapshot.id AND acceptance.status = 'PENDING') AS pendingParticipantCount,
      (SELECT COUNT(*) FROM group_buy_conversion_items item
        WHERE item.snapshot_id = snapshot.id AND item.quote_id IS NOT NULL) AS quoteCount,
      (SELECT COUNT(*) FROM group_buy_conversion_items item
        WHERE item.snapshot_id = snapshot.id AND item.order_id IS NOT NULL) AS orderCount,
      (SELECT COUNT(DISTINCT payment.order_id)
        FROM payment_events payment
        JOIN group_buy_conversion_items item ON item.order_id = payment.order_id
        WHERE item.snapshot_id = snapshot.id AND payment.event_type = 'CAPTURED') AS capturedOrderCount
    FROM group_buy_close_snapshots snapshot
    WHERE snapshot.audience = ? AND snapshot.runtime_mode = ?
  `).bind(input.account.accountType, input.runtimeMode).all<{
    snapshotId: string;
    campaignId: string;
    status: NonNullable<GroupBuyCampaign["conversion"]>["status"];
    lockedBoxes: number;
    lockedUnitPricePerBoxCents: number;
    acceptanceExpiresAt: number;
    acceptedBoxes: number;
    pendingParticipantCount: number;
    participantCount: number;
    quoteCount: number;
    orderCount: number;
    capturedOrderCount: number;
    reasonCode: string | null;
  }>();
  const myAcceptances = input.account.accountId
    ? await db.prepare(`
        SELECT acceptance.id, acceptance.campaign_id AS campaignId,
          acceptance.status,
          acceptance.committed_quantity_boxes AS committedQuantityBoxes,
          acceptance.accepted_quantity_boxes AS acceptedQuantityBoxes,
          acceptance.fulfillment,
          acceptance.decision_expires_at AS expiresAt,
          COUNT(DISTINCT item.quote_id) AS quoteCount
        FROM group_buy_participant_acceptances acceptance
        LEFT JOIN group_buy_conversion_items item ON item.acceptance_id = acceptance.id
        WHERE acceptance.account_id = ? AND acceptance.audience = ?
        GROUP BY acceptance.id
      `).bind(input.account.accountId, input.account.accountType).all<{
        id: string;
        campaignId: string;
        status: NonNullable<GroupBuyCampaign["myAcceptance"]>["status"];
        committedQuantityBoxes: number;
        acceptedQuantityBoxes: number | null;
        fulfillment: "STORAGE" | "PICKUP" | null;
        expiresAt: number;
        quoteCount: number;
      }>()
    : { results: [] as Array<never> };
  const myQuoteRows = input.account.accountId
    ? await db.prepare(`
        SELECT acceptance.campaign_id AS campaignId,
          quote.id, quote.product_id AS productId, quote.merchant_id AS merchantId,
          quote.quantity, quote.fulfillment,
          quote.unit_price_cents AS unitPriceCents,
          quote.subtotal_cents AS subtotalCents,
          quote.market_reference_cents AS marketReferenceCents,
          quote.status, quote.expires_at AS expiresAt, quote.created_at AS createdAt,
          item.order_id AS orderId
        FROM group_buy_participant_acceptances acceptance
        JOIN group_buy_conversion_items item ON item.acceptance_id = acceptance.id
        JOIN commerce_quotes quote ON quote.id = item.quote_id
          AND quote.group_buy_conversion_item_id = item.id
        WHERE acceptance.account_id = ? AND acceptance.audience = ?
        ORDER BY acceptance.campaign_id, item.sequence
      `).bind(input.account.accountId, input.account.accountType).all<{
        campaignId: string;
        id: string;
        productId: string;
        merchantId: string;
        quantity: number;
        fulfillment: "STORAGE" | "PICKUP";
        unitPriceCents: number;
        subtotalCents: number;
        marketReferenceCents: number;
        status: string;
        expiresAt: number;
        createdAt: string;
        orderId: string | null;
      }>()
    : { results: [] as Array<never> };

  const tiersByCampaign = new Map<string, Array<{ sequence: number; thresholdBoxes: number; pricePerBoxCents: number }>>();
  for (const tier of tiersResult.results) {
    const tiers = tiersByCampaign.get(tier.campaignId) ?? [];
    tiers.push({ sequence: Number(tier.sequence), thresholdBoxes: Number(tier.thresholdBoxes), pricePerBoxCents: Number(tier.pricePerBoxCents) });
    tiersByCampaign.set(tier.campaignId, tiers);
  }
  const commitmentByCampaign = new Map(myCommitments.results.map((commitment) => [commitment.campaignId, commitment]));
  const snapshotByCampaign = new Map(snapshotsResult.results.map((snapshot) => [snapshot.campaignId, snapshot]));
  const acceptanceByCampaign = new Map(myAcceptances.results.map((acceptance) => [acceptance.campaignId, acceptance]));
  const quotesByCampaign = new Map<string, typeof myQuoteRows.results>();
  for (const quote of myQuoteRows.results) {
    const rows = quotesByCampaign.get(quote.campaignId) ?? [];
    rows.push(quote);
    quotesByCampaign.set(quote.campaignId, rows);
  }

  return campaignsResult.results.map((campaign) => projectCampaign(
    campaign,
    tiersByCampaign.get(campaign.id) ?? [],
    commitmentByCampaign.get(campaign.id) ?? null,
    snapshotByCampaign.get(campaign.id) ?? null,
    acceptanceByCampaign.get(campaign.id) ?? null,
    quotesByCampaign.get(campaign.id) ?? [],
    now,
  ));
}

function projectCampaign(
  campaign: StoredCampaign,
  tiers: Array<{ sequence: number; thresholdBoxes: number; pricePerBoxCents: number }>,
  myCommitment: StoredCommitment | null,
  snapshot: {
    snapshotId: string;
    status: NonNullable<GroupBuyCampaign["conversion"]>["status"];
    lockedBoxes: number;
    lockedUnitPricePerBoxCents: number;
    acceptanceExpiresAt: number;
    acceptedBoxes: number;
    pendingParticipantCount: number;
    participantCount: number;
    quoteCount: number;
    orderCount: number;
    capturedOrderCount: number;
    reasonCode: string | null;
  } | null,
  myAcceptance: {
    id: string;
    status: NonNullable<GroupBuyCampaign["myAcceptance"]>["status"];
    committedQuantityBoxes: number;
    acceptedQuantityBoxes: number | null;
    fulfillment: "STORAGE" | "PICKUP" | null;
    expiresAt: number;
    quoteCount: number;
  } | null,
  myQuotes: Array<{
    id: string;
    productId: string;
    merchantId: string;
    quantity: number;
    fulfillment: "STORAGE" | "PICKUP";
    unitPriceCents: number;
    subtotalCents: number;
    marketReferenceCents: number;
    status: string;
    expiresAt: number;
    createdAt: string;
    orderId: string | null;
  }>,
  now: number,
): GroupBuyCampaign {
  const committedBoxes = snapshot ? Number(snapshot.lockedBoxes) : Number(campaign.committedBoxes);
  const effectiveStatus = campaign.status === "OPEN" && now < Number(campaign.opensAt)
    ? "SCHEDULED" as const
    : campaign.status === "OPEN" && now >= Number(campaign.closesAt)
      ? "EXPIRED" as const
      : campaign.status;
  const unlockedTier = [...tiers].filter((tier) => committedBoxes >= tier.thresholdBoxes).sort((left, right) => right.thresholdBoxes - left.thresholdBoxes)[0];
  const activeQuote = myQuotes.find((quote) => quote.status === "ACTIVE" && Number(quote.expiresAt) > now && !quote.orderId) ?? null;
  const orderIds = myQuotes.flatMap((quote) => quote.orderId ? [quote.orderId] : []);
  return {
    id: campaign.id,
    audience: campaign.audience,
    experienceLabel: campaign.audience === "DEALER" ? "Bulk Batch" : "Group Buy",
    title: campaign.title,
    status: effectiveStatus,
    product: {
      id: campaign.productId,
      manufacturer: campaign.manufacturer,
      productName: campaign.productName,
      caliber: campaign.caliber,
      specification: campaign.specification,
      packSize: Number(campaign.packSize),
      mpn: campaign.mpn,
    },
    openingThresholdBoxes: Number(campaign.openingThresholdBoxes),
    committedBoxes,
    boxesRemaining: Math.max(0, Number(campaign.openingThresholdBoxes) - committedBoxes),
    participantCount: snapshot ? Number(snapshot.participantCount) : Number(campaign.participantCount),
    thresholdReached: committedBoxes >= Number(campaign.openingThresholdBoxes),
    minimumCommitmentBoxes: Number(campaign.minimumCommitmentBoxes),
    commitmentIncrementBoxes: Number(campaign.commitmentIncrementBoxes),
    maximumCommitmentBoxes: Number(campaign.maximumCommitmentBoxes),
    opensAt: Number(campaign.opensAt),
    closesAt: Number(campaign.closesAt),
    offerPricePerBoxCents: snapshot
      ? Number(snapshot.lockedUnitPricePerBoxCents)
      : Number(unlockedTier?.pricePerBoxCents ?? campaign.offerPricePerBoxCents),
    tiers: tiers.map((tier) => ({
      ...tier,
      unlocked: committedBoxes >= tier.thresholdBoxes,
    })),
    myCommitment: myCommitment ? {
      id: myCommitment.id,
      quantityBoxes: Number(myCommitment.quantityBoxes),
      status: myCommitment.status,
      version: Number(myCommitment.version),
      updatedAt: Number(myCommitment.updatedAt),
    } : null,
    conversion: snapshot ? {
      snapshotId: snapshot.snapshotId,
      status: snapshot.status,
      lockedBoxes: Number(snapshot.lockedBoxes),
      lockedUnitPricePerBoxCents: Number(snapshot.lockedUnitPricePerBoxCents),
      acceptanceExpiresAt: Number(snapshot.acceptanceExpiresAt),
      acceptedBoxes: Number(snapshot.acceptedBoxes),
      pendingParticipantCount: Number(snapshot.pendingParticipantCount),
      participantCount: Number(snapshot.participantCount),
      quoteCount: Number(snapshot.quoteCount),
      orderCount: Number(snapshot.orderCount),
      reasonCode: snapshot.reasonCode,
    } : null,
    myAcceptance: myAcceptance ? {
      id: myAcceptance.id,
      status: myAcceptance.status,
      committedQuantityBoxes: Number(myAcceptance.committedQuantityBoxes),
      acceptedQuantityBoxes: myAcceptance.acceptedQuantityBoxes === null ? null : Number(myAcceptance.acceptedQuantityBoxes),
      fulfillment: myAcceptance.fulfillment,
      expiresAt: Number(myAcceptance.expiresAt),
      quoteCount: Number(myAcceptance.quoteCount),
      orderIds,
      nextQuote: activeQuote ? {
        id: activeQuote.id,
        productId: activeQuote.productId,
        merchantId: activeQuote.merchantId,
        quantity: Number(activeQuote.quantity),
        fulfillment: activeQuote.fulfillment,
        unitPriceCents: Number(activeQuote.unitPriceCents),
        subtotalCents: Number(activeQuote.subtotalCents),
        marketReferenceCents: Number(activeQuote.marketReferenceCents),
        status: activeQuote.status,
        expiresAt: Number(activeQuote.expiresAt),
        createdAt: activeQuote.createdAt,
        source: "GROUP_BUY",
        paymentMethod: "PAYMENTCO",
        termsLocked: true,
      } : null,
    } : null,
    demoControls: campaign.runtimeMode === "DEMO" && !snapshot ? (() => {
      const demandCapacityBoxes = demoDemandCapacity(campaign, tiers);
      const backgroundCommitmentBoxes = nextDemoCommitmentQuantity(campaign, committedBoxes, demandCapacityBoxes);
      const ownsActiveCommitment = myCommitment?.status === "ACTIVE";
      return {
        backgroundCommitmentBoxes,
        demandCapacityBoxes,
        stockAvailableBoxes: Number(campaign.stockAvailableBoxes),
        canAddBackgroundCommitment: effectiveStatus === "OPEN" && backgroundCommitmentBoxes > 0,
        canClose: effectiveStatus === "OPEN" && ownsActiveCommitment && committedBoxes >= Number(campaign.openingThresholdBoxes),
        closeWillRequireReview: committedBoxes > Number(campaign.stockAvailableBoxes),
      };
    })() : null,
    commitmentOnly: !snapshot,
    fundsCaptured: Number(snapshot?.capturedOrderCount ?? 0) > 0,
    stockReserved: false,
    orderCreated: Number(snapshot?.orderCount ?? 0) > 0,
  };
}

export async function commitToGroupBuy(input: {
  memberId: string;
  account: PurchasingContext;
  runtimeMode: RuntimeMode;
  campaignId: string;
  clientRequestId: string;
  quantityBoxes: number;
  now?: number;
  db?: D1Database;
}): Promise<{ campaign: GroupBuyCampaign; replayed: boolean }> {
  requireWritableAccount(input.account);
  if (!isUuid(input.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
  if (!validCampaignId(input.campaignId)) throw campaignNotFound();
  if (!Number.isInteger(input.quantityBoxes)) throw new ReviewHttpError(400, "INVALID_QUANTITY", "Choose a whole-box commitment quantity.");
  const db = await resolveD1(input.db);
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const payloadSha256 = await actionFingerprint({
    intent: "COMMIT",
    campaignId: input.campaignId,
    accountId: input.account.accountId!,
    audience: input.account.accountType,
    quantityBoxes: input.quantityBoxes,
  });
  const priorAction = await findAction(db, input.account.accountId!, input.clientRequestId);
  if (priorAction) {
    if (priorAction.payloadSha256 !== payloadSha256 || priorAction.campaignId !== input.campaignId) throw idempotencyConflict();
    return { campaign: await requireReplayCampaignSummary(input), replayed: true };
  }
  const campaign = await findCampaignForAccount(db, input.campaignId, input.account.accountType, input.runtimeMode);
  if (!campaign) throw campaignNotFound();
  assertCampaignOpen(campaign, now);
  assertCommitmentQuantity(campaign, input.quantityBoxes);

  const existing = await findCommitment(db, input.campaignId, input.account.accountId!);
  if (existing && !["ACTIVE", "WITHDRAWN"].includes(existing.status)) {
    throw new ReviewHttpError(409, "COMMITMENT_CLOSED", "This commitment can no longer be changed.");
  }
  const commitmentId = existing?.id ?? crypto.randomUUID();
  const actionId = crypto.randomUUID();
  const actionType = existing ? "UPDATE" : "JOIN";
  try {
    await db.batch(existing ? [
      db.prepare(`
        UPDATE group_buy_commitments
        SET quantity_boxes = ?, status = 'ACTIVE', version = version + 1,
          last_action_request_id = ?, updated_at = ?, withdrawn_at = NULL
        WHERE id = ? AND campaign_id = ? AND account_id = ? AND version = ?
          AND status IN ('ACTIVE', 'WITHDRAWN')
      `).bind(input.quantityBoxes, input.clientRequestId, now, commitmentId, input.campaignId, input.account.accountId, existing.version),
      insertAction(db, {
        actionId, commitmentId, campaignId: input.campaignId, accountId: input.account.accountId!,
        memberId: input.memberId, audience: input.account.accountType, clientRequestId: input.clientRequestId,
        actionType, quantityBoxes: input.quantityBoxes, payloadSha256, resultStatus: "ACTIVE", now,
      }),
    ] : [
      db.prepare(`
        INSERT INTO group_buy_commitments (
          id, campaign_id, account_id, created_by_member_id, audience,
          quantity_boxes, status, version, last_action_request_id,
          created_at, updated_at, withdrawn_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 1, ?, ?, ?, NULL)
      `).bind(
        commitmentId, input.campaignId, input.account.accountId, input.memberId,
        input.account.accountType, input.quantityBoxes, input.clientRequestId, now, now,
      ),
      insertAction(db, {
        actionId, commitmentId, campaignId: input.campaignId, accountId: input.account.accountId!,
        memberId: input.memberId, audience: input.account.accountType, clientRequestId: input.clientRequestId,
        actionType, quantityBoxes: input.quantityBoxes, payloadSha256, resultStatus: "ACTIVE", now,
      }),
    ]);
  } catch (error) {
    const racedAction = await findAction(db, input.account.accountId!, input.clientRequestId);
    if (racedAction) {
      if (racedAction.payloadSha256 !== payloadSha256 || racedAction.campaignId !== input.campaignId) throw idempotencyConflict();
      return { campaign: await requireReplayCampaignSummary(input), replayed: true };
    }
    const racedCommitment = await findCommitment(db, input.campaignId, input.account.accountId!);
    if (existing || racedCommitment) {
      throw new ReviewHttpError(409, "COMMITMENT_CHANGED", "The commitment changed. Reload it before trying again.");
    }
    throw error;
  }
  return { campaign: await requireCampaignSummary(input), replayed: false };
}

export async function respondToGroupBuy(input: {
  memberId: string;
  account: PurchasingContext;
  runtimeMode: RuntimeMode;
  campaignId: string;
  clientRequestId: string;
  decision: "ACCEPT" | "DECLINE" | "CANCEL";
  acceptedQuantityBoxes?: number;
  fulfillment?: "STORAGE" | "PICKUP";
  paymentMethod?: "PAYMENTCO";
  paymentInputRef?: string;
  now?: number;
  db?: D1Database;
  environment?: Record<string, unknown>;
}): Promise<{
  campaign: GroupBuyCampaign;
  replayed: boolean;
  conversionPending: boolean;
}> {
  requireWritableAccount(input.account);
  if (!validCampaignId(input.campaignId)) throw campaignNotFound();
  const db = await resolveD1(input.db);
  const now = input.now ?? Math.floor(Date.now() / 1000);
  let result;
  try {
    result = await recordGroupBuyDecision({
      db,
      member: { id: input.memberId },
      account: input.account,
      runtimeMode: input.runtimeMode,
      campaignId: input.campaignId,
      clientRequestId: input.clientRequestId,
      decision: input.decision,
      acceptedQuantityBoxes: input.acceptedQuantityBoxes,
      fulfillment: input.fulfillment,
      paymentMethod: input.paymentMethod,
      paymentInputRef: input.paymentInputRef,
      now,
    });
  } catch (error) {
    if (error instanceof GroupBuyLifecycleError) {
      throw new ReviewHttpError(error.status, error.code, error.message);
    }
    throw error;
  }

  let conversionPending = result.readyToFinalize;
  if (result.readyToFinalize) {
    try {
      const finalized = await finalizeGroupBuyConversion({
        db,
        environment: input.environment ?? (input.runtimeMode === "DEMO"
          ? {}
          : (await import("./integrations/server-environment.ts")).getServerEnvironment()),
        snapshotId: result.snapshotId,
        now,
      });
      conversionPending = finalized.pending;
    } catch (error) {
      if (!(error instanceof IntegrationConfigurationError)) {
        if (error instanceof GroupBuyLifecycleError) {
          throw new ReviewHttpError(error.status, error.code, error.message);
        }
        throw error;
      }
    }
  }
  return {
    campaign: await requireCampaignSummary(input),
    replayed: result.replayed,
    conversionPending,
  };
}

export async function addDemoBackgroundGroupBuyCommitment(input: {
  memberId: string;
  account: PurchasingContext;
  runtimeMode: RuntimeMode;
  campaignId: string;
  clientRequestId: string;
  now?: number;
  db?: D1Database;
}): Promise<{ campaign: GroupBuyCampaign; replayed: boolean; quantityBoxes: number }> {
  requireWritableAccount(input.account);
  if (input.runtimeMode !== "DEMO") {
    throw new ReviewHttpError(403, "DEMO_ACTION_REQUIRED", "Background commitments are available only in the private Demo environment.");
  }
  if (!isUuid(input.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
  if (!validCampaignId(input.campaignId)) throw campaignNotFound();
  const db = await resolveD1(input.db);
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const payloadSha256 = await actionFingerprint({
    intent: "ADD_DEMO_BACKGROUND_COMMITMENT",
    campaignId: input.campaignId,
    accountId: input.account.accountId!,
    audience: input.account.accountType,
  });
  const prior = await findDemoAction(db, input.memberId, input.clientRequestId);
  if (prior) {
    const detail = parseDetail(prior.detailJson);
    if (prior.action !== "GROUP_BUY_DEMO_COMMITMENT_ADDED"
      || prior.campaignId !== input.campaignId
      || detail.accountId !== input.account.accountId
      || detail.audience !== input.account.accountType
      || detail.payloadSha256 !== payloadSha256) throw idempotencyConflict();
    return {
      campaign: await requireCampaignSummary({ ...input, db }),
      replayed: true,
      quantityBoxes: Number(detail.quantityBoxes ?? 0),
    };
  }

  const state = await findDemoCampaignState(db, input.campaignId, input.account.accountType, input.runtimeMode);
  if (!state) throw campaignNotFound();
  assertCampaignOpen(state, now);
  const demandCapacityBoxes = Number(state.demandCapacityBoxes);
  const quantityBoxes = nextDemoCommitmentQuantity(state, Number(state.committedBoxes), demandCapacityBoxes);
  if (quantityBoxes < 1) {
    throw new ReviewHttpError(409, "DEMO_DEMAND_CAP_REACHED", "This Demo campaign has reached its safe demand capacity.");
  }
  const identitySha256 = await actionFingerprint({
    intent: "DEMO_BACKGROUND_IDENTITY",
    requestedByMemberId: input.memberId,
    clientRequestId: input.clientRequestId,
  });
  const suffix = identitySha256.slice(0, 32);
  const syntheticMemberId = `demo-gb-member:${suffix}`;
  const syntheticAccountId = `demo-gb-account:${suffix}`;
  const commitmentId = `demo-gb-commitment:${suffix}`;
  const detailJson = JSON.stringify({
    accountId: input.account.accountId,
    audience: input.account.accountType,
    campaignId: input.campaignId,
    demandCapacityBoxes,
    fixtureVersion: "group-buy-v23-background",
    payloadSha256,
    quantityBoxes,
    stockAvailableBoxes: Number(state.stockAvailableBoxes),
  });
  try {
    const results = await db.batch([
      db.prepare(`
        INSERT INTO team_members (
          id, platform_user_id, email, display_name, role, status,
          created_at, last_seen_at
        ) VALUES (?, NULL, ?, 'Anonymous Demo participant', 'CUSTOMER', 'ACTIVE', datetime(?, 'unixepoch'), datetime(?, 'unixepoch'))
      `).bind(syntheticMemberId, `${identitySha256.slice(0, 24)}@group-buy.demo.invalid`, now, now),
      db.prepare(`
        INSERT INTO purchasing_accounts (
          id, account_type, display_name, state_code, status,
          verification_basis, verified_at, version, created_at, updated_at
        ) VALUES (?, ?, 'Anonymous Demo purchasing account', 'AZ', 'ACTIVE',
          'OPERATIONS_PROVISIONED', ?, 1, datetime(?, 'unixepoch'), datetime(?, 'unixepoch'))
      `).bind(syntheticAccountId, input.account.accountType, now, now, now),
      db.prepare(`
        INSERT INTO purchasing_account_members (
          account_id, account_type, member_id, role, status, created_at, updated_at
        ) VALUES (?, ?, ?, 'OWNER', 'ACTIVE', datetime(?, 'unixepoch'), datetime(?, 'unixepoch'))
      `).bind(syntheticAccountId, input.account.accountType, syntheticMemberId, now, now),
      db.prepare(`
        INSERT INTO demo_accounts (member_id, seeded_at, fixture_version)
        VALUES (?, datetime(?, 'unixepoch'), 'group-buy-v23-background')
      `).bind(syntheticMemberId, now),
      db.prepare(`
        INSERT INTO group_buy_commitments (
          id, campaign_id, account_id, created_by_member_id, audience,
          quantity_boxes, status, version, last_action_request_id,
          created_at, updated_at, withdrawn_at
        ) SELECT ?, campaign.id, ?, ?, campaign.audience,
          ?, 'ACTIVE', 1, ?, ?, ?, NULL
        FROM group_buy_campaigns campaign
        WHERE campaign.id = ? AND campaign.status = 'OPEN'
          AND campaign.runtime_mode = 'DEMO' AND campaign.audience = ?
          AND campaign.opens_at <= ? AND campaign.closes_at > ?
          AND COALESCE((SELECT SUM(quantity_boxes) FROM group_buy_commitments
            WHERE campaign_id = campaign.id AND status = 'ACTIVE'), 0) + ? <= ?
      `).bind(
        commitmentId, syntheticAccountId, syntheticMemberId, quantityBoxes,
        input.clientRequestId, now, now, input.campaignId, input.account.accountType,
        now, now, quantityBoxes, demandCapacityBoxes,
      ),
      insertAction(db, {
        actionId: `demo-gb-action:${suffix}`,
        commitmentId,
        campaignId: input.campaignId,
        accountId: syntheticAccountId,
        memberId: syntheticMemberId,
        audience: input.account.accountType,
        clientRequestId: input.clientRequestId,
        actionType: "JOIN",
        quantityBoxes,
        payloadSha256,
        resultStatus: "ACTIVE",
        now,
      }),
      db.prepare(`
        INSERT INTO audit_events (
          id, request_id, actor_member_id, actor_type, action,
          entity_type, entity_id, outcome, detail_json, created_at
        ) VALUES (?, ?, ?, 'MEMBER', 'GROUP_BUY_DEMO_COMMITMENT_ADDED',
          'group_buy_campaign', ?, 'SUCCEEDED', ?, datetime(?, 'unixepoch'))
      `).bind(`demo-gb-audit:${suffix}`, input.clientRequestId, input.memberId, input.campaignId, detailJson, now),
    ]);
    if (changeCount(results[4]) !== 1 || changeCount(results[6]) !== 1) {
      throw new Error("Demo background commitment was not persisted.");
    }
  } catch (error) {
    const raced = await findDemoAction(db, input.memberId, input.clientRequestId);
    if (raced) {
      const detail = parseDetail(raced.detailJson);
      if (raced.action !== "GROUP_BUY_DEMO_COMMITMENT_ADDED"
        || raced.campaignId !== input.campaignId
        || detail.accountId !== input.account.accountId
        || detail.audience !== input.account.accountType
        || detail.payloadSha256 !== payloadSha256) throw idempotencyConflict();
      return {
        campaign: await requireCampaignSummary({ ...input, db }),
        replayed: true,
        quantityBoxes: Number(detail.quantityBoxes ?? 0),
      };
    }
    if (error instanceof ReviewHttpError) throw error;
    throw new ReviewHttpError(409, "DEMO_COMMITMENT_CHANGED", "Demo demand changed while the participant was being added. Reload and try again.");
  }
  return { campaign: await requireCampaignSummary({ ...input, db }), replayed: false, quantityBoxes };
}

export async function closeDemoGroupBuyCampaign(input: {
  memberId: string;
  account: PurchasingContext;
  runtimeMode: RuntimeMode;
  campaignId: string;
  clientRequestId: string;
  now?: number;
  db?: D1Database;
}): Promise<{ campaign: GroupBuyCampaign; replayed: boolean }> {
  requireWritableAccount(input.account);
  if (input.runtimeMode !== "DEMO") {
    throw new ReviewHttpError(403, "DEMO_ACTION_REQUIRED", "Only the private Demo environment can close a campaign manually.");
  }
  if (!isUuid(input.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
  if (!validCampaignId(input.campaignId)) throw campaignNotFound();
  const db = await resolveD1(input.db);
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const payloadSha256 = await actionFingerprint({
    intent: "CLOSE_DEMO_GROUP_BUY",
    campaignId: input.campaignId,
    accountId: input.account.accountId!,
    audience: input.account.accountType,
  });
  const prior = await findDemoAction(db, input.memberId, input.clientRequestId);
  if (prior) {
    const detail = parseDetail(prior.detailJson);
    if (prior.action !== "GROUP_BUY_TERMS_LOCKED"
      || prior.campaignId !== input.campaignId
      || detail.accountId !== input.account.accountId
      || detail.audience !== input.account.accountType
      || detail.payloadSha256 !== payloadSha256) throw idempotencyConflict();
    return { campaign: await requireCampaignSummary({ ...input, db }), replayed: true };
  }
  const state = await findDemoCampaignState(db, input.campaignId, input.account.accountType, input.runtimeMode);
  if (!state) throw campaignNotFound();
  assertCampaignOpen(state, now);
  if (Number(state.committedBoxes) < Number(state.openingThresholdBoxes)) {
    throw new ReviewHttpError(409, "GROUP_BUY_THRESHOLD_NOT_REACHED", "The opening quantity threshold has not been reached.");
  }
  const ownsCommitment = await db.prepare(`
    SELECT 1 AS present FROM group_buy_commitments
    WHERE campaign_id = ? AND account_id = ?
      AND audience = ? AND status = 'ACTIVE' LIMIT 1
  `).bind(input.campaignId, input.account.accountId, input.account.accountType).first<{ present: number }>();
  if (!ownsCommitment) {
    throw new ReviewHttpError(403, "GROUP_BUY_CLOSE_NOT_ALLOWED", "This purchasing account must join the Demo campaign before closing its terms.");
  }
  let closed;
  try {
    closed = await lockCampaignAndCreateSnapshot({
      db,
      campaignId: input.campaignId,
      now,
      closeActor: {
        memberId: input.memberId,
        clientRequestId: input.clientRequestId,
        accountId: input.account.accountId!,
        audience: input.account.accountType,
        payloadSha256,
      },
    });
  } catch (error) {
    if (error instanceof GroupBuyLifecycleError) throw new ReviewHttpError(error.status, error.code, error.message);
    throw error;
  }
  if (!closed.locked || !closed.snapshotId) {
    throw new ReviewHttpError(409, "GROUP_BUY_CLOSE_CHANGED", "The campaign no longer meets the close requirements.");
  }
  return {
    campaign: await requireCampaignSummary({ ...input, db }),
    replayed: closed.replayed,
  };
}

export async function withdrawGroupBuyCommitment(input: {
  memberId: string;
  account: PurchasingContext;
  runtimeMode: RuntimeMode;
  campaignId: string;
  clientRequestId: string;
  now?: number;
  db?: D1Database;
}): Promise<{ campaign: GroupBuyCampaign; replayed: boolean }> {
  requireWritableAccount(input.account);
  if (!isUuid(input.clientRequestId)) throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
  if (!validCampaignId(input.campaignId)) throw campaignNotFound();
  const db = await resolveD1(input.db);
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const payloadSha256 = await actionFingerprint({
    intent: "WITHDRAW",
    campaignId: input.campaignId,
    accountId: input.account.accountId!,
    audience: input.account.accountType,
  });
  const priorAction = await findAction(db, input.account.accountId!, input.clientRequestId);
  if (priorAction) {
    if (priorAction.payloadSha256 !== payloadSha256 || priorAction.campaignId !== input.campaignId) throw idempotencyConflict();
    return { campaign: await requireReplayCampaignSummary(input), replayed: true };
  }
  const campaign = await findCampaignForAccount(db, input.campaignId, input.account.accountType, input.runtimeMode);
  if (!campaign) throw campaignNotFound();
  assertCampaignOpen(campaign, now);
  const existing = await findCommitment(db, input.campaignId, input.account.accountId!);
  if (!existing || existing.status !== "ACTIVE") throw campaignNotFound();
  try {
    await db.batch([
      db.prepare(`
        UPDATE group_buy_commitments
        SET status = 'WITHDRAWN', version = version + 1,
          last_action_request_id = ?, updated_at = ?, withdrawn_at = ?
        WHERE id = ? AND campaign_id = ? AND account_id = ?
          AND version = ? AND status = 'ACTIVE'
      `).bind(input.clientRequestId, now, now, existing.id, input.campaignId, input.account.accountId, existing.version),
      insertAction(db, {
        actionId: crypto.randomUUID(), commitmentId: existing.id, campaignId: input.campaignId,
        accountId: input.account.accountId!, memberId: input.memberId, audience: input.account.accountType,
        clientRequestId: input.clientRequestId, actionType: "WITHDRAW",
        quantityBoxes: Number(existing.quantityBoxes), payloadSha256, resultStatus: "WITHDRAWN", now,
      }),
    ]);
  } catch {
    const racedAction = await findAction(db, input.account.accountId!, input.clientRequestId);
    if (racedAction) {
      if (racedAction.payloadSha256 !== payloadSha256 || racedAction.campaignId !== input.campaignId) throw idempotencyConflict();
      return { campaign: await requireReplayCampaignSummary(input), replayed: true };
    }
    throw new ReviewHttpError(409, "COMMITMENT_CHANGED", "The commitment changed. Reload it before trying again.");
  }
  return { campaign: await requireCampaignSummary(input), replayed: false };
}

function insertAction(db: D1Database, input: {
  actionId: string;
  commitmentId: string;
  campaignId: string;
  accountId: string;
  memberId: string;
  audience: CommerceAudience;
  clientRequestId: string;
  actionType: "JOIN" | "UPDATE" | "WITHDRAW";
  quantityBoxes: number;
  payloadSha256: string;
  resultStatus: "ACTIVE" | "WITHDRAWN";
  now: number;
}) {
  return db.prepare(`
    INSERT INTO group_buy_actions (
      id, commitment_id, campaign_id, account_id, actor_member_id,
      audience, client_request_id, action_type, quantity_boxes,
      payload_sha256, result_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    input.actionId, input.commitmentId, input.campaignId, input.accountId, input.memberId,
    input.audience, input.clientRequestId, input.actionType, input.quantityBoxes,
    input.payloadSha256, input.resultStatus, input.now,
  );
}

async function requireCampaignSummary(input: {
  account: PurchasingContext;
  runtimeMode: RuntimeMode;
  campaignId: string;
  now?: number;
  db?: D1Database;
}): Promise<GroupBuyCampaign> {
  const campaigns = await listGroupBuyCampaigns({ account: input.account, runtimeMode: input.runtimeMode, now: input.now, db: input.db });
  const campaign = campaigns.find((item) => item.id === input.campaignId);
  if (!campaign) throw campaignNotFound();
  return campaign;
}

async function requireReplayCampaignSummary(input: {
  account: PurchasingContext;
  runtimeMode: RuntimeMode;
  campaignId: string;
  now?: number;
}): Promise<GroupBuyCampaign> {
  return await requireCampaignSummary(input);
}

async function findCampaignForAccount(
  db: D1Database,
  campaignId: string,
  audience: CommerceAudience,
  runtimeMode: RuntimeMode,
): Promise<StoredCampaign | null> {
  return await db.prepare(`
    SELECT campaign.id, campaign.audience, campaign.title, campaign.status,
      campaign.opening_threshold_boxes AS openingThresholdBoxes,
      campaign.minimum_commitment_boxes AS minimumCommitmentBoxes,
      campaign.commitment_increment_boxes AS commitmentIncrementBoxes,
      campaign.maximum_commitment_boxes AS maximumCommitmentBoxes,
      campaign.opens_at AS opensAt, campaign.closes_at AS closesAt,
      campaign.runtime_mode AS runtimeMode, offer.id AS offerId,
      COALESCE((
        SELECT opening_tier.price_per_box_cents
        FROM group_buy_tiers opening_tier
        WHERE opening_tier.campaign_id = campaign.id
        ORDER BY opening_tier.threshold_boxes ASC LIMIT 1
      ), offer.price_per_box_cents) AS offerPricePerBoxCents,
      product.id AS productId, product.manufacturer,
      product.product_name AS productName, product.caliber, product.specification,
      product.pack_size AS packSize, product.mpn,
      inventory.available_boxes AS stockAvailableBoxes,
      0 AS committedBoxes, 0 AS participantCount
    FROM group_buy_campaigns campaign
    JOIN commerce_offers offer ON offer.id = campaign.offer_id
      AND offer.audience = campaign.audience
      AND offer.product_id = campaign.product_id
      AND offer.merchant_id = campaign.merchant_id
      AND offer.runtime_mode = campaign.runtime_mode
      AND offer.status = 'ACTIVE'
      AND offer.starts_at <= CAST(strftime('%s','now') AS INTEGER)
      AND (offer.ends_at IS NULL OR offer.ends_at > CAST(strftime('%s','now') AS INTEGER))
    JOIN products product ON product.id = campaign.product_id
    JOIN inventory_balances inventory ON inventory.product_id = campaign.product_id
      AND inventory.merchant_id = campaign.merchant_id
    WHERE campaign.id = ? AND campaign.audience = ? AND campaign.runtime_mode = ?
    LIMIT 1
  `).bind(campaignId, audience, runtimeMode).first<StoredCampaign>();
}

async function findDemoCampaignState(
  db: D1Database,
  campaignId: string,
  audience: CommerceAudience,
  runtimeMode: RuntimeMode,
) {
  return await db.prepare(`
    SELECT campaign.id, campaign.status, campaign.audience,
      campaign.runtime_mode AS runtimeMode,
      campaign.opening_threshold_boxes AS openingThresholdBoxes,
      campaign.minimum_commitment_boxes AS minimumCommitmentBoxes,
      campaign.commitment_increment_boxes AS commitmentIncrementBoxes,
      campaign.maximum_commitment_boxes AS maximumCommitmentBoxes,
      campaign.opens_at AS opensAt, campaign.closes_at AS closesAt,
      inventory.available_boxes AS stockAvailableBoxes,
      COALESCE(SUM(CASE WHEN commitment.status = 'ACTIVE' THEN commitment.quantity_boxes ELSE 0 END), 0) AS committedBoxes,
      COALESCE((
        SELECT MAX(tier.threshold_boxes) FROM group_buy_tiers tier
        WHERE tier.campaign_id = campaign.id
          AND tier.threshold_boxes <= MAX(inventory.available_boxes, campaign.opening_threshold_boxes)
      ), campaign.opening_threshold_boxes) AS demandCapacityBoxes
    FROM group_buy_campaigns campaign
    JOIN inventory_balances inventory ON inventory.product_id = campaign.product_id
      AND inventory.merchant_id = campaign.merchant_id
    LEFT JOIN group_buy_commitments commitment ON commitment.campaign_id = campaign.id
      AND commitment.audience = campaign.audience
    WHERE campaign.id = ? AND campaign.audience = ? AND campaign.runtime_mode = ?
    GROUP BY campaign.id
    LIMIT 1
  `).bind(campaignId, audience, runtimeMode).first<{
    id: string;
    status: StoredCampaign["status"];
    audience: CommerceAudience;
    runtimeMode: RuntimeMode;
    openingThresholdBoxes: number;
    minimumCommitmentBoxes: number;
    commitmentIncrementBoxes: number;
    maximumCommitmentBoxes: number;
    opensAt: number;
    closesAt: number;
    stockAvailableBoxes: number;
    committedBoxes: number;
    demandCapacityBoxes: number;
  }>();
}

async function findDemoAction(db: D1Database, memberId: string, clientRequestId: string) {
  return await db.prepare(`
    SELECT audit.action,
      CASE WHEN audit.entity_type = 'group_buy_snapshot' THEN snapshot.campaign_id ELSE audit.entity_id END AS campaignId,
      audit.detail_json AS detailJson
    FROM audit_events audit
    LEFT JOIN group_buy_close_snapshots snapshot
      ON audit.entity_type = 'group_buy_snapshot' AND snapshot.id = audit.entity_id
    WHERE audit.actor_member_id = ? AND audit.request_id = ?
      AND audit.action IN ('GROUP_BUY_DEMO_COMMITMENT_ADDED', 'GROUP_BUY_TERMS_LOCKED')
    ORDER BY audit.created_at, audit.id LIMIT 1
  `).bind(memberId, clientRequestId).first<{
    action: "GROUP_BUY_DEMO_COMMITMENT_ADDED" | "GROUP_BUY_TERMS_LOCKED";
    campaignId: string;
    detailJson: string;
  }>();
}

function demoDemandCapacity(campaign: StoredCampaign, tiers: Array<{ thresholdBoxes: number }>) {
  const stockCapacity = Math.max(Number(campaign.stockAvailableBoxes), Number(campaign.openingThresholdBoxes));
  return [...tiers]
    .filter((tier) => Number(tier.thresholdBoxes) <= stockCapacity)
    .sort((left, right) => Number(right.thresholdBoxes) - Number(left.thresholdBoxes))[0]?.thresholdBoxes
    ?? Number(campaign.openingThresholdBoxes);
}

function nextDemoCommitmentQuantity(
  campaign: Pick<StoredCampaign, "minimumCommitmentBoxes" | "commitmentIncrementBoxes" | "maximumCommitmentBoxes">,
  committedBoxes: number,
  demandCapacityBoxes: number,
) {
  const room = Math.max(0, demandCapacityBoxes - committedBoxes);
  const minimum = Number(campaign.minimumCommitmentBoxes);
  const increment = Number(campaign.commitmentIncrementBoxes);
  const maximum = Math.min(Number(campaign.maximumCommitmentBoxes), room);
  if (maximum < minimum) return 0;
  return minimum + Math.floor((maximum - minimum) / increment) * increment;
}

function parseDetail(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

async function findCommitment(db: D1Database, campaignId: string, accountId: string): Promise<StoredCommitment | null> {
  return await db.prepare(`
    SELECT id, campaign_id AS campaignId, account_id AS accountId, audience,
      quantity_boxes AS quantityBoxes, status, version,
      created_at AS createdAt, updated_at AS updatedAt, withdrawn_at AS withdrawnAt
    FROM group_buy_commitments
    WHERE campaign_id = ? AND account_id = ? LIMIT 1
  `).bind(campaignId, accountId).first<StoredCommitment>();
}

async function findAction(db: D1Database, accountId: string, clientRequestId: string): Promise<StoredAction | null> {
  return await db.prepare(`
    SELECT commitment_id AS commitmentId, campaign_id AS campaignId,
      account_id AS accountId, audience, action_type AS actionType,
      quantity_boxes AS quantityBoxes, payload_sha256 AS payloadSha256,
      result_status AS resultStatus, created_at AS createdAt
    FROM group_buy_actions
    WHERE account_id = ? AND client_request_id = ? LIMIT 1
  `).bind(accountId, clientRequestId).first<StoredAction>();
}

function requireWritableAccount(account: PurchasingContext): asserts account is PurchasingContext & { accountId: string } {
  if (!account.accountId || !account.canTransact || account.operationsPreview) {
    throw new ReviewHttpError(403, "ACCOUNT_PREVIEW_ONLY", "Operations preview cannot create a purchasing commitment.");
  }
}

function assertCampaignOpen(
  campaign: Pick<StoredCampaign, "status" | "opensAt" | "closesAt">,
  now: number,
) {
  if (campaign.status !== "OPEN") throw new ReviewHttpError(409, "CAMPAIGN_NOT_OPEN", "This campaign is not accepting commitments.");
  if (now < Number(campaign.opensAt)) throw new ReviewHttpError(409, "CAMPAIGN_NOT_OPEN", "This campaign is not accepting commitments yet.");
  if (now >= Number(campaign.closesAt)) throw new ReviewHttpError(410, "CAMPAIGN_CLOSED", "This campaign is no longer accepting commitments.");
}

function assertCommitmentQuantity(campaign: StoredCampaign, quantityBoxes: number) {
  const minimum = Number(campaign.minimumCommitmentBoxes);
  const maximum = Number(campaign.maximumCommitmentBoxes);
  const increment = Number(campaign.commitmentIncrementBoxes);
  if (quantityBoxes < minimum || quantityBoxes > maximum || (quantityBoxes - minimum) % increment !== 0) {
    throw new ReviewHttpError(
      400,
      "INVALID_COMMITMENT_QUANTITY",
      `Commit between ${minimum} and ${maximum} boxes in increments of ${increment}.`,
    );
  }
}

function validCampaignId(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 128 && /^[a-z0-9:_-]+$/i.test(value);
}

function campaignNotFound() {
  return new ReviewHttpError(404, "GROUP_BUY_NOT_FOUND", "The Group Buy campaign was not found.");
}

function idempotencyConflict() {
  return new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different commitment action.");
}

function changeCount(result: unknown) {
  return Number((result as { meta?: { changes?: number } } | null)?.meta?.changes ?? 0);
}

async function resolveD1(db?: D1Database) {
  if (db) return db;
  return (await import("@/db")).getD1();
}

async function actionFingerprint(value: Record<string, unknown>): Promise<string> {
  const canonical = JSON.stringify(Object.keys(value).sort().reduce<Record<string, unknown>>((result, key) => {
    result[key] = value[key];
    return result;
  }, {}));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
