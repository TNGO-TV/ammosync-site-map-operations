"use client";

import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPost } from "./http";
import {
  SIX_HUB_NETWORK,
  type ApiState,
  type ClientActionResult,
  type HubCode,
  type OpsBuybackQueueItem,
  type OpsDailyReconciliation,
  type OpsFflVerificationItem,
  type OpsHubInventoryRow,
  type OpsPortalPayload,
  type OpsSignalRoutingItem,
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

function emptyHubs(): OpsHubInventoryRow[] {
  return SIX_HUB_NETWORK.map((h) => ({
    hub: h.code,
    warehouseCode: h.warehouseCode,
    name: h.name,
    activeSkus: 0,
    availableBoxes: 0,
    custodyBoxes: 0,
    inboundBoxes: 0,
    utilizationPct: 0,
    status: "IDLE",
  }));
}

const EMPTY_RECONCILIATION: OpsDailyReconciliation = {
  businessDate: null,
  status: "UNAVAILABLE",
  stockImbalanceCount: 0,
  custodyImbalanceCount: 0,
  moneyImbalanceCents: 0,
  unresolvedCommandCount: 0,
  workflowExceptionCount: 0,
  evidenceSha256: null,
  closedAt: null,
};

const EMPTY_OPS_DATA: OpsPortalPayload = {
  hubs: emptyHubs(),
  fflQueue: [],
  buybackQueue: [],
  signalRoutes: [],
  reconciliation: EMPTY_RECONCILIATION,
};

async function fetchOpsPortalPayload(signal?: AbortSignal): Promise<OpsPortalPayload | null> {
  const [warehousesRes, claimsRes, signalsRes, readinessRes] = await Promise.all([
    apiGet<Record<string, unknown>>("/api/warehouses", signal),
    apiGet<Record<string, unknown>>("/api/dealer-map/claims", signal),
    apiGet<Record<string, unknown>>("/api/dealer/signals", signal),
    apiGet<Record<string, unknown>>("/api/operations/launch-readiness", signal),
  ]);

  if (signal?.aborted) return null;

  const hubs = emptyHubs();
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
      const target = hubs.find((h) => h.hub === code);
      if (target) {
        target.activeSkus = Math.max(0, Math.round(Number(r.activeSkus ?? r.skuCount ?? 0)));
        target.availableBoxes = Math.max(0, Math.round(Number(r.availableBoxes ?? 0)));
        target.custodyBoxes = Math.max(0, Math.round(Number(r.custodyBoxes ?? r.vaultBoxes ?? 0)));
        target.inboundBoxes = Math.max(0, Math.round(Number(r.inboundBoxes ?? 0)));
        target.utilizationPct = Math.min(100, Math.max(0, Number(r.utilizationPct ?? 0)));
        const st = typeof r.status === "string" ? r.status.toUpperCase() : "ONLINE";
        target.status =
          st === "ONLINE" || st === "ACTIVE"
            ? "ONLINE"
            : st === "DEGRADED"
              ? "DEGRADED"
              : st === "OFFLINE"
                ? "OFFLINE"
                : "IDLE";
      }
    }
  }

  const fflQueue: OpsFflVerificationItem[] = [];
  if (claimsRes.ok && claimsRes.data) {
    const rawClaims = Array.isArray(claimsRes.data.claims)
      ? claimsRes.data.claims
      : Array.isArray(claimsRes.data)
        ? claimsRes.data
        : [];
    for (const item of rawClaims) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      if (typeof r.id !== "string") continue;
      fflQueue.push({
        id: r.id,
        fflNumber: typeof r.fflNumber === "string" ? r.fflNumber : "—",
        businessName:
          typeof r.businessName === "string"
            ? r.businessName
            : typeof r.dealerName === "string"
              ? r.dealerName
              : "—",
        state: typeof r.state === "string" ? r.state : "—",
        submittedAt: typeof r.createdAt === "string" ? r.createdAt : "—",
        atfStatus:
          r.atfStatus === "MATCHED" || r.atfStatus === "MISMATCH" || r.atfStatus === "EXPIRED"
            ? r.atfStatus
            : "PENDING",
        reviewStatus: r.status === "APPROVED" || r.status === "REJECTED" ? r.status : "QUEUED",
      });
    }
  }

  const signalRoutes: OpsSignalRoutingItem[] = [];
  if (signalsRes.ok && signalsRes.data && Array.isArray(signalsRes.data.signals)) {
    for (const item of signalsRes.data.signals) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      if (typeof r.id !== "string") continue;
      const rawSt = typeof r.status === "string" ? r.status.toUpperCase() : "OPEN";
      signalRoutes.push({
        signalId: r.id,
        mpn: typeof r.mpn === "string" ? r.mpn : "—",
        caliber: typeof r.caliber === "string" ? r.caliber : "—",
        originHub: normalizeHubCode(r.warehouseCode ?? r.originHub),
        requestedBoxes: Math.max(0, Math.round(Number(r.boxes ?? r.requestedBoxes ?? 0))),
        matchedFfl: typeof r.claimedByDealer === "string" ? r.claimedByDealer : null,
        routingLatencyMs: Math.max(0, Math.round(Number(r.routingLatencyMs ?? 0))),
        status:
          rawSt === "ROUTED" || rawSt === "CLAIMED" || rawSt === "FULFILLED" ? rawSt : "OPEN",
        updatedAt:
          typeof r.updatedAt === "string"
            ? r.updatedAt
            : typeof r.createdAt === "string"
              ? r.createdAt
              : "—",
      });
    }
  }

  const buybackQueue: OpsBuybackQueueItem[] = [];
  let reconciliation: OpsDailyReconciliation = { ...EMPTY_RECONCILIATION };

  if (readinessRes.ok && readinessRes.data) {
    const rawBuybacks = Array.isArray(readinessRes.data.buybackQueue)
      ? readinessRes.data.buybackQueue
      : [];
    for (const item of rawBuybacks) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      if (typeof r.id !== "string") continue;
      buybackQueue.push({
        id: r.id,
        memberRef: typeof r.memberRef === "string" ? r.memberRef : "—",
        mpn: typeof r.mpn === "string" ? r.mpn : "—",
        caliber: typeof r.caliber === "string" ? r.caliber : "—",
        hub: normalizeHubCode(r.hub ?? r.warehouseCode),
        boxes: Math.max(0, Math.round(Number(r.boxes ?? r.quantity ?? 0))),
        quoteTotalCents: Math.max(0, Math.round(Number(r.quoteTotalCents ?? 0))),
        inspectionStatus:
          r.inspectionStatus === "PASSED" || r.inspectionStatus === "FAILED"
            ? r.inspectionStatus
            : "PENDING",
        settlementStatus:
          r.settlementStatus === "SETTLED" || r.settlementStatus === "HOLD"
            ? r.settlementStatus
            : "QUEUED",
        createdAt: typeof r.createdAt === "string" ? r.createdAt : "—",
      });
    }

    const rec = readinessRes.data.reconciliation as Record<string, unknown> | undefined;
    if (rec && typeof rec === "object") {
      const st = typeof rec.status === "string" ? rec.status.toUpperCase() : "UNAVAILABLE";
      reconciliation = {
        businessDate: typeof rec.businessDate === "string" ? rec.businessDate : null,
        status: st === "CLEAN" || st === "OPEN" || st === "EXCEPTION" ? st : "UNAVAILABLE",
        stockImbalanceCount: Math.max(0, Math.round(Number(rec.stockImbalanceCount ?? 0))),
        custodyImbalanceCount: Math.max(0, Math.round(Number(rec.custodyImbalanceCount ?? 0))),
        moneyImbalanceCents: Math.round(Number(rec.moneyImbalanceCents ?? 0)),
        unresolvedCommandCount: Math.max(0, Math.round(Number(rec.unresolvedCommandCount ?? 0))),
        workflowExceptionCount: Math.max(
          0,
          Math.round(Number(rec.workflowIntegrityExceptionCount ?? 0)),
        ),
        evidenceSha256: typeof rec.evidenceSha256 === "string" ? rec.evidenceSha256 : null,
        closedAt: typeof rec.closedAt === "string" ? rec.closedAt : null,
      };
    }
  }

  return { hubs, fflQueue, buybackQueue, signalRoutes, reconciliation };
}

export function useOpsPortalData(): ApiState<OpsPortalPayload> {
  const [data, setData] = useState<OpsPortalPayload>(EMPTY_OPS_DATA);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchOpsPortalPayload(controller.signal).then((result) => {
      if (!result || controller.signal.aborted) return;
      setData(result);
      setError(null);
      setLastUpdatedAt(new Date().toISOString());
      setLoading(false);
    });
    return () => controller.abort();
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await fetchOpsPortalPayload();
    if (!result) return;
    setData(result);
    setLastUpdatedAt(new Date().toISOString());
    setLoading(false);
  }, []);

  return { data, loading, error, lastUpdatedAt, refresh };
}

export function useOpsActions() {
  const [submitting, setSubmitting] = useState(false);

  const runDailyClose = useCallback(async (businessDate?: string): Promise<ClientActionResult> => {
    setSubmitting(true);
    try {
      const payload = businessDate ? { businessDate } : {};
      const res = await apiPost<Record<string, unknown>, Record<string, unknown>>(
        "/api/operations/daily-close",
        payload,
      );
      if (!res.ok) {
        return { ok: false, message: res.error ?? "Daily close failed." };
      }
      return { ok: true, message: "Daily reconciliation close executed." };
    } finally {
      setSubmitting(false);
    }
  }, []);

  return { submitting, runDailyClose };
}
