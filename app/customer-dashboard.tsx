"use client";

import "./globals.css";
import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ClientPortalChrome, type ClientPortalNavItem } from "./client-portal-chrome";
import styles from "./customer-dashboard.module.css";

/**
 * Customer dashboard (clients.ammosync.com → /app).
 *
 * Money and delivery quick actions hit sandbox adapters:
 *   - Deposit Ammo → Stripe test Checkout (PRODUCTION capture stays off)
 *   - Request Delivery / Request Release → Delivery hub-custody sandbox
 * Identity-provider sandbox for the compliance badge is still later.
 *
 * Never mix onto /dealer. Customer pays AmmoSync only. Do not claim live money
 * from a fake DEMO path. Carrier dispatch stays off.
 */

export type DashboardHotDeal = {
  id: string;
  brand: string;
  productLine: string;
  caliber: string;
  specification: string;
  packSize: number;
  sku: string;
  priceCents: number;
  marketPriceCents?: number;
  trendLabel: string;
  trendDirection?: "up" | "down" | "steady";
  inventoryLabel?: string;
};

export type DashboardActivity = {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  status?: string;
};

export type DashboardNavId = "dashboard" | "buy" | "vault" | "groups" | "trade" | "deliver";

export type DashboardVaultLot = {
  id: string;
  manufacturer: string;
  productName: string;
  caliber: string;
  specification: string;
  packSize: number;
  mpn: string;
  sealedBoxes: number;
  availableBoxes: number;
  reservedBoxes: number;
  marketReferenceCents: number;
  status: string;
};

export type DashboardGroupBuy = {
  id: string;
  title: string;
  caliber: string;
  manufacturer: string;
  committedBoxes: number;
  openingThresholdBoxes: number;
  boxesRemaining: number;
  offerPricePerBoxCents: number;
  status: string;
  experienceLabel: string;
};

export type DashboardQuoteRow = {
  id: string;
  side: "bid" | "ask";
  manufacturer: string;
  productName: string;
  mpn: string;
  caliber: string;
  quantityBoxes: number;
  unitPriceCents: number;
  status: string;
  ownedByMe?: boolean;
};

export type DashboardVerification = {
  tone: "verified" | "pending" | "blocked" | "preview";
  label: string;
  detail: string;
};

export type DashboardDeskLink = {
  href?: string;
  onClick?: () => void;
};

export type CustomerDashboardProps = {
  audience: "CONSUMER" | "DEALER";
  accountDisplayName: string;
  customerName: string;
  accountEmail?: string;
  signOutHref?: string;
  storedMarketCents: number;
  storeCreditCents: number;
  cashPendingCents: number;
  cashAvailableCents: number;
  activeBuybacks: number;
  hotDeals: DashboardHotDeal[];
  recentActivity: DashboardActivity[];
  vaultLots?: DashboardVaultLot[];
  groupBuys?: DashboardGroupBuy[];
  quoteRows?: DashboardQuoteRow[];
  verification?: DashboardVerification;
  environmentMode?: "DEMO" | "PILOT" | "PRODUCTION";
  dataLabel?: string;
  variant?: "portal" | "embedded";
  purchasingAccountId?: string | null;
  sandbox?: {
    stripeConfigured?: boolean;
    stripeMessage?: string;
    deliveryMessage?: string;
  };
  deskLinks?: {
    vault?: DashboardDeskLink;
    groups?: DashboardDeskLink;
    trade?: DashboardDeskLink;
    account?: DashboardDeskLink;
    buy?: DashboardDeskLink;
    deliver?: DashboardDeskLink;
    range?: DashboardDeskLink;
  };
  onShop: () => void;
  onIntelligence: () => void;
  onStored: () => void;
  onAccount: () => void;
  onActivity: () => void;
  onHotDeal: (id: string) => void;
  onRange: () => void;
  onGroupBuy: () => void;
};

export const CUSTOMER_DASHBOARD_NAV: ReadonlyArray<{
  id: DashboardNavId;
  label: string;
  href: string;
}> = [
  { id: "dashboard", label: "Dashboard", href: "/app" },
  { id: "vault", label: "Vault", href: "/app/vault" },
  { id: "buy", label: "Place order", href: "/app/buy" },
  { id: "groups", label: "Group Buy", href: "/app/group-buy" },
  { id: "trade", label: "Trade", href: "/app/trade" },
  { id: "deliver", label: "Deliver", href: "/app/deliver" },
];

export const CUSTOMER_SECONDARY_NAV: ReadonlyArray<{
  id: "range" | "buyback" | "account" | "help";
  label: string;
  href: string;
}> = [
  { id: "range", label: "RangeSync", href: "/app/range" },
  { id: "buyback", label: "Buyback", href: "/app/buyback" },
  { id: "account", label: "Account", href: "/app/account" },
  { id: "help", label: "Help", href: "/app/help" },
];

export const CUSTOMER_DESK_HREFS = {
  buy: "/app/buy",
  groups: "/app/group-buy",
  range: "/app/range",
  trade: "/app/trade",
  buyback: "/app/buyback",
  deliver: "/app/deliver",
  vault: "/app/vault",
  account: "/app/account",
} as const;

export const DASHBOARD_SHELL_NOTICE =
  "Sandbox paths. PRODUCTION capture stays off. Carrier dispatch is off. No live money. Customer pays AmmoSync only.";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

const roundsFormat = new Intl.NumberFormat("en-US");

const ALLOCATION_COLORS = ["#1b3658", "#3d6b8a", "#2f6f5e", "#8a6a2f", "#5c6b7a"];

function money(cents: number) {
  return currency.format(cents / 100);
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || "there";
}

function finiteNonNeg(value: unknown) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Boxes × pack size; bad/missing numbers never become NaN in the UI. */
function lotRounds(lot: DashboardVaultLot) {
  return finiteNonNeg(lot.sealedBoxes) * finiteNonNeg(lot.packSize);
}

export function vaultRoundCount(lots: DashboardVaultLot[]) {
  return lots.reduce((total, lot) => total + lotRounds(lot), 0);
}

function formatRounds(value: number) {
  return Number.isFinite(value) ? roundsFormat.format(value) : "0";
}

function failClosedMessage(action: string) {
  return `${action} is preview-only on this layout. ${DASHBOARD_SHELL_NOTICE}`;
}

function sandboxPreviewMessage(action: string) {
  return `${action} runs on the signed-in /app portal. ${DASHBOARD_SHELL_NOTICE}`;
}

async function postSandbox(path: string, body: Record<string, unknown>) {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({})) as { message?: string; checkout?: { url?: string }; deliverHref?: string };
  if (!response.ok) {
    throw new Error(typeof payload.message === "string" ? payload.message : `Sandbox request failed (${response.status})`);
  }
  return payload;
}

function clientNavHref(
  item: (typeof CUSTOMER_DASHBOARD_NAV)[number],
  deskLinks?: CustomerDashboardProps["deskLinks"],
) {
  if (item.id === "buy") return deskLinks?.buy?.href ?? item.href;
  if (item.id === "vault") return deskLinks?.vault?.href ?? item.href;
  if (item.id === "groups") return deskLinks?.groups?.href ?? item.href;
  if (item.id === "trade") return deskLinks?.trade?.href ?? item.href;
  if (item.id === "deliver") return deskLinks?.deliver?.href ?? item.href;
  return item.href;
}

function defaultVerification(
  _audience: "CONSUMER" | "DEALER",
): DashboardVerification {
  return {
    tone: "pending",
    label: "Not confirmed",
    detail: "Member verification is a shell badge until the identity-provider sandbox is wired. This is not a live KYC result.",
  };
}

function DeskControl({
  link,
  children,
  className,
}: {
  link?: DashboardDeskLink;
  children: ReactNode;
  className?: string;
}) {
  if (!link?.href && !link?.onClick) return null;
  if (link.href) {
    return (
      <Link className={className} href={link.href} onClick={link.onClick}>
        {children}
      </Link>
    );
  }
  return (
    <button className={className} type="button" onClick={link.onClick}>
      {children}
    </button>
  );
}

function SecondaryNavIcon({ id }: { id: "range" | "buyback" | "account" | "help" }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true as const };
  if (id === "range") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.7" />
        <path d="M12 4v2.5M12 17.5V20M4 12h2.5M17.5 12H20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === "buyback") {
    return (
      <svg {...common}>
        <path d="M7 7h10M17 7l-3-3M17 7l-3 3M17 17H7M7 17l3-3M7 17l3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (id === "help") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
        <path d="M9.5 9.5a2.5 2.5 0 1 1 3.2 2.4c-.7.3-1.2.9-1.2 1.6V14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="12" cy="17" r="0.8" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="9" r="3" stroke="currentColor" strokeWidth="1.7" />
      <path d="M5.5 19c.8-3 3.1-4.5 6.5-4.5s5.7 1.5 6.5 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function NavIcon({ id }: { id: DashboardNavId }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true as const };
  if (id === "dashboard") {
    return (
      <svg {...common}>
        <rect x="3" y="3" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
        <rect x="13" y="3" width="8" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
        <rect x="13" y="10" width="8" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
        <rect x="3" y="13" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
      </svg>
    );
  }
  if (id === "buy") {
    return (
      <svg {...common}>
        <path d="M4 7h16l-1.4 10.2A2 2 0 0 1 16.6 19H7.4a2 2 0 0 1-2-1.8L4 7Z" stroke="currentColor" strokeWidth="1.7" />
        <path d="M8 7V6a4 4 0 0 1 8 0v1" stroke="currentColor" strokeWidth="1.7" />
      </svg>
    );
  }
  if (id === "vault") {
    return (
      <svg {...common}>
        <rect x="4" y="7" width="16" height="13" rx="2" stroke="currentColor" strokeWidth="1.7" />
        <path d="M8 7V5.5A4 4 0 0 1 16 5.5V7" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="12" cy="13.5" r="1.6" fill="currentColor" />
      </svg>
    );
  }
  if (id === "groups") {
    return (
      <svg {...common}>
        <circle cx="9" cy="9" r="3" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="16" cy="10" r="2.4" stroke="currentColor" strokeWidth="1.7" />
        <path d="M4.5 18c.6-2.6 2.6-4 4.5-4s3.9 1.4 4.5 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M13.5 18c.4-1.6 1.6-2.6 3-2.6 1.5 0 2.6 1 3 2.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === "trade") {
    return (
      <svg {...common}>
        <path d="M7 7h10M17 7l-3-3M17 7l-3 3M17 17H7M7 17l3-3M7 17l3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M4 8h16v10H4Z" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 8V6.5A2.5 2.5 0 0 1 10.5 4h3A2.5 2.5 0 0 1 16 6.5V8" stroke="currentColor" strokeWidth="1.7" />
      <path d="M4 13h16" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function StatusDot({ tone }: { tone: DashboardVerification["tone"] | "empty" | "open" | "ask" | "bid" }) {
  return <i className={`${styles.statusDot} ${styles[`tone-${tone}`]}`} aria-hidden />;
}

export function CustomerDashboard({
  audience,
  accountDisplayName,
  customerName,
  accountEmail,
  signOutHref,
  storedMarketCents,
  storeCreditCents,
  cashPendingCents,
  cashAvailableCents,
  activeBuybacks,
  hotDeals,
  recentActivity,
  vaultLots = [],
  groupBuys = [],
  quoteRows = [],
  verification,
  environmentMode = "DEMO",
  dataLabel,
  variant = "portal",
  purchasingAccountId,
  sandbox,
  deskLinks,
  onShop,
  onIntelligence,
  onStored,
  onAccount,
  onActivity,
  onHotDeal,
  onRange,
  onGroupBuy,
}: CustomerDashboardProps) {
  const [nav, setNav] = useState<DashboardNavId>("dashboard");
  const [notice, setNotice] = useState<string | null>(null);
  const [sandboxBusy, setSandboxBusy] = useState<string | null>(null);
  const resolvedVerification = verification ?? defaultVerification(audience);
  const rounds = vaultRoundCount(vaultLots);
  const liveGroupBuys = groupBuys.filter((item) => item.status === "OPEN" || item.status === "LOCKED" || item.status === "ACCEPTING");
  const bookLabel = dataLabel
    ?? (environmentMode === "DEMO" ? "DEMO account book" : `${environmentMode} account book`);

  const allocation = useMemo(() => {
    const byCaliber = new Map<string, number>();
    for (const lot of vaultLots) {
      const value = lotRounds(lot);
      if (!Number.isFinite(value) || value <= 0) continue;
      byCaliber.set(lot.caliber, (byCaliber.get(lot.caliber) ?? 0) + value);
    }
    const total = [...byCaliber.values()].reduce((sum, value) => sum + value, 0);
    const slices = [...byCaliber.entries()]
      .sort((a, b) => b[1] - a[1])
      .reduce<Array<{ label: string; value: number; pct: number; start: number; end: number; color: string }>>(
        (acc, [label, value], index) => {
          const pct = total > 0 ? (value / total) * 100 : 0;
          const start = acc.at(-1)?.end ?? 0;
          return [...acc, {
            label,
            value,
            pct,
            start,
            end: start + pct,
            color: ALLOCATION_COLORS[index % ALLOCATION_COLORS.length],
          }];
        },
        [],
      );
    return { total, slices };
  }, [vaultLots]);

  async function runClientSandbox(
    action: "Deposit Ammo" | "Request Delivery" | "Request Release",
    lot?: DashboardVaultLot,
  ) {
    if (audience !== "CONSUMER") {
      setNotice("Client sandbox actions stay on /app. Shop rails stay on /dealer.");
      return;
    }
    if (variant !== "portal" || !purchasingAccountId) {
      setNotice(sandboxPreviewMessage(action));
      return;
    }
    if (action === "Request Release" && !lot) {
      setNotice("Pick a sealed lot in Vault, then Request Release. Carrier dispatch is off.");
      return;
    }
    setSandboxBusy(action);
    try {
      if (action === "Deposit Ammo") {
        const result = await postSandbox("/api/app/sandbox/deposit", {
          accountId: purchasingAccountId,
          origin: window.location.origin,
        });
        setNotice(result.message ?? DASHBOARD_SHELL_NOTICE);
        if (result.checkout?.url) {
          window.location.assign(result.checkout.url);
          return;
        }
        return;
      }
      const result = await postSandbox("/api/app/sandbox/delivery", {
        action: action === "Request Release" ? "REQUEST_RELEASE" : "REQUEST_DELIVERY",
        productId: lot?.id,
        mpn: lot?.mpn,
      });
      setNotice(result.message ?? DASHBOARD_SHELL_NOTICE);
      if (action === "Request Delivery" && result.deliverHref) {
        window.location.assign(result.deliverHref);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : `${action} failed. PRODUCTION capture stays off.`);
    } finally {
      setSandboxBusy(null);
    }
  }

  const primaryNav: ClientPortalNavItem[] = CUSTOMER_DASHBOARD_NAV.map((item) => ({
    id: item.id,
    label: item.label,
    icon: <NavIcon id={item.id} />,
    href: item.id === "dashboard" ? undefined : clientNavHref(item, deskLinks),
    onClick: item.id === "dashboard" ? () => setNav(item.id) : deskLinkClick(item.id, deskLinks),
    current: nav === item.id,
  }));

  const secondaryNav: ClientPortalNavItem[] = CUSTOMER_SECONDARY_NAV.map((item) => ({
    id: item.id,
    label: item.label,
    icon: <SecondaryNavIcon id={item.id} />,
    href: item.id === "range"
      ? deskLinks?.range?.href ?? item.href
      : item.id === "account"
        ? deskLinks?.account?.href ?? item.href
        : item.href,
    onClick: item.id === "range" ? deskLinks?.range?.onClick : item.id === "account" ? deskLinks?.account?.onClick : undefined,
  }));

  return (
    <ClientPortalChrome
      navItems={primaryNav}
      secondaryItems={secondaryNav}
      accountName={accountDisplayName}
      accountEmail={accountEmail}
      accountHref={deskLinks?.account?.href}
      onAccount={onAccount}
      signOutHref={signOutHref}
      environmentMode={environmentMode}
      bookLabel={bookLabel}
      variant={variant}
      banner={`SANDBOX · Customer pays AmmoSync only · PRODUCTION capture off · Carrier dispatch off${
        sandbox?.stripeConfigured === true
          ? " · Stripe test Checkout attached"
          : sandbox?.stripeConfigured === false
            ? " · Stripe test key not attached yet"
            : ""
      }`}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
    >
      <DashboardHome
        audience={audience}
        customerName={customerName}
        storedMarketCents={storedMarketCents}
        storeCreditCents={storeCreditCents}
        cashPendingCents={cashPendingCents}
        cashAvailableCents={cashAvailableCents}
        activeBuybacks={activeBuybacks}
        rounds={rounds}
        verification={resolvedVerification}
        allocation={allocation}
        vaultLots={vaultLots}
        liveGroupBuys={liveGroupBuys}
        groupBuys={groupBuys}
        hotDeals={hotDeals}
        quoteRows={quoteRows}
        deskLinks={deskLinks}
        onIntelligence={onIntelligence}
        onShop={onShop}
        onStored={onStored}
        onGroupBuy={onGroupBuy}
        onHotDeal={onHotDeal}
        sandboxBusy={sandboxBusy}
        onDepositAmmo={() => void runClientSandbox("Deposit Ammo")}
        onRequestDelivery={(lot) => void runClientSandbox("Request Delivery", lot)}
        onRequestRelease={(lot) => void runClientSandbox("Request Release", lot)}
      />

      <p className={styles.disclosure}>
        Book values are the signed-in client ledger, or an honest empty state.
        Place order, Vault, Group Buy, Trade, Deliver, and Release a Flare are client rails.
        Customers never see /dealer or dealer sell signals.
        Deposit Ammo opens Stripe test Checkout when a test key is attached. Request Delivery and Request Release write hub-custody sandbox events. Carrier dispatch is off. PRODUCTION capture stays off. Not live money.
        RangeSync remains on the existing desk.
        {" "}
        <DeskControl className={styles.textLink} link={deskLinks?.range ?? { onClick: onRange }}>
          Open RangeSync desk
        </DeskControl>
        {" · "}
        <Link className={styles.textLink} href="/news" onClick={onIntelligence}>Market Lab briefs</Link>
        {" · "}
        <DeskControl className={styles.textLink} link={deskLinks?.account ?? { onClick: onAccount }}>
          Open account desk
        </DeskControl>
      </p>
    </ClientPortalChrome>
  );
}

function deskLinkClick(
  id: DashboardNavId,
  deskLinks?: CustomerDashboardProps["deskLinks"],
) {
  if (id === "buy") return deskLinks?.buy?.onClick;
  if (id === "vault") return deskLinks?.vault?.onClick;
  if (id === "groups") return deskLinks?.groups?.onClick;
  if (id === "trade") return deskLinks?.trade?.onClick;
  if (id === "deliver") return deskLinks?.deliver?.onClick;
  return undefined;
}

function DashboardHome({
  audience,
  customerName,
  storedMarketCents,
  storeCreditCents,
  cashPendingCents,
  cashAvailableCents,
  activeBuybacks,
  rounds,
  verification,
  allocation,
  vaultLots,
  liveGroupBuys,
  groupBuys,
  hotDeals,
  quoteRows,
  deskLinks,
  onShop,
  onIntelligence,
  onStored,
  onGroupBuy,
  onHotDeal,
  sandboxBusy,
  onDepositAmmo,
  onRequestDelivery,
  onRequestRelease,
}: {
  audience: "CONSUMER" | "DEALER";
  customerName: string;
  storedMarketCents: number;
  storeCreditCents: number;
  cashPendingCents: number;
  cashAvailableCents: number;
  activeBuybacks: number;
  rounds: number;
  verification: DashboardVerification;
  allocation: { total: number; slices: Array<{ label: string; value: number; pct: number; start?: number; end?: number; color: string }> };
  vaultLots: DashboardVaultLot[];
  liveGroupBuys: DashboardGroupBuy[];
  groupBuys: DashboardGroupBuy[];
  hotDeals: DashboardHotDeal[];
  quoteRows: DashboardQuoteRow[];
  deskLinks?: CustomerDashboardProps["deskLinks"];
  onShop: () => void;
  onIntelligence: () => void;
  onStored: () => void;
  onGroupBuy: () => void;
  onHotDeal: (id: string) => void;
  sandboxBusy: string | null;
  onDepositAmmo: () => void;
  onRequestDelivery: (lot?: DashboardVaultLot) => void;
  onRequestRelease: (lot?: DashboardVaultLot) => void;
}) {
  const donutStyle = allocation.slices.length > 0
    ? {
        background: `conic-gradient(${allocation.slices
          .map((slice) => `${slice.color} ${slice.start ?? 0}% ${slice.end ?? slice.pct}%`)
          .join(", ")})`,
      }
    : undefined;

  return (
    <>
      <div className={styles.welcomeRow}>
        <div>
          <h1>Your positions</h1>
          <p>Vault holdings and status first. Place order is a separate desk when you need the shelf.</p>
        </div>
        <div className={styles.welcomeActions}>
          <button
            type="button"
            className={styles.ghostButton}
            disabled={sandboxBusy !== null}
            onClick={onDepositAmmo}
          >
            Deposit Ammo
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            disabled={sandboxBusy !== null}
            onClick={() => onRequestDelivery()}
          >
            Request Delivery
          </button>
        </div>
      </div>

      <p className={styles.creditLine}>
        AmmoSync credit {money(storeCreditCents)}
        {activeBuybacks > 0 ? ` · ${activeBuybacks} buyback${activeBuybacks === 1 ? "" : "s"} open` : ""}
        {cashPendingCents + cashAvailableCents > 0
          ? ` · pending ${money(cashPendingCents)} · available ${money(cashAvailableCents)}`
          : ""}
        . Spends on AmmoSync only.
      </p>

      <section className={styles.kpiRow} aria-label="Account snapshot">
        <article>
          <span>Account value</span>
          <strong>{money(storedMarketCents)}</strong>
          <small>Indicative vault book. Not withdrawable cash.</small>
        </article>
        <article>
          <span>Vault rounds</span>
          <strong>{formatRounds(rounds)}</strong>
          <small>{
            vaultLots.length === 0
              ? "Vault is empty."
              : rounds > 0
                ? `${vaultLots.length} lot${vaultLots.length === 1 ? "" : "s"} · boxes × pack size`
                : `${vaultLots.length} lot${vaultLots.length === 1 ? "" : "s"} · pack size missing or zero — rounds not counted`
          }</small>
        </article>
        <article>
          <span>Verification</span>
          <strong className={styles[`text-${verification.tone}`]}>
            <StatusDot tone={verification.tone} />
            {verification.label}
          </strong>
          <small>{verification.detail}</small>
        </article>
      </section>

      
      <section className={styles.explore} aria-labelledby="explore-title">
        <header className={styles.exploreHead}>
          <div>
            <p className={styles.exploreEyebrow}>Then explore</p>
            <h2 id="explore-title">Opportunities on AmmoSync</h2>
            <p className={styles.exploreLede}>
              Live shelf, Flares, Group Buy, and Trade — come back for the next win, not another order form.
            </p>
          </div>
        </header>
        <ul className={styles.exploreGrid}>
          <li>
            <Link className={styles.exploreCard} href="/news" onClick={onIntelligence}>
              <span>Signals</span>
              <strong>Live market signals</strong>
              <small>Trends and briefs first — open for chart + facts.</small>
            </Link>
          </li>
          <li>
            <DeskControl className={styles.exploreCard} link={deskLinks?.buy ?? { href: CUSTOMER_DESK_HREFS.buy, onClick: onShop }}>
              <span>Live shelf</span>
              <strong>Place order</strong>
              <small>Buy lots into vault or pickup. Secondary to your holdings.</small>
            </DeskControl>
          </li>
          <li>
            <DeskControl className={styles.exploreCard} link={deskLinks?.buy ?? { href: CUSTOMER_DESK_HREFS.buy, onClick: onShop }}>
              <span>Flare</span>
              <strong>Release a Flare</strong>
              <small>No stock at the hub? Post demand. Not a purchase.</small>
            </DeskControl>
          </li>
          <li>
            <DeskControl className={styles.exploreCard} link={deskLinks?.groups ?? { href: CUSTOMER_DESK_HREFS.groups, onClick: onGroupBuy }}>
              <span>Group Buy</span>
              <strong>Join a roster</strong>
              <small>All commit. All confirm. Volume without a giant crowd.</small>
            </DeskControl>
          </li>
          <li>
            <DeskControl className={styles.exploreCard} link={deskLinks?.trade ?? { href: CUSTOMER_DESK_HREFS.trade }}>
              <span>Trade</span>
              <strong>Create a trade offer</strong>
              <small>Vault to vault. Verified. No meetup.</small>
            </DeskControl>
          </li>
          <li>
            <DeskControl className={styles.exploreCard} link={deskLinks?.deliver ?? { href: CUSTOMER_DESK_HREFS.deliver }}>
              <span>Deliver</span>
              <strong>Request delivery</strong>
              <small>Sandbox hub custody. Carrier dispatch off.</small>
            </DeskControl>
          </li>
        </ul>
        <nav className={styles.ecosystem} aria-label="Whole client ecosystem">
          <span>Also here</span>
          <DeskControl className={styles.ecoLink} link={deskLinks?.vault ?? { href: CUSTOMER_DESK_HREFS.vault, onClick: onStored }}>Vault</DeskControl>
          <DeskControl className={styles.ecoLink} link={deskLinks?.range ?? { href: CUSTOMER_DESK_HREFS.range }}>RangeSync</DeskControl>
          <Link className={styles.ecoLink} href={CUSTOMER_DESK_HREFS.buyback}>Buyback</Link>
          <Link className={styles.ecoLink} href={deskLinks?.account?.href ?? CUSTOMER_DESK_HREFS.account}>Account</Link>
        </nav>
      </section>

      <div className={styles.bento}>
        <div className={styles.bentoPrimary}>
          <VaultPanel
            lots={vaultLots}
            allocation={allocation}
            donutStyle={donutStyle}
            storedMarketCents={storedMarketCents}
            rounds={rounds}
            deskLink={deskLinks?.vault}
            onStored={onStored}
            onShop={onShop}
            buyHref={deskLinks?.buy?.href}
            sandboxBusy={sandboxBusy}
            onRequestDelivery={onRequestDelivery}
            onRequestRelease={onRequestRelease}
          />

          <section className={styles.card} aria-labelledby="market-stream-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Market / trading stream</p>
                <h2 id="market-stream-title">Book tape · not executable</h2>
              </div>
              <DeskControl className={styles.textLink} link={deskLinks?.trade ?? { href: CUSTOMER_DESK_HREFS.trade }}>
                Open trade desk →
              </DeskControl>
            </header>
            {hotDeals.length > 0 || quoteRows.length > 0 ? (
              <ul className={styles.stream}>
                {quoteRows.slice(0, 6).map((row) => (
                  <li key={`q-${row.id}`}>
                    <span className={row.side === "ask" ? styles.ask : styles.bid}>{row.side}</span>
                    <div>
                      <strong>{row.manufacturer} {row.productName}</strong>
                      <small>{row.caliber} · {row.quantityBoxes} box{row.quantityBoxes === 1 ? "" : "es"} · {row.mpn}</small>
                    </div>
                    <b>{money(row.unitPriceCents)}</b>
                  </li>
                ))}
                {hotDeals.slice(0, 4).map((deal) => (
                  <li key={deal.id}>
                    <span className={styles.tape}>tape</span>
                    <button type="button" onClick={() => onHotDeal(deal.id)}>
                      <strong>{deal.brand} {deal.productLine}</strong>
                      <small>{deal.caliber} · {deal.sku} · {deal.trendLabel}</small>
                    </button>
                    <b>{money(deal.priceCents)}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title="No market tape yet"
                body="When listings or shelf rows exist on this account book, they appear here. Placeholder prices are not shown. Create a trade offer on the existing desk — this shell does not invent live exchange liquidity."
                actionLabel="Open trade desk"
                href={deskLinks?.trade?.href ?? CUSTOMER_DESK_HREFS.trade}
              />
            )}
          </section>
        </div>

        <aside className={styles.bentoRail}>
          <section className={styles.swapCard} aria-labelledby="quick-actions-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Quick actions</p>
                <h2 id="quick-actions-title">Next actions</h2>
              </div>
            </header>
            {liveGroupBuys[0] ? (
              <GroupBuyTile campaign={liveGroupBuys[0]} compact />
            ) : (
              <p className={styles.emptyCopy}>
                {groupBuys.length === 0
                  ? "No live Group Buy on this book."
                  : "No open campaigns. The desk does not invent a close."}
              </p>
            )}
            <DeskControl className={styles.primaryButton} link={deskLinks?.trade ?? { href: CUSTOMER_DESK_HREFS.trade }}>
              Create Trade Offer
            </DeskControl>
            <DeskControl className={styles.ghostButton} link={deskLinks?.groups ?? { href: CUSTOMER_DESK_HREFS.groups, onClick: onGroupBuy }}>
              Open Group Buy
            </DeskControl>
            <div className={styles.quickActions}>
              <button type="button" disabled={sandboxBusy !== null} onClick={onDepositAmmo}>
                <span>Deposit Ammo</span>
                <small>Stripe test Checkout. PRODUCTION capture off. Not live money.</small>
              </button>
              <button type="button" disabled={sandboxBusy !== null} onClick={() => onRequestDelivery()}>
                <span>Request Delivery</span>
                <small>Sandbox hub custody. Carrier dispatch is off.</small>
              </button>
              <DeskControl link={deskLinks?.buy ?? { href: CUSTOMER_DESK_HREFS.buy, onClick: onShop }}>
                Place order
              </DeskControl>
              <DeskControl link={deskLinks?.buy ?? { href: CUSTOMER_DESK_HREFS.buy, onClick: onShop }}>
                Release a Flare
              </DeskControl>
              <button type="button" disabled={sandboxBusy !== null} onClick={() => onRequestRelease()}>
                <span>Request Release</span>
                <small>Sandbox release at a Four Peaks hub. No lot leaves live custody.</small>
              </button>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

function VaultPanel({
  lots,
  allocation,
  donutStyle,
  storedMarketCents,
  rounds,
  deskLink,
  onStored,
  onShop,
  buyHref,
  sandboxBusy,
  onRequestDelivery,
  onRequestRelease,
}: {
  lots: DashboardVaultLot[];
  allocation: { total: number; slices: Array<{ label: string; value: number; pct: number; color: string }> };
  donutStyle?: { background: string };
  storedMarketCents: number;
  rounds: number;
  deskLink?: DashboardDeskLink;
  onStored: () => void;
  onShop: () => void;
  buyHref?: string;
  sandboxBusy: string | null;
  onRequestDelivery: (lot?: DashboardVaultLot) => void;
  onRequestRelease: (lot?: DashboardVaultLot) => void;
}) {
  return (
    <section className={styles.heroCard} aria-labelledby="vault-table-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Vault</p>
          <h2 id="vault-table-title">Caliber · qty · status · value</h2>
        </div>
        <DeskControl className={styles.textLink} link={deskLink ?? { onClick: onStored }}>
          Open vault desk →
        </DeskControl>
      </header>
      <div className={styles.vaultHero}>
        <div>
          <span>Account value</span>
          <strong>{money(storedMarketCents)}</strong>
          <small>{formatRounds(rounds)} rounds · indicative book, not cash</small>
        </div>
        {allocation.total > 0 ? (
          <div className={styles.allocation}>
            <div className={styles.donut} style={donutStyle} role="img" aria-label="Vault allocation by caliber">
              <div>
                <strong>{formatRounds(allocation.total)}</strong>
                <span>rounds</span>
              </div>
            </div>
            <ul>
              {allocation.slices.map((slice) => (
                <li key={slice.label}>
                  <i style={{ background: slice.color }} aria-hidden />
                  <span>{slice.label}</span>
                  <b>{formatRounds(slice.value)}</b>
                  <em>{Math.round(slice.pct)}%</em>
                </li>
              ))}
            </ul>
          </div>
        ) : lots.length === 0 ? (
          <p className={styles.emptyCopy}>Vault is empty. Nothing is invented for an empty book.</p>
        ) : (
          <p className={styles.emptyCopy}>Lots are on the book, but countable rounds are 0 (missing or zero pack size). Nothing is invented.</p>
        )}
      </div>
      {lots.length === 0 ? (
        <EmptyState
          title="Vault is empty"
          body="No sealed lots on this account book. Buy into storage and lots allocate here. Request Delivery writes a sandbox hub-custody event, then opens Deliver. Carrier dispatch is off."
          actionLabel="Open Buy desk"
          onAction={onShop}
          href={buyHref}
        />
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className={styles.srOnly}>Vault lots with sandbox release and delivery actions</caption>
            <thead>
              <tr>
                <th>Caliber</th>
                <th>Qty</th>
                <th>Status</th>
                <th>Value</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {lots.map((lot) => (
                <tr key={lot.id}>
                  <td>
                    <strong>{lot.caliber}</strong>
                    <small>{lot.manufacturer} {lot.productName} · {lot.mpn}</small>
                  </td>
                  <td>
                    {lot.sealedBoxes} box{lot.sealedBoxes === 1 ? "" : "es"}
                    <small>{roundsFormat.format(lotRounds(lot))} rd · free {lot.availableBoxes} · reserved {lot.reservedBoxes}</small>
                  </td>
                  <td><span className={styles.pill}>{lot.status.replaceAll("_", " ")}</span></td>
                  <td>{lot.marketReferenceCents > 0 ? money(lot.marketReferenceCents) : "—"}</td>
                  <td>
                    <div className={styles.rowActions}>
                      <button type="button" disabled={sandboxBusy !== null} onClick={() => onRequestRelease(lot)}>Request Release</button>
                      <button type="button" disabled={sandboxBusy !== null} onClick={() => onRequestDelivery(lot)}>Request Delivery</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function GroupBuyPanel({
  groupBuys,
  deskLink,
  onGroupBuy,
}: {
  groupBuys: DashboardGroupBuy[];
  deskLink?: DashboardDeskLink;
  onGroupBuy: () => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="group-tiles-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Group buys</p>
          <h2 id="group-tiles-title">Campaign progress</h2>
        </div>
        <DeskControl className={styles.textLink} link={deskLink ?? { onClick: onGroupBuy }}>
          Open group buy desk →
        </DeskControl>
      </header>
      {groupBuys.length === 0 ? (
        <EmptyState
          title="No group buy campaigns"
          body="When a Group Buy is on this client book, progress tiles land here. Joining still happens on the Group Buy desk. Bulk Batch is a dealer rail."
        />
      ) : (
        <div className={styles.groupGrid}>
          {groupBuys.map((campaign) => (
            <GroupBuyTile key={campaign.id} campaign={campaign} />
          ))}
        </div>
      )}
    </section>
  );
}

function GroupBuyTile({ campaign, compact }: { campaign: DashboardGroupBuy; compact?: boolean }) {
  const target = Math.max(campaign.openingThresholdBoxes, 1);
  const pct = Math.min(100, Math.round((campaign.committedBoxes / target) * 100));
  return (
    <article className={compact ? styles.groupTileCompact : styles.groupTile}>
      <div className={styles.groupTopline}>
        <span>{campaign.experienceLabel}</span>
        <b>{campaign.status}</b>
      </div>
      <strong>{campaign.title}</strong>
      <p>{campaign.manufacturer} · {campaign.caliber} · {money(campaign.offerPricePerBoxCents)} / box</p>
      <div className={styles.progress} aria-label={`${pct}% of ${target} box threshold`}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <small>{campaign.committedBoxes} of {target} boxes · {campaign.boxesRemaining} remaining</small>
    </article>
  );
}

function TradePanel({
  quoteRows,
  hotDeals,
  deskLink,
  onHotDeal,
  onFailClosed,
}: {
  quoteRows: DashboardQuoteRow[];
  hotDeals: DashboardHotDeal[];
  deskLink?: DashboardDeskLink;
  onHotDeal: (id: string) => void;
  onFailClosed: (action: string) => void;
}) {
  const asks = quoteRows.filter((row) => row.side === "ask");
  const bids = quoteRows.filter((row) => row.side === "bid");
  return (
    <section className={styles.card} aria-labelledby="quote-list-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Trade</p>
          <h2 id="quote-list-title">Bid / ask list</h2>
        </div>
        <div className={styles.headerActions}>
          <DeskControl className={styles.ghostButton} link={deskLink ?? { href: CUSTOMER_DESK_HREFS.trade }}>
            Create Trade Offer
          </DeskControl>
          <DeskControl className={styles.textLink} link={deskLink}>
            Open trade desk →
          </DeskControl>
        </div>
      </header>
      <div className={styles.quoteGrid}>
        <QuoteColumn title="Asks" rows={asks} empty="No asks on this book." />
        <QuoteColumn title="Bids" rows={bids} empty="No bids posted. The book does not invent counterparties." />
      </div>
      {hotDeals.length > 0 ? (
        <ul className={styles.stream}>
          {hotDeals.slice(0, 3).map((deal) => (
            <li key={deal.id}>
              <span className={styles.tape}>shelf</span>
              <button type="button" onClick={() => onHotDeal(deal.id)}>
                <strong>{deal.brand} {deal.productLine}</strong>
                <small>{deal.caliber} · {deal.sku}</small>
              </button>
              <b>{money(deal.priceCents)}</b>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function QuoteColumn({ title, rows, empty }: { title: string; rows: DashboardQuoteRow[]; empty: string }) {
  return (
    <div className={styles.quoteCol}>
      <h3>{title}</h3>
      {rows.length === 0 ? <p className={styles.emptyCopy}>{empty}</p> : (
        <ul>
          {rows.map((row) => (
            <li key={row.id}>
              <span className={row.side === "ask" ? styles.ask : styles.bid}>{row.side}</span>
              <div>
                <strong>{row.manufacturer} {row.mpn}</strong>
                <small>{row.caliber} · {row.quantityBoxes} box{row.quantityBoxes === 1 ? "" : "es"}{row.ownedByMe ? " · yours" : ""}</small>
              </div>
              <b>{money(row.unitPriceCents)}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CompliancePanel({
  verification,
  recentActivity,
  cashPendingCents,
  cashAvailableCents,
  onActivity,
  onAccount,
  deskLink,
}: {
  verification: DashboardVerification;
  recentActivity: DashboardActivity[];
  cashPendingCents: number;
  cashAvailableCents: number;
  onActivity: () => void;
  onAccount: () => void;
  deskLink?: DashboardDeskLink;
}) {
  const steps = [
    { title: "Account", state: "on book", note: "Google session and purchasing membership." },
    { title: "Identity", state: "sandbox later", note: "Identity-provider sandbox is the next wiring milestone." },
    { title: "Eligibility", state: "policy on desk", note: "Age/state rules stay on the existing buy desk." },
    { title: "Ledger", state: "read-only", note: "Timeline below is account activity, or empty if none." },
  ];
  return (
    <section className={styles.card} aria-labelledby="compliance-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Compliance</p>
          <h2 id="compliance-title">Verification and ledger</h2>
        </div>
        <DeskControl className={styles.textLink} link={deskLink ?? { onClick: onAccount }}>
          Open account desk →
        </DeskControl>
      </header>
      <div className={styles.complianceGrid}>
        <article className={styles.verifyBadge} data-tone={verification.tone}>
          <StatusDot tone={verification.tone} />
          <div>
            <span>Verification badge</span>
            <strong>{verification.label}</strong>
            <p>{verification.detail}</p>
          </div>
        </article>
        <article className={styles.ledgerSummary}>
          <span>Cash on book</span>
          <p>Pending {money(cashPendingCents)} · Available {money(cashAvailableCents)}</p>
          <small>Withdraw rails attach with PaymentCo sandbox later. This shell does not send payouts.</small>
        </article>
      </div>
      <ol className={styles.timeline}>
        {steps.map((step) => (
          <li key={step.title}>
            <b>{step.title}</b>
            <em>{step.state}</em>
            <p>{step.note}</p>
          </li>
        ))}
      </ol>
      <header className={styles.cardHeader}>
        <div>
          <p>Ledger / timeline stub</p>
          <h3>Latest account events</h3>
        </div>
        <button type="button" className={styles.textLink} onClick={onActivity}>View activity</button>
      </header>
      {recentActivity.length > 0 ? (
        <ol className={styles.activityList}>
          {recentActivity.slice(0, 8).map((item) => (
            <li key={item.id}>
              <div>
                <strong>{item.title}</strong>
                {item.status ? <span>{item.status}</span> : null}
              </div>
              <p>{item.detail}</p>
              <time>{item.timestamp}</time>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.emptyCopy}>No ledger events on this account yet.</p>
      )}
    </section>
  );
}

function EmptyState({
  title,
  body,
  actionLabel,
  onAction,
  href,
}: {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  href?: string;
}) {
  return (
    <div className={styles.emptyState}>
      <strong>{title}</strong>
      <p>{body}</p>
      {href ? <Link href={href}>{actionLabel}</Link> : actionLabel && onAction ? (
        <button type="button" onClick={onAction}>{actionLabel}</button>
      ) : null}
    </div>
  );
}
