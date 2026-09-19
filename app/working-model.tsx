"use client";

import Link from "next/link";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CustomerDashboard } from "@/app/customer-dashboard";
import type { CommerceAudience, CommercialModuleId, GroupBuyCampaign, GroupBuyQuote } from "@/app/commercial-modules";
import type { ExchangeModel, ExchangeTrade } from "@/app/vault-exchange";
import { isPublicPreviewOwnerEmail } from "@/lib/public-preview";

const AccountWallet = lazy(() => import("@/app/account-wallet")
  .then((module) => ({ default: module.AccountWallet })));
const CommercialModules = lazy(() => import("@/app/commercial-modules")
  .then((module) => ({ default: module.CommercialModules })));
const NormaIntelligence = lazy(() => import("@/app/norma-intelligence")
  .then((module) => ({ default: module.NormaIntelligence })));
const OperationsConsole = lazy(() => import("@/app/operations-console")
  .then((module) => ({ default: module.OperationsConsole })));
const ShadowMarketLab = lazy(() => import("@/app/shadow-market-lab")
  .then((module) => ({ default: module.ShadowMarketLab })));
const VaultExchange = lazy(() => import("@/app/vault-exchange")
  .then((module) => ({ default: module.VaultExchange })));

type View = "dashboard" | "market" | "exchange" | "positions" | "intelligence" | "discover" | "account" | "operations" | "marketLab" | "activity" | "testcase";
type HorizonDays = 7 | 30 | 90;
type Fulfillment = "STORAGE" | "PICKUP";
type PaymentMethod = "PAYMENTCO" | "AMMOSYNC_CREDIT";

const POLLED_ORDER_STATES = new Set([
  "PAYMENT_AUTHORIZATION_PENDING",
  "WAREHOUSE_HOLD_PENDING",
  "WAREHOUSE_HELD",
  "PAYMENT_CAPTURE_PENDING",
  "PAYMENT_CAPTURED",
  "CUSTODY_CONFIRM_PENDING",
  "VOID_REQUIRED",
  "VOID_PENDING",
  "HOLD_RELEASE_REQUIRED",
  "HOLD_RELEASE_PENDING",
  "REFUND_REQUIRED",
  "REFUND_PENDING",
]);
const EXCHANGE_TRADE_REQUEST_STORAGE_KEY = "ammosync.exchangeTradeRequest.v1";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXCHANGE_ACTION_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}:(?:[1-9]|1\d|2[0-5])$/i;

function readPersistedExchangeTradeRequest(): { actionKey: string; id: string } | null {
  try {
    const raw = sessionStorage.getItem(EXCHANGE_TRADE_REQUEST_STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as { actionKey?: unknown; id?: unknown };
    if (
      typeof value.actionKey !== "string"
      || !EXCHANGE_ACTION_KEY_PATTERN.test(value.actionKey)
      || typeof value.id !== "string"
      || !UUID_PATTERN.test(value.id)
    ) {
      sessionStorage.removeItem(EXCHANGE_TRADE_REQUEST_STORAGE_KEY);
      return null;
    }
    return { actionKey: value.actionKey, id: value.id };
  } catch {
    return null;
  }
}

function persistExchangeTradeRequest(value: { actionKey: string; id: string }) {
  try {
    sessionStorage.setItem(EXCHANGE_TRADE_REQUEST_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // A denied or full session store must not prevent the idempotent request itself.
  }
}

function clearPersistedExchangeTradeRequest() {
  try {
    sessionStorage.removeItem(EXCHANGE_TRADE_REQUEST_STORAGE_KEY);
  } catch {
    // Best-effort cleanup for browsers that deny session storage.
  }
}

type Horizon = {
  days: HorizonDays;
  expectedCents: number;
  lowCents: number;
  highCents: number;
  shortageProbabilityPct: number;
  confidencePct: number;
};

type Product = {
  id: string;
  manufacturer: string;
  productName: string;
  caliber: string;
  specification: string;
  packSize: number;
  mpn: string;
  tone: "amber" | "ivory" | "graphite";
  offerPriceCents: number;
  offer: {
    id: string;
    audience: CommerceAudience;
    minimumBoxes: number;
    quantityIncrementBoxes: number;
    maximumBoxes: number;
    displayUnit: "BOX" | "CASE" | "PALLET";
    boxesPerDisplayUnit: number;
    fulfillmentSummary: string;
    leadTimeSummary: string;
    tiers: Array<{
      sequence: number;
      minimumBoxes: number;
      maximumBoxes: number | null;
      quantityIncrementBoxes: number;
      pricePerBoxCents: number;
    }>;
  };
  inventoryBoxes: number;
  warehouseCode: string;
  market: {
    indexPriceCents: number;
    lowPriceCents: number;
    highPriceCents: number;
    changePct: number;
    sourceCount: number;
    eligibleSourceCount: number;
    confidencePct: number;
    observedAt: string;
    methodVersion: string;
    dataMode: string;
    informational: boolean;
    executable: boolean;
  };
  outlook: {
    trend: "EASING" | "STABLE" | "TIGHTENING";
    horizons: Horizon[];
    drivers: Array<{ label: string; direction: "UP" | "DOWN" | "NEUTRAL"; evidence: string }>;
    sourceHealth: Array<{ label: string; value: string }>;
    narrative: string;
    generatedAt: string;
    dataCutoffAt: string;
    modelVersion: string;
    dataMode: string;
    informational: boolean;
    executable: boolean;
  };
};

type Position = {
  productId: string;
  sealedBoxes: number;
  totalCostCents: number;
  averageCostCents: number;
  indexPriceCents: number;
  marketReferenceCents: number;
  status: string;
  manufacturer: string;
  productName: string;
  caliber: string;
  specification: string;
  packSize: number;
  mpn: string;
  reservedBoxes: number;
  buybackReservedBoxes?: number;
  exchangeReservedBoxes?: number;
  availableForBuybackBoxes: number;
};

type ActivityItem = {
  id: string;
  category: string;
  detail: string;
  state: string;
  entityType: string;
  entityId: string;
  createdAt: string;
};

type RecentOrder = {
  id: string;
  quoteId: string;
  productId: string;
  quantity: number;
  fulfillment: Fulfillment;
  amountCents: number;
  status: string;
  paymentAuthorizationRef: string | null;
  paymentCaptureRef?: string | null;
  warehouseHoldRef?: string | null;
  failureCode?: string | null;
  runtimeMode?: "DEMO" | "PILOT" | "PRODUCTION";
  businessDate?: string;
  paymentMethod?: PaymentMethod;
  createdAt: string;
  manufacturer: string;
  mpn: string;
};

type Buyback = {
  id: string;
  memberId?: string;
  memberDisplayName?: string;
  productId: string;
  quantity: number;
  indicativeUnitPriceCents: number;
  indicativeTotalCents: number;
  offerUnitPriceCents: number | null;
  offerTotalCents: number | null;
  offerExpiresAt: number | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  settlementMethod: "AMMOSYNC_CREDIT" | "CASH_PAYOUT" | null;
  acceptedAt: string | null;
  inspectionNote: string | null;
  inspectedAt: string | null;
  status: "REVIEW_PENDING" | "OFFERED" | "INSPECTION_PENDING" | "SETTLED" | "PAYOUT_SCHEDULED" | "DECLINED" | "CANCELLED" | "EXPIRED";
  createdAt: string;
  manufacturer: string;
  productName?: string;
  mpn: string;
  settlementStatus?: "CREDIT_AVAILABLE" | "CASH_PENDING" | "CASH_AVAILABLE" | null;
  settlementAmountCents?: number | null;
  cashDelayDays?: number | null;
  scheduledReleaseAt?: number | null;
  provider?: string | null;
  providerReference?: string | null;
  releasedAt?: string | null;
};

export type WorkingModelData = {
  environment: {
    mode: "DEMO" | "PILOT" | "PRODUCTION";
    dataMode: string;
    reviewAccessMode: string;
    reviewAccessExpiresAt: null;
    realOrdersEnabled: boolean;
    realPaymentsEnabled: boolean;
    warning: string;
  };
  merchant: {
    id: string;
    legalName: string;
    status: string;
    warehouseCode: string;
    warehouseName: string;
    stateCode: string;
  };
  purchasingAccount: {
    accountId: string | null;
    accountType: CommerceAudience;
    accountDisplayName: string;
    accountStatus: "ACTIVE";
    canTransact: boolean;
    operationsPreview: boolean;
  };
  products: Product[];
  groupBuys: GroupBuyCampaign[];
  positions: Position[];
  activity: ActivityItem[];
  recentOrders: RecentOrder[];
  buybacks: Buyback[];
  balances?: {
    storeCreditCents?: number;
    storeCreditAvailableCents?: number;
    cashPendingCents: number;
    cashAvailableCents: number;
  };
  operator?: {
    enabled: boolean;
    role: string;
  };
  operationsBuybacks?: Buyback[];
  operationsQueue?: Buyback[];
  exchange: ExchangeModel;
  valueLedger?: Array<{
    id: string;
    buybackId?: string | null;
    settlementId?: string | null;
    orderId?: string | null;
    entryType: string;
    bucket: string;
    amountDeltaCents: number;
    createdAt: string;
  }>;
};

type Model = WorkingModelData;

type Quote = {
  id: string;
  productId: string;
  merchantId: string;
  quantity: number;
  fulfillment: Fulfillment;
  unitPriceCents: number;
  subtotalCents: number;
  marketReferenceCents: number;
  status: string;
  expiresAt: number;
  createdAt: string;
  source?: "GROUP_BUY";
  paymentMethod?: "PAYMENTCO";
  termsLocked?: true;
};

type Order = RecentOrder & {
  productName?: string;
  updatedAt?: string;
};

type ReviewFeature = {
  id: string;
  area: string;
  title: string;
  summary: string;
  status: string;
  votingOpen: boolean;
  voteCount: number;
  votedByMe: boolean;
};

type ReviewFeedback = {
  id: string;
  featureId: string | null;
  contextKey: string;
  kind: string;
  body: string;
  status: string;
  createdAt: string;
  displayName: string;
};

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function formatMoney(cents: number) {
  return money.format(cents / 100);
}

function offerPriceForQuantity(product: Product, quantityBoxes: number) {
  const tier = [...product.offer.tiers]
    .filter((item) => quantityBoxes >= item.minimumBoxes
      && (item.maximumBoxes === null || quantityBoxes <= item.maximumBoxes)
      && (quantityBoxes - item.minimumBoxes) % item.quantityIncrementBoxes === 0)
    .sort((left, right) => right.minimumBoxes - left.minimumBoxes)[0];
  return tier?.pricePerBoxCents ?? product.offerPriceCents;
}

function offerQuantityIsValid(product: Product, quantityBoxes: number) {
  return Number.isInteger(quantityBoxes)
    && quantityBoxes >= product.offer.minimumBoxes
    && quantityBoxes <= product.offer.maximumBoxes
    && (quantityBoxes - product.offer.minimumBoxes) % product.offer.quantityIncrementBoxes === 0;
}

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

const primaryViews: View[] = ["market", "exchange", "positions", "intelligence", "discover", "operations", "marketLab"];

function viewLabel(view: View, compact = false) {
  if (view === "dashboard") return compact ? "Home" : "Dashboard";
  if (view === "market") return "Shop";
  if (view === "exchange") return compact ? "Exchange" : "Vault Exchange";
  if (view === "positions") return compact ? "Stored" : "Stored & Buyback";
  if (view === "intelligence") return compact ? "Intel" : "Intelligence";
  if (view === "discover") return compact ? "More" : "More ways to buy";
  if (view === "operations") return compact ? "Ops" : "Operations";
  if (view === "marketLab") return compact ? "Lab" : "Market Lab";
  if (view === "testcase") return "Test case";
  if (view === "account") return "Account";
  return "Activity";
}

const buybackStatusLabels: Record<Buyback["status"], string> = {
  REVIEW_PENDING: "Internal review",
  OFFERED: "Firm offer ready",
  INSPECTION_PENDING: "Inspection pending",
  PAYOUT_SCHEDULED: "Cash payout scheduled",
  SETTLED: "Settled",
  DECLINED: "Declined",
  CANCELLED: "Cancelled",
  EXPIRED: "Offer expired",
};

function buybackProgress(status: Buyback["status"]) {
  if (status === "SETTLED") return 4;
  if (status === "PAYOUT_SCHEDULED") return 3;
  if (status === "OFFERED") return 2;
  if (status === "INSPECTION_PENDING") return 2;
  return 1;
}

function AmmoSyncMark() {
  return (
    <span className="brand" aria-label="AmmoSync">
      <span className="brand-mark" aria-hidden="true" />
      <strong>AMMO</strong><span>SYNC</span>
    </span>
  );
}

function accountReadyNotice(model: Model): string {
  return `${model.purchasingAccount.accountType === "DEALER" ? "Dealer" : "Consumer"} account ready: only the matching offers and ${model.purchasingAccount.accountType === "DEALER" ? "Dealer Pool" : "Community Buy"} are loaded.`;
}

function DeferredViewFallback() {
  return (
    <section className="workspace-view" aria-busy="true">
      <div className="loading-screen"><AmmoSyncMark /><span>Opening workspace…</span></div>
    </section>
  );
}

export function WorkingModel({ reviewer, initialModel }: {
  reviewer: {
    displayName: string;
    email: string;
    accessMode: "AUTHENTICATED" | "SHARED_DEMO";
  };
  initialModel: WorkingModelData | null;
}) {
  const [view, setView] = useState<View>("dashboard");
  const [commercialModule, setCommercialModule] = useState<CommercialModuleId>("source");
  const [model, setModel] = useState<Model | null>(initialModel);
  const [modelLoading, setModelLoading] = useState(initialModel === null);
  const [modelError, setModelError] = useState("");
  const [requestedAudience, setRequestedAudience] = useState<CommerceAudience | null>(
    initialModel?.purchasingAccount.accountType ?? null,
  );
  const [groupBusyId, setGroupBusyId] = useState("");
  const [selectedProductId, setSelectedProductId] = useState(initialModel?.products[0]?.id ?? "");
  const [selectedHorizon, setSelectedHorizon] = useState<HorizonDays>(30);
  const [quantity, setQuantity] = useState(initialModel?.products[0]?.offer.minimumBoxes ?? 4);
  const [fulfillment, setFulfillment] = useState<Fulfillment>(
    initialModel?.purchasingAccount.accountType === "DEALER" ? "PICKUP" : "STORAGE",
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("PAYMENTCO");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [commerceBusy, setCommerceBusy] = useState("");
  const quoteRequestId = useRef<string | null>(null);
  const authorizationRequestId = useRef<string | null>(null);
  const captureRequestId = useRef<string | null>(null);
  const exchangeTradeRequest = useRef<{ actionKey: string; id: string } | null>(null);
  const groupActionRequestIds = useRef(new Map<string, string>());
  const [notice, setNotice] = useState(
    initialModel ? accountReadyNotice(initialModel) : "Loading the persistent AmmoSync test account…",
  );
  const [search, setSearch] = useState("");

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [features, setFeatures] = useState<ReviewFeature[]>([]);
  const [feedback, setFeedback] = useState<ReviewFeedback[]>([]);
  const [feedbackKind, setFeedbackKind] = useState("IDEA");
  const [feedbackFeature, setFeedbackFeature] = useState("market-index");
  const [feedbackBody, setFeedbackBody] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const activePurchasingAccountId = model?.purchasingAccount.accountId ?? "";
  const orderIdForPolling = order && POLLED_ORDER_STATES.has(order.status) ? order.id : null;
  const exchangeTradeIdsForPolling = model?.exchange.trades
    .filter((trade) => trade.status === "PROCESSING")
    .map((trade) => trade.id)
    .sort()
    .join(",") ?? "";
  const initialModelLoad = useRef(loadModel);

  useEffect(() => {
    if (!initialModel) void initialModelLoad.current();
  }, [initialModel]);

  useEffect(() => {
    if (!reviewOpen || features.length > 0 || reviewLoading) return;
    void loadReview();
  }, [reviewOpen, features.length, reviewLoading]);

  useEffect(() => {
    if (!orderIdForPolling) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    const poll = async () => {
      if (cancelled) return;
      if (document.visibilityState === "hidden") {
        timer = setTimeout(poll, 2000);
        return;
      }
      try {
        const response = await fetch(`/api/orders/${orderIdForPolling}?accountId=${encodeURIComponent(activePurchasingAccountId)}`, { cache: "no-store" });
        const data = await response.json() as {
          order?: Order;
          workflow?: { nextAction?: "WAIT" | "CAPTURE" | "OPERATIONS" | "NONE"; commandStatus?: string } | null;
          message?: string;
        };
        if (!response.ok || !data.order) throw new Error(data.message ?? "Order status is temporarily unavailable.");
        if (!cancelled) {
          setOrder(data.order);
          if (data.workflow?.nextAction === "OPERATIONS" || data.order.status === "MANUAL_REVIEW") {
            setNotice("The order is secured in exact-lot escrow and has moved to Operations review. No payment or custody outcome is being guessed.");
          } else if (data.workflow?.nextAction === "CAPTURE" && data.order.status === "AUTHORIZED") {
            setNotice("Payment authorization is confirmed. The order is ready to request its exact warehouse hold.");
          } else if (POLLED_ORDER_STATES.has(data.order.status)) {
            setNotice("The order is still processing. Exact-lot escrow remains locked while provider evidence is pending.");
          }
        }
      } catch {
        if (!cancelled) setNotice("The order is still processing. Status will be checked again automatically.");
      }
      attempt += 1;
      if (!cancelled) {
        timer = setTimeout(poll, Math.min(30000, 2000 + attempt * 1000));
      }
    };
    timer = setTimeout(poll, 2000);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [activePurchasingAccountId, orderIdForPolling]);

  useEffect(() => {
    if (!exchangeTradeIdsForPolling) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    const tradeIds = exchangeTradeIdsForPolling.split(",");
    const poll = async () => {
      if (cancelled) return;
      if (document.visibilityState === "hidden") {
        timer = setTimeout(poll, 5000);
        return;
      }
      try {
        const results = await Promise.all(tradeIds.map(async (tradeId) => {
          const response = await fetch(`/api/exchange/trades/${tradeId}?accountId=${encodeURIComponent(activePurchasingAccountId)}`, { cache: "no-store" });
          const data = await response.json() as {
            trade?: ExchangeTrade;
            workflow?: { nextAction?: "WAIT" | "CAPTURE" | "OPERATIONS" | "NONE"; commandStatus?: string } | null;
            message?: string;
          };
          if (!response.ok || !data.trade) {
            throw new Error(data.message ?? "Exchange status is temporarily unavailable.");
          }
          return { trade: data.trade, workflow: data.workflow ?? null };
        }));
        if (!cancelled) {
          setModel((current) => current ? {
            ...current,
            exchange: {
              ...current.exchange,
              trades: current.exchange.trades.map((currentTrade) => (
                results.find((result) => result.trade.id === currentTrade.id)?.trade ?? currentTrade
              )),
            },
          } : current);
          if (results.some((result) => result.workflow?.nextAction === "OPERATIONS" || result.trade.status === "MANUAL_REVIEW")) {
            setNotice("The Exchange trade is in Operations review. Its exact lots remain locked in neutral escrow until evidence is reconciled.");
          } else if (results.some((result) => result.trade.status === "ALLOCATED" && result.workflow?.commandStatus === "SUCCEEDED")) {
            setNotice("Exchange payment and exact-lot custody are confirmed. The trade is allocated.");
          } else if (results.some((result) => result.trade.status === "FAILED_RELEASED" || result.trade.status === "CANCELLED")) {
            setNotice("The Exchange trade did not complete. Exact-lot escrow was released safely.");
          } else {
            setNotice("Exchange inventory remains in neutral escrow while provider evidence is pending.");
          }
          if (results.every((result) => result.trade.status !== "PROCESSING")) {
            exchangeTradeRequest.current = null;
            clearPersistedExchangeTradeRequest();
          }
        }
      } catch {
        if (!cancelled) setNotice("The Exchange trade is still processing. Status will be checked again automatically.");
      }
      attempt += 1;
      if (!cancelled) {
        timer = setTimeout(poll, Math.min(30000, 2000 + attempt * 1000));
      }
    };
    timer = setTimeout(poll, 2000);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [activePurchasingAccountId, exchangeTradeIdsForPolling]);

  async function loadModel(options: { quiet?: boolean; audience?: CommerceAudience | null } = {}) {
    if (!options.quiet) setModelLoading(true);
    setModelError("");
    try {
      const audience = options.audience ?? requestedAudience;
      const modelUrl = audience ? `/api/model?audience=${encodeURIComponent(audience)}` : "/api/model";
      const response = await fetch(modelUrl, { cache: "no-store" });
      const data = await response.json() as Model & { message?: string };
      if (!response.ok) throw new Error(data.message ?? "The functional model could not be loaded.");
      setModel(data);
      setRequestedAudience(data.purchasingAccount.accountType);
      if (data.purchasingAccount.accountType === "DEALER") {
        setFulfillment("PICKUP");
        setPaymentMethod("PAYMENTCO");
      }
      const nextProduct = data.products.find((product) => product.id === selectedProductId) ?? data.products[0];
      setSelectedProductId(nextProduct?.id ?? "");
      if (nextProduct) setQuantity((current) => offerQuantityIsValid(nextProduct, current) ? current : nextProduct.offer.minimumBoxes);
      setNotice(accountReadyNotice(data));
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The functional model could not be loaded.");
    } finally {
      setModelLoading(false);
    }
  }

  async function switchAudience(audience: CommerceAudience) {
    if (!model?.operator?.enabled || audience === model.purchasingAccount.accountType) return;
    resetExecutableState("Market changed. Request a fresh account-scoped quote.");
    setSelectedProductId("");
    setRequestedAudience(audience);
    await loadModel({ audience });
  }

  async function commitGroupBuy(campaignId: string, quantityBoxes: number) {
    const accountId = model?.purchasingAccount.accountId;
    if (!accountId || !model?.purchasingAccount.canTransact) {
      setModelError("A verified purchasing account is required to place a commitment.");
      return;
    }
    const actionKey = `commit:${campaignId}:${quantityBoxes}`;
    const clientRequestId = groupActionRequestIds.current.get(actionKey) ?? crypto.randomUUID();
    groupActionRequestIds.current.set(actionKey, clientRequestId);
    setGroupBusyId(campaignId);
    setModelError("");
    let completed = false;
    try {
      const response = await fetch(`/api/group-buys/${encodeURIComponent(campaignId)}/commitments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId, clientRequestId, quantityBoxes }),
      });
      const data = await response.json() as { campaign?: GroupBuyCampaign; message?: string };
      if (!response.ok || !data.campaign) throw new Error(data.message ?? "The commitment could not be saved.");
      setModel((current) => current ? {
        ...current,
        groupBuys: current.groupBuys.map((campaign) => campaign.id === data.campaign!.id ? data.campaign! : campaign),
      } : current);
      completed = true;
      setNotice(`${data.campaign.experienceLabel} commitment saved: ${quantityBoxes} boxes now count toward the quantity threshold. No funds, inventory, or order moved.`);
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The commitment could not be saved.");
    } finally {
      if (completed) groupActionRequestIds.current.delete(actionKey);
      setGroupBusyId("");
    }
  }

  async function withdrawGroupBuy(campaignId: string) {
    const accountId = model?.purchasingAccount.accountId;
    if (!accountId || !model?.purchasingAccount.canTransact) {
      setModelError("A verified purchasing account is required to change a commitment.");
      return;
    }
    const actionKey = `withdraw:${campaignId}`;
    const clientRequestId = groupActionRequestIds.current.get(actionKey) ?? crypto.randomUUID();
    groupActionRequestIds.current.set(actionKey, clientRequestId);
    setGroupBusyId(campaignId);
    setModelError("");
    let completed = false;
    try {
      const response = await fetch(`/api/group-buys/${encodeURIComponent(campaignId)}/commitments/withdraw`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId, clientRequestId }),
      });
      const data = await response.json() as { campaign?: GroupBuyCampaign; message?: string };
      if (!response.ok || !data.campaign) throw new Error(data.message ?? "The commitment could not be withdrawn.");
      setModel((current) => current ? {
        ...current,
        groupBuys: current.groupBuys.map((campaign) => campaign.id === data.campaign!.id ? data.campaign! : campaign),
      } : current);
      completed = true;
      setNotice(`${data.campaign.experienceLabel} commitment withdrawn. Its boxes no longer count toward the opening threshold.`);
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The commitment could not be withdrawn.");
    } finally {
      if (completed) groupActionRequestIds.current.delete(actionKey);
      setGroupBusyId("");
    }
  }

  async function addDemoGroupBuyCommitment(campaignId: string) {
    const accountId = model?.purchasingAccount.accountId;
    if (!accountId || !model?.purchasingAccount.canTransact || model.environment.mode !== "DEMO") return;
    const actionKey = `demo-commitment:${campaignId}`;
    const clientRequestId = groupActionRequestIds.current.get(actionKey) ?? crypto.randomUUID();
    groupActionRequestIds.current.set(actionKey, clientRequestId);
    setGroupBusyId(campaignId);
    setModelError("");
    let completed = false;
    try {
      const response = await fetch(`/api/group-buys/${encodeURIComponent(campaignId)}/demo-commitments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId, clientRequestId }),
      });
      const data = await response.json() as { campaign?: GroupBuyCampaign; quantityBoxes?: number; message?: string };
      if (!response.ok || !data.campaign) throw new Error(data.message ?? "The Demo participant could not be added.");
      setModel((current) => current ? {
        ...current,
        groupBuys: current.groupBuys.map((campaign) => campaign.id === data.campaign!.id ? data.campaign! : campaign),
      } : current);
      completed = true;
      setNotice(`Anonymous Demo demand added: ${Number(data.quantityBoxes ?? 0)} boxes. No stock, money, login, or order was created.`);
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The Demo participant could not be added.");
    } finally {
      if (completed) groupActionRequestIds.current.delete(actionKey);
      setGroupBusyId("");
    }
  }

  async function closeDemoGroupBuy(campaignId: string) {
    const accountId = model?.purchasingAccount.accountId;
    if (!accountId || !model?.purchasingAccount.canTransact || model.environment.mode !== "DEMO") return;
    const actionKey = `close:${campaignId}`;
    const clientRequestId = groupActionRequestIds.current.get(actionKey) ?? crypto.randomUUID();
    groupActionRequestIds.current.set(actionKey, clientRequestId);
    setGroupBusyId(campaignId);
    setModelError("");
    let completed = false;
    try {
      const response = await fetch(`/api/group-buys/${encodeURIComponent(campaignId)}/close`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accountId, clientRequestId }),
      });
      const data = await response.json() as { campaign?: GroupBuyCampaign; message?: string };
      if (!response.ok || !data.campaign) throw new Error(data.message ?? "The Demo Group Buy could not be closed.");
      setModel((current) => current ? {
        ...current,
        groupBuys: current.groupBuys.map((campaign) => campaign.id === data.campaign!.id ? data.campaign! : campaign),
      } : current);
      completed = true;
      setNotice(data.campaign.conversion?.status === "MANUAL_REVIEW"
        ? "Demo terms are locked, but recorded availability is below demand. Checkout remains blocked for stock review."
        : `Demo terms locked at ${formatMoney(data.campaign.conversion?.lockedUnitPricePerBoxCents ?? data.campaign.offerPricePerBoxCents)} per box. Your invitation is ready.`);
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The Demo Group Buy could not be closed.");
    } finally {
      if (completed) groupActionRequestIds.current.delete(actionKey);
      setGroupBusyId("");
    }
  }

  function openGroupBuyQuote(campaignId: string, nextQuote: GroupBuyQuote) {
    setSelectedProductId(nextQuote.productId);
    setQuantity(nextQuote.quantity);
    setFulfillment(nextQuote.fulfillment);
    setPaymentMethod(nextQuote.paymentMethod);
    setQuote(nextQuote);
    setOrder(null);
    quoteRequestId.current = null;
    authorizationRequestId.current = null;
    captureRequestId.current = null;
    setView("market");
    setNotice(`Signed Group Buy quote opened: ${nextQuote.quantity} boxes at ${formatMoney(nextQuote.unitPriceCents)} each. Continue through the standard AmmoSync checkout rail.`);
    groupActionRequestIds.current.delete(`open:${campaignId}`);
  }

  async function respondGroupBuy(
    campaignId: string,
    decision: "ACCEPT" | "DECLINE" | "CANCEL",
    selectedFulfillment?: "STORAGE" | "PICKUP",
  ) {
    const accountId = model?.purchasingAccount.accountId;
    if (!accountId || !model?.purchasingAccount.canTransact) {
      setModelError("A verified purchasing account is required to respond to confirmed Group Buy terms.");
      return;
    }
    const actionKey = `acceptance:${campaignId}:${decision}`;
    const clientRequestId = groupActionRequestIds.current.get(actionKey) ?? crypto.randomUUID();
    groupActionRequestIds.current.set(actionKey, clientRequestId);
    setGroupBusyId(campaignId);
    setModelError("");
    let completed = false;
    try {
      const currentCampaign = model.groupBuys.find((campaign) => campaign.id === campaignId);
      const acceptedQuantityBoxes = currentCampaign?.myAcceptance?.committedQuantityBoxes;
      const body = JSON.stringify({
        accountId,
        clientRequestId,
        decision,
        ...(decision === "ACCEPT" ? {
          acceptedQuantityBoxes,
          fulfillment: selectedFulfillment,
          paymentMethod: "PAYMENTCO",
        } : {}),
      });
      let terminalCampaign: GroupBuyCampaign | undefined;
      for (let attempt = 0; attempt < 16; attempt += 1) {
        const response = await fetch(`/api/group-buys/${encodeURIComponent(campaignId)}/acceptances`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
        });
        const data = await response.json() as {
          campaign?: GroupBuyCampaign;
          conversionPending?: boolean;
          message?: string;
        };
        if (!response.ok || !data.campaign) throw new Error(data.message ?? "The Group Buy response could not be saved.");
        terminalCampaign = data.campaign;
        setModel((current) => current ? {
          ...current,
          groupBuys: current.groupBuys.map((campaign) => campaign.id === data.campaign!.id ? data.campaign! : campaign),
        } : current);
        if (!data.conversionPending) {
          completed = true;
          break;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 250));
      }
      if (!completed) throw new Error("Your response is saved, but signed quote conversion is still pending. Retry to continue the same request safely.");
      if (decision === "ACCEPT" && terminalCampaign?.myAcceptance?.nextQuote) {
        openGroupBuyQuote(campaignId, terminalCampaign.myAcceptance.nextQuote);
      } else if (decision === "ACCEPT") {
        setNotice("Your confirmed response is saved. The signed checkout quote will appear when every participant response is final.");
      } else {
        setNotice(decision === "DECLINE"
          ? "Group Buy terms declined. No order or payment was created for your commitment."
          : "Group Buy acceptance cancelled before conversion. No order or payment was created.");
      }
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The Group Buy response could not be saved.");
    } finally {
      if (completed) groupActionRequestIds.current.delete(actionKey);
      setGroupBusyId("");
    }
  }

  async function loadReview() {
    setReviewLoading(true);
    setReviewError("");
    try {
      const response = await fetch("/api/review", { cache: "no-store" });
      const data = await response.json() as { features?: ReviewFeature[]; feedback?: ReviewFeedback[]; message?: string };
      if (!response.ok) throw new Error(data.message ?? "Team review could not be loaded.");
      setFeatures(data.features ?? []);
      setFeedback(data.feedback ?? []);
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : "Team review could not be loaded.");
    } finally {
      setReviewLoading(false);
    }
  }

  const selectedProduct = model?.products.find((product) => product.id === selectedProductId) ?? model?.products[0];
  const selectedOfferPriceCents = selectedProduct ? offerPriceForQuantity(selectedProduct, quantity) : 0;
  const horizon = selectedProduct?.outlook.horizons.find((item) => item.days === selectedHorizon);
  const filteredProducts = model?.products.filter((product) => {
    const haystack = [product.manufacturer, product.productName, product.caliber, product.specification, product.mpn].join(" ").toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  }) ?? [];
  const portfolioMarketCents = useMemo(
    () => model?.positions.reduce((total, position) => total + position.marketReferenceCents, 0) ?? 0,
    [model],
  );
  const portfolioCostCents = model?.positions.reduce((total, position) => total + position.totalCostCents, 0) ?? 0;
  const storeCreditBalanceCents = Number(model?.balances?.storeCreditAvailableCents ?? model?.balances?.storeCreditCents ?? 0);
  const activeBuybackStatuses = new Set(["REVIEW_PENDING", "OFFERED", "INSPECTION_PENDING", "PAYOUT_SCHEDULED"]);
  const activeBuybackCount = model?.buybacks.filter((item) => activeBuybackStatuses.has(item.status)).length ?? 0;
  const ownerResearchEnabled = Boolean(model?.operator?.enabled) && isPublicPreviewOwnerEmail(reviewer.email);
  const visiblePrimaryViews = primaryViews.filter((item) => (
    item === "operations" ? Boolean(model?.operator?.enabled) : item === "marketLab" ? ownerResearchEnabled : true
  ));
  const mobileViews = [
    "dashboard",
    "market",
    "exchange",
    "positions",
    "discover",
    ...(ownerResearchEnabled ? ["marketLab" as const] : []),
  ] satisfies View[];
  const dashboardDeals = (model?.products ?? []).slice(0, 3).map((product) => ({
    id: product.id,
    brand: product.manufacturer,
    productLine: product.productName,
    caliber: product.caliber,
    specification: product.specification,
    packSize: product.packSize,
    sku: product.mpn,
    priceCents: offerPriceForQuantity(product, product.offer.minimumBoxes),
    marketPriceCents: product.market.indexPriceCents,
    trendLabel: `${Math.abs(product.market.changePct).toFixed(1)}% demo market movement`,
    trendDirection: product.market.changePct > 0 ? "up" as const : product.market.changePct < 0 ? "down" as const : "steady" as const,
    inventoryLabel: product.offer.audience === "DEALER"
      ? `MOQ ${product.offer.minimumBoxes} boxes · ${product.offer.displayUnit}`
      : `${product.inventoryBoxes} demo boxes`,
  }));
  const dashboardActivity = (model?.activity ?? []).slice(0, 5).map((item) => ({
    id: item.id,
    title: item.category === "BUYBACK" ? "Buyback update" : item.category === "CUSTODY" ? "Stored inventory" : item.category === "PAYMENT" ? "Payment event" : `${item.category.slice(0, 1)}${item.category.slice(1).toLowerCase()} update`,
    detail: item.detail,
    timestamp: formatTime(item.createdAt),
    status: item.state,
  }));
  const dashboardVaultLots = (model?.positions ?? []).map((position) => ({
    id: position.productId,
    manufacturer: position.manufacturer,
    productName: position.productName,
    caliber: position.caliber,
    specification: position.specification,
    packSize: position.packSize,
    mpn: position.mpn,
    sealedBoxes: position.sealedBoxes,
    availableBoxes: position.availableForBuybackBoxes,
    reservedBoxes: position.reservedBoxes,
    marketReferenceCents: position.marketReferenceCents,
    status: position.status,
  }));
  const dashboardGroupBuys = (model?.groupBuys ?? []).map((campaign) => ({
    id: campaign.id,
    title: campaign.title,
    caliber: campaign.product.caliber,
    manufacturer: campaign.product.manufacturer,
    committedBoxes: campaign.committedBoxes,
    openingThresholdBoxes: campaign.openingThresholdBoxes,
    boxesRemaining: campaign.boxesRemaining,
    offerPricePerBoxCents: campaign.offerPricePerBoxCents,
    status: campaign.status,
    experienceLabel: campaign.experienceLabel,
  }));
  const dashboardQuoteRows = (model?.exchange?.listings ?? [])
    .filter((listing) => listing.status === "ACTIVE")
    .map((listing) => ({
      id: listing.id,
      side: "ask" as const,
      manufacturer: listing.manufacturer,
      productName: listing.productName,
      mpn: listing.mpn,
      caliber: listing.caliber,
      quantityBoxes: listing.quantityAvailable,
      unitPriceCents: listing.askUnitPriceCents,
      status: listing.status,
      ownedByMe: Boolean(listing.ownedByMe),
    }));
  const dashboardVerification = model?.purchasingAccount.operationsPreview
    ? {
        tone: "preview" as const,
        label: "Read-only preview",
        detail: "Operations preview can read the book. Identity-provider sandbox is not connected in this shell.",
      }
    : model?.purchasingAccount.canTransact
      ? {
          tone: "verified" as const,
          label: "Member active",
          detail: "Purchasing membership is active. This badge is not a live KYC result.",
        }
      : {
          tone: "pending" as const,
          label: "Verification needed",
          detail: "Membership is not transact-ready. Identity-provider sandbox wires next.",
        };

  function resetExecutableState(message = "Selection changed. Request a fresh server-issued quote.") {
    setQuote(null);
    setOrder(null);
    quoteRequestId.current = null;
    authorizationRequestId.current = null;
    captureRequestId.current = null;
    setNotice(message);
  }

  function selectProduct(productId: string) {
    setSelectedProductId(productId);
    const product = model?.products.find((item) => item.id === productId);
    if (product) setQuantity((current) => offerQuantityIsValid(product, current) ? current : product.offer.minimumBoxes);
    resetExecutableState("Exact SKU selected. The market reference remains informational until a server quote is issued.");
  }

  async function issueQuote() {
    if (!selectedProduct || !model?.purchasingAccount.accountId || !model.purchasingAccount.canTransact) {
      setModelError("This market is read-only until a verified purchasing account is selected.");
      return;
    }
    setCommerceBusy("quote");
    setModelError("");
    try {
      const response = await fetch("/api/quotes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: model.purchasingAccount.accountId,
          offerId: selectedProduct.offer.id,
          clientRequestId: quoteRequestId.current ??= crypto.randomUUID(),
          productId: selectedProduct.id,
          quantity,
          fulfillment,
        }),
      });
      const data = await response.json() as { quote?: Quote; message?: string };
      if (!response.ok || !data.quote) throw new Error(data.message ?? "The quote could not be issued.");
      setQuote(data.quote);
      setOrder(null);
      setNotice("Executable test quote issued for 10 minutes. Its price came from server policy—not the market forecast.");
      await loadModel({ quiet: true });
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The quote could not be issued.");
    } finally {
      setCommerceBusy("");
    }
  }

  async function authorizeOrder() {
    if (!quote) return;
    setCommerceBusy("authorize");
    setModelError("");
    try {
      const clientRequestId = authorizationRequestId.current ??= crypto.randomUUID();
      const response = await fetch("/api/orders/authorize", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: model?.purchasingAccount.accountId,
          clientRequestId,
          quoteId: quote.id,
          paymentMethod: quote.source === "GROUP_BUY" ? "PAYMENTCO" : paymentMethod,
        }),
      });
      const data = await response.json() as { order?: Order; message?: string };
      if (!response.ok || !data.order) throw new Error(data.message ?? "The simulated authorization could not be completed.");
      setOrder(data.order);
      setNotice(data.order.status === "PAYMENT_AUTHORIZATION_PENDING"
        ? "Exact verified lots are escrowed. Payment authorization is pending and no success has been assumed."
        : paymentMethod === "AMMOSYNC_CREDIT"
          ? "AmmoSync Credit passed the authorization check. The wallet-ledger debit posts only when inventory capture succeeds."
          : `PaymentCo simulation authorized ${model?.merchant.legalName ?? "the signed quote merchant"}. No card details were requested or stored.`);
      await loadModel({ quiet: true });
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The simulated authorization could not be completed.");
    } finally {
      setCommerceBusy("");
    }
  }

  async function captureOrder() {
    if (!order) return;
    setCommerceBusy("capture");
    setModelError("");
    try {
      const clientRequestId = captureRequestId.current ??= crypto.randomUUID();
      const response = await fetch("/api/orders/" + order.id + "/capture", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: model?.purchasingAccount.accountId,
          clientRequestId,
        }),
      });
      const data = await response.json() as {
        order?: Order;
        workflow?: { nextAction?: "WAIT" | "CAPTURE" | "OPERATIONS" | "NONE" } | null;
        message?: string;
      };
      if (!response.ok || !data.order) throw new Error(data.message ?? "The order could not be advanced.");
      setOrder(data.order);
      setNotice(data.workflow?.nextAction === "OPERATIONS"
        ? "The warehouse-hold workflow needs Operations review. Exact-lot escrow remains retained and no capture is being assumed."
        : data.order.status === "WAREHOUSE_HOLD_PENDING"
          ? "Warehouse hold requested. Exact-lot escrow remains retained while warehouse evidence is pending; payment has not been captured."
          : data.order.status === "ALLOCATED"
            ? "Simulated capture completed and the sealed boxes now persist in custody."
            : data.order.status === "PICKUP_RESERVED"
              ? "Simulated capture completed and the pickup quantity is reserved."
              : "The order status changed and will be checked again automatically.");
      await loadModel({ quiet: true });
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The order could not be advanced.");
    } finally {
      setCommerceBusy("");
    }
  }

  async function requestBuyback(position: Position, intent: "BUYBACK" | "TRADE" = "BUYBACK") {
    const buybackQuantity = Math.min(2, Math.max(0, position.availableForBuybackBoxes));
    if (buybackQuantity < 1) {
      setModelError("All sealed boxes in this position are already reserved by active buyback offers.");
      return;
    }
    setCommerceBusy("buyback-" + position.productId);
    setModelError("");
    try {
      const response = await fetch("/api/buybacks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: model?.purchasingAccount.accountId,
          clientRequestId: crypto.randomUUID(),
          productId: position.productId,
          quantity: buybackQuantity,
        }),
      });
      const data = await response.json() as { buyback?: Buyback; message?: string };
      if (!response.ok || !data.buyback) throw new Error(data.message ?? "The buyback request could not be created.");
      setNotice(intent === "TRADE"
        ? "Trade request created on the same controlled buyback rail. After the firm offer and inspection, choose AmmoSync Credit and apply it to replacement inventory."
        : "Buyback request persisted and is waiting in the Four Peaks internal Operations queue.");
      await loadModel({ quiet: true });
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The buyback request could not be created.");
    } finally {
      setCommerceBusy("");
    }
  }

  async function buyExchangeListing(listingId: string, exchangeQuantity: number) {
    setCommerceBusy(`exchange-buy-${listingId}`);
    setModelError("");
    try {
      const selectedExchangeListing = model?.exchange.listings.find((listing) => listing.id === listingId);
      const privateSandboxTrade = Boolean(selectedExchangeListing?.privateTradeEligible);
      const actionKey = `${listingId}:${exchangeQuantity}`;
      if (exchangeTradeRequest.current?.actionKey !== actionKey) {
        const persisted = readPersistedExchangeTradeRequest();
        exchangeTradeRequest.current = persisted?.actionKey === actionKey
          ? persisted
          : { actionKey, id: crypto.randomUUID() };
        persistExchangeTradeRequest(exchangeTradeRequest.current);
      }
      const response = await fetch("/api/exchange/trades", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: model?.purchasingAccount.accountId,
          clientRequestId: exchangeTradeRequest.current.id,
          listingId,
          quantity: exchangeQuantity,
          stateCode: model?.exchange.pilotStateCode ?? "AZ",
          ...(privateSandboxTrade ? { sandboxMode: "PRIVATE_MULTI_USER" } : {}),
        }),
      });
      const data = await response.json() as {
        trade?: { id: string; quantity: number; commissionCents: number; status?: string };
        sandbox?: { mode?: string; state?: string } | null;
        message?: string;
      };
      if (!response.ok || !data.trade) throw new Error(data.message ?? "The Exchange trade could not be completed.");
      const finalState = data.sandbox?.state ?? data.trade.status ?? "PROCESSING";
      if (finalState !== "PROCESSING" && finalState !== "FUNDS_HELD_VERIFICATION_PENDING") {
        exchangeTradeRequest.current = null;
        clearPersistedExchangeTradeRequest();
      }
      setNotice(finalState === "SETTLED" || finalState === "ALLOCATED"
        ? privateSandboxTrade
          ? `Private trade complete: automated checks passed and ${data.trade.quantity} Vault Verified boxes moved into this account's custody ledger. Both parties received separate receipts; no identities or real funds were exchanged.`
          : `Verified purchase complete: ${data.trade.quantity} Vault Verified boxes moved into this account's simulated custody ledger.`
        : `The automated safeguard held this private trade in neutral custody. No ownership transfer occurred; Operations sees only the recorded exception.`);
      await loadModel({ quiet: true });
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The Exchange trade could not be completed.");
    } finally {
      setCommerceBusy("");
    }
  }

  async function createExchangeListing(productId: string, exchangeQuantity: number, askUnitPriceCents: number) {
    setCommerceBusy(`exchange-list-${productId}`);
    setModelError("");
    try {
      const response = await fetch("/api/exchange/listings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: model?.purchasingAccount.accountId,
          clientRequestId: crypto.randomUUID(),
          productId,
          quantity: exchangeQuantity,
          askUnitPriceCents,
          stateCode: model?.exchange.pilotStateCode ?? "AZ",
        }),
      });
      const data = await response.json() as { listing?: { quantityListed: number }; message?: string };
      if (!response.ok || !data.listing) throw new Error(data.message ?? "The Vault Exchange listing could not be created.");
      setNotice(`${data.listing.quantityListed} sealed boxes are now reserved in a Vault Verified Exchange listing. Buybacks cannot use the same units.`);
      await loadModel({ quiet: true });
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The Vault Exchange listing could not be created.");
    } finally {
      setCommerceBusy("");
    }
  }

  async function cancelExchangeListing(listingId: string) {
    setCommerceBusy(`exchange-cancel-${listingId}`);
    setModelError("");
    try {
      const response = await fetch(`/api/exchange/listings/${listingId}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: model?.purchasingAccount.accountId,
          clientRequestId: crypto.randomUUID(),
        }),
      });
      const data = await response.json() as { listing?: { status: string }; message?: string };
      if (!response.ok || !data.listing) throw new Error(data.message ?? "The Exchange listing could not be cancelled.");
      setNotice("Exchange listing cancelled. Its unsold boxes are available again for buyback or a new listing.");
      await loadModel({ quiet: true });
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The Exchange listing could not be cancelled.");
    } finally {
      setCommerceBusy("");
    }
  }

  async function submitDealerConsignment(productId: string, exchangeQuantity: number, askUnitPriceCents: number) {
    setCommerceBusy("exchange-consignment");
    setModelError("");
    try {
      const response = await fetch("/api/exchange/consignments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: model?.purchasingAccount.accountId,
          clientRequestId: crypto.randomUUID(),
          productId,
          quantity: exchangeQuantity,
          askUnitPriceCents,
          stateCode: model?.exchange.pilotStateCode ?? "AZ",
        }),
      });
      const data = await response.json() as { consignment?: { quantity: number }; message?: string };
      if (!response.ok || !data.consignment) throw new Error(data.message ?? "The dealer intake could not be submitted.");
      setNotice(`Dealer intake persisted for ${data.consignment.quantity} sealed boxes. It is not tradeable until Four Peaks records receipt and inspection.`);
      await loadModel({ quiet: true });
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The dealer intake could not be submitted.");
    } finally {
      setCommerceBusy("");
    }
  }

  async function approveDealerConsignment(consignmentId: string) {
    setCommerceBusy(`exchange-approve-${consignmentId}`);
    setModelError("");
    try {
      const response = await fetch(`/api/exchange/consignments/${consignmentId}/approve`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: model?.purchasingAccount.accountId,
          clientRequestId: crypto.randomUUID(),
          inspectionConfirmed: true,
          note: "Factory-sealed inventory received and inspected in the Four Peaks controlled demo workflow.",
        }),
      });
      const data = await response.json() as { listing?: { quantityAvailable?: number }; message?: string };
      if (!response.ok || !data.listing) throw new Error(data.message ?? "The dealer consignment could not be approved.");
      setNotice("Four Peaks inspection recorded. The dealer stock now has a Vault Verified listing and is visible in the Exchange.");
      await loadModel({ quiet: true });
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The dealer consignment could not be approved.");
    } finally {
      setCommerceBusy("");
    }
  }

  async function resolveExchangeException(tradeId: string) {
    setCommerceBusy(`exchange-exception-${tradeId}`);
    setModelError("");
    try {
      const response = await fetch(`/api/exchange/trades/${tradeId}/verification`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          accountId: model?.purchasingAccount.accountId,
          clientRequestId: crypto.randomUUID(),
          outcome: "RELEASE_EXCEPTION",
          note: "System-recorded exception reviewed; verified escrow returned without an ownership transfer.",
        }),
      });
      const data = await response.json() as { sandbox?: { state?: string }; message?: string };
      if (!response.ok || data.sandbox?.state !== "FAILED_RELEASED") {
        throw new Error(data.message ?? "The system-recorded Exchange exception could not be resolved safely.");
      }
      setNotice("System-recorded exception resolved. The simulated hold was released and verified inventory returned to the listing.");
      await loadModel({ quiet: true });
    } catch (error) {
      setModelError(error instanceof Error ? error.message : "The Exchange exception could not be resolved.");
    } finally {
      setCommerceBusy("");
    }
  }

  async function advanceBuyback(
    buyback: Buyback,
    action: "offer" | "accept-credit" | "accept-cash" | "inspection" | "release" | "reject" | "cancel",
    reason?: string,
  ) {
    const endpointAction = action === "accept-credit" || action === "accept-cash" ? "accept" : action;
    const body: Record<string, unknown> = {
      accountId: model?.purchasingAccount.accountId,
      clientRequestId: crypto.randomUUID(),
    };
    if (action === "offer") body.note = "Four Peaks test review approved against the latest exact-SKU reference.";
    if (action === "accept-credit") body.settlementMethod = "AMMOSYNC_CREDIT";
    if (action === "accept-cash") body.settlementMethod = "CASH_PAYOUT";
    if (action === "reject") body.reason = reason;
    if (action === "inspection") {
      body.approved = true;
      body.note = "Sealed custody units verified in the Four Peaks test workflow.";
    }
    setCommerceBusy(`${action}-${buyback.id}`);
    setModelError("");
    try {
      const response = await fetch(`/api/buybacks/${buyback.id}/${endpointAction}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json() as { buyback?: Buyback; message?: string };
      if (!response.ok || !data.buyback) throw new Error(data.message ?? "The buyback workflow could not be advanced.");
      const message = action === "offer"
        ? "Four Peaks issued a firm 24-hour test offer. The customer can now choose immediate AmmoSync Credit or the cash payout schedule."
        : action === "accept-credit"
          ? "Offer accepted for AmmoSync Credit. Operations must now confirm the sealed-unit inspection before credit is posted."
          : action === "accept-cash"
            ? "Offer accepted for cash. Operations must confirm inspection before the 14-day payout event is scheduled."
            : action === "inspection"
              ? data.buyback.status === "SETTLED"
                ? "Inspection approved, custody released once, and AmmoSync Credit posted to the test wallet."
                : "Inspection approved, custody released once, and the simulated cash payout entered the 14-day pending balance."
              : action === "release"
                ? "Scheduled cash moved from pending to available-to-withdraw in simulation. No real funds moved."
                : action === "reject"
                  ? "Four Peaks declined the request with a recorded reason and released the reserved boxes."
                  : "Buyback cancelled and the reserved boxes returned to the available stored position.";
      setNotice(message);
      await loadModel({ quiet: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : "The buyback workflow could not be advanced.";
      await loadModel({ quiet: true });
      setModelError(message);
    } finally {
      setCommerceBusy("");
    }
  }

  function openCommercialModule(module: CommercialModuleId, message?: string) {
    setCommercialModule(module);
    setView("discover");
    if (message) setNotice(message);
  }

  function openDeal(productId: string) {
    selectProduct(productId);
    setView("market");
    setNotice("Hot Deal selected. Request a server-issued quote to make the demo price executable.");
  }

  function startGuidedTest() {
    setView("market");
    setSelectedProductId("federal-ae9ap");
    setQuantity(4);
    setFulfillment(model?.purchasingAccount.accountType === "DEALER" ? "PICKUP" : "STORAGE");
    setPaymentMethod("PAYMENTCO");
    setSelectedHorizon(30);
    setQuote(null);
    setOrder(null);
    quoteRequestId.current = null;
    authorizationRequestId.current = null;
    captureRequestId.current = null;
    setNotice("TC-E2E-001 started: inspect the 30-day outlook, then issue the four-box storage quote.");
  }

  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (feedbackBody.trim().length < 3) return;
    setSubmittingFeedback(true);
    setReviewError("");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientRequestId: crypto.randomUUID(),
          contextKey: view === "positions" ? "stored-positions" : view,
          featureId: feedbackFeature,
          kind: feedbackKind,
          body: feedbackBody.trim(),
        }),
      });
      const data = await response.json() as { feedback?: ReviewFeedback; message?: string };
      if (!response.ok || !data.feedback) throw new Error(data.message ?? "Feedback could not be saved.");
      setFeedback((current) => [{ ...data.feedback!, displayName: reviewer.displayName }, ...current]);
      setFeedbackBody("");
      setNotice("Your feedback was added to the shared team review workspace.");
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : "Feedback could not be saved.");
    } finally {
      setSubmittingFeedback(false);
    }
  }

  async function updateVote(feature: ReviewFeature) {
    const active = !feature.votedByMe;
    setReviewError("");
    try {
      const response = await fetch("/api/features/" + feature.id + "/vote", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ active }),
      });
      const data = await response.json() as { voteCount?: number; message?: string };
      if (!response.ok) throw new Error(data.message ?? "Vote could not be saved.");
      setFeatures((current) => current.map((item) => item.id === feature.id
        ? { ...item, votedByMe: active, voteCount: Number(data.voteCount ?? item.voteCount) }
        : item));
    } catch (error) {
      setReviewError(error instanceof Error ? error.message : "Vote could not be saved.");
    }
  }

  const orderComplete = order?.status === "ALLOCATED" || order?.status === "PICKUP_RESERVED";
  const orderPending = Boolean(order && POLLED_ORDER_STATES.has(order.status));
  const latestBuyback = model?.buybacks[0];
  const testSteps = [
    { label: "Market + AI outlook loaded", done: Boolean(model?.products.length) },
    { label: "Executable quote issued", done: Boolean(quote) },
    { label: "Payment or AmmoSync Credit event recorded", done: Boolean(order) },
    { label: "Capture + allocation persisted", done: Boolean(orderComplete) },
    { label: "Reloaded state journalled", done: Boolean(orderComplete && order && model?.recentOrders.some((item) => item.id === order.id)) },
    { label: "Buyback request entered Operations", done: Boolean(latestBuyback) },
    { label: "Firm buyback offer issued", done: Boolean(latestBuyback && ["OFFERED", "INSPECTION_PENDING", "PAYOUT_SCHEDULED", "SETTLED"].includes(latestBuyback.status)) },
    { label: "Customer settlement choice recorded", done: Boolean(latestBuyback && ["INSPECTION_PENDING", "PAYOUT_SCHEDULED", "SETTLED"].includes(latestBuyback.status)) },
    { label: "Inspection released custody once", done: Boolean(latestBuyback && ["PAYOUT_SCHEDULED", "SETTLED"].includes(latestBuyback.status)) },
    { label: "Wallet or cash ledger posted", done: Boolean(latestBuyback?.settlementStatus) },
  ];

  if (modelLoading) {
    return <div className="loading-screen"><AmmoSyncMark /><span>Opening persistent test environment…</span></div>;
  }

  if (!model || !selectedProduct || !horizon) {
    return (
      <div className="loading-screen error-screen">
        <AmmoSyncMark />
        <strong>{modelError || "The model is unavailable."}</strong>
        <button onClick={() => void loadModel()}>Retry</button>
      </div>
    );
  }

  const ticketAction = !model.purchasingAccount.canTransact
    ? null
    : !quote
    ? issueQuote
    : !order
      ? authorizeOrder
      : order.status === "AUTHORIZED"
        ? captureOrder
        : null;
  const ticketLabel = !model.purchasingAccount.canTransact
    ? "Read-only market preview"
    : !quote
    ? "Issue executable test quote"
    : !order
      ? paymentMethod === "AMMOSYNC_CREDIT" ? "Use AmmoSync Credit" : "Authorize through PaymentCo"
      : order.status === "AUTHORIZED"
        ? order.runtimeMode === "DEMO" ? "Capture & allocate" : "Request warehouse hold"
        : orderPending
          ? "Provider evidence pending"
          : order.status === "MANUAL_REVIEW"
            ? "Operations review required"
            : orderComplete
              ? "Allocation persisted"
              : "Order closed";

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand-link" onClick={() => setView("dashboard")}><AmmoSyncMark /></button>
        <nav className="main-nav" aria-label="Working model sections">
          {visiblePrimaryViews.map((item) => (
            <button key={item} className={view === item ? "active" : ""} onClick={() => { if (item === "discover") setCommercialModule("groups"); setView(item); }}>
              {item === "discover" ? (model.purchasingAccount.accountType === "DEALER" ? "Dealer Pool" : "Community Buy") : viewLabel(item)}
            </button>
          ))}
          <Link href="/dealer-map">Dealer map</Link>
          <Link href="/tervory">Tervory</Link>
        </nav>
        <div className="topbar-tools">
          {model.operator?.enabled && (
            <div className="audience-switch" role="group" aria-label="Operations market preview">
              {(["CONSUMER", "DEALER"] as CommerceAudience[]).map((audience) => <button type="button" className={model.purchasingAccount.accountType === audience ? "active" : ""} disabled={modelLoading} onClick={() => void switchAudience(audience)} key={audience}>{audience === "DEALER" ? "Dealer" : "Consumer"}</button>)}
            </div>
          )}
          <button className="review-button" onClick={() => setReviewOpen(true)}>
            <span>{feedback.length || ""}</span> Review model
          </button>
          <button className="reviewer-chip" title={reviewer.email} onClick={() => setView("account")}>
            <span>{reviewer.displayName.slice(0, 1).toUpperCase()}</span>
            <div><strong>{reviewer.displayName}</strong><small>{model.purchasingAccount.operationsPreview ? "Read-only market preview" : `${model.purchasingAccount.accountType === "DEALER" ? "Verified dealer" : "Verified consumer"} account`}</small></div>
          </button>
        </div>
      </header>

      <div className="prototype-bar" id="top">
        <span><i /> Functional test environment</span>
        <span>{view === "intelligence"
            ? "Real Norma identities · Evidence-gated market history"
            : view === "exchange"
              ? "AZ private pilot · Automated custody checks · 3% merchandise-only commission"
            : "Shop-first demo · Simulated external connectors · Persistent D1 state"}</span>
        <span>{model.merchant.legalName} · Merchant 0001</span>
      </div>

      {modelError && (
        <div className="model-error" role="alert">
          <span>{modelError}</span><button onClick={() => setModelError("")}>Dismiss</button>
        </div>
      )}

      <main>
        {view === "dashboard" && (
          <CustomerDashboard
            audience={model.purchasingAccount.accountType}
            accountDisplayName={model.purchasingAccount.accountDisplayName}
            customerName={reviewer.displayName}
            accountEmail={reviewer.email}
            storedMarketCents={portfolioMarketCents}
            storeCreditCents={storeCreditBalanceCents}
            cashPendingCents={Number(model.balances?.cashPendingCents ?? 0)}
            cashAvailableCents={Number(model.balances?.cashAvailableCents ?? 0)}
            activeBuybacks={activeBuybackCount}
            hotDeals={dashboardDeals}
            recentActivity={dashboardActivity}
            vaultLots={dashboardVaultLots}
            groupBuys={dashboardGroupBuys}
            quoteRows={dashboardQuoteRows}
            verification={dashboardVerification}
            environmentMode={model.environment.mode}
            variant="embedded"
            deskLinks={{
              vault: { onClick: () => setView("positions") },
              groups: { onClick: () => openCommercialModule("groups", `${model.purchasingAccount.accountType === "DEALER" ? "Dealer Pool" : "Community Buy"} opened with persistent quantity thresholds.`) },
              trade: { onClick: () => setView("exchange") },
              account: { onClick: () => setView("account") },
              buy: { onClick: () => setView("market") },
              range: { onClick: () => openCommercialModule("range", "RangeSync opened: allocate stored boxes to a participating range and plan delivery ahead of the visit.") },
            }}
            onShop={() => setView("market")}
            onStored={() => setView("positions")}
            onAccount={() => setView("account")}
            onActivity={() => setView("activity")}
            onIntelligence={() => setView("intelligence")}
            onHotDeal={openDeal}
            onRange={() => openCommercialModule("range", "RangeSync opened: allocate stored boxes to a participating range and plan delivery ahead of the visit.")}
            onGroupBuy={() => openCommercialModule("groups", `${model.purchasingAccount.accountType === "DEALER" ? "Dealer Pool" : "Community Buy"} opened with persistent quantity thresholds.`)}
          />
        )}

        {view === "intelligence" && (
          <Suspense fallback={<DeferredViewFallback />}>
            <NormaIntelligence onOpenCommerce={() => setView("market")} />
          </Suspense>
        )}

        {view === "discover" && (
          <section className="workspace-view commercial-workspace">
            <Suspense fallback={<DeferredViewFallback />}><CommercialModules
              activeModule={commercialModule}
              onModuleChange={setCommercialModule}
              audience={model.purchasingAccount.accountType}
              accountDisplayName={model.purchasingAccount.accountDisplayName}
              canTransact={model.purchasingAccount.canTransact}
              operationsPreview={model.purchasingAccount.operationsPreview}
              environmentMode={model.environment.mode}
              campaigns={model.groupBuys}
              groupBusyId={groupBusyId}
              onCommitGroupBuy={commitGroupBuy}
               onWithdrawGroupBuy={withdrawGroupBuy}
               onAddDemoGroupBuyCommitment={addDemoGroupBuyCommitment}
               onCloseDemoGroupBuy={closeDemoGroupBuy}
               onRespondGroupBuy={respondGroupBuy}
              onOpenGroupBuyQuote={openGroupBuyQuote}
              onCreateOrder={(catalogResultId) => {
                if (catalogResultId === "demo-norma-124" && model.products.some((product) => product.id === "norma-620340050")) {
                  openDeal("norma-620340050");
                  return;
                }
                setView("market");
                setNotice("Supplier-stock result selected. The live integration will reserve supply before issuing an executable AmmoSync quote.");
              }}
              onRequestSourcing={(query) => setNotice(`Sourcing request staged for ${query || "the unmatched product"}. Operations would compare connected distributor and manufacturer feeds.`)}
              onAllocateToRange={() => setNotice("Range allocation staged. The live connector must confirm the range, delivery window and recipient before custody changes.")}
              onViewTestedReview={() => setNotice("AmmoSync Tested uses exact SKU, lot and disclosed methodology; this scorecard remains illustrative until physical testing begins.")}
            /></Suspense>
          </section>
        )}

        {view === "account" && (
          <Suspense fallback={<DeferredViewFallback />}><AccountWallet
            customerName={reviewer.displayName}
            email={reviewer.email}
            storeCreditCents={storeCreditBalanceCents}
            cashPendingCents={Number(model.balances?.cashPendingCents ?? 0)}
            cashAvailableCents={Number(model.balances?.cashAvailableCents ?? 0)}
            payoutDelayDays={14}
            ledgerEntries={model.valueLedger ?? []}
            recentOrder={model.recentOrders[0] ? {
              ...model.recentOrders[0],
              productName: model.products.find((product) => product.id === model.recentOrders[0].productId)?.productName,
            } : null}
            onShop={() => setView("market")}
            onWithdraw={() => setNotice("Withdrawal is a demonstrated future action. No real payout rail or card program is connected in this environment.")}
          /></Suspense>
        )}

        {view === "exchange" && (
          <Suspense fallback={<DeferredViewFallback />}><VaultExchange
            exchange={model.exchange}
            products={model.products}
            positions={model.positions}
            operatorEnabled={Boolean(model.operator?.enabled)}
            audience={model.purchasingAccount.accountType}
            accountDisplayName={model.purchasingAccount.accountDisplayName}
            canTransact={model.purchasingAccount.canTransact}
            busy={commerceBusy}
            prefillProductId={model.positions.some((position) => position.productId === selectedProductId) ? selectedProductId : undefined}
            onBuy={buyExchangeListing}
            onCreateListing={createExchangeListing}
            onCancelListing={cancelExchangeListing}
            onSubmitConsignment={submitDealerConsignment}
            onApproveConsignment={approveDealerConsignment}
            onResolveException={resolveExchangeException}
          /></Suspense>
        )}

        {view === "market" && (
          <div className="market-layout">
            <section className="market-main">
              <div className="hero">
                <div>
                  <p className="eyebrow">Monitored-market architecture · seeded evidence</p>
                  <h1>Your ammunition,<br /><em>synced to what comes next.</em></h1>
                  <p className="hero-copy">
                    Compare exact sealed products, inspect explainable shortage signals, and move from an informational market reference to a server-issued test quote.
                  </p>
                </div>
                <div className="hero-index">
                  <div className="index-heading"><span>AMMOSYNC INDEX</span><b>INFORMATIONAL</b></div>
                  <strong>{formatMoney(selectedProduct.market.indexPriceCents)}</strong>
                  <span className="positive">▲ {selectedProduct.market.changePct.toFixed(1)}%</span>
                  <svg viewBox="0 0 320 92" role="img" aria-label="Seeded seven-day index trend">
                    <path className="area" d="M0 78 C35 72 55 76 88 63 S145 70 177 49 S234 55 262 30 S292 35 320 12 L320 92 L0 92Z" />
                    <path className="line" d="M0 78 C35 72 55 76 88 63 S145 70 177 49 S234 55 262 30 S292 35 320 12" />
                  </svg>
                  <div className="index-meta">
                    <span>{selectedProduct.market.confidencePct}/100 confidence</span>
                    <span>{selectedProduct.market.eligibleSourceCount} eligible sources</span>
                  </div>
                  <small className="data-label">SEEDED DEMO SIGNALS · {selectedProduct.market.methodVersion}</small>
                </div>
              </div>

              <section className="outlook-card" aria-labelledby="outlook-title">
                <div className="outlook-heading">
                  <div>
                    <p className="eyebrow">AmmoSync Market Outlook</p>
                    <h2 id="outlook-title">Shortage risk, explained.</h2>
                  </div>
                  <div className="horizon-tabs" aria-label="Forecast horizon">
                    {([7, 30, 90] as HorizonDays[]).map((days) => (
                      <button key={days} className={selectedHorizon === days ? "active" : ""} onClick={() => setSelectedHorizon(days)}>
                        {days}D
                      </button>
                    ))}
                  </div>
                </div>
                <div className="outlook-grid">
                  <div className="forecast-price">
                    <small>EXPECTED REFERENCE</small>
                    <strong>{formatMoney(horizon.expectedCents)}</strong>
                    <span>80% range {formatMoney(horizon.lowCents)}–{formatMoney(horizon.highCents)}</span>
                  </div>
                  <div className={"risk-gauge risk-" + (horizon.shortageProbabilityPct >= 40 ? "high" : horizon.shortageProbabilityPct >= 20 ? "watch" : "low")}>
                    <small>TIGHT-SUPPLY PROBABILITY</small>
                    <strong>{horizon.shortageProbabilityPct}%</strong>
                    <span>{horizon.confidencePct}% forecast confidence</span>
                  </div>
                  <div className="forecast-brief">
                    <small>AI MARKET BRIEF</small>
                    <p>{selectedProduct.outlook.narrative}</p>
                  </div>
                </div>
                <div className="driver-list">
                  {selectedProduct.outlook.drivers.map((driver) => (
                    <article key={driver.label}>
                      <span className={"driver-arrow " + driver.direction.toLowerCase()}>
                        {driver.direction === "UP" ? "↑" : driver.direction === "DOWN" ? "↓" : "→"}
                      </span>
                      <div><strong>{driver.label}</strong><small>{driver.evidence}</small></div>
                    </article>
                  ))}
                </div>
                <footer className="forecast-footer">
                  <span>Numeric model: {selectedProduct.outlook.modelVersion}</span>
                  <span>AI explains supplied values; it does not set prices</span>
                  <span>Tight supply: &lt;35% weighted in-stock or &lt;5 sellers for 3 days</span>
                  <span>Market intelligence only—not a guarantee or recommendation</span>
                </footer>
              </section>

              <div className="section-heading">
                <div><p className="eyebrow">Exact catalogue</p><h2>Trade the product—not the description.</h2></div>
                <label className="search-box"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search catalogue" placeholder="Search MPN, calibre or manufacturer" /></label>
              </div>

              <div className="sku-grid">
                {filteredProducts.map((product) => {
                  const selected = selectedProduct.id === product.id;
                  const risk30 = product.outlook.horizons.find((item) => item.days === 30)?.shortageProbabilityPct ?? 0;
                  return (
                    <button key={product.id} className={"sku-card " + (selected ? "selected" : "")} onClick={() => selectProduct(product.id)} aria-pressed={selected}>
                      <div className={"sku-visual " + product.tone}><span>{product.caliber}</span><strong>{product.packSize}</strong><small>ROUNDS</small></div>
                      <div className="sku-content">
                        <div className="sku-maker"><span>{product.manufacturer}</span><small>MPN {product.mpn}</small></div>
                        <h3>{product.productName}</h3><p>{product.specification} · {product.packSize} round sealed box</p>
                        <div className="sku-pricing">
                          <div><small>{product.offer.audience === "DEALER" ? "DEALER PRICE / BOX" : "EXECUTABLE OFFER BASIS"}</small><strong>{formatMoney(offerPriceForQuantity(product, product.offer.minimumBoxes))}{product.offer.audience === "DEALER" ? " / box" : ""}</strong></div>
                          <div><small>MARKET REFERENCE</small><b>{formatMoney(product.market.indexPriceCents)}</b></div>
                        </div>
                        <div className="sku-footer"><span>{product.offer.audience === "DEALER" ? `MOQ ${product.offer.minimumBoxes} boxes · ${product.offer.leadTimeSummary}` : `${product.inventoryBoxes} test-inventory boxes`}</span><b>{risk30}% 30D tight-supply risk</b></div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <section className="method-card">
                <div><p className="eyebrow">Forecast discipline</p><h2>Evidence first. AI second.</h2></div>
                <div className="method-steps">
                  <span><b>01</b>Match exact manufacturer part number and sealed pack</span>
                  <span><b>02</b>Forecast price ranges and supply risk numerically</span>
                  <span><b>03</b>Use AI only to explain verified model outputs</span>
                </div>
              </section>
            </section>

            <aside className="trade-ticket" aria-label="Functional test order ticket">
              <div className="ticket-title"><div><p className="eyebrow">Server order ticket</p><h2>{selectedProduct.mpn}</h2></div><span className="status-dot">TEST</span></div>
              <div className="ticket-product"><strong>{selectedProduct.manufacturer} {selectedProduct.productName}</strong><span>{selectedProduct.caliber} · {selectedProduct.specification}</span></div>
              <div className="boundary-callout"><b>REFERENCE ≠ QUOTE</b><span>The outlook cannot authorize a transaction. Only this server-issued, expiring quote is executable.</span></div>
              <div className="ticket-field">
                <label>{selectedProduct.offer.audience === "DEALER" ? "Dealer order quantity · boxes" : "Sealed boxes"}</label>
                <div className="stepper">
                  <button disabled={quote?.termsLocked === true} onClick={() => { setQuantity(Math.max(selectedProduct.offer.minimumBoxes, quantity - selectedProduct.offer.quantityIncrementBoxes)); resetExecutableState(); }} aria-label="Reduce quantity">−</button>
                  <strong>{quantity}</strong>
                  <button disabled={quote?.termsLocked === true} onClick={() => { setQuantity(Math.min(selectedProduct.offer.maximumBoxes, quantity + selectedProduct.offer.quantityIncrementBoxes)); resetExecutableState(); }} aria-label="Increase quantity">+</button>
                </div>
                <small>{quote?.termsLocked ? "Signed Group Buy quantity—locked for this quote." : `${selectedProduct.offer.minimumBoxes}–${selectedProduct.offer.maximumBoxes} boxes · increments of ${selectedProduct.offer.quantityIncrementBoxes} · ${selectedProduct.offer.fulfillmentSummary}`}</small>
              </div>
              <div className="ticket-field">
                <label>Fulfilment</label>
                <div className="segmented">
                  <button disabled={model.purchasingAccount.accountType === "DEALER" || quote?.termsLocked === true} className={fulfillment === "STORAGE" ? "active" : ""} onClick={() => { setFulfillment("STORAGE"); resetExecutableState(); }}>Store</button>
                  <button disabled={quote?.termsLocked === true} className={fulfillment === "PICKUP" ? "active" : ""} onClick={() => { setFulfillment("PICKUP"); resetExecutableState(); }}>Pickup</button>
                </div>
                {model.purchasingAccount.accountType === "DEALER" && <small>Dealer orders remain pickup-only until the separate dealer custody and freight rail is connected.</small>}
                {quote?.termsLocked && <small>Fulfilment is part of the signed Group Buy terms and cannot be changed.</small>}
              </div>
              <div className="ticket-field">
                <label>Payment rail</label>
                <div className="segmented payment-methods">
                  <button disabled={quote?.termsLocked === true} className={paymentMethod === "PAYMENTCO" ? "active" : ""} onClick={() => { setPaymentMethod("PAYMENTCO"); resetExecutableState(); }}>PaymentCo</button>
                  <button disabled={quote?.termsLocked === true || model.purchasingAccount.accountType === "DEALER" || storeCreditBalanceCents < selectedOfferPriceCents * quantity} className={paymentMethod === "AMMOSYNC_CREDIT" ? "active credit-active" : ""} onClick={() => { setPaymentMethod("AMMOSYNC_CREDIT"); resetExecutableState(); }}>Credit {model.purchasingAccount.accountType === "DEALER" ? "consumer only" : formatMoney(storeCreditBalanceCents)}</button>
                </div>
                {quote?.termsLocked && <small>PaymentCo is locked by the signed Group Buy quote.</small>}
              </div>
              <div className="quote-lines">
                <span><small>{selectedProduct.offer.audience === "DEALER" ? "Retail market reference—not a wholesale benchmark" : "Informational market comparison"}</small><b>{formatMoney(selectedProduct.market.indexPriceCents * quantity)}</b></span>
                <span><small>Executable unit price</small><b>{quote ? formatMoney(quote.unitPriceCents) : "Not issued"}</b></span>
                <span><small>Quote expiry</small><b>{quote ? new Date(quote.expiresAt * 1000).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) : "—"}</b></span>
              </div>
              <div className="ticket-total">
                <span>Test total<small>Calculated in integer cents by server policy</small></span>
                <strong>{formatMoney(quote?.subtotalCents ?? selectedOfferPriceCents * quantity)}</strong>
              </div>
              <ol className="payment-progress" aria-label="Persistent test progress">
                <li className={quote ? "done" : "active"}>Quote</li>
                <li className={order && !orderPending ? "done" : orderPending || quote ? "active" : ""}>Authorize</li>
                <li className={orderComplete ? "done" : order?.status === "AUTHORIZED" ? "active" : ""}>Allocate</li>
              </ol>
              <button className="primary-action" disabled={!ticketAction || Boolean(commerceBusy)} onClick={() => void ticketAction?.()}>
                {commerceBusy ? "Processing test event…" : ticketLabel}<span>→</span>
              </button>
              {(quote || order) && !commerceBusy && (
                <button className="reset-action" onClick={() => resetExecutableState("Order ticket cleared. Persistent completed records remain in the journal.")}>Clear ticket</button>
              )}
              <p className="ticket-note">{quote?.termsLocked ? "This signed Group Buy quote locks quantity, fulfilment, merchant, price and PaymentCo. Stock is not reserved by the quote and is allocated only after successful simulated capture. " : ""}PaymentCo is provider-neutral simulation. AmmoSync Credit is a separate closed-loop test ledger. No PAN, CVV, pooled funds or real transaction is created.</p>
            </aside>
          </div>
        )}

        {view === "positions" && (
          <section className="workspace-view">
            <div className="view-hero">
              <div><p className="eyebrow">Persistent custody portfolio</p><h1>Your stored positions.</h1><p>Whole sealed units held by this shared test account. Market values remain informational—not cash balances.</p></div>
              <div className="portfolio-total"><small>MARKET REFERENCE</small><strong>{formatMoney(portfolioMarketCents)}</strong><span className="positive">{formatMoney(portfolioMarketCents - portfolioCostCents)} above acquisition</span></div>
            </div>
            <div className="position-grid">
              {model.positions.map((position) => {
                const reservedBoxes = position.reservedBoxes;
                const availableBoxes = position.availableForBuybackBoxes;
                const requestBoxes = Math.min(2, availableBoxes);
                return (
                <article className="position-card" key={position.productId}>
                  <header>
                    <div><span>{position.manufacturer}</span><h2>{position.productName}</h2><p>{position.caliber} · {position.specification} · MPN {position.mpn}</p></div>
                    <b>{position.status}</b>
                  </header>
                  <div className="position-quantity"><strong>{position.sealedBoxes}</strong><span>sealed boxes<small>{position.sealedBoxes * position.packSize} rounds</small></span></div>
                  <div className="position-values">
                    <span><small>ACQUISITION</small><b>{formatMoney(position.totalCostCents)}</b></span>
                    <span><small>MARKET REFERENCE</small><b>{formatMoney(position.marketReferenceCents)}</b></span>
                    <span><small>AVG / BOX</small><b>{formatMoney(position.averageCostCents)}</b></span>
                  </div>
                  <footer>
                    <button onClick={() => { selectProduct(position.productId); setView("market"); }}>Add position</button>
                    <button disabled={Boolean(commerceBusy) || availableBoxes < 1} onClick={() => void requestBuyback(position)}>
                      {commerceBusy === "buyback-" + position.productId ? "Creating…" : `Buy back ${requestBoxes} ${requestBoxes === 1 ? "box" : "boxes"}`}
                    </button>
                    <button disabled={Boolean(commerceBusy) || availableBoxes < 1} onClick={() => { selectProduct(position.productId); setView("exchange"); setNotice("Stored exact SKU selected for the Vault Exchange. Choose the whole-box quantity and executable asking price."); }}>List on Exchange</button>
                  </footer>
                  {reservedBoxes > 0 && <p className="position-reservation">{reservedBoxes} boxes reserved by active buybacks or Exchange listings · {availableBoxes} available</p>}
                </article>
                );
              })}
            </div>
            <div className="buyback-banner">
              <div><p className="eyebrow">Sell or cash out</p><h2>Stored inventory has a next move.</h2><p>List Vault Verified boxes for another eligible customer through the Exchange, or request a direct Four Peaks buyback with AmmoSync Credit or a scheduled cash payout. The same boxes can never enter both workflows.</p></div>
              <span>{activeBuybackCount} active</span>
            </div>
            <div className="buyback-list">
              {model.buybacks.length === 0 ? (
                <div className="buyback-empty"><strong>No buybacks yet.</strong><span>Choose a stored position above to begin the four-stage review and settlement workflow.</span></div>
              ) : model.buybacks.map((item) => {
                const progress = buybackProgress(item.status);
                const displayTotal = item.offerTotalCents ?? item.indicativeTotalCents;
                const displayUnit = item.offerUnitPriceCents ?? item.indicativeUnitPriceCents;
                return (
                  <article className="buyback-card" key={item.id}>
                    <div className="buyback-card-main">
                      <header>
                        <div><span>{item.manufacturer}</span><h3>{item.productName ?? item.mpn}</h3><small>MPN / SKU {item.mpn}</small></div>
                        <b className={`buyback-status status-${item.status.toLowerCase()}`}>{buybackStatusLabels[item.status]}</b>
                      </header>
                      <div className="buyback-offer">
                        <span><small>{item.offerTotalCents ? "FIRM TEST OFFER" : "INDICATIVE REVIEW BASIS"}</small><strong>{formatMoney(displayTotal)}</strong></span>
                        <span><small>SEALED QUANTITY</small><b>{item.quantity} boxes</b></span>
                        <span><small>VALUE / BOX</small><b>{formatMoney(displayUnit)}</b></span>
                        <span><small>SUBMITTED</small><b>{formatTime(item.createdAt)}</b></span>
                      </div>
                      {item.reviewNote && <p className="buyback-review-note"><b>Four Peaks review</b>{item.reviewNote}</p>}
                      <ol className="buyback-progress" aria-label={`Buyback progress: ${buybackStatusLabels[item.status]}`}>
                        {["Request", "Firm offer", "Accept & inspect", item.settlementMethod === "CASH_PAYOUT" ? "Cash available" : "Credit available"].map((label, index) => (
                          <li key={label} className={progress > index ? "done" : progress === index ? "active" : ""}><i>{progress > index ? "✓" : index + 1}</i><span>{label}</span></li>
                        ))}
                      </ol>
                    </div>
                    <aside className="buyback-actions">
                      {item.status === "REVIEW_PENDING" && <><small>AWAITING FOUR PEAKS</small><strong>Internal review required</strong><p>Operations verifies the unreserved sealed quantity before issuing a 24-hour offer.</p>{model.operator?.enabled && <button onClick={() => setView("operations")}>Open Operations queue <span>→</span></button>}<button className="secondary-buyback-action" disabled={Boolean(commerceBusy)} onClick={() => void advanceBuyback(item, "cancel")}>Cancel request</button></>}
                      {item.status === "OFFERED" && <><small>CUSTOMER DECISION</small><strong>Choose how to receive value</strong><p>Credit is posted after inspection for AmmoSync purchases. Cash enters the configured 14-day payout schedule. This test offer expires {item.offerExpiresAt ? new Date(item.offerExpiresAt * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "after its stated offer window"}.</p><button disabled={Boolean(commerceBusy)} onClick={() => void advanceBuyback(item, "accept-credit")}>Accept as AmmoSync Credit <span>→</span></button><button className="secondary-buyback-action" disabled={Boolean(commerceBusy)} onClick={() => void advanceBuyback(item, "accept-cash")}>Choose 14-day cash payout</button><button className="secondary-buyback-action" disabled={Boolean(commerceBusy)} onClick={() => void advanceBuyback(item, "cancel")}>Decline offer & release boxes</button></>}
                      {item.status === "INSPECTION_PENDING" && <><small>ACCEPTED</small><strong>{item.settlementMethod === "AMMOSYNC_CREDIT" ? "Credit selected" : "Cash payout selected"}</strong><p>Value remains unposted until Four Peaks confirms the sealed-unit inspection.</p><button onClick={() => setView(model.operator?.enabled ? "operations" : "account")}>{model.operator?.enabled ? "Continue in Operations" : "View wallet status"} <span>→</span></button></>}
                      {item.status === "PAYOUT_SCHEDULED" && <><small>CASH PENDING</small><strong>{formatMoney(item.settlementAmountCents ?? displayTotal)}</strong><p>Scheduled for {item.scheduledReleaseAt ? new Date(item.scheduledReleaseAt * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "the configured payout event"}.</p><button onClick={() => setView(model.operator?.enabled ? "operations" : "account")}>{model.operator?.enabled ? "Open payout controls" : "View wallet status"} <span>→</span></button></>}
                      {item.status === "SETTLED" && <><small>{item.settlementStatus === "CASH_AVAILABLE" ? "AVAILABLE TO WITHDRAW" : "AMMOSYNC CREDIT"}</small><strong>{formatMoney(item.settlementAmountCents ?? displayTotal)}</strong><p>Custody release and value-ledger entries are persisted. No real funds moved in this test.</p><button onClick={() => item.settlementStatus === "CREDIT_AVAILABLE" ? setView("market") : setView("account")}>{item.settlementStatus === "CREDIT_AVAILABLE" ? "Shop with credit" : "View wallet"} <span>→</span></button></>}
                      {["DECLINED", "CANCELLED", "EXPIRED"].includes(item.status) && <><small>WORKFLOW CLOSED</small><strong>{buybackStatusLabels[item.status]}</strong><p>No custody or wallet value was moved.</p></>}
                    </aside>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {view === "activity" && (
          <section className="workspace-view">
            <div className="view-hero">
              <div><p className="eyebrow">Append-only business journal</p><h1>Every state change has a story.</h1><p>Market observations, executable quotes, PaymentCo events and physical custody remain distinct but correlated.</p></div>
              <div className="portfolio-total"><small>RECORDED EVENTS</small><strong>{model.activity.length}</strong><span className="positive">Signed-in account only</span></div>
            </div>
            <div className="activity-panel">
              <header><span>{model.merchant.warehouseName}</span><b>PERSISTENT TEST DATA</b></header>
              {model.activity.map((item) => (
                <div className="activity-row" key={item.id}>
                  <span className="activity-type">{item.category}</span>
                  <div><strong>{item.detail}</strong><small>{item.entityType} · {item.entityId.slice(0, 12)}</small></div>
                  <b>{item.state}</b>
                  <time>{formatTime(item.createdAt)}</time>
                </div>
              ))}
            </div>
            <div className="boundary-grid">
              <article><span>01</span><h3>AmmoSync commerce</h3><p>Exact SKUs, informational intelligence, server quotes, orders, custody and buyback requests.</p></article>
              <article><span>02</span><h3>PaymentCo boundary</h3><p>Canonical simulated events for Merchant 0001—never card data, credentials or other merchants.</p></article>
              <article><span>03</span><h3>Four Peaks custody</h3><p>Whole sealed units allocated or reserved in the Arizona test warehouse.</p></article>
            </div>
          </section>
        )}

        {view === "operations" && (
          model.operator?.enabled ? (
            <Suspense fallback={<DeferredViewFallback />}><OperationsConsole
              buybacks={(model.operationsBuybacks ?? model.operationsQueue ?? []).map((item) => ({
                id: item.id,
                customerName: item.memberDisplayName,
                manufacturer: item.manufacturer,
                mpn: item.mpn,
                quantity: item.quantity,
                status: item.status,
                indicativeTotalCents: item.indicativeTotalCents,
                offerTotalCents: item.offerTotalCents,
                settlementMethod: item.settlementMethod,
                payoutDueAt: item.scheduledReleaseAt ? new Date(item.scheduledReleaseAt * 1000).toISOString() : null,
                reviewNote: item.reviewNote,
                createdAt: item.createdAt,
              }))}
              busy={commerceBusy}
              operator={reviewer}
              onOffer={(id) => {
                const item = (model.operationsBuybacks ?? model.operationsQueue ?? []).find((buyback) => buyback.id === id);
                if (item) return advanceBuyback(item, "offer");
              }}
              onReject={(id, reason) => {
                const item = (model.operationsBuybacks ?? model.operationsQueue ?? []).find((buyback) => buyback.id === id);
                if (item) return advanceBuyback(item, "reject", reason);
              }}
              onInspect={(id) => {
                const item = (model.operationsBuybacks ?? model.operationsQueue ?? []).find((buyback) => buyback.id === id);
                if (item) return advanceBuyback(item, "inspection");
              }}
              onReleaseCash={(id) => {
                const item = (model.operationsBuybacks ?? model.operationsQueue ?? []).find((buyback) => buyback.id === id);
                if (item) return advanceBuyback(item, "release");
              }}
              onOpenActivity={() => setView("activity")}
              onOpenTestCase={() => setView("testcase")}
            /></Suspense>
          ) : (
            <section className="workspace-view">
              <div className="view-hero">
                <div><p className="eyebrow">Restricted internal workspace</p><h1>Operations access required.</h1><p>The customer account cannot issue buyback offers, confirm warehouse inspections, or post simulated settlement events.</p></div>
              </div>
            </section>
          )
        )}

        {view === "marketLab" && (
          ownerResearchEnabled ? (
            <Suspense fallback={<DeferredViewFallback />}><ShadowMarketLab /></Suspense>
          ) : null
        )}

        {view === "testcase" && (
          <section className="workspace-view test-case-view">
            <div className="view-hero">
              <div><p className="eyebrow">TC-E2E-001 · complete customer lifecycle</p><h1>One test. Every critical boundary.</h1><p>This guided case proves quote integrity, simulated payment separation, custody allocation, internal buyback approval, settlement choice and wallet posting without moving real funds.</p></div>
              <button className="start-test-button" onClick={startGuidedTest}>Start guided test <span>→</span></button>
            </div>
            <div className="test-layout">
              <section className="test-checklist">
                <header><span>LIVE PROGRESS</span><b>{testSteps.filter((step) => step.done).length} / {testSteps.length}</b></header>
                {testSteps.map((step, index) => (
                  <article key={step.label} className={step.done ? "done" : ""}>
                    <span>{step.done ? "✓" : String(index + 1).padStart(2, "0")}</span>
                    <div><strong>{step.label}</strong><small>{step.done ? "Observed in this shared review account" : "Awaiting test action"}</small></div>
                  </article>
                ))}
              </section>
              <section className="test-spec">
                <p className="eyebrow">Fixed test fixture</p>
                <h2>Federal AE9AP · four sealed boxes</h2>
                <div className="fixture-grid">
                  <span><small>MARKET REFERENCE</small><b>$14.46 / box</b></span>
                  <span><small>EXECUTABLE BASIS</small><b>$14.28 / box</b></span>
                  <span><small>QUOTE TOTAL</small><b>$57.12</b></span>
                  <span><small>MERCHANT</small><b>mrc_0001</b></span>
                  <span><small>WAREHOUSE</small><b>FP-AZ-01</b></span>
                  <span><small>PROCESSOR</small><b>SIMULATION</b></span>
                </div>
                <div className="negative-tests">
                  <strong>Release-gate safeguards</strong>
                  <span>Expired quotes are rejected and must be reissued.</span>
                  <span>Browser requests cannot supply price or merchant identity.</span>
                  <span>Repeated capture cannot allocate inventory twice.</span>
                  <span>Active buybacks cannot reserve more than sealed custody.</span>
                  <span>Only Operations can issue offers, approve inspection or release cash.</span>
                  <span>Repeated settlement cannot release custody or wallet value twice.</span>
                  <span>All customer reads derive ownership from the shared review identity.</span>
                </div>
              </section>
            </div>
          </section>
        )}
      </main>

      {reviewOpen && (
        <div className="review-layer" role="dialog" aria-modal="true" aria-labelledby="review-title">
          <button className="review-scrim" aria-label="Close team review" onClick={() => setReviewOpen(false)} />
          <aside className="review-drawer">
            <header>
              <div><p className="eyebrow">Shared product room</p><h2 id="review-title">Team review</h2><span>Explore the model, vote on priorities, and attach input to the feature it affects.</span></div>
              <button className="close-review" onClick={() => setReviewOpen(false)} aria-label="Close team review">×</button>
            </header>
            {reviewLoading && <div className="review-loading">Opening the shared review workspace…</div>}
            {reviewError && <div className="review-error" role="alert">{reviewError}<button onClick={() => void loadReview()}>Retry</button></div>}
            {!reviewLoading && features.length > 0 && (
              <>
                <section className="review-section">
                  <div className="review-section-title"><div><small>FEATURE PRIORITIES</small><strong>What should lead the build?</strong></div><span>{features.filter((item) => item.votedByMe).length} selected</span></div>
                  <div className="feature-votes">
                    {features.map((feature) => (
                      <article key={feature.id} className={feature.votedByMe ? "voted" : ""}>
                        <div><small>{feature.area} · {feature.status}</small><strong>{feature.title}</strong><p>{feature.summary}</p></div>
                        <button disabled={!feature.votingOpen} onClick={() => void updateVote(feature)} aria-pressed={feature.votedByMe}><span>{feature.votedByMe ? "✓" : "+"}</span>{feature.voteCount}</button>
                      </article>
                    ))}
                  </div>
                </section>
                <form className="feedback-form" onSubmit={submitFeedback}>
                  <div className="review-section-title"><div><small>ADD INPUT</small><strong>What should we keep, change, or question?</strong></div><span>Viewing: {view}</span></div>
                  <div className="feedback-controls">
                    <label><span>Type</span><select value={feedbackKind} onChange={(event) => setFeedbackKind(event.target.value)}><option value="IDEA">Idea</option><option value="COMMENT">Comment</option><option value="QUESTION">Question</option><option value="ISSUE">Issue</option></select></label>
                    <label><span>Feature</span><select value={feedbackFeature} onChange={(event) => setFeedbackFeature(event.target.value)}>{features.map((feature) => <option key={feature.id} value={feature.id}>{feature.title}</option>)}</select></label>
                  </div>
                  <label className="feedback-message"><span>Feedback</span><textarea value={feedbackBody} onChange={(event) => setFeedbackBody(event.target.value)} maxLength={2000} placeholder="Explain the idea or decision clearly enough for the team to act on it." /></label>
                  <button className="submit-feedback" type="submit" disabled={submittingFeedback || feedbackBody.trim().length < 3}>{submittingFeedback ? "Saving…" : "Add to team review"}<span>→</span></button>
                </form>
                <section className="review-section review-feed">
                  <div className="review-section-title"><div><small>RECENT INPUT</small><strong>{feedback.length} shared notes</strong></div></div>
                  {feedback.length === 0
                    ? <p className="empty-feedback">No feedback yet. Add the first decision note above.</p>
                    : feedback.slice(0, 20).map((item) => (
                      <article key={item.id}>
                        <header><span>{item.displayName}</span><b>{item.kind}</b><time>{new Date(item.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</time></header>
                        <p>{item.body}</p>
                        <footer>{features.find((feature) => feature.id === item.featureId)?.title ?? item.contextKey}<span>{item.status}</span></footer>
                      </article>
                    ))}
                </section>
              </>
            )}
          </aside>
        </div>
      )}

      <div className="notice" role="status"><span>MODEL EVENT</span><p>{notice}</p></div>
      <nav
        className="mobile-nav"
        aria-label="Mobile working model sections"
        style={{ gridTemplateColumns: `repeat(${mobileViews.length + 1}, minmax(0, 1fr))` }}
      >
        {mobileViews.map((item) => (
          <button key={item} className={view === item ? "active" : ""} onClick={() => { if (item === "discover") setCommercialModule("groups"); setView(item); }}>
            <span>{item === "dashboard" ? "⌂" : item === "market" ? "↗" : item === "exchange" ? "⇄" : item === "positions" ? "▤" : item === "marketLab" ? "◈" : "•••"}</span>
            {item === "discover" ? (model.purchasingAccount.accountType === "DEALER" ? "Dealer Pool" : "Community") : viewLabel(item, true)}
          </button>
        ))}
        <Link href="/dealer-map"><span>⌖</span>Dealer map</Link>
        <Link href="/tervory"><span>T</span>Tervory</Link>
      </nav>
    </div>
  );
}
