import { getD1 } from "@/db";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";
import { completeDemoVaultOrder } from "@/lib/demo-vault-order";
import { ReviewHttpError, type ActiveMember } from "@/lib/review";

export const CONSUMER_GROUP_BUY_CAMPAIGN_ID = "gbc-consumer-federal-ae9ap";

type DeskCampaign = {
  id: string;
  audience: "CONSUMER";
  experienceLabel: "Group Buy";
  title: string;
  status: "OPEN";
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
  boxPricePerBoxCents: number;
  tiers: Array<{ sequence: number; thresholdBoxes: number; pricePerBoxCents: number; unlocked: boolean }>;
  myCommitment: null | { id: string; quantityBoxes: number; status: "ACTIVE"; version: number; updatedAt: number };
  conversion: null | { pendingParticipantCount: number };
  myAcceptance: null | { status: "PENDING" | "ACCEPTED" };
  demoControls: null;
  commitmentOnly: true;
  fundsCaptured: false;
  stockReserved: false;
  orderCreated: false;
};

export async function ensureConsumerGroupBuyCampaign(): Promise<void> {
  await ensurePlaceOrderLocker();
  const db = getD1();
  const now = Math.floor(Date.now() / 1000);
  try {
    await db.batch([
      db.prepare(`
        INSERT OR IGNORE INTO group_buy_campaigns (
          id, audience, title, status, opening_threshold_boxes,
          minimum_commitment_boxes, commitment_increment_boxes, maximum_commitment_boxes,
          opens_at, closes_at, runtime_mode, offer_id, product_id, merchant_id
        ) VALUES (?, 'CONSUMER', ?, 'OPEN', 8, 4, 4, 40, ?, ?, 'DEMO', ?, ?, 'mrc_0001')
      `).bind(
        CONSUMER_GROUP_BUY_CAMPAIGN_ID,
        "Federal AE9AP community buy",
        now - 60,
        now + 14 * 24 * 60 * 60,
        "offer-consumer-federal-ae9ap",
        "federal-ae9ap",
      ),
      db.prepare(`
        INSERT OR IGNORE INTO group_buy_tiers (
          campaign_id, sequence, threshold_boxes, price_per_box_cents
        ) VALUES (?, 1, 8, 1380)
      `).bind(CONSUMER_GROUP_BUY_CAMPAIGN_ID),
    ]);
  } catch {
    // First signed-in write still applying campaign tables.
  }
}

async function loadDeskCampaign(accountId: string): Promise<DeskCampaign | null> {
  const db = getD1();
  const campaign = await db.prepare(`
    SELECT id, title, status, opening_threshold_boxes AS openingThresholdBoxes,
      minimum_commitment_boxes AS minimumCommitmentBoxes,
      commitment_increment_boxes AS commitmentIncrementBoxes,
      maximum_commitment_boxes AS maximumCommitmentBoxes,
      opens_at AS opensAt, closes_at AS closesAt, product_id AS productId
    FROM group_buy_campaigns
    WHERE id = ? AND audience = 'CONSUMER' AND status = 'OPEN'
    LIMIT 1
  `).bind(CONSUMER_GROUP_BUY_CAMPAIGN_ID).first<{
    id: string;
    title: string;
    status: string;
    openingThresholdBoxes: number;
    minimumCommitmentBoxes: number;
    commitmentIncrementBoxes: number;
    maximumCommitmentBoxes: number;
    opensAt: number;
    closesAt: number;
    productId: string;
  }>();
  if (!campaign) return null;

  const totals = await db.prepare(`
    SELECT COALESCE(SUM(quantity_boxes), 0) AS committedBoxes,
      COUNT(*) AS participantCount
    FROM group_buy_commitments
    WHERE campaign_id = ? AND status = 'ACTIVE'
  `).bind(campaign.id).first<{ committedBoxes: number; participantCount: number }>();
  const mine = await db.prepare(`
    SELECT id, quantity_boxes AS quantityBoxes, status, version, updated_at AS updatedAt
    FROM group_buy_commitments
    WHERE campaign_id = ? AND account_id = ? AND status = 'ACTIVE'
    LIMIT 1
  `).bind(campaign.id, accountId).first<{
    id: string;
    quantityBoxes: number;
    status: "ACTIVE";
    version: number;
    updatedAt: number;
  }>();
  const accepted = mine
    ? await db.prepare(`
        SELECT status FROM group_buy_participant_acceptances
        WHERE campaign_id = ? AND account_id = ?
        LIMIT 1
      `).bind(campaign.id, accountId).first<{ status: string }>()
    : null;
  const committedBoxes = Number(totals?.committedBoxes ?? 0);
  const openingThresholdBoxes = Number(campaign.openingThresholdBoxes);
  const thresholdReached = committedBoxes >= openingThresholdBoxes;
  let myAcceptance: DeskCampaign["myAcceptance"] = null;
  if (accepted?.status === "ACCEPTED") myAcceptance = { status: "ACCEPTED" };
  else if (mine && thresholdReached) myAcceptance = { status: "PENDING" };
  return {
    id: campaign.id,
    audience: "CONSUMER",
    experienceLabel: "Group Buy",
    title: campaign.title,
    status: "OPEN",
    product: {
      id: campaign.productId,
      manufacturer: "Federal",
      productName: "American Eagle Handgun",
      caliber: "9mm Luger",
      specification: "124 GR · FMJ",
      packSize: 50,
      mpn: "AE9AP",
    },
    openingThresholdBoxes,
    committedBoxes,
    boxesRemaining: Math.max(0, openingThresholdBoxes - committedBoxes),
    participantCount: Number(totals?.participantCount ?? 0),
    thresholdReached,
    minimumCommitmentBoxes: Number(campaign.minimumCommitmentBoxes),
    commitmentIncrementBoxes: Number(campaign.commitmentIncrementBoxes),
    maximumCommitmentBoxes: Number(campaign.maximumCommitmentBoxes),
    opensAt: Number(campaign.opensAt),
    closesAt: Number(campaign.closesAt),
    offerPricePerBoxCents: 1380,
    boxPricePerBoxCents: 1428,
    tiers: [{ sequence: 1, thresholdBoxes: openingThresholdBoxes, pricePerBoxCents: 1380, unlocked: thresholdReached }],
    myCommitment: mine
      ? {
          id: mine.id,
          quantityBoxes: Number(mine.quantityBoxes),
          status: "ACTIVE",
          version: Number(mine.version),
          updatedAt: Number(mine.updatedAt),
        }
      : null,
    conversion: thresholdReached ? { pendingParticipantCount: myAcceptance?.status === "PENDING" ? 1 : 0 } : null,
    myAcceptance,
    demoControls: null,
    commitmentOnly: true,
    fundsCaptured: false,
    stockReserved: false,
    orderCreated: false,
  };
}

/** Open roster already on the book. Does not insert a campaign. */
export async function readConsumerGroupBuy(accountId: string): Promise<DeskCampaign | null> {
  try {
    return await loadDeskCampaign(accountId);
  } catch {
    return null;
  }
}

export async function listDeskGroupBuys(accountId: string): Promise<DeskCampaign[]> {
  await ensureConsumerGroupBuyCampaign();
  const campaign = await loadDeskCampaign(accountId);
  return campaign ? [campaign] : [];
}

export async function commitDeskGroupBuy(input: {
  accountId: string;
  campaignId: string;
  quantityBoxes: number;
}): Promise<{ campaign: DeskCampaign; replayed: boolean }> {
  await ensureConsumerGroupBuyCampaign();
  const db = getD1();
  if (input.campaignId !== CONSUMER_GROUP_BUY_CAMPAIGN_ID) {
    throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The group buy campaign was not found.");
  }
  if (!Number.isInteger(input.quantityBoxes) || input.quantityBoxes > 40 || input.quantityBoxes < 4 || input.quantityBoxes % 4 !== 0) {
    throw new ReviewHttpError(400, "INVALID_QUANTITY", "Commit 4 to 40 boxes in steps of 4.");
  }

  const existing = await db.prepare(`
    SELECT id FROM group_buy_commitments
    WHERE campaign_id = ? AND account_id = ? AND status = 'ACTIVE'
    LIMIT 1
  `).bind(input.campaignId, input.accountId).first<{ id: string }>();
  if (existing) {
    const campaign = await loadDeskCampaign(input.accountId);
    if (!campaign) throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The group buy campaign was not found.");
    return { campaign, replayed: true };
  }

  const now = Math.floor(Date.now() / 1000);
  await db.prepare(`
    INSERT INTO group_buy_commitments (
      id, campaign_id, account_id, audience, quantity_boxes, status, version, created_at, updated_at
    ) VALUES (?, ?, ?, 'CONSUMER', ?, 'ACTIVE', 1, ?, ?)
  `).bind(crypto.randomUUID(), input.campaignId, input.accountId, input.quantityBoxes, now, now).run();

  const campaign = await loadDeskCampaign(input.accountId);
  if (!campaign) throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The group buy campaign was not found.");
  return { campaign, replayed: false };
}

export async function confirmDeskGroupBuy(input: {
  accountId: string;
  campaignId: string;
}): Promise<{ campaign: DeskCampaign; replayed: boolean }> {
  await ensureConsumerGroupBuyCampaign();
  if (input.campaignId !== CONSUMER_GROUP_BUY_CAMPAIGN_ID) {
    throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The group buy campaign was not found.");
  }
  const campaign = await loadDeskCampaign(input.accountId);
  if (!campaign) throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The group buy campaign was not found.");
  if (!campaign.myCommitment) {
    throw new ReviewHttpError(409, "COMMITMENT_REQUIRED", "Commit to the roster before confirming your share.");
  }
  if (!campaign.thresholdReached) {
    throw new ReviewHttpError(409, "ROSTER_NOT_FULL", "The buy confirms only after the roster is full.");
  }
  if (campaign.myAcceptance?.status === "ACCEPTED") {
    return { campaign, replayed: true };
  }
  const db = getD1();
  await db.prepare(`
    INSERT INTO group_buy_participant_acceptances (
      id, snapshot_id, campaign_id, account_id, audience, status,
      committed_quantity_boxes, accepted_quantity_boxes, fulfillment, payment_method, commitment_id
    ) VALUES (?, ?, ?, ?, 'CONSUMER', 'ACCEPTED', ?, ?, 'STORAGE', 'PAYMENTCO', ?)
  `).bind(
    crypto.randomUUID(),
    `demo-snap:${input.campaignId}`,
    input.campaignId,
    input.accountId,
    campaign.myCommitment.quantityBoxes,
    campaign.myCommitment.quantityBoxes,
    campaign.myCommitment.id,
  ).run();
  const confirmed = await loadDeskCampaign(input.accountId);
  if (!confirmed) throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The group buy campaign was not found.");
  return { campaign: confirmed, replayed: false };
}

export async function placeDeskGroupBuyOrder(input: {
  member: ActiveMember;
  accountId: string;
  campaignId: string;
}) {
  await ensureConsumerGroupBuyCampaign();
  const campaign = await loadDeskCampaign(input.accountId);
  if (!campaign) throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The group buy campaign was not found.");
  if (campaign.myAcceptance?.status !== "ACCEPTED" || !campaign.myCommitment) {
    throw new ReviewHttpError(409, "CONFIRMATION_REQUIRED", "Confirm your share before the buy can convert.");
  }
  const db = getD1();
  const prior = await db.prepare(`
    SELECT entity_id AS orderId FROM activity_events
    WHERE dedupe_key = ? LIMIT 1
  `).bind(`group-buy-order:${input.campaignId}:${input.accountId}`).first<{ orderId: string }>();
  if (prior?.orderId) {
    const order = await db.prepare(`
      SELECT id, quote_id AS quoteId, product_id AS productId, quantity, fulfillment,
        amount_cents AS amountCents, status
      FROM commerce_orders WHERE id = ? LIMIT 1
    `).bind(prior.orderId).first();
    if (order) return order;
  }
  const clientRequestId = crypto.randomUUID();
  const quoteId = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const quantity = campaign.myCommitment.quantityBoxes;
  const unitPriceCents = campaign.offerPricePerBoxCents;
  await db.prepare(`
    INSERT INTO commerce_quotes (
      id, member_id, purchasing_account_id, audience, offer_id, product_id,
      merchant_id, client_request_id, quantity, fulfillment,
      unit_price_cents, subtotal_cents, market_reference_cents,
      status, expires_at, runtime_mode
    ) VALUES (?, ?, ?, 'CONSUMER', ?, ?, 'mrc_0001', ?, ?, 'STORAGE', ?, ?, ?, 'ACTIVE', ?, 'DEMO')
  `).bind(
    quoteId,
    input.member.id,
    input.accountId,
    "offer-consumer-federal-ae9ap",
    campaign.product.id,
    clientRequestId,
    quantity,
    unitPriceCents,
    unitPriceCents * quantity,
    unitPriceCents * quantity,
    now + 10 * 60,
  ).run();
  const order = await completeDemoVaultOrder({
    member: input.member,
    accountId: input.accountId,
    quoteId,
    clientRequestId,
  });
  await db.prepare(`
    INSERT OR IGNORE INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
    VALUES (?, ?, ?, 'ORDER', ?, ?, 'order', ?)
  `).bind(
    crypto.randomUUID(),
    input.member.id,
    `group-buy-order:${input.campaignId}:${input.accountId}`,
    `${quantity} boxes from community buy`,
    order.status,
    order.id,
  ).run();
  return order;
}
