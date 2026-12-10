"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPost } from "./http";
import {
  SIX_HUB_NETWORK,
  type ApiState,
  type ClientActionResult,
  type ClientCheckoutMethod,
  type ClientFulfillmentAction,
  type ClientMarketPayload,
  type ClientSkuOffer,
  type ClientVaultLot,
  type HubCode,
} from "./types";

const EMPTY_CLIENT_DATA: ClientMarketPayload = {
  accountId: null,
  creditBalanceCents: 0,
  skus: [],
  vaultLots: [],
};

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

function parseOfferRow(raw: unknown): ClientSkuOffer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id : typeof r.productId === "string" ? r.productId : null;
  const mpn = typeof r.mpn === "string" ? r.mpn : null;
  if (!id || !mpn) return null;

  const roundsPerBox = Math.max(1, Number(r.roundsPerBox ?? r.rounds_per_box ?? 50));
  const spotPriceCents = Math.max(0, Math.round(Number(r.spotPriceCents ?? r.offerPriceCents ?? r.priceCents ?? 0)));
  const freightEstimateCents = Math.max(0, Math.round(Number(r.freightEstimateCents ?? r.freightCents ?? 0)));
  const trueLandedCprCents =
    typeof r.trueLandedCprCents === "number" && Number.isFinite(r.trueLandedCprCents)
      ? r.trueLandedCprCents
      : roundsPerBox > 0
        ? (spotPriceCents + freightEstimateCents) / roundsPerBox
        : 0;

  const offerObj = r.offer && typeof r.offer === "object" ? (r.offer as Record<string, unknown>) : null;
  const offerId =
    typeof r.offerId === "string"
      ? r.offerId
      : offerObj && typeof offerObj.id === "string"
        ? offerObj.id
        : id;

  return {
    id,
    offerId,
    mpn,
    manufacturer: typeof r.manufacturer === "string" ? r.manufacturer : "—",
    productName: typeof r.productName === "string" ? r.productName : typeof r.name === "string" ? r.name : mpn,
    caliber: typeof r.caliber === "string" ? r.caliber : "—",
    grain: Number.isFinite(Number(r.grain)) ? Number(r.grain) : 0,
    casing: typeof r.casing === "string" ? r.casing : "Brass",
    roundsPerBox,
    spotPriceCents,
    freightEstimateCents,
    trueLandedCprCents,
    optimalHub: normalizeHubCode(r.optimalHub ?? r.warehouseCode ?? r.hub),
    transitDays: Math.max(0, Math.round(Number(r.transitDays ?? r.estimatedTransitDays ?? 0))),
    availableBoxes: Math.max(0, Math.round(Number(r.availableBoxes ?? r.inventoryBoxes ?? 0))),
    minBoxes: Math.max(1, Math.round(Number(r.minBoxes ?? offerObj?.minimumBoxes ?? 1))),
    maxBoxes: Math.max(1, Math.round(Number(r.maxBoxes ?? offerObj?.maximumBoxes ?? 100))),
  };
}

function parseVaultLot(raw: unknown): ClientVaultLot | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const lotId = typeof r.lotId === "string" ? r.lotId : typeof r.id === "string" ? r.id : null;
  const productId = typeof r.productId === "string" ? r.productId : null;
  if (!lotId || !productId) return null;

  return {
    lotId,
    productId,
    mpn: typeof r.mpn === "string" ? r.mpn : productId,
    manufacturer: typeof r.manufacturer === "string" ? r.manufacturer : "—",
    caliber: typeof r.caliber === "string" ? r.caliber : "—",
    grain: Number.isFinite(Number(r.grain)) ? Number(r.grain) : 0,
    casing: typeof r.casing === "string" ? r.casing : "Brass",
    hub: normalizeHubCode(r.hub ?? r.warehouseCode),
    sealedBoxes: Math.max(0, Math.round(Number(r.sealedBoxes ?? r.boxes ?? 0))),
    reservedBoxes: Math.max(0, Math.round(Number(r.reservedBoxes ?? 0))),
    roundsPerBox: Math.max(1, Math.round(Number(r.roundsPerBox ?? 50))),
    unitCostCents: Math.max(0, Math.round(Number(r.unitCostCents ?? 0))),
    markPriceCents: Math.max(0, Math.round(Number(r.markPriceCents ?? r.indexPriceCents ?? 0))),
    acquiredAt: typeof r.acquiredAt === "string" ? r.acquiredAt : "—",
  };
}

async function fetchClientPortalPayload(
  buyerZip: string,
  signal?: AbortSignal,
): Promise<{ data: ClientMarketPayload; error: string | null } | null> {
  const zipParam = /^\d{5}$/.test(buyerZip.trim())
    ? `&zip=${encodeURIComponent(buyerZip.trim())}`
    : "";
  const [modelRes, offersRes] = await Promise.all([
    apiGet<Record<string, unknown>>(`/api/model?audience=CONSUMER${zipParam}`, signal),
    apiGet<Record<string, unknown>>(`/api/offers${zipParam ? `?${zipParam.slice(1)}` : ""}`, signal),
  ]);

  if (signal?.aborted) return null;

  const skus: ClientSkuOffer[] = [];
  const vaultLots: ClientVaultLot[] = [];
  let accountId: string | null = null;
  let creditBalanceCents = 0;

  if (modelRes.ok && modelRes.data) {
    const acct = modelRes.data.purchasingAccount as Record<string, unknown> | undefined;
    if (acct && typeof acct.accountId === "string") {
      accountId = acct.accountId;
    }
    const wallet = modelRes.data.wallet as Record<string, unknown> | undefined;
    if (wallet && typeof wallet.creditBalanceCents === "number") {
      creditBalanceCents = Math.max(0, Math.round(wallet.creditBalanceCents));
    } else if (typeof modelRes.data.creditBalanceCents === "number") {
      creditBalanceCents = Math.max(0, Math.round(modelRes.data.creditBalanceCents));
    }

    const rawPositions = Array.isArray(modelRes.data.custodyPositions)
      ? modelRes.data.custodyPositions
      : Array.isArray(modelRes.data.vaultLots)
        ? modelRes.data.vaultLots
        : [];
    for (const item of rawPositions) {
      const parsed = parseVaultLot(item);
      if (parsed && parsed.sealedBoxes > 0) vaultLots.push(parsed);
    }

    const rawCatalog = Array.isArray(modelRes.data.products) ? modelRes.data.products : [];
    for (const item of rawCatalog) {
      const parsed = parseOfferRow(item);
      if (parsed) skus.push(parsed);
    }
  }

  if (skus.length === 0 && offersRes.ok && offersRes.data) {
    const rawList = Array.isArray(offersRes.data.offers)
      ? offersRes.data.offers
      : Array.isArray(offersRes.data.items)
        ? offersRes.data.items
        : [];
    for (const item of rawList) {
      const parsed = parseOfferRow(item);
      if (parsed) skus.push(parsed);
    }
  }

  const nextError =
    !modelRes.ok && !offersRes.ok && modelRes.status !== 401 && modelRes.status !== 403
      ? modelRes.error ?? offersRes.error
      : null;

  return {
    data: { accountId, creditBalanceCents, skus, vaultLots },
    error: nextError,
  };
}

export function useClientPortalData(buyerZip: string): ApiState<ClientMarketPayload> {
  const [data, setData] = useState<ClientMarketPayload>(EMPTY_CLIENT_DATA);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchClientPortalPayload(buyerZip, controller.signal).then((result) => {
      if (!result || controller.signal.aborted) return;
      setData(result.data);
      setError(result.error);
      setLastUpdatedAt(new Date().toISOString());
      setLoading(false);
    });
    return () => controller.abort();
  }, [buyerZip]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await fetchClientPortalPayload(buyerZip);
    if (!result) return;
    setData(result.data);
    setError(result.error);
    setLastUpdatedAt(new Date().toISOString());
    setLoading(false);
  }, [buyerZip]);

  return { data, loading, error, lastUpdatedAt, refresh };
}

export function useClientActions() {
  const [submitting, setSubmitting] = useState(false);

  const submitOrder = useCallback(
    async (params: {
      accountId: string | null;
      sku: ClientSkuOffer;
      boxes: number;
      action: ClientFulfillmentAction;
      paymentMethod: ClientCheckoutMethod;
      buyerZip: string;
    }): Promise<ClientActionResult> => {
      setSubmitting(true);
      try {
        if (!params.accountId) {
          return { ok: false, message: "Sign in to an active client account to authorize orders." };
        }
        const quoteRes = await apiPost<Record<string, unknown>, Record<string, unknown>>("/api/quotes", {
          accountId: params.accountId,
          offerId: params.sku.offerId,
          clientRequestId: crypto.randomUUID(),
          productId: params.sku.id,
          quantity: params.boxes,
          fulfillment: params.action === "SHIP" ? "SHIP" : "STORAGE",
        });
        if (!quoteRes.ok || !quoteRes.data) {
          return { ok: false, message: quoteRes.error ?? "Unable to lock quote." };
        }
        const quoteObj = (quoteRes.data.quote ?? quoteRes.data) as Record<string, unknown>;
        const quoteId = typeof quoteObj.id === "string" ? quoteObj.id : null;
        if (!quoteId) {
          return { ok: false, message: "Quote response missing quote identifier." };
        }

        const backendPaymentMethod =
          params.paymentMethod === "CARD_2A_GATEWAY"
            ? "2A_CARD"
            : params.paymentMethod === "ECHECK_ACH"
              ? "ACH"
              : "AMMOSYNC_CREDIT";

        const authRes = await apiPost<Record<string, unknown>, Record<string, unknown>>(
          "/api/orders/authorize",
          {
            accountId: params.accountId,
            clientRequestId: crypto.randomUUID(),
            quoteId,
            paymentMethod: backendPaymentMethod,
            paymentInputRef: params.buyerZip ? `zip:${params.buyerZip}` : undefined,
          },
        );
        if (!authRes.ok) {
          return { ok: false, message: authRes.error ?? "Order authorization declined." };
        }
        return {
          ok: true,
          referenceId: quoteId,
          message: `Order authorized (${params.action}) for ${params.boxes} box(es) via ${params.paymentMethod}.`,
        };
      } finally {
        setSubmitting(false);
      }
    },
    [],
  );

  const listVaultOnExchange = useCallback(
    async (params: {
      accountId: string | null;
      lot: ClientVaultLot;
      boxes: number;
      askUnitPriceCents: number;
    }): Promise<ClientActionResult> => {
      setSubmitting(true);
      try {
        if (!params.accountId) {
          return { ok: false, message: "Sign in to list stored vault boxes on the Exchange." };
        }
        const res = await apiPost<Record<string, unknown>, Record<string, unknown>>(
          "/api/exchange/listings",
          {
            accountId: params.accountId,
            clientRequestId: crypto.randomUUID(),
            productId: params.lot.productId,
            quantity: params.boxes,
            askUnitPriceCents: params.askUnitPriceCents,
          },
        );
        if (!res.ok) {
          return { ok: false, message: res.error ?? "Exchange listing rejected." };
        }
        return {
          ok: true,
          message: `Listed ${params.boxes} box(es) of ${params.lot.mpn} on Exchange.`,
        };
      } finally {
        setSubmitting(false);
      }
    },
    [],
  );

  const requestBuybackQuote = useCallback(
    async (params: {
      accountId: string | null;
      lot: ClientVaultLot;
      boxes: number;
    }): Promise<ClientActionResult> => {
      setSubmitting(true);
      try {
        if (!params.accountId) {
          return { ok: false, message: "Sign in to request a vault buyback quote." };
        }
        const res = await apiPost<Record<string, unknown>, Record<string, unknown>>("/api/buybacks", {
          accountId: params.accountId,
          clientRequestId: crypto.randomUUID(),
          productId: params.lot.productId,
          quantity: params.boxes,
        });
        if (!res.ok) {
          return { ok: false, message: res.error ?? "Buyback quote unavailable." };
        }
        return {
          ok: true,
          message: `Buyback quote queued for ${params.boxes} box(es) of ${params.lot.mpn}.`,
        };
      } finally {
        setSubmitting(false);
      }
    },
    [],
  );

  const shipFromVault = useCallback(
    async (params: {
      accountId: string | null;
      lot: ClientVaultLot;
      boxes: number;
    }): Promise<ClientActionResult> => {
      setSubmitting(true);
      try {
        if (!params.accountId) {
          return { ok: false, message: "Sign in to initiate vault shipment." };
        }
        const res = await apiPost<Record<string, unknown>, Record<string, unknown>>("/api/signals", {
          productId: params.lot.productId,
          boxes: params.boxes,
          warehouseCode: `FP-${params.lot.hub}-01`,
        });
        if (!res.ok) {
          return { ok: false, message: res.error ?? "Unable to schedule vault release." };
        }
        return {
          ok: true,
          message: `Vault release requested for ${params.boxes} box(es) from ${params.lot.hub} hub.`,
        };
      } finally {
        setSubmitting(false);
      }
    },
    [],
  );

  return {
    submitting,
    submitOrder,
    listVaultOnExchange,
    requestBuybackQuote,
    shipFromVault,
  };
}
