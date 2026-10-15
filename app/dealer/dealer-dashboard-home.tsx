"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DealerDashboard,
  DEALER_DESK_HREFS,
  type DealerBatchRow,
  type DealerConsignRow,
  type DealerPayoutRow,
  type DealerSignalRow,
} from "@/app/dealer-dashboard";
import { readJson } from "../app/path-api";

type SignalsPayload = {
  signals?: Array<{
    id: string;
    source: string;
    manufacturer?: string;
    mpn?: string;
    caliber?: string;
    boxes?: number;
    amountCents?: number;
    warehouseCode?: string;
    status?: string;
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
  consignments?: Array<{
    id: string;
    manufacturer?: string;
    mpn?: string;
    quantity?: number;
    askUnitPriceCents?: number;
    status?: string;
  }>;
  exchange?: {
    consignments?: Array<{
      id: string;
      manufacturer?: string;
      mpn?: string;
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
  const [signals, setSignals] = useState<SignalsPayload | null>(null);
  const [payouts, setPayouts] = useState<PayoutsPayload | null>(null);
  const [model, setModel] = useState<ModelPayload | null>(null);
  const [batches, setBatches] = useState<BulkBatchPayload | null>(null);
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
      const errors: string[] = [];
      if (signalsResult.status === "fulfilled") setSignals(signalsResult.value as SignalsPayload);
      else errors.push(signalsResult.reason instanceof Error ? signalsResult.reason.message : "Signals unavailable.");
      if (payoutsResult.status === "fulfilled") setPayouts(payoutsResult.value as PayoutsPayload);
      else errors.push(payoutsResult.reason instanceof Error ? payoutsResult.reason.message : "Payouts unavailable.");
      if (modelResult.status === "fulfilled") setModel(modelResult.value as ModelPayload);
      else errors.push(modelResult.reason instanceof Error ? modelResult.reason.message : "Dealer Portal unavailable.");
      if (batchResult.status === "fulfilled") setBatches(batchResult.value as BulkBatchPayload);
      setLoadError(errors.length === 4 ? "The dealer book could not be loaded." : "");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const signalRows: DealerSignalRow[] = useMemo(() => (
    (signals?.signals ?? []).map((row) => ({
      id: row.id,
      source: row.source,
      manufacturer: row.manufacturer ?? "",
      mpn: row.mpn ?? "",
      caliber: row.caliber ?? "",
      boxes: Number(row.boxes ?? 0),
      amountCents: Number(row.amountCents ?? 0),
      warehouseCode: row.warehouseCode ?? "",
      status: row.status ?? "OPEN",
    }))
  ), [signals]);

  const payoutRows: DealerPayoutRow[] = useMemo(() => (
    (payouts?.payouts ?? []).map((row) => ({
      id: row.id,
      boxes: Number(row.boxes ?? 0),
      amountCents: Number(row.amountCents ?? 0),
      status: row.status ?? "ACCRUED",
      createdAt: row.createdAt ?? "",
    }))
  ), [payouts]);

  const consignRows: DealerConsignRow[] = useMemo(() => {
    const source = model?.exchange?.consignments ?? model?.consignments ?? [];
    return source.map((row) => ({
      id: row.id,
      manufacturer: row.manufacturer ?? "",
      mpn: row.mpn ?? "",
      quantity: Number(row.quantity ?? 0),
      askUnitPriceCents: Number(row.askUnitPriceCents ?? 0),
      status: row.status ?? "",
    }));
  }, [model]);

  const batchRows: DealerBatchRow[] = useMemo(() => (
    (batches?.campaigns ?? []).map((row) => ({
      id: row.id,
      title: row.title ?? "Bulk Batch",
      status: row.status ?? "",
      committedBoxes: Number(row.committedBoxes ?? 0),
      openingThresholdBoxes: Number(row.openingThresholdBoxes ?? row.minimumCommitmentBoxes ?? 0),
    }))
  ), [batches]);

  return (
    <DealerDashboard
      dealerName={dealerName}
      accountDisplayName={model?.purchasingAccount?.accountDisplayName || dealerName}
      accountEmail={email}
      signOutHref={signOutHref}
      environmentMode={model?.environment?.mode ?? "DEMO"}
      variant="portal"
      allowSandboxWrites
      dataLabel={loadError ? "Book unavailable — empty shell" : undefined}
      signals={signalRows}
      payouts={payoutRows}
      consignments={consignRows}
      batches={batchRows}
      deskLinks={{
        signals: { href: DEALER_DESK_HREFS.signals },
        buy: { href: DEALER_DESK_HREFS.buy },
        consign: { href: DEALER_DESK_HREFS.consign },
        batch: { href: DEALER_DESK_HREFS.batch },
        payouts: { href: DEALER_DESK_HREFS.payouts },
        pos: { href: DEALER_DESK_HREFS.pos },
        tiers: { href: DEALER_DESK_HREFS.tiers },
        map: { href: DEALER_DESK_HREFS.map },
        claim: { href: DEALER_DESK_HREFS.claim },
        questionnaire: { href: DEALER_DESK_HREFS.questionnaire },
      }}
    />
  );
}
