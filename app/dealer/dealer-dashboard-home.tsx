"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DEALER_DESK_HREFS,
  DealerDashboard,
  type DealerBulkBatchRow,
  type DealerConsignRow,
  type DealerOfferRow,
  type DealerPayoutRow,
  type DealerSignalRow,
} from "@/app/dealer-dashboard";
import { readJson } from "../app/path-api";

type SignalsPayload = {
  signals?: Array<{
    id: string;
    source?: string;
    manufacturer?: string;
    mpn?: string;
    caliber?: string;
    boxes?: number;
    warehouseCode?: string;
    status?: string;
    createdAt?: string;
  }>;
};

type PayoutsPayload = {
  payouts?: Array<{
    id: string;
    boxes?: number;
    amountCents?: number;
    status?: string;
    createdAt?: string;
  }>;
};

type ModelPayload = {
  environment?: { mode?: "DEMO" | "PILOT" | "PRODUCTION" };
  purchasingAccount?: { accountDisplayName?: string };
  products?: Array<{
    id: string;
    manufacturer?: string;
    productName?: string;
    mpn?: string;
    caliber?: string;
    offerPriceCents?: number;
  }>;
  exchange?: {
    consignments?: Array<{
      id: string;
      manufacturer?: string;
      mpn?: string;
      productId?: string;
      quantity?: number;
      askUnitPriceCents?: number;
      status?: string;
    }>;
    dealerConsignments?: Array<{
      id: string;
      manufacturer?: string;
      mpn?: string;
      productId?: string;
      quantity?: number;
      askUnitPriceCents?: number;
      status?: string;
    }>;
  };
};

type BulkBatchPayload = {
  campaigns?: Array<{
    id: string;
    title?: string;
    status?: string;
    committedBoxes?: number;
    openingThresholdBoxes?: number;
    boxesRemaining?: number;
    minimumCommitmentBoxes?: number;
  }>;
};

export function DealerDashboardHome({
  dealerName,
  email,
  signOutHref,
}: {
  dealerName: string;
  email: string;
  signOutHref: string;
}) {
  const [signals, setSignals] = useState<DealerSignalRow[]>([]);
  const [payouts, setPayouts] = useState<DealerPayoutRow[]>([]);
  const [model, setModel] = useState<ModelPayload | null>(null);
  const [batches, setBatches] = useState<DealerBulkBatchRow[]>([]);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      readJson("/api/dealer/signals"),
      readJson("/api/dealer/payouts"),
      readJson("/api/model?audience=DEALER"),
      readJson("/api/bulk-batch"),
    ]).then((results) => {
      if (cancelled) return;
      const [signalsResult, payoutsResult, modelResult, batchResult] = results;
      const failures = results.filter((result) => result.status === "rejected").length;
      setLoadError(failures === results.length
        ? "The dealer book could not be loaded."
        : failures > 0
          ? "Some dealer book slices were unavailable — empty where missing."
          : "");

      if (signalsResult.status === "fulfilled") {
        const payload = signalsResult.value as SignalsPayload;
        setSignals((payload.signals ?? []).map((row) => ({
          id: row.id,
          source: row.source ?? "",
          manufacturer: row.manufacturer ?? "",
          mpn: row.mpn ?? "",
          caliber: row.caliber ?? "",
          boxes: Number(row.boxes ?? 0),
          warehouseCode: row.warehouseCode ?? "",
          status: row.status ?? "",
          createdAt: row.createdAt,
        })));
      }
      if (payoutsResult.status === "fulfilled") {
        const payload = payoutsResult.value as PayoutsPayload;
        setPayouts((payload.payouts ?? []).map((row) => ({
          id: row.id,
          boxes: Number(row.boxes ?? 0),
          amountCents: Number(row.amountCents ?? 0),
          status: row.status ?? "",
          createdAt: row.createdAt,
        })));
      }
      if (modelResult.status === "fulfilled") {
        setModel(modelResult.value as ModelPayload);
      }
      if (batchResult.status === "fulfilled") {
        const payload = batchResult.value as BulkBatchPayload;
        setBatches((payload.campaigns ?? []).map((campaign) => ({
          id: campaign.id,
          title: campaign.title ?? "Bulk Batch",
          status: campaign.status ?? "",
          committedBoxes: Number(campaign.committedBoxes ?? 0),
          openingThresholdBoxes: Number(campaign.openingThresholdBoxes ?? campaign.minimumCommitmentBoxes ?? 0),
          boxesRemaining: Number(campaign.boxesRemaining ?? 0),
        })));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const consignments: DealerConsignRow[] = useMemo(() => (
    (model?.exchange?.consignments ?? model?.exchange?.dealerConsignments ?? []).map((row) => ({
      id: row.id,
      manufacturer: row.manufacturer ?? "",
      mpn: row.mpn ?? row.productId ?? "",
      quantity: Number(row.quantity ?? 0),
      askUnitPriceCents: Number(row.askUnitPriceCents ?? 0),
      status: row.status ?? "",
    }))
  ), [model]);

  const offers: DealerOfferRow[] = useMemo(() => (
    (model?.products ?? []).slice(0, 8).map((product) => ({
      id: product.id,
      manufacturer: product.manufacturer ?? "",
      productName: product.productName ?? "",
      mpn: product.mpn ?? "",
      caliber: product.caliber ?? "",
      offerPriceCents: Number(product.offerPriceCents ?? 0),
    }))
  ), [model]);

  return (
    <DealerDashboard
      shopName={model?.purchasingAccount?.accountDisplayName || dealerName}
      dealerName={dealerName}
      accountEmail={email}
      signOutHref={signOutHref}
      environmentMode={model?.environment?.mode ?? "DEMO"}
      dataLabel={loadError || undefined}
      signals={signals}
      consignments={consignments}
      payouts={payouts}
      bulkBatches={batches}
      offers={offers}
      deskLinks={{
        signals: { href: DEALER_DESK_HREFS.signals },
        buy: { href: DEALER_DESK_HREFS.buy },
        consign: { href: DEALER_DESK_HREFS.consign },
        groups: { href: DEALER_DESK_HREFS.groups },
        payouts: { href: DEALER_DESK_HREFS.payouts },
        pos: { href: DEALER_DESK_HREFS.pos },
        tiers: { href: DEALER_DESK_HREFS.tiers },
        map: { href: DEALER_DESK_HREFS.map },
        claim: { href: DEALER_DESK_HREFS.claim },
      }}
    />
  );
}
