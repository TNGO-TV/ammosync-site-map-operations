import type { RuntimeMode } from "./integrations/readiness.ts";

export const EXCHANGE_COMMISSION_BPS_V18 = 300;

export type PreparedPayoutLiability = {
  id: string;
  sourceType: "EXCHANGE_TRADE" | "BUYBACK";
  sourceId: string;
  beneficiaryKind: "MEMBER" | "DEALER";
  beneficiaryMemberId: string | null;
  beneficiaryReference: string;
  buyerAmountCents: number | null;
  grossAmountCents: number;
  commissionCents: number;
  paymentCostCents: number;
  taxCents: number;
  handlingCents: number;
  amountCents: number;
  currency: "USD";
  runtimeMode: RuntimeMode;
  originatingCommandId: string;
  evidenceSha256: string;
  createdAt: number;
};

export class PayoutLiabilityError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PayoutLiabilityError";
    this.code = code;
  }
}

function cents(value: number, label: string, options: { positive?: boolean } = {}): number {
  if (!Number.isSafeInteger(value) || value < (options.positive ? 1 : 0)) {
    throw new PayoutLiabilityError("INVALID_LIABILITY_MONEY", `${label} must be safe integer cents.`);
  }
  return value;
}

export function exchangeCommissionCents(merchandiseSubtotalCents: number): number {
  return Math.floor((cents(merchandiseSubtotalCents, "merchandise subtotal", { positive: true }) * EXCHANGE_COMMISSION_BPS_V18 + 5_000) / 10_000);
}

export async function prepareExchangeSellerLiability(input: {
  tradeId: string;
  beneficiaryKind: "MEMBER" | "DEALER";
  beneficiaryMemberId: string | null;
  beneficiaryReference: string;
  merchandiseSubtotalCents: number;
  commissionCents: number;
  sellerProceedsCents: number;
  paymentCostCents: number;
  taxCents: number;
  handlingCents: number;
  buyerTotalCents: number;
  runtimeMode: RuntimeMode;
  captureCommandId: string;
  captureEvidenceSha256: string;
  now: number;
}): Promise<PreparedPayoutLiability> {
  const grossAmountCents = cents(input.merchandiseSubtotalCents, "merchandise subtotal", { positive: true });
  const commissionCents = cents(input.commissionCents, "commission");
  const paymentCostCents = cents(input.paymentCostCents, "payment cost");
  const taxCents = cents(input.taxCents, "tax");
  const handlingCents = cents(input.handlingCents, "handling");
  const buyerAmountCents = cents(input.buyerTotalCents, "buyer total", { positive: true });
  const amountCents = cents(input.sellerProceedsCents, "seller proceeds", { positive: true });
  const expectedCommission = exchangeCommissionCents(grossAmountCents);
  if (commissionCents !== expectedCommission
    || amountCents !== grossAmountCents - commissionCents
    || buyerAmountCents !== grossAmountCents + paymentCostCents + taxCents + handlingCents) {
    throw new PayoutLiabilityError("EXCHANGE_SETTLEMENT_MISMATCH", "Buyer, seller, 3% commission and separate costs do not reconcile.");
  }
  if ((input.beneficiaryKind === "MEMBER") !== Boolean(input.beneficiaryMemberId)) {
    throw new PayoutLiabilityError("INVALID_LIABILITY_BENEFICIARY", "Member and dealer beneficiary identity are inconsistent.");
  }
  if (!/^[a-f0-9]{64}$/.test(input.captureEvidenceSha256)) {
    throw new PayoutLiabilityError("INVALID_CAPTURE_EVIDENCE", "Capture evidence hash is required.");
  }
  return {
    id: `payout-liability:exchange:${input.tradeId}`,
    sourceType: "EXCHANGE_TRADE",
    sourceId: input.tradeId,
    beneficiaryKind: input.beneficiaryKind,
    beneficiaryMemberId: input.beneficiaryMemberId,
    beneficiaryReference: input.beneficiaryReference,
    buyerAmountCents,
    grossAmountCents,
    commissionCents,
    paymentCostCents,
    taxCents,
    handlingCents,
    amountCents,
    currency: "USD",
    runtimeMode: input.runtimeMode,
    originatingCommandId: input.captureCommandId,
    evidenceSha256: input.captureEvidenceSha256,
    createdAt: input.now,
  };
}

export async function prepareBuybackLiability(input: {
  buybackId: string;
  beneficiaryMemberId: string;
  beneficiaryReference: string;
  amountCents: number;
  runtimeMode: RuntimeMode;
  cashReleaseCommandId: string;
  releaseEvidenceSha256: string;
  now: number;
}): Promise<PreparedPayoutLiability> {
  const amountCents = cents(input.amountCents, "buyback amount", { positive: true });
  if (!/^[a-f0-9]{64}$/.test(input.releaseEvidenceSha256)) {
    throw new PayoutLiabilityError("INVALID_BUYBACK_EVIDENCE", "Buyback release evidence hash is required.");
  }
  return {
    id: `payout-liability:buyback:${input.buybackId}`,
    sourceType: "BUYBACK",
    sourceId: input.buybackId,
    beneficiaryKind: "MEMBER",
    beneficiaryMemberId: input.beneficiaryMemberId,
    beneficiaryReference: input.beneficiaryReference,
    buyerAmountCents: null,
    grossAmountCents: amountCents,
    commissionCents: 0,
    paymentCostCents: 0,
    taxCents: 0,
    handlingCents: 0,
    amountCents,
    currency: "USD",
    runtimeMode: input.runtimeMode,
    originatingCommandId: input.cashReleaseCommandId,
    evidenceSha256: input.releaseEvidenceSha256,
    createdAt: input.now,
  };
}

export function payoutLiabilityInsertStatement(
  db: D1Database,
  liability: PreparedPayoutLiability,
  projectionToken: string,
): D1PreparedStatement {
  return db.prepare(`
    INSERT INTO payout_liabilities (
      id, source_type, source_id, beneficiary_kind, beneficiary_member_id,
      beneficiary_reference, buyer_amount_cents, gross_amount_cents,
      commission_cents, payment_cost_cents, tax_cents, handling_cents,
      amount_cents, currency, runtime_mode, status, originating_command_id,
      payout_command_id, evidence_sha256, created_at, updated_at
    ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'USD', ?, 'RECORDED', ?, NULL, ?, ?, ?
    WHERE EXISTS (
      SELECT 1 FROM workflow_domain_projections projection
      WHERE projection.projection_token = ?
    )
    ON CONFLICT(source_type, source_id) DO NOTHING
  `).bind(
    liability.id,
    liability.sourceType,
    liability.sourceId,
    liability.beneficiaryKind,
    liability.beneficiaryMemberId,
    liability.beneficiaryReference,
    liability.buyerAmountCents,
    liability.grossAmountCents,
    liability.commissionCents,
    liability.paymentCostCents,
    liability.taxCents,
    liability.handlingCents,
    liability.amountCents,
    liability.runtimeMode,
    liability.originatingCommandId,
    liability.evidenceSha256,
    liability.createdAt,
    liability.createdAt,
    projectionToken,
  );
}
