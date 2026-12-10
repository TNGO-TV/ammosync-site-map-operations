"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPost } from "./http";
import {
  SIX_HUB_NETWORK,
  type ApiState,
  type ClientActionResult,
  type DealerAchSettlementInput,
  type DealerBuySignal,
  type DealerConsignment,
  type DealerHubCapacity,
  type DealerPalletOffer,
  type DealerPortalPayload,
  type HubCode,
} from "./types";

const VALID_HUBS = new Set<string>(SIX_HUB_NETWORK.map((h) => h.code));

function normalizeHubCode(raw: unknown): HubCode {
  if (typeof raw === "string") {
    const upper = raw.toUpperCase();
    for (const h of VALID_HUBS) {
      if (upper === h || upper.includes(`-${h}-`) || upper.endsWith(`-${h}`)) {
        return h as HubCode;
      }
    }
  }
  return "AZ";
}

function emptyHubCapacities(): DealerHubCapacity[] {
  return SIX_HUB_NETWORK.map((h) => ({
    hub: h.code,
    warehouseCode: h.warehouseCode,
    availableCases: 0,
    availablePallets: 0,
    activeSkus: 0,
  }));
}

const EMPTY_DEALER_DATA: DealerPortalPayload = {
  dealerAccountId: null,
  fflNumber: null,
  fflVerified: false,
  dealerDisplayName: null,
  hubCapacities: emptyHubCapacities(),
  palletOffers: [],
  signals: [],
  consignments: [],
};

function parseSignal(raw: unknown): DealerBuySignal | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id : null;
  if (!id) return null;
  const rawStatus = typeof r.status === "string" ? r.status.toUpperCase() : "OPEN";
  const status: DealerBuySignal["status"] =
    rawStatus === "CLAIMED" || rawStatus === "FULFILLED" || rawStatus === "CANCELLED"
      ? rawStatus
      : "OPEN";

  return {
    id,
    productId: typeof r.productId === "string" ? r.productId : id,
    mpn: typeof r.mpn === "string" ? r.mpn : "—",
    manufacturer: typeof r.manufacturer === "string" ? r.manufacturer : "—",
    caliber: typeof r.caliber === "string" ? r.caliber : "—",
    requestedBoxes: Math.max(0, Math.round(Number(r.boxes ?? r.requestedBoxes ?? 0))),
    targetHub: normalizeHubCode(r.warehouseCode ?? r.targetHub ?? r.hub),
    status,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : "—",
    claimedByDealer: typeof r.claimedByDealer === "string" ? r.claimedByDealer : null,
  };
}

function parsePalletOffer(raw: unknown): DealerPalletOffer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id : null;
  if (!id) return null;
  const roundsPerCase = Math.max(1, Math.round(Number(r.roundsPerCase ?? 1000)));
  const casePriceCents = Math.max(0, Math.round(Number(r.casePriceCents ?? r.unitPriceCents ?? 0)));
  const halfPalletCasePriceCents = Math.max(
    0,
    Math.round(Number(r.halfPalletCasePriceCents ?? casePriceCents)),
  );
  const fullPalletCasePriceCents = Math.max(
    0,
    Math.round(Number(r.fullPalletCasePriceCents ?? halfPalletCasePriceCents)),
  );
  const wholesaleCprCents =
    typeof r.wholesaleCprCents === "number"
      ? r.wholesaleCprCents
      : roundsPerCase > 0
        ? fullPalletCasePriceCents / roundsPerCase
        : 0;

  return {
    id,
    mpn: typeof r.mpn === "string" ? r.mpn : id,
    manufacturer: typeof r.manufacturer === "string" ? r.manufacturer : "—",
    caliber: typeof r.caliber === "string" ? r.caliber : "—",
    grain: Number.isFinite(Number(r.grain)) ? Number(r.grain) : 0,
    casing: typeof r.casing === "string" ? r.casing : "Brass",
    hub: normalizeHubCode(r.hub ?? r.warehouseCode),
    roundsPerCase,
    availableCases: Math.max(0, Math.round(Number(r.availableCases ?? 0))),
    casePriceCents,
    halfPalletCasePriceCents,
    fullPalletCasePriceCents,
    wholesaleCprCents,
  };
}

function parseConsignment(raw: unknown): DealerConsignment | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id : null;
  if (!id) return null;
  const rawStatus = typeof r.status === "string" ? r.status.toUpperCase() : "PENDING_VAULT";
  const status: DealerConsignment["status"] =
    rawStatus === "VERIFIED_LISTED" || rawStatus === "FILLED" || rawStatus === "CANCELLED"
      ? rawStatus
      : "PENDING_VAULT";

  return {
    id,
    productId: typeof r.productId === "string" ? r.productId : id,
    mpn: typeof r.mpn === "string" ? r.mpn : "—",
    caliber: typeof r.caliber === "string" ? r.caliber : "—",
    hub: normalizeHubCode(r.hub ?? r.warehouseCode),
    lotReference: typeof r.lotReference === "string" ? r.lotReference : "—",
    boxes: Math.max(0, Math.round(Number(r.quantity ?? r.boxes ?? 0))),
    askUnitPriceCents: Math.max(0, Math.round(Number(r.askUnitPriceCents ?? 0))),
    status,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : "—",
  };
}

async function fetchDealerPortalPayload(
  hubFilter: HubCode | "ALL" | undefined,
  signal?: AbortSignal,
): Promise<DealerPortalPayload | null> {
  const hubQuery =
    hubFilter && hubFilter !== "ALL"
      ? `?warehouseCode=${encodeURIComponent(`FP-${hubFilter}-01`)}`
      : "";

  const [bulkRes, signalsRes, warehousesRes, modelRes] = await Promise.all([
    apiGet<Record<string, unknown>>("/api/bulk-batch", signal),
    apiGet<Record<string, unknown>>(`/api/dealer/signals${hubQuery}`, signal),
    apiGet<Record<string, unknown>>("/api/warehouses", signal),
    apiGet<Record<string, unknown>>("/api/model?audience=DEALER", signal),
  ]);

  if (signal?.aborted) return null;

  const hubCapacities = emptyHubCapacities();
  if (warehousesRes.ok && warehousesRes.data) {
    const rawHubs = Array.isArray(warehousesRes.data.warehouses)
      ? warehousesRes.data.warehouses
      : Array.isArray(warehousesRes.data)
        ? warehousesRes.data
        : [];
    for (const item of rawHubs) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      const code = normalizeHubCode(r.stateCode ?? r.code ?? r.hub);
      const target = hubCapacities.find((h) => h.hub === code);
      if (target) {
        const boxes = Math.max(0, Math.round(Number(r.availableBoxes ?? 0)));
        target.availableCases = Math.floor(boxes / 20);
        target.availablePallets = Math.floor(target.availableCases / 50);
        target.activeSkus = Math.max(0, Math.round(Number(r.activeSkus ?? r.skuCount ?? 0)));
      }
    }
  }

  let dealerAccountId: string | null = null;
  let dealerDisplayName: string | null = null;
  let fflVerified = false;
  let fflNumber: string | null = null;

  if (bulkRes.ok && bulkRes.data) {
    const acct = bulkRes.data.account as Record<string, unknown> | undefined;
    if (acct) {
      dealerAccountId = typeof acct.id === "string" ? acct.id : null;
      dealerDisplayName = typeof acct.displayName === "string" ? acct.displayName : null;
      fflVerified = Boolean(acct.canTransact);
      if (typeof acct.fflNumber === "string") fflNumber = acct.fflNumber;
    }
  }

  const palletOffers: DealerPalletOffer[] = [];
  if (bulkRes.ok && bulkRes.data && Array.isArray(bulkRes.data.campaigns)) {
    for (const item of bulkRes.data.campaigns) {
      const parsed = parsePalletOffer(item);
      if (parsed) palletOffers.push(parsed);
    }
  }

  const signals: DealerBuySignal[] = [];
  if (signalsRes.ok && signalsRes.data && Array.isArray(signalsRes.data.signals)) {
    for (const item of signalsRes.data.signals) {
      const parsed = parseSignal(item);
      if (parsed) signals.push(parsed);
    }
  }

  const consignments: DealerConsignment[] = [];
  if (modelRes.ok && modelRes.data) {
    const rawConsignments = Array.isArray(modelRes.data.dealerConsignments)
      ? modelRes.data.dealerConsignments
      : Array.isArray(modelRes.data.consignments)
        ? modelRes.data.consignments
        : [];
    for (const item of rawConsignments) {
      const parsed = parseConsignment(item);
      if (parsed) consignments.push(parsed);
    }
  }

  return {
    dealerAccountId,
    fflNumber,
    fflVerified,
    dealerDisplayName,
    hubCapacities,
    palletOffers,
    signals,
    consignments,
  };
}

export function useDealerPortalData(hubFilter?: HubCode | "ALL"): ApiState<DealerPortalPayload> {
  const [data, setData] = useState<DealerPortalPayload>(EMPTY_DEALER_DATA);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchDealerPortalPayload(hubFilter, controller.signal).then((result) => {
      if (!result || controller.signal.aborted) return;
      setData(result);
      setError(null);
      setLastUpdatedAt(new Date().toISOString());
      setLoading(false);
    });
    return () => controller.abort();
  }, [hubFilter]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await fetchDealerPortalPayload(hubFilter);
    if (!result) return;
    setData(result);
    setLastUpdatedAt(new Date().toISOString());
    setLoading(false);
  }, [hubFilter]);

  return { data, loading, error, lastUpdatedAt, refresh };
}

export function useDealerActions() {
  const [submitting, setSubmitting] = useState(false);

  const claimAndFulfillSignal = useCallback(
    async (signalId: string, hub: HubCode): Promise<ClientActionResult> => {
      setSubmitting(true);
      try {
        const res = await apiPost<Record<string, unknown>, Record<string, unknown>>(
          "/api/dealer/signals",
          {
            action: "TAKE",
            signalId,
            warehouseCode: `FP-${hub}-01`,
          },
        );
        if (!res.ok) {
          return { ok: false, message: res.error ?? "Signal claim rejected." };
        }
        return { ok: true, referenceId: signalId, message: `Claimed signal ${signalId} for fulfillment.` };
      } finally {
        setSubmitting(false);
      }
    },
    [],
  );

  const submitConsignment = useCallback(
    async (params: {
      accountId: string | null;
      productId: string;
      hub: HubCode;
      lotReference: string;
      boxes: number;
      askUnitPriceCents: number;
    }): Promise<ClientActionResult> => {
      setSubmitting(true);
      try {
        if (!params.accountId) {
          return { ok: false, message: "Verified FFL dealer session required to submit consignments." };
        }
        const res = await apiPost<Record<string, unknown>, Record<string, unknown>>(
          "/api/exchange/consignments",
          {
            accountId: params.accountId,
            clientRequestId: crypto.randomUUID(),
            productId: params.productId,
            quantity: params.boxes,
            askUnitPriceCents: params.askUnitPriceCents,
          },
        );
        if (!res.ok) {
          return { ok: false, message: res.error ?? "Consignment submission rejected." };
        }
        return {
          ok: true,
          message: `Vault consignment submitted (${params.boxes} boxes @ ${params.hub}).`,
        };
      } finally {
        setSubmitting(false);
      }
    },
    [],
  );

  const submitAchBulkOrder = useCallback(
    async (
      accountId: string | null,
      input: DealerAchSettlementInput,
    ): Promise<ClientActionResult> => {
      setSubmitting(true);
      try {
        if (!accountId) {
          return { ok: false, message: "Verified FFL dealer session required for ACH bulk settlement." };
        }
        const res = await apiPost<Record<string, unknown>, Record<string, unknown>>(
          "/api/orders/authorize",
          {
            accountId,
            clientRequestId: crypto.randomUUID(),
            quoteId: input.offerId,
            paymentMethod: "ACH_BANK_TRANSFER",
            paymentInputRef: `ach:${input.routingNumber.slice(0, 9)}:${input.accountLast4}`,
          },
        );
        if (!res.ok) {
          return { ok: false, message: res.error ?? "ACH settlement authorization failed." };
        }
        return {
          ok: true,
          referenceId: input.offerId,
          message: `ACH / Bank Transfer order staged for ${input.quantityCases} cases (${input.hub}).`,
        };
      } finally {
        setSubmitting(false);
      }
    },
    [],
  );

  return {
    submitting,
    claimAndFulfillSignal,
    submitConsignment,
    submitAchBulkOrder,
  };
}
