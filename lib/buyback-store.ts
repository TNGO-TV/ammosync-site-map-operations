import type { BuybackStatus, SettlementMethod } from "@/lib/commerce";
import { ReviewHttpError } from "@/lib/review";

export type BuybackActionType = "OFFER" | "ACCEPT" | "INSPECTION" | "CASH_RELEASE" | "REJECT" | "CANCEL";

export type BuybackAction = {
  id: string;
  buybackId: string;
  actorMemberId: string;
  clientRequestId: string;
  actionType: BuybackActionType;
  payloadFingerprint: string;
  createdAt: string;
};

export type StoredBuyback = {
  id: string;
  memberId: string;
  productId: string;
  clientRequestId: string;
  quantity: number;
  indicativeUnitPriceCents: number;
  indicativeTotalCents: number;
  offerUnitPriceCents: number | null;
  offerTotalCents: number | null;
  offerExpiresAt: number | null;
  reviewNote: string | null;
  reviewedByMemberId: string | null;
  reviewedAt: string | null;
  settlementMethod: SettlementMethod | null;
  acceptedAt: string | null;
  inspectionNote: string | null;
  inspectedByMemberId: string | null;
  inspectedAt: string | null;
  status: BuybackStatus;
  createdAt: string;
  updatedAt: string;
  memberDisplayName: string;
  manufacturer: string;
  productName: string;
  mpn: string;
  settlementId: string | null;
  settlementStatus: "CREDIT_AVAILABLE" | "CASH_PENDING" | "CASH_AVAILABLE" | null;
  settlementAmountCents: number | null;
  releasedCostCents: number | null;
  cashDelayDays: number | null;
  scheduledReleaseAt: number | null;
  provider: string | null;
  providerReference: string | null;
  releasedAt: string | null;
};

const buybackSelect = `
  SELECT b.id, b.member_id AS memberId, b.product_id AS productId,
    b.client_request_id AS clientRequestId, b.quantity,
    b.indicative_unit_price_cents AS indicativeUnitPriceCents,
    b.indicative_total_cents AS indicativeTotalCents,
    b.offer_unit_price_cents AS offerUnitPriceCents,
    b.offer_total_cents AS offerTotalCents, b.offer_expires_at AS offerExpiresAt,
    b.review_note AS reviewNote, b.reviewed_by_member_id AS reviewedByMemberId,
    b.reviewed_at AS reviewedAt, b.settlement_method AS settlementMethod,
    b.accepted_at AS acceptedAt, b.inspection_note AS inspectionNote,
    b.inspected_by_member_id AS inspectedByMemberId, b.inspected_at AS inspectedAt,
    b.status, b.created_at AS createdAt, b.updated_at AS updatedAt,
    tm.display_name AS memberDisplayName, p.manufacturer, p.product_name AS productName, p.mpn,
    bs.id AS settlementId, bs.status AS settlementStatus,
    bs.amount_cents AS settlementAmountCents, bs.released_cost_cents AS releasedCostCents,
    bs.cash_delay_days AS cashDelayDays, bs.scheduled_release_at AS scheduledReleaseAt,
    bs.provider, bs.provider_reference AS providerReference, bs.released_at AS releasedAt
  FROM buyback_requests b
  JOIN team_members tm ON tm.id = b.member_id
  JOIN products p ON p.id = b.product_id
  LEFT JOIN buyback_settlements bs ON bs.buyback_id = b.id
`;

export async function getBuybackForMember(db: D1Database, buybackId: string, memberId: string): Promise<StoredBuyback | null> {
  return await db.prepare(`${buybackSelect} WHERE b.id = ? AND b.member_id = ? LIMIT 1`)
    .bind(buybackId, memberId).first<StoredBuyback>();
}

export async function getBuybackForOperations(db: D1Database, buybackId: string): Promise<StoredBuyback | null> {
  return await db.prepare(`${buybackSelect} WHERE b.id = ? LIMIT 1`)
    .bind(buybackId).first<StoredBuyback>();
}

export async function findActionByClientRequest(
  db: D1Database,
  actorMemberId: string,
  clientRequestId: string,
): Promise<BuybackAction | null> {
  return await db.prepare(`
    SELECT id, buyback_id AS buybackId, actor_member_id AS actorMemberId,
      client_request_id AS clientRequestId, action_type AS actionType,
      payload_fingerprint AS payloadFingerprint, created_at AS createdAt
    FROM buyback_action_requests
    WHERE actor_member_id = ? AND client_request_id = ?
    LIMIT 1
  `).bind(actorMemberId, clientRequestId).first<BuybackAction>();
}

export async function findActionForBuyback(
  db: D1Database,
  buybackId: string,
  actionType: BuybackActionType,
): Promise<BuybackAction | null> {
  return await db.prepare(`
    SELECT id, buyback_id AS buybackId, actor_member_id AS actorMemberId,
      client_request_id AS clientRequestId, action_type AS actionType,
      payload_fingerprint AS payloadFingerprint, created_at AS createdAt
    FROM buyback_action_requests
    WHERE buyback_id = ? AND action_type = ?
    LIMIT 1
  `).bind(buybackId, actionType).first<BuybackAction>();
}

export function assertCompatibleAction(
  action: BuybackAction,
  expected: { buybackId: string; actionType: BuybackActionType; payloadFingerprint: string },
): void {
  if (
    action.buybackId !== expected.buybackId ||
    action.actionType !== expected.actionType ||
    action.payloadFingerprint !== expected.payloadFingerprint
  ) {
    throw new ReviewHttpError(409, "IDEMPOTENCY_CONFLICT", "This request ID was already used for a different buyback operation.");
  }
}

export async function getMemberBalances(db: D1Database, memberId: string) {
  const row = await db.prepare(`
    SELECT store_credit_available_cents AS storeCreditAvailableCents,
      cash_pending_cents AS cashPendingCents,
      cash_available_cents AS cashAvailableCents,
      updated_at AS updatedAt
    FROM member_balances WHERE member_id = ? LIMIT 1
  `).bind(memberId).first<{
    storeCreditAvailableCents: number;
    cashPendingCents: number;
    cashAvailableCents: number;
    updatedAt: string;
  }>();
  return row ?? {
    storeCreditAvailableCents: 0,
    cashPendingCents: 0,
    cashAvailableCents: 0,
    updatedAt: null,
  };
}
