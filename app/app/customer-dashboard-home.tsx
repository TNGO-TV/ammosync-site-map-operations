"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CustomerDashboard,
  CUSTOMER_DESK_HREFS,
  type DashboardActivity,
  type DashboardGroupBuy,
  type DashboardHotDeal,
  type DashboardQuoteRow,
  type DashboardVaultLot,
  type DashboardVerification,
} from "@/app/customer-dashboard";
import { readJson } from "./path-api";

type ModelPayload = {
  environment?: { mode?: "DEMO" | "PILOT" | "PRODUCTION" };
  purchasingAccount?: {
    accountId?: string;
    accountDisplayName?: string;
    accountType?: "CONSUMER" | "DEALER";
    canTransact?: boolean;
    operationsPreview?: boolean;
  };
  balances?: {
    storeCreditCents?: number;
    storeCreditAvailableCents?: number;
    cashPendingCents?: number;
    cashAvailableCents?: number;
  };
  positions?: Array<{
    productId: string;
    manufacturer: string;
    productName: string;
    caliber: string;
    specification: string;
    packSize: number;
    mpn: string;
    sealedBoxes: number;
    availableForBuybackBoxes?: number;
    reservedBoxes?: number;
    marketReferenceCents: number;
    status: string;
  }>;
  products?: Array<{
    id: string;
    manufacturer: string;
    productName: string;
    caliber: string;
    specification: string;
    packSize: number;
    mpn: string;
    offerPriceCents?: number;
    offer?: { minimumBoxes?: number; audience?: string; displayUnit?: string };
    market?: { indexPriceCents?: number; changePct?: number };
    inventoryBoxes?: number;
  }>;
  groupBuys?: Array<{
    id: string;
    title: string;
    status: string;
    experienceLabel: string;
    committedBoxes: number;
    openingThresholdBoxes: number;
    boxesRemaining: number;
    offerPricePerBoxCents: number;
    product?: { manufacturer?: string; caliber?: string };
  }>;
  buybacks?: Array<{ status?: string }>;
  activity?: Array<{
    id: string;
    category: string;
    detail: string;
    state: string;
    createdAt: string;
  }>;
  exchange?: {
    listings?: Array<{
      id: string;
      manufacturer: string;
      productName: string;
      mpn: string;
      caliber: string;
      quantityAvailable?: number;
      quantityListed?: number;
      askUnitPriceCents: number;
      status: string;
      ownedByMe?: number | boolean;
    }>;
  };
};

const ACTIVE_BUYBACKS = new Set(["REVIEW_PENDING", "OFFERED", "INSPECTION_PENDING", "PAYOUT_SCHEDULED"]);

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function CustomerDashboardHome({
  customerName,
  email,
  signOutHref,
}: {
  customerName: string;
  email: string;
  signOutHref: string;
}) {
  const [model, setModel] = useState<ModelPayload | null>(null);
  const [sandbox, setSandbox] = useState<{ stripeConfigured?: boolean } | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      readJson("/api/model?audience=CONSUMER"),
      readJson("/api/app/sandbox/deposit"),
    ]).then((results) => {
      if (cancelled) return;
      const [modelResult, sandboxResult] = results;
      if (modelResult.status === "fulfilled") {
        setModel(modelResult.value as ModelPayload);
        setLoadError("");
      } else {
        setModel(null);
        setLoadError(modelResult.reason instanceof Error ? modelResult.reason.message : "The account book could not be loaded.");
      }
      if (sandboxResult.status === "fulfilled") {
        const body = sandboxResult.value as { configured?: boolean };
        setSandbox({ stripeConfigured: body.configured === true });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const vaultLots: DashboardVaultLot[] = useMemo(() => (
    (model?.positions ?? []).map((position) => {
      const packSizeRaw = Number(position.packSize);
      const sealedRaw = Number(position.sealedBoxes);
      return {
        id: position.productId,
        manufacturer: position.manufacturer,
        productName: position.productName,
        caliber: position.caliber,
        specification: position.specification,
        packSize: Number.isFinite(packSizeRaw) && packSizeRaw > 0 ? packSizeRaw : 0,
        mpn: position.mpn,
        sealedBoxes: Number.isFinite(sealedRaw) ? sealedRaw : 0,
        availableBoxes: Number(position.availableForBuybackBoxes ?? 0) || 0,
        reservedBoxes: Number(position.reservedBoxes ?? 0) || 0,
        marketReferenceCents: Number(position.marketReferenceCents) || 0,
        status: position.status,
      };
    })
  ), [model]);

  const groupBuys: DashboardGroupBuy[] = useMemo(() => (
    (model?.groupBuys ?? []).map((campaign) => ({
      id: campaign.id,
      title: campaign.title,
      caliber: campaign.product?.caliber ?? "",
      manufacturer: campaign.product?.manufacturer ?? "",
      committedBoxes: campaign.committedBoxes,
      openingThresholdBoxes: campaign.openingThresholdBoxes,
      boxesRemaining: campaign.boxesRemaining,
      offerPricePerBoxCents: campaign.offerPricePerBoxCents,
      status: campaign.status,
      experienceLabel: campaign.experienceLabel,
    }))
  ), [model]);

  const quoteRows: DashboardQuoteRow[] = useMemo(() => (
    (model?.exchange?.listings ?? [])
      .filter((listing) => listing.status === "ACTIVE")
      .map((listing) => ({
        id: listing.id,
        side: "ask" as const,
        manufacturer: listing.manufacturer,
        productName: listing.productName,
        mpn: listing.mpn,
        caliber: listing.caliber,
        quantityBoxes: listing.quantityAvailable ?? listing.quantityListed ?? 0,
        unitPriceCents: listing.askUnitPriceCents,
        status: listing.status,
        ownedByMe: Boolean(listing.ownedByMe),
      }))
  ), [model]);

  const hotDeals: DashboardHotDeal[] = useMemo(() => (
    (model?.products ?? []).slice(0, 4).map((product) => ({
      id: product.id,
      brand: product.manufacturer,
      productLine: product.productName,
      caliber: product.caliber,
      specification: product.specification,
      packSize: product.packSize,
      sku: product.mpn,
      priceCents: product.offerPriceCents ?? 0,
      marketPriceCents: product.market?.indexPriceCents,
      trendLabel: typeof product.market?.changePct === "number"
        ? `${Math.abs(product.market.changePct).toFixed(1)}% book movement`
        : "Book row",
      trendDirection: (product.market?.changePct ?? 0) > 0 ? "up" : (product.market?.changePct ?? 0) < 0 ? "down" : "steady",
      inventoryLabel: typeof product.inventoryBoxes === "number" ? `${product.inventoryBoxes} boxes on shelf` : undefined,
    }))
  ), [model]);

  const recentActivity: DashboardActivity[] = useMemo(() => (
    (model?.activity ?? []).slice(0, 8).map((item) => ({
      id: item.id,
      title: item.category === "BUYBACK" ? "Buyback update" : item.category === "CUSTODY" ? "Stored inventory" : `${item.category.slice(0, 1)}${item.category.slice(1).toLowerCase()} update`,
      detail: item.detail,
      timestamp: formatTime(item.createdAt),
      status: item.state,
    }))
  ), [model]);

  const verification: DashboardVerification = model?.purchasingAccount?.operationsPreview
    ? {
        tone: "preview",
        label: "Read-only preview",
        detail: "This session can read the book. Identity-provider sandbox is not connected in this shell.",
      }
    : model?.purchasingAccount?.canTransact
      ? {
          tone: "verified",
          label: "Member active",
          detail: "Purchasing membership is active. This badge is not a live KYC result.",
        }
      : {
          tone: "pending",
          label: "Verification needed",
          detail: loadError || "Membership is not transact-ready. Identity-provider sandbox wires next.",
        };

  const storedMarketCents = vaultLots.reduce((sum, lot) => sum + (lot.marketReferenceCents || 0), 0);
  const storeCreditCents = Number(model?.balances?.storeCreditAvailableCents ?? model?.balances?.storeCreditCents ?? 0);
  const cashPendingCents = Number(model?.balances?.cashPendingCents ?? 0);
  const cashAvailableCents = Number(model?.balances?.cashAvailableCents ?? 0);
  const activeBuybacks = (model?.buybacks ?? []).filter((item) => ACTIVE_BUYBACKS.has(String(item.status))).length;
  const noop = () => undefined;

  return (
    <CustomerDashboard
      audience="CONSUMER"
      accountDisplayName={model?.purchasingAccount?.accountDisplayName || customerName}
      customerName={customerName}
      accountEmail={email}
      signOutHref={signOutHref}
      storedMarketCents={storedMarketCents}
      storeCreditCents={storeCreditCents}
      cashPendingCents={cashPendingCents}
      cashAvailableCents={cashAvailableCents}
      activeBuybacks={activeBuybacks}
      hotDeals={hotDeals}
      recentActivity={recentActivity}
      vaultLots={vaultLots}
      groupBuys={groupBuys}
      quoteRows={quoteRows}
      verification={verification}
      environmentMode={model?.environment?.mode ?? "DEMO"}
      purchasingAccountId={model?.purchasingAccount?.accountId ?? null}
      sandbox={{
        stripeConfigured: sandbox?.stripeConfigured,
      }}
      dataLabel={loadError ? "Book unavailable — empty shell" : undefined}
      deskLinks={{
        vault: { href: CUSTOMER_DESK_HREFS.vault },
        groups: { href: CUSTOMER_DESK_HREFS.groups },
        trade: { href: CUSTOMER_DESK_HREFS.trade },
        account: { href: CUSTOMER_DESK_HREFS.account },
        buy: { href: CUSTOMER_DESK_HREFS.buy },
        deliver: { href: CUSTOMER_DESK_HREFS.deliver },
        range: { href: CUSTOMER_DESK_HREFS.range },
      }}
      onShop={noop}
      onStored={noop}
      onAccount={noop}
      onActivity={noop}
      onIntelligence={noop}
      onHotDeal={noop}
      onRange={noop}
      onGroupBuy={noop}
    />
  );
}
