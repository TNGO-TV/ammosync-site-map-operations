export const MERCHANT_ID = "mrc_0001";
export const MERCHANT_NAME = "Four Peaks LLC";
export const WAREHOUSE_CODE = "FP-AZ-01";
export const QUOTE_TTL_SECONDS = 10 * 60;
export const BUYBACK_RATE_BPS = 9_500;
export const BUYBACK_OFFER_TTL_SECONDS = 24 * 60 * 60;
export const CASH_PAYOUT_DELAY_DAYS = 14;
export const EXCHANGE_COMMISSION_BPS = 300;
export const EXCHANGE_PILOT_STATE_CODE = "AZ";

export const US_STATE_CODES: ReadonlySet<string> = new Set([
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA",
  "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD",
  "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ",
  "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC",
  "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
  "DC",
]);

export type Fulfillment = "STORAGE" | "PICKUP" | "SHIP";
export type QuoteStatus = "ACTIVE" | "USED" | "EXPIRED" | "CANCELLED";
export type OrderStatus = "AUTHORIZED" | "ALLOCATED" | "PICKUP_RESERVED" | "SHIP_RESERVED" | "READY_FOR_HANDOFF" | "DECLINED" | "CANCELLED";
export type PaymentMethod = "PAYMENTCO" | "AMMOSYNC_CREDIT" | "ACH" | "BANK_TRANSFER" | "2A_CARD";
export type SettlementMethod = "AMMOSYNC_CREDIT" | "CASH_PAYOUT";
export type BuybackStatus = "REVIEW_PENDING" | "OFFERED" | "INSPECTION_PENDING" | "SETTLED" | "PAYOUT_SCHEDULED" | "DECLINED" | "CANCELLED" | "EXPIRED";

export type OutlookHorizon = {
  days: 7 | 30 | 90;
  expectedCents: number;
  lowCents: number;
  highCents: number;
  shortageProbabilityPct: number;
  confidencePct: number;
};

export type MarketDriver = {
  label: string;
  direction: "UP" | "DOWN" | "NEUTRAL";
  evidence: string;
};

export function percentChange(current: number, previous: number): number {
  if (!Number.isInteger(current) || !Number.isInteger(previous) || previous <= 0) return 0;
  return Math.round(((current - previous) / previous) * 1_000) / 10;
}

export function calculateBuybackUnitCents(indexPriceCents: number): number {
  if (!Number.isInteger(indexPriceCents) || indexPriceCents <= 0) {
    throw new Error("indexPriceCents must be a positive integer");
  }
  return Math.round((indexPriceCents * BUYBACK_RATE_BPS) / 10_000);
}

export function calculateAverageCostCents(totalCostCents: number, sealedBoxes: number): number {
  if (!Number.isInteger(totalCostCents) || totalCostCents < 0 || !Number.isInteger(sealedBoxes) || sealedBoxes <= 0) return 0;
  return Math.round(totalCostCents / sealedBoxes);
}

export function calculateReleasedCostCents(totalCostCents: number, sealedBoxes: number, releasedBoxes: number): number {
  if (!Number.isInteger(totalCostCents) || totalCostCents < 0 || !Number.isInteger(sealedBoxes) || sealedBoxes <= 0) {
    throw new Error("A positive sealed position and non-negative integer cost are required");
  }
  if (!Number.isInteger(releasedBoxes) || releasedBoxes <= 0 || releasedBoxes > sealedBoxes) {
    throw new Error("releasedBoxes must be within the sealed position");
  }
  return Math.round((totalCostCents * releasedBoxes) / sealedBoxes);
}

export function calculateExchangeCommissionCents(merchandiseSubtotalCents: number): number {
  if (!Number.isInteger(merchandiseSubtotalCents) || merchandiseSubtotalCents <= 0) {
    throw new Error("merchandiseSubtotalCents must be a positive integer");
  }
  return Math.round((merchandiseSubtotalCents * EXCHANGE_COMMISSION_BPS) / 10_000);
}

export function isExchangeStateEnabled(stateCode: unknown): stateCode is string {
  return typeof stateCode === "string" && US_STATE_CODES.has(stateCode.trim().toUpperCase());
}

export function parseJsonArray<T>(value: unknown): T[] {
  if (typeof value !== "string") return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed as T[] : [];
  } catch {
    return [];
  }
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function isProductId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9][a-z0-9-]{1,63}$/.test(value);
}

export function isPaymentVaultReference(value: unknown): value is string {
  return typeof value === "string"
    && /^vaultref:[a-z][a-z0-9_-]{1,31}:[A-Za-z0-9][A-Za-z0-9._~-]{7,191}$/.test(value);
}

export function normalizeFulfillment(value: unknown): Fulfillment | null {
  if (value === "STORAGE" || value === "PICKUP" || value === "SHIP") return value;
  return null;
}

export function normalizeSettlementMethod(value: unknown): SettlementMethod | null {
  if (value === "AMMOSYNC_CREDIT" || value === "CASH_PAYOUT") return value;
  return null;
}

export function normalizePaymentMethod(value: unknown): PaymentMethod | null {
  if (value === undefined || value === "PAYMENTCO") return "PAYMENTCO";
  if (value === "AMMOSYNC_CREDIT") return "AMMOSYNC_CREDIT";
  if (value === "ACH" || value === "ECHECK_ACH") return "ACH";
  if (value === "BANK_TRANSFER" || value === "ACH_BANK_TRANSFER") return "BANK_TRANSFER";
  if (value === "2A_CARD" || value === "CARD_2A_GATEWAY") return "2A_CARD";
  return null;
}

export function shortageRiskLabel(probabilityPct: number): "LOW" | "WATCH" | "ELEVATED" | "HIGH" {
  if (probabilityPct >= 60) return "HIGH";
  if (probabilityPct >= 40) return "ELEVATED";
  if (probabilityPct >= 20) return "WATCH";
  return "LOW";
}

export function paymentReference(prefix: "auth" | "cap", id: string): string {
  return `pc_test_${prefix}_${id.replaceAll("-", "").slice(0, 16)}`;
}

export function buybackReference(prefix: "settlement" | "release", id: string): string {
  return `pc_test_buyback_${prefix}_${id.replaceAll("-", "").slice(0, 16)}`;
}

export function accountCreditReference(prefix: "auth" | "cap", id: string): string {
  return `credit_test_${prefix}_${id.replaceAll("-", "").slice(0, 16)}`;
}

export function exchangePaymentReference(id: string): string {
  return `pc_test_exchange_${id.replaceAll("-", "").slice(0, 16)}`;
}
