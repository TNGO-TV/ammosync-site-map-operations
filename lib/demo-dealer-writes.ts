import { getD1 } from "@/db";
import { WAREHOUSE_CODE } from "@/lib/commerce";
import { ensurePlaceOrderLocker } from "@/lib/commerce-locker-orders";
import { addressKey, projectLocation, type DealerLocation } from "@/lib/dealer-map/contracts";
import { NEVADA_PILOT, pilotProfile } from "@/lib/dealer-map/pilot";
import { completeDemoVaultOrder } from "@/lib/demo-vault-order";
import { ReviewHttpError, type ActiveMember } from "@/lib/review";

export async function insertDeskConsignment(input: {
  memberId: string;
  dealerDisplayName: string;
  productId: string;
  quantity: number;
  askUnitPriceCents: number;
  clientRequestId: string;
}) {
  await ensurePlaceOrderLocker();
  const db = getD1();
  const existing = await db.prepare(`
    SELECT id, client_request_id AS clientRequestId, dealer_display_name AS dealerDisplayName,
      product_id AS productId, quantity, ask_unit_price_cents AS askUnitPriceCents,
      status, created_at AS createdAt
    FROM dealer_consignments
    WHERE submitted_by_member_id = ? AND client_request_id = ?
    LIMIT 1
  `).bind(input.memberId, input.clientRequestId).first<{
    id: string;
    clientRequestId: string;
    dealerDisplayName: string;
    productId: string;
    quantity: number;
    askUnitPriceCents: number;
    status: string;
    createdAt: string;
  }>();
  if (existing) {
    if (
      existing.productId !== input.productId
      || Number(existing.quantity) !== input.quantity
      || Number(existing.askUnitPriceCents) !== input.askUnitPriceCents
    ) {
      throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different consignment.");
    }
    return existing;
  }

  const id = crypto.randomUUID();
  await db.batch([
    db.prepare(`
      INSERT INTO dealer_consignments (
        id, submitted_by_member_id, client_request_id, dealer_display_name,
        product_id, warehouse_code, state_code, quantity, ask_unit_price_cents, status
      ) VALUES (?, ?, ?, ?, ?, ?, 'AZ', ?, ?, 'SUBMITTED')
    `).bind(
      id,
      input.memberId,
      input.clientRequestId,
      input.dealerDisplayName,
      input.productId,
      WAREHOUSE_CODE,
      input.quantity,
      input.askUnitPriceCents,
    ),
    db.prepare(`
      INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
      VALUES (?, ?, ?, 'CUSTODY', ?, 'SUBMITTED', 'dealer_consignment', ?)
    `).bind(
      crypto.randomUUID(),
      input.memberId,
      `dealer-consignment:${id}`,
      `${input.quantity} sealed boxes submitted for vault intake`,
      id,
    ),
  ]);

  return {
    id,
    clientRequestId: input.clientRequestId,
    dealerDisplayName: input.dealerDisplayName,
    productId: input.productId,
    quantity: input.quantity,
    askUnitPriceCents: input.askUnitPriceCents,
    status: "SUBMITTED",
    createdAt: new Date().toISOString(),
  };
}

export async function approveDeskConsignment(input: {
  memberId: string;
  consignmentId: string;
  clientRequestId: string;
}) {
  await ensurePlaceOrderLocker();
  const db = getD1();
  const existingListing = await db.prepare(`
    SELECT id, source_consignment_id AS sourceConsignmentId, product_id AS productId,
      quantity_listed AS quantityListed, status
    FROM exchange_listings WHERE source_consignment_id = ? LIMIT 1
  `).bind(input.consignmentId).first<{
    id: string;
    sourceConsignmentId: string;
    productId: string;
    quantityListed: number;
    status: string;
  }>();
  if (existingListing) return { listing: existingListing, consignmentStatus: "LISTED", replayed: true };

  const consignment = await db.prepare(`
    SELECT id, submitted_by_member_id AS memberId, dealer_display_name AS dealerDisplayName,
      product_id AS productId, quantity, ask_unit_price_cents AS askUnitPriceCents, status
    FROM dealer_consignments
    WHERE id = ? AND submitted_by_member_id = ?
    LIMIT 1
  `).bind(input.consignmentId, input.memberId).first<{
    id: string;
    memberId: string;
    dealerDisplayName: string;
    productId: string;
    quantity: number;
    askUnitPriceCents: number;
    status: string;
  }>();
  if (!consignment) throw new ReviewHttpError(404, "CONSIGNMENT_NOT_FOUND", "The dealer consignment was not found.");
  if (consignment.status === "LISTED") {
    return { listing: existingListing, consignmentStatus: "LISTED", replayed: true };
  }
  if (consignment.status !== "SUBMITTED") {
    throw new ReviewHttpError(409, "CONSIGNMENT_NOT_REVIEWABLE", "Only a submitted consignment can be approved.");
  }

  const listingId = crypto.randomUUID();
  await db.batch([
    db.prepare(`
      UPDATE dealer_consignments
      SET status = 'LISTED', updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND submitted_by_member_id = ? AND status = 'SUBMITTED'
    `).bind(consignment.id, input.memberId),
    db.prepare(`
      INSERT INTO exchange_listings (
        id, seller_member_id, client_request_id, source_consignment_id,
        seller_kind, seller_label, product_id, warehouse_code, state_code,
        quantity_listed, quantity_available, ask_unit_price_cents,
        commission_bps, verification_status, status
      ) VALUES (?, NULL, ?, ?, 'DEALER', ?, ?, ?, 'AZ', ?, ?, ?, 300, 'VAULT_VERIFIED', 'ACTIVE')
    `).bind(
      listingId,
      input.clientRequestId,
      consignment.id,
      consignment.dealerDisplayName,
      consignment.productId,
      WAREHOUSE_CODE,
      Number(consignment.quantity),
      Number(consignment.quantity),
      Number(consignment.askUnitPriceCents),
    ),
    db.prepare(`
      INSERT INTO activity_events (id, member_id, dedupe_key, category, detail, state, entity_type, entity_id)
      VALUES (?, ?, ?, 'CUSTODY', ?, 'LISTED', 'dealer_consignment', ?)
    `).bind(
      crypto.randomUUID(),
      input.memberId,
      `dealer-consignment-list:${consignment.id}`,
      `${consignment.quantity} sealed boxes listed as Vault Verified`,
      consignment.id,
    ),
  ]);
  return {
    listing: {
      id: listingId,
      sourceConsignmentId: consignment.id,
      productId: consignment.productId,
      quantityListed: Number(consignment.quantity),
      status: "ACTIVE",
    },
    consignmentStatus: "LISTED",
    replayed: false,
  };
}

export const DEALER_POOL_CAMPAIGN_ID = "gbc-dealer-federal-ae9ap";

type DeskDealerPool = {
  id: string;
  audience: "DEALER";
  experienceLabel: "Dealer Pool";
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
  offerPricePerBoxCents: number;
  myCommitment: null | { id: string; quantityBoxes: number; status: "ACTIVE" };
  myAcceptance: null | { status: "PENDING" | "ACCEPTED" };
};

async function ensureDealerPoolCampaign() {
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
        ) VALUES (?, 'DEALER', ?, 'OPEN', 20, 20, 4, 200, ?, ?, 'DEMO', ?, ?, 'mrc_0001')
      `).bind(
        DEALER_POOL_CAMPAIGN_ID,
        "Federal AE9AP dealer pool",
        now - 60,
        now + 14 * 24 * 60 * 60,
        "offer-dealer-federal-ae9ap",
        "federal-ae9ap",
      ),
      db.prepare(`
        INSERT OR IGNORE INTO group_buy_tiers (
          campaign_id, sequence, threshold_boxes, price_per_box_cents
        ) VALUES (?, 1, 20, 1240)
      `).bind(DEALER_POOL_CAMPAIGN_ID),
    ]);
  } catch {
    // Campaign tables still applying on this locker.
  }
}

async function loadDealerPool(accountId: string): Promise<DeskDealerPool | null> {
  const db = getD1();
  const campaign = await db.prepare(`
    SELECT id, title, status, opening_threshold_boxes AS openingThresholdBoxes,
      minimum_commitment_boxes AS minimumCommitmentBoxes,
      commitment_increment_boxes AS commitmentIncrementBoxes,
      maximum_commitment_boxes AS maximumCommitmentBoxes
    FROM group_buy_campaigns
    WHERE id = ? AND audience = 'DEALER'
    LIMIT 1
  `).bind(DEALER_POOL_CAMPAIGN_ID).first<{
    id: string;
    title: string;
    status: string;
    openingThresholdBoxes: number;
    minimumCommitmentBoxes: number;
    commitmentIncrementBoxes: number;
    maximumCommitmentBoxes: number;
  }>();
  if (!campaign) return null;
  const totals = await db.prepare(`
    SELECT COALESCE(SUM(quantity_boxes), 0) AS committedBoxes, COUNT(*) AS participantCount
    FROM group_buy_commitments
    WHERE campaign_id = ? AND status = 'ACTIVE'
  `).bind(campaign.id).first<{ committedBoxes: number; participantCount: number }>();
  const mine = await db.prepare(`
    SELECT id, quantity_boxes AS quantityBoxes, status
    FROM group_buy_commitments
    WHERE campaign_id = ? AND account_id = ? AND status = 'ACTIVE'
    LIMIT 1
  `).bind(campaign.id, accountId).first<{ id: string; quantityBoxes: number; status: "ACTIVE" }>();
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
  let myAcceptance: DeskDealerPool["myAcceptance"] = null;
  if (accepted?.status === "ACCEPTED") myAcceptance = { status: "ACCEPTED" };
  else if (mine && thresholdReached) myAcceptance = { status: "PENDING" };
  return {
    id: campaign.id,
    audience: "DEALER",
    experienceLabel: "Dealer Pool",
    title: campaign.title,
    status: "OPEN",
    product: {
      id: "federal-ae9ap",
      manufacturer: "Federal",
      productName: "American Eagle 9mm 115gr",
      caliber: "9mm",
      specification: "115gr FMJ",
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
    offerPricePerBoxCents: 1240,
    myCommitment: mine
      ? { id: mine.id, quantityBoxes: Number(mine.quantityBoxes), status: "ACTIVE" }
      : null,
    myAcceptance,
  };
}

export async function listDeskDealerPool(accountId: string): Promise<DeskDealerPool[]> {
  await ensureDealerPoolCampaign();
  const campaign = await loadDealerPool(accountId);
  return campaign ? [campaign] : [];
}

export async function commitDeskDealerPool(input: {
  accountId: string;
  campaignId: string;
  quantityBoxes: number;
}): Promise<{ campaign: DeskDealerPool; replayed: boolean }> {
  await ensureDealerPoolCampaign();
  if (input.campaignId !== DEALER_POOL_CAMPAIGN_ID) {
    throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The dealer pool campaign was not found.");
  }
  if (!Number.isInteger(input.quantityBoxes) || input.quantityBoxes < 20 || input.quantityBoxes > 200 || input.quantityBoxes % 4 !== 0) {
    throw new ReviewHttpError(400, "INVALID_QUANTITY", "Commit 20 to 200 boxes in steps of 4.");
  }
  const db = getD1();
  const existing = await db.prepare(`
    SELECT id FROM group_buy_commitments
    WHERE campaign_id = ? AND account_id = ? AND status = 'ACTIVE'
    LIMIT 1
  `).bind(input.campaignId, input.accountId).first<{ id: string }>();
  if (existing) {
    const campaign = await loadDealerPool(input.accountId);
    if (!campaign) throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The dealer pool campaign was not found.");
    return { campaign, replayed: true };
  }
  const now = Math.floor(Date.now() / 1000);
  await db.prepare(`
    INSERT INTO group_buy_commitments (
      id, campaign_id, account_id, audience, quantity_boxes, status, version, created_at, updated_at
    ) VALUES (?, ?, ?, 'DEALER', ?, 'ACTIVE', 1, ?, ?)
  `).bind(crypto.randomUUID(), input.campaignId, input.accountId, input.quantityBoxes, now, now).run();
  const campaign = await loadDealerPool(input.accountId);
  if (!campaign) throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The dealer pool campaign was not found.");
  return { campaign, replayed: false };
}

export async function confirmDeskDealerPool(input: {
  accountId: string;
  campaignId: string;
}): Promise<{ campaign: DeskDealerPool; replayed: boolean }> {
  await ensureDealerPoolCampaign();
  if (input.campaignId !== DEALER_POOL_CAMPAIGN_ID) {
    throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The dealer pool campaign was not found.");
  }
  const campaign = await loadDealerPool(input.accountId);
  if (!campaign) throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The dealer pool campaign was not found.");
  if (!campaign.myCommitment) {
    throw new ReviewHttpError(409, "COMMITMENT_REQUIRED", "Commit to the dealer pool before confirming your share.");
  }
  if (!campaign.thresholdReached) {
    throw new ReviewHttpError(409, "ROSTER_NOT_FULL", "The pool confirms only after the roster is full.");
  }
  if (campaign.myAcceptance?.status === "ACCEPTED") {
    return { campaign, replayed: true };
  }
  const db = getD1();
  await db.prepare(`
    INSERT INTO group_buy_participant_acceptances (
      id, snapshot_id, campaign_id, account_id, audience, status,
      committed_quantity_boxes, accepted_quantity_boxes, fulfillment, payment_method, commitment_id
    ) VALUES (?, ?, ?, ?, 'DEALER', 'ACCEPTED', ?, ?, 'PICKUP', 'PAYMENTCO', ?)
  `).bind(
    crypto.randomUUID(),
    `demo-snap:${input.campaignId}`,
    input.campaignId,
    input.accountId,
    campaign.myCommitment.quantityBoxes,
    campaign.myCommitment.quantityBoxes,
    campaign.myCommitment.id,
  ).run();
  const confirmed = await loadDealerPool(input.accountId);
  if (!confirmed) throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The dealer pool campaign was not found.");
  return { campaign: confirmed, replayed: false };
}

export async function placeDeskDealerPoolOrder(input: {
  member: ActiveMember;
  accountId: string;
  campaignId: string;
}) {
  await ensureDealerPoolCampaign();
  const campaign = await loadDealerPool(input.accountId);
  if (!campaign) throw new ReviewHttpError(404, "CAMPAIGN_NOT_FOUND", "The dealer pool campaign was not found.");
  if (campaign.myAcceptance?.status !== "ACCEPTED" || !campaign.myCommitment) {
    throw new ReviewHttpError(409, "CONFIRMATION_REQUIRED", "Confirm your pool share before the buy can convert.");
  }
  const db = getD1();
  const prior = await db.prepare(`
    SELECT entity_id AS orderId FROM activity_events
    WHERE dedupe_key = ? LIMIT 1
  `).bind(`dealer-pool-order:${input.campaignId}:${input.accountId}`).first<{ orderId: string }>();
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
    ) VALUES (?, ?, ?, 'DEALER', ?, ?, 'mrc_0001', ?, ?, 'PICKUP', ?, ?, ?, 'ACTIVE', ?, 'DEMO')
  `).bind(
    quoteId,
    input.member.id,
    input.accountId,
    "offer-dealer-federal-ae9ap",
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
    `dealer-pool-order:${input.campaignId}:${input.accountId}`,
    `${quantity} boxes from dealer pool · warehouse pickup`,
    order.status,
    order.id,
  ).run();
  return order;
}

function nevadaPilotRecords() {
  return NEVADA_PILOT.map((seed) => ({
    licenseId: seed.id,
    licenseNumber: seed.license,
    licenseName: seed.identity[0],
    businessName: seed.identity[0],
    premiseStreet: seed.identity[1],
    premiseCity: seed.identity[2],
    premiseState: seed.identity[3],
    premiseZip: seed.identity[4],
    website: null as string | null,
  }));
}

export function listDeskDealerMap(input: { state: string; query: string }): DealerLocation[] {
  const records = nevadaPilotRecords().filter((record) => {
    if (input.state && record.premiseState !== input.state) return false;
    if (!input.query) return true;
    const haystack = [record.businessName, record.licenseName, record.premiseCity, record.premiseZip, record.licenseNumber]
      .join(" ")
      .toLowerCase();
    return haystack.includes(input.query.toLowerCase());
  });
  return records.map((record) => projectLocation(record, pilotProfile(record)));
}

export function deskDealerMapLocation(licenseId: string, licenseNumber: string) {
  const record = nevadaPilotRecords().find(
    (item) => item.licenseId === licenseId && item.licenseNumber === licenseNumber,
  );
  if (!record) {
    throw new ReviewHttpError(404, "LOCATION_NOT_FOUND", "This location is not in the Nevada pilot. Refresh the directory.");
  }
  return record;
}

async function ensureDealerMapClaimsTable() {
  const db = getD1();
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS dealer_map_claims (
      id TEXT PRIMARY KEY NOT NULL,
      license_id TEXT NOT NULL,
      address_key TEXT NOT NULL,
      claimant_id TEXT NOT NULL,
      claimant_email TEXT NOT NULL,
      contact_name TEXT NOT NULL,
      business_role TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      version INTEGER NOT NULL DEFAULT 0,
      license_number TEXT,
      state_code TEXT,
      business_name TEXT,
      reviewed_at TEXT
    )
  `).run();
  try {
    await db.prepare(`
      CREATE UNIQUE INDEX IF NOT EXISTS dealer_map_claim_identity
      ON dealer_map_claims (license_id, claimant_id)
    `).run();
  } catch {
    // Index already present on the live schema.
  }
}

export async function insertDeskDealerClaim(input: {
  claimantId: string;
  claimantEmail: string;
  licenseId: string;
  licenseNumber: string;
  contactName: string;
  businessRole: string;
  note: string;
}) {
  await ensureDealerMapClaimsTable();
  const location = deskDealerMapLocation(input.licenseId, input.licenseNumber);
  const db = getD1();
  await db.prepare(`
    INSERT INTO dealer_map_claims (
      id, license_id, address_key, claimant_id, claimant_email,
      contact_name, business_role, note, created_at,
      license_number, state_code, business_name, status, version
    )
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', 0
    WHERE (SELECT count(*) FROM dealer_map_claims WHERE claimant_id = ?) < 10
    ON CONFLICT(license_id, claimant_id) DO NOTHING
  `).bind(
    crypto.randomUUID(),
    location.licenseId,
    addressKey(location),
    input.claimantId,
    input.claimantEmail,
    input.contactName,
    input.businessRole,
    input.note,
    new Date().toISOString(),
    location.licenseNumber,
    location.premiseState,
    location.businessName || location.licenseName,
    input.claimantId,
  ).run();
  const saved = await db.prepare(`
    SELECT id, status FROM dealer_map_claims
    WHERE license_id = ? AND claimant_id = ?
  `).bind(location.licenseId, input.claimantId).first<{ id: string; status: string }>();
  if (!saved) {
    throw new ReviewHttpError(429, "CLAIM_LIMIT", "You have reached the limit of ten profile claims.");
  }
  return saved;
}

export async function getDeskDealerClaim(input: { claimantId: string; licenseId: string }) {
  await ensureDealerMapClaimsTable();
  const db = getD1();
  return await db.prepare(`
    SELECT id, status, created_at, reviewed_at
    FROM dealer_map_claims
    WHERE license_id = ? AND claimant_id = ?
  `).bind(input.licenseId, input.claimantId).first<{
    id: string;
    status: string;
    created_at: string;
    reviewed_at: string | null;
  }>();
}


