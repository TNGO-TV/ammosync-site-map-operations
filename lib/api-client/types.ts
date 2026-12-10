export type HubCode = "AZ" | "NV" | "CA" | "FL" | "TX" | "GA";

export interface HubDefinition {
  code: HubCode;
  warehouseCode: string;
  name: string;
  city: string;
  state: HubCode;
}

export const SIX_HUB_NETWORK: readonly HubDefinition[] = [
  { code: "AZ", warehouseCode: "FP-AZ-01", name: "Arizona Hub", city: "Phoenix, AZ", state: "AZ" },
  { code: "NV", warehouseCode: "FP-NV-01", name: "Nevada Hub", city: "Reno, NV", state: "NV" },
  { code: "CA", warehouseCode: "FP-CA-01", name: "California Hub", city: "Ontario, CA", state: "CA" },
  { code: "FL", warehouseCode: "FP-FL-01", name: "Florida Hub", city: "Orlando, FL", state: "FL" },
  { code: "TX", warehouseCode: "FP-TX-01", name: "Texas Hub", city: "Dallas, TX", state: "TX" },
  { code: "GA", warehouseCode: "FP-GA-01", name: "Georgia Hub", city: "Atlanta, GA", state: "GA" },
] as const;

export interface ApiState<T> {
  data: T;
  loading: boolean;
  error: string | null;
  lastUpdatedAt: string | null;
  refresh: () => Promise<void>;
}

/* =========================
 * CLIENT PORTAL (/client)
 * ========================= */

export type ClientFulfillmentAction = "SHIP" | "STORE" | "TRADE";

export type ClientCheckoutMethod =
  | "CARD_2A_GATEWAY"
  | "ECHECK_ACH"
  | "AMMOSYNC_CREDIT";

export interface ClientSkuOffer {
  id: string;
  offerId: string;
  mpn: string;
  manufacturer: string;
  productName: string;
  caliber: string;
  grain: number;
  casing: string;
  roundsPerBox: number;
  spotPriceCents: number;
  freightEstimateCents: number;
  trueLandedCprCents: number;
  optimalHub: HubCode;
  transitDays: number;
  availableBoxes: number;
  minBoxes: number;
  maxBoxes: number;
}

export interface ClientVaultLot {
  lotId: string;
  productId: string;
  mpn: string;
  manufacturer: string;
  caliber: string;
  grain: number;
  casing: string;
  hub: HubCode;
  sealedBoxes: number;
  reservedBoxes: number;
  roundsPerBox: number;
  unitCostCents: number;
  markPriceCents: number;
  acquiredAt: string;
}

export interface ClientMarketPayload {
  accountId: string | null;
  creditBalanceCents: number;
  skus: ClientSkuOffer[];
  vaultLots: ClientVaultLot[];
}

export interface ClientOrderDraft {
  sku: ClientSkuOffer;
  action: ClientFulfillmentAction;
  boxes: number;
  buyerZip: string;
  paymentMethod: ClientCheckoutMethod;
}

export interface ClientActionResult {
  ok: boolean;
  referenceId?: string;
  message: string;
}

/* =========================
 * DEALER PORTAL (/dealer)
 * ========================= */

export type DealerTierKind = "CASE" | "HALF_PALLET" | "FULL_PALLET";

export type DealerCheckoutMethod = "ACH_BANK_TRANSFER";

export interface DealerPalletOffer {
  id: string;
  mpn: string;
  manufacturer: string;
  caliber: string;
  grain: number;
  casing: string;
  hub: HubCode;
  roundsPerCase: number;
  availableCases: number;
  casePriceCents: number;
  halfPalletCasePriceCents: number;
  fullPalletCasePriceCents: number;
  wholesaleCprCents: number;
}

export interface DealerBuySignal {
  id: string;
  productId: string;
  mpn: string;
  manufacturer: string;
  caliber: string;
  requestedBoxes: number;
  targetHub: HubCode;
  status: "OPEN" | "CLAIMED" | "FULFILLED" | "CANCELLED";
  createdAt: string;
  claimedByDealer?: string | null;
}

export interface DealerConsignment {
  id: string;
  productId: string;
  mpn: string;
  caliber: string;
  hub: HubCode;
  lotReference: string;
  boxes: number;
  askUnitPriceCents: number;
  status: "VERIFIED_LISTED" | "PENDING_VAULT" | "FILLED" | "CANCELLED";
  createdAt: string;
}

export interface DealerHubCapacity {
  hub: HubCode;
  warehouseCode: string;
  availableCases: number;
  availablePallets: number;
  activeSkus: number;
}

export interface DealerPortalPayload {
  dealerAccountId: string | null;
  fflNumber: string | null;
  fflVerified: boolean;
  dealerDisplayName: string | null;
  hubCapacities: DealerHubCapacity[];
  palletOffers: DealerPalletOffer[];
  signals: DealerBuySignal[];
  consignments: DealerConsignment[];
}

export interface DealerAchSettlementInput {
  offerId: string;
  hub: HubCode;
  tier: DealerTierKind;
  quantityCases: number;
  routingNumber: string;
  accountLast4: string;
  legalEntityName: string;
  fflReference: string;
}

/* =========================
 * OPERATIONS PORTAL (/ops)
 * ========================= */

export interface OpsHubInventoryRow {
  hub: HubCode;
  warehouseCode: string;
  name: string;
  activeSkus: number;
  availableBoxes: number;
  custodyBoxes: number;
  inboundBoxes: number;
  utilizationPct: number;
  status: "ONLINE" | "DEGRADED" | "OFFLINE" | "IDLE";
}

export interface OpsFflVerificationItem {
  id: string;
  fflNumber: string;
  businessName: string;
  state: string;
  submittedAt: string;
  atfStatus: "PENDING" | "MATCHED" | "MISMATCH" | "EXPIRED";
  reviewStatus: "QUEUED" | "APPROVED" | "REJECTED";
}

export interface OpsBuybackQueueItem {
  id: string;
  memberRef: string;
  mpn: string;
  caliber: string;
  hub: HubCode;
  boxes: number;
  quoteTotalCents: number;
  inspectionStatus: "PENDING" | "PASSED" | "FAILED";
  settlementStatus: "QUEUED" | "SETTLED" | "HOLD";
  createdAt: string;
}

export interface OpsSignalRoutingItem {
  signalId: string;
  mpn: string;
  caliber: string;
  originHub: HubCode;
  requestedBoxes: number;
  matchedFfl: string | null;
  routingLatencyMs: number;
  status: "OPEN" | "ROUTED" | "CLAIMED" | "FULFILLED";
  updatedAt: string;
}

export interface OpsDailyReconciliation {
  businessDate: string | null;
  status: "CLEAN" | "OPEN" | "EXCEPTION" | "UNAVAILABLE";
  stockImbalanceCount: number;
  custodyImbalanceCount: number;
  moneyImbalanceCents: number;
  unresolvedCommandCount: number;
  workflowExceptionCount: number;
  evidenceSha256: string | null;
  closedAt: string | null;
}

export interface OpsPortalPayload {
  hubs: OpsHubInventoryRow[];
  fflQueue: OpsFflVerificationItem[];
  buybackQueue: OpsBuybackQueueItem[];
  signalRoutes: OpsSignalRoutingItem[];
  reconciliation: OpsDailyReconciliation;
}

/* =========================
 * MARKET LAB (/lab)
 * ========================= */

export type MarketLabHorizon = "7d" | "30d" | "90d";

export interface MarketLabPricePoint {
  dateLabel: string;
  tigerSpotCprCents: number;
  marketIndexCprCents: number;
  forecastCprCents: number;
  shortageProbabilityPct: number;
}

export interface MarketLabSkuForecast {
  caliber: string;
  mpn: string;
  tigerSpotCprCents: number;
  marketIndexCprCents: number;
  spreadBps: number;
  forecast7dCprCents: number;
  forecast30dCprCents: number;
  forecast90dCprCents: number;
  shortageProbabilityPct: number;
  regime: "SURPLUS" | "BALANCED" | "TIGHTENING" | "SHORTAGE" | "NEUTRAL";
}

export interface MarketLabMacroDriver {
  category: "SHIPPING" | "WEATHER" | "GEOPOLITICS";
  title: string;
  metricLabel: string;
  metricValue: string;
  impactScore: number;
  direction: "UP" | "DOWN" | "FLAT";
  summary: string;
}

export interface MarketLabPayload {
  horizon: MarketLabHorizon;
  tigerSpotCprCents: number;
  marketIndexCprCents: number;
  spreadBps: number;
  shortageProbabilityPct: number;
  series: MarketLabPricePoint[];
  skuForecasts: MarketLabSkuForecast[];
  macroDrivers: MarketLabMacroDriver[];
}
