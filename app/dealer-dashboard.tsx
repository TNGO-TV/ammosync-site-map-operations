"use client";

import { useMemo, useState } from "react";
import styles from "./customer-dashboard.module.css";
import {
  DeskControl,
  EmptyState,
  IconBatch,
  IconBuy,
  IconConsign,
  IconDashboard,
  IconMap,
  IconPayouts,
  IconPos,
  IconResearch,
  IconSignals,
  IconTiers,
  PORTAL_SHELL_NOTICE,
  PortalDashboardShell,
  StatusDot,
  failClosedMessage,
  type PortalDeskLink,
  type PortalNavItem,
  type PortalVerificationTone,
} from "./portal-dashboard-shell";
import { rescueActionLabel, signalSourceLabel } from "@/lib/clerk-vocab";

/**
 * Dealer dashboard (dealers.ammosync.com → /dealer).
 *
 * Request payout hits the dealer sandbox adapter against the accrued ledger.
 * Rescue on this shell posts TAKE to /api/dealer/signals (sandbox).
 * Hub pickup stays on Dealer Buy. Client Deliver never appears here.
 * Payment to you is not live. PRODUCTION capture stays off.
 *
 * Vocab lock: Flare = demand sent out. Rescue = take or supply to fulfill.
 * Lanes: Customer Flare / Listed for shops / Shop Flare / Sold from our vault.
 * Rescue → RESERVED on CUSTOMER_SEARCH only. Rescue → TAKEN on other rows.
 * Rails: Signals, Dealer Buy, Bulk Batch (/dealer/bulk-batch), Consign, Payouts.
 * Nearest-shop routing is not live. Customer pays AmmoSync only. Shop never checkout.
 */

export type DealerNavId = "dashboard" | "signals" | "buy" | "batch" | "payouts" | "tiers";

export type DealerSignalRow = {
  id: string;
  source: string;
  manufacturer: string;
  mpn: string;
  caliber: string;
  boxes: number;
  amountCents: number;
  warehouseCode: string;
  status: string;
};

export type DealerPayoutRow = {
  id: string;
  boxes: number;
  amountCents: number;
  status: string;
  createdAt: string;
};

export type DealerConsignRow = {
  id: string;
  manufacturer: string;
  mpn: string;
  quantity: number;
  askUnitPriceCents: number;
  status: string;
};

export type DealerBatchRow = {
  id: string;
  title: string;
  status: string;
  committedBoxes: number;
  openingThresholdBoxes: number;
};

export type DealerDashboardProps = {
  dealerName: string;
  accountDisplayName?: string;
  accountEmail?: string;
  signOutHref?: string;
  environmentMode?: "DEMO" | "PILOT" | "PRODUCTION";
  dataLabel?: string;
  signals?: DealerSignalRow[];
  payouts?: DealerPayoutRow[];
  consignments?: DealerConsignRow[];
  batches?: DealerBatchRow[];
  tierLabel?: string;
  variant?: "portal" | "embedded";
  allowSandboxWrites?: boolean;
  deskLinks?: {
    signals?: PortalDeskLink;
    buy?: PortalDeskLink;
    consign?: PortalDeskLink;
    batch?: PortalDeskLink;
    payouts?: PortalDeskLink;
    pos?: PortalDeskLink;
    tiers?: PortalDeskLink;
    map?: PortalDeskLink;
    claim?: PortalDeskLink;
    questionnaire?: PortalDeskLink;
  };
};

export const DEALER_DASHBOARD_NAV: ReadonlyArray<{ id: DealerNavId; label: string; href: string }> = [
  { id: "dashboard", label: "Dashboard", href: "/dealer" },
  { id: "signals", label: "Signals", href: "/dealer/signals" },
  { id: "buy", label: "Dealer Buy", href: "/dealer/buy" },
  { id: "batch", label: "Bulk Batch", href: "/dealer/bulk-batch" },
  { id: "payouts", label: "Payouts", href: "/dealer/payouts" },
  { id: "tiers", label: "Tiers", href: "/dealer/tiers" },
];

export const DEALER_DESK_HREFS = {
  signals: "/dealer/signals",
  buy: "/dealer/buy",
  consign: "/dealer/consign",
  batch: "/dealer/bulk-batch",
  payouts: "/dealer/payouts",
  pos: "/dealer/pos",
  tiers: "/dealer/tiers",
  map: "/dealer-map",
  claim: "/dealer-map/claim",
  questionnaire: "/dealer/questionnaire",
} as const;

export const DEALER_SECONDARY_NAV: ReadonlyArray<{ id: string; label: string; href: string }> = [
  { id: "consign", label: "Consign", href: "/dealer/consign" },
  { id: "pos", label: "POS", href: "/dealer/pos" },
  { id: "map", label: "Dealer map", href: "/dealer-map" },
  { id: "claim", label: "Map Claim", href: "/dealer-map/claim" },
  { id: "questionnaire", label: "Questionnaire", href: "/dealer/questionnaire" },
];

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

function money(cents: number) {
  return currency.format(cents / 100);
}

const LANE_ORDER = ["CUSTOMER_SEARCH", "DEALER_OFFER", "DEALER_NEED", "CONSUMER_ORDER"] as const;
const LANE_COLORS = ["#1b3658", "#3d6b8a", "#2f6f5e", "#8a6a2f"];

function laneAllocation(rows: DealerSignalRow[]) {
  const open = rows.filter((row) => row.status === "OPEN");
  const total = open.length;
  let start = 0;
  const slices = LANE_ORDER.map((source, index) => {
    const value = open.filter((row) => row.source === source).length;
    const pct = total > 0 ? (value / total) * 100 : 0;
    const slice = {
      source,
      label: sourceLabel(source),
      value,
      pct,
      start,
      end: start + pct,
      color: LANE_COLORS[index % LANE_COLORS.length],
    };
    start += pct;
    return slice;
  }).filter((slice) => total === 0 || slice.value > 0);
  return { total, slices };
}

function sourceLabel(source: string) {
  return signalSourceLabel(source);
}

function signalAction(source: string) {
  return rescueActionLabel(source);
}

function isOpenRequest(row: DealerSignalRow) {
  return row.status === "OPEN" && row.source === "CUSTOMER_SEARCH";
}

function isAwaitingSignal(row: DealerSignalRow) {
  return row.status === "OPEN";
}

const NAV_ICONS: Record<DealerNavId, PortalNavItem<DealerNavId>["icon"]> = {
  dashboard: <IconDashboard />,
  signals: <IconSignals />,
  buy: <IconBuy />,
  batch: <IconBatch />,
  payouts: <IconPayouts />,
  tiers: <IconTiers />,
};

export function DealerDashboard({
  dealerName,
  accountDisplayName,
  accountEmail,
  signOutHref,
  environmentMode = "DEMO",
  dataLabel,
  signals = [],
  payouts = [],
  consignments = [],
  batches = [],
  tierLabel = "Verified",
  variant = "portal",
  allowSandboxWrites = false,
  deskLinks,
}: DealerDashboardProps) {
  const [nav, setNav] = useState<DealerNavId>("dashboard");
  const [notice, setNotice] = useState<string | null>(null);
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const [localSignals, setLocalSignals] = useState<DealerSignalRow[] | null>(null);
  const [signalsBase, setSignalsBase] = useState(signals);
  if (signals !== signalsBase) {
    setSignalsBase(signals);
    setLocalSignals(null);
  }
  const signalRows = localSignals ?? signals;
  const bookLabel = dataLabel ?? "Dealer Portal";
  const displayName = accountDisplayName || dealerName;
  const openRequests = signalRows.filter(isOpenRequest);
  const awaiting = signalRows.filter(isAwaitingSignal);
  const pendingPayouts = payouts.filter((row) => row.status === "ACCRUED");
  const pendingPayoutCents = pendingPayouts.reduce((sum, row) => sum + (row.amountCents || 0), 0);
  const consignCents = consignments.reduce((sum, row) => sum + (row.quantity || 0) * (row.askUnitPriceCents || 0), 0);

  const navItems = useMemo<ReadonlyArray<PortalNavItem<DealerNavId>>>(
    () => DEALER_DASHBOARD_NAV.map((item) => ({
      ...item,
      icon: NAV_ICONS[item.id],
      href: item.id === "dashboard" ? undefined : item.href,
    })),
    [],
  );

  const secondaryItems = useMemo<ReadonlyArray<PortalNavItem<string>>>(
    () => [
      { id: "consign", label: "Consign", icon: <IconConsign />, href: deskLinks?.consign?.href ?? DEALER_DESK_HREFS.consign },
      { id: "pos", label: "POS", icon: <IconPos />, href: deskLinks?.pos?.href ?? DEALER_DESK_HREFS.pos },
      { id: "map", label: "Dealer map", icon: <IconMap />, href: deskLinks?.map?.href ?? DEALER_DESK_HREFS.map },
      { id: "claim", label: "Map Claim", icon: <IconMap />, href: deskLinks?.claim?.href ?? DEALER_DESK_HREFS.claim },
      { id: "questionnaire", label: "Questionnaire", icon: <IconResearch />, href: deskLinks?.questionnaire?.href ?? DEALER_DESK_HREFS.questionnaire },
    ],
    [deskLinks],
  );

  async function requestPayoutSandbox() {
    if (variant !== "portal" || !allowSandboxWrites) {
      setNotice(sandboxPreviewMessage("Request payout"));
      return;
    }
    setSandboxBusy(true);
    try {
      const response = await fetch("/api/dealer/payouts/request", {
        method: "POST",
        credentials: "same-origin",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: "{}",
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) {
        throw new Error(typeof payload.message === "string" ? payload.message : `Payout sandbox failed (${response.status})`);
      }
      setNotice(payload.message ?? "Sandbox payout request recorded. Payment to you is not live.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Payout sandbox failed. Payment to you is not live.");
    } finally {
      setSandboxBusy(false);
    }
  }

  function failClosed(action: string) {
    setNotice(failClosedMessage(action, "Payment to you is not live."));
  }

  function sandboxPreviewMessage(action: string) {
    return `${action} runs on the signed-in /dealer portal. ${PORTAL_SHELL_NOTICE} Payment to you is not live.`;
  }

  async function rescueSignal(row: DealerSignalRow) {
    if (variant !== "portal" || !allowSandboxWrites) {
      setNotice(sandboxPreviewMessage("Rescue"));
      return;
    }
    if (row.id.startsWith("placeholder-")) {
      setNotice("Placeholder rows stay empty. Rescue a live Flare on the signed-in /dealer book.");
      return;
    }
    setSandboxBusy(true);
    try {
      const response = await fetch("/api/dealer/signals", {
        method: "POST",
        credentials: "same-origin",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ action: "TAKE", signalId: row.id }),
      });
      const payload = await response.json().catch(() => ({})) as {
        message?: string;
        signal?: { status?: string };
      };
      if (!response.ok) {
        throw new Error(typeof payload.message === "string" ? payload.message : `Rescue failed (${response.status})`);
      }
      const nextStatus = payload.signal?.status
        ?? (row.source === "CUSTOMER_SEARCH" ? "RESERVED" : "TAKEN");
      setLocalSignals((current) => (current ?? signals).map((item) => (
        item.id === row.id ? { ...item, status: nextStatus } : item
      )));
      setNotice(row.source === "CUSTOMER_SEARCH"
        ? "Rescued at your shop. Accrued on Payouts. Payment to you is not live. Not a bank transfer."
        : "Rescued. Payment to you is not live.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Rescue failed. Payment to you is not live.");
    } finally {
      setSandboxBusy(false);
    }
  }

  function rescueNextOpen() {
    const next = signalRows.find(isOpenRequest) ?? signalRows.find(isAwaitingSignal);
    if (!next) {
      setNotice("No open Flares on this book. Empty stays empty. Open Signals to wait for the next one.");
      return;
    }
    void rescueSignal(next);
  }

  return (
    <PortalDashboardShell
      portalLabel="Dealer Portal"
      navAria="Dealer dashboard"
      navItems={navItems}
      secondaryItems={secondaryItems}
      nav={nav}
      onNav={setNav}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      signOutHref={signOutHref}
      environmentMode={environmentMode}
      bookLabel={bookLabel}
      accountName={displayName}
      accountEmail={accountEmail}
      accountSub="Dealer Portal"
      shellKind="dealer"
      badgeLabel="TEST · capture off"
      banner="TEST · Customer pays AmmoSync only · Payment to you is not live · Hub pickup is Dealer Buy · Not client Deliver"
    >
      {nav === "dashboard" ? (
        <DealerHome
          dealerName={dealerName}
          openRequestCount={openRequests.length}
          awaitingCount={awaiting.length}
          consignCents={consignCents}
          consignCount={consignments.length}
          pendingPayoutCount={pendingPayouts.length}
          pendingPayoutCents={pendingPayoutCents}
          signals={signalRows}
          payouts={payouts}
          tierLabel={tierLabel}
          deskLinks={deskLinks}
          sandboxBusy={sandboxBusy}
          onRequestPayout={() => void requestPayoutSandbox()}
          onRescue={rescueSignal}
          onRescueNext={rescueNextOpen}
        />
      ) : null}

      {nav === "signals" ? (
        <SignalsPanel
          signals={signalRows}
          deskLink={deskLinks?.signals}
          sandboxBusy={sandboxBusy}
          onRescue={rescueSignal}
          onRescueNext={rescueNextOpen}
        />
      ) : null}

      {nav === "buy" ? (
        <BuyConsignPanel
          consignments={consignments}
          buyLink={deskLinks?.buy}
          consignLink={deskLinks?.consign}
          onFailClosed={failClosed}
        />
      ) : null}

      {nav === "batch" ? (
        <BatchPanel batches={batches} deskLink={deskLinks?.batch} />
      ) : null}

      {nav === "payouts" ? (
        <PayoutsPanel payouts={payouts} deskLink={deskLinks?.payouts} sandboxBusy={sandboxBusy} onRequestPayout={() => void requestPayoutSandbox()} />
      ) : null}

      {nav === "tiers" ? (
        <TiersPanel tierLabel={tierLabel} deskLinks={deskLinks} />
      ) : null}

      <p className={styles.disclosure}>
        Book values are the signed-in dealer ledger, or an honest empty state.
        Customer pays AmmoSync only. Shop never checkout. Customers never see /dealer.
        Rescue and List stock for shops stay on Signals.
        A Flare is wanting. A Rescue is the claim. Nearest-shop routing is not live.
        Payment to you is not live. Request payout records a sandbox ledger note. Not a bank transfer.
        {" "}
        <DeskControl className={styles.textLink} link={deskLinks?.map}>
          Open dealer map
        </DeskControl>
        {" · "}
        <DeskControl className={styles.textLink} link={deskLinks?.claim}>
          Claim a location
        </DeskControl>
      </p>
    </PortalDashboardShell>
  );
}

function DealerHome({
  dealerName,
  openRequestCount,
  awaitingCount,
  consignCents,
  consignCount,
  pendingPayoutCount,
  pendingPayoutCents,
  signals,
  payouts,
  tierLabel,
  deskLinks,
  sandboxBusy,
  onRequestPayout,
  onRescue,
  onRescueNext,
}: {
  dealerName: string;
  openRequestCount: number;
  awaitingCount: number;
  consignCents: number;
  consignCount: number;
  pendingPayoutCount: number;
  pendingPayoutCents: number;
  signals: DealerSignalRow[];
  payouts: DealerPayoutRow[];
  tierLabel: string;
  deskLinks?: DealerDashboardProps["deskLinks"];
  sandboxBusy: boolean;
  onRequestPayout: () => void;
  onRescue: (row: DealerSignalRow) => void;
  onRescueNext: () => void;
}) {
  const tableRows = signals.filter((row) => row.status === "OPEN").slice(0, 8);
  const lanes = laneAllocation(signals);
  const donutStyle = lanes.total > 0
    ? {
        background: `conic-gradient(${lanes.slices
          .map((slice) => `${slice.color} ${slice.start}% ${slice.end}%`)
          .join(", ")})`,
      }
    : undefined;
  return (
    <>
      <div className={styles.command}>
        <div>
          <p className={styles.commandEyebrow}>Dealer Portal</p>
          <h1>Signals are open.</h1>
          <p>
            Flares and Rescues live here. Dealer Buy and Bulk Batch sit next to payouts.
            Customer pays AmmoSync. Shop never checkout.
          </p>
        </div>
        <div className={styles.welcomeActions}>
          <button
            type="button"
            className={styles.ghostButton}
            disabled={sandboxBusy}
            onClick={onRescueNext}
          >
            Rescue a Flare
          </button>
          <DeskControl className={styles.primaryButton} link={deskLinks?.buy}>
            Dealer Buy
          </DeskControl>
        </div>
      </div>

      <p className={styles.creditLine}>
        Consign book {money(consignCents)}
        {consignCount > 0 ? ` · ${consignCount} consign row${consignCount === 1 ? "" : "s"}` : " · no consign"}
        {awaitingCount > 0 ? ` · ${awaitingCount} open Flare${awaitingCount === 1 ? "" : "s"} on Signals` : ""}
        . Payment to you is not live.
      </p>

      <section className={styles.kpiRow} aria-label="Dealer snapshot">
        <article>
          <span>Open Flares</span>
          <strong>{openRequestCount}</strong>
          <small>
            {openRequestCount === 0
              ? "No customer Flares on this book."
              : "Customer Flares waiting for Rescue. TAKE hits Signals."}
          </small>
        </article>
        <article>
          <span>Accrued payouts</span>
          <strong>{money(pendingPayoutCents)}</strong>
          <small>
            {pendingPayoutCount === 0
              ? "No accrued shop payouts."
              : `${pendingPayoutCount} accrued row${pendingPayoutCount === 1 ? "" : "s"}. Not a bank transfer.`}
          </small>
        </article>
        <article>
          <span>Book badge</span>
          <strong className={styles["text-pending"]}>
            <StatusDot tone={"pending" satisfies PortalVerificationTone} />
            {tierLabel}
          </strong>
          <small>Shell badge. Not a computed rank or live KYC result.</small>
        </article>
      </section>

      <div className={styles.bento}>
        <div className={styles.bentoPrimary}>
          <section className={styles.heroCard} aria-labelledby="open-signals-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Signals</p>
                <h2 id="open-signals-title">Open Flares · Rescue here</h2>
              </div>
              <DeskControl className={styles.textLink} link={deskLinks?.signals}>
                Open Signals →
              </DeskControl>
            </header>
            <div className={styles.vaultHero}>
              <div>
                <span>Open Flares</span>
                <strong>{lanes.total}</strong>
                <small>
                  {lanes.total === 0
                    ? "Empty book. Nothing is invented."
                    : "Four lanes. Rescue posts TAKE. Customers never see this board."}
                </small>
              </div>
              {lanes.total > 0 ? (
                <div className={styles.allocation}>
                  <div className={styles.donut} style={donutStyle} role="img" aria-label="Open Flares by lane">
                    <div>
                      <strong>{lanes.total}</strong>
                      <span>open</span>
                    </div>
                  </div>
                  <ul>
                    {lanes.slices.map((slice) => (
                      <li key={slice.source}>
                        <i style={{ background: slice.color }} aria-hidden />
                        <span>{slice.label}</span>
                        <b>{slice.value}</b>
                        <em>{Math.round(slice.pct)}%</em>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className={styles.emptyCopy}>
                  Customer Flare, Listed for shops, Shop Flare, and Sold from our vault land here. Empty stays empty.
                </p>
              )}
            </div>
            {tableRows.length === 0 ? (
              <p className={styles.emptyCopy}>
                No open Flares on this book. Open Signals to wait for the next one.
              </p>
            ) : (
              <SignalTable
                rows={tableRows}
                signalsHref={deskLinks?.signals?.href}
                sandboxBusy={sandboxBusy}
                onRescue={onRescue}
              />
            )}
          </section>

          <section className={styles.card} aria-labelledby="payout-stream-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Payouts tape</p>
                <h2 id="payout-stream-title">Accrued · not a bank transfer</h2>
              </div>
              <DeskControl className={styles.textLink} link={deskLinks?.payouts}>
                Open ledger →
              </DeskControl>
            </header>
            {payouts.length === 0 ? (
              <p className={styles.emptyCopy}>
                No accrued rows. Rescue of a customer Flare writes the ledger. Payment to you is not live.
              </p>
            ) : (
              <ul className={styles.stream}>
                {payouts.slice(0, 6).map((row) => (
                  <li key={row.id}>
                    <span className={styles.tape}>{row.status}</span>
                    <div>
                      <strong>{row.boxes} boxes</strong>
                      <small>{row.createdAt || "Accrued"} · not a bank transfer</small>
                    </div>
                    <b>{money(row.amountCents)}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className={styles.bentoRail}>
          <section className={styles.swapCard} aria-labelledby="dealer-quick-actions-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Quick actions</p>
                <h2 id="dealer-quick-actions-title">Rescue, buy, batch</h2>
              </div>
            </header>
            {payouts[0] ? (
              <p className={styles.emptyCopy}>
                Latest ledger {money(payouts[0].amountCents)} · {payouts[0].status}. Not a bank transfer.
              </p>
            ) : (
              <p className={styles.emptyCopy}>
                No accrued payouts on this book. Rescue of a customer Flare writes the ledger.
              </p>
            )}
            <button type="button" className={styles.primaryButton} disabled={sandboxBusy} onClick={onRescueNext}>
              Rescue a Flare
            </button>
            <DeskControl className={styles.ghostButton} link={deskLinks?.buy}>
              Dealer Buy
            </DeskControl>
            <div className={styles.quickActions}>
              <DeskControl link={deskLinks?.batch}>
                Bulk Batch
              </DeskControl>
              <DeskControl link={deskLinks?.payouts}>
                Payouts
              </DeskControl>
              <DeskControl link={deskLinks?.tiers}>
                Tiers
              </DeskControl>
              <DeskControl link={deskLinks?.signals}>
                List stock for shops
              </DeskControl>
              <button type="button" disabled={sandboxBusy} onClick={onRequestPayout}>
                <span>Request payout</span>
                <small>Sandbox ledger note. Payment to you is not live. Not a bank transfer.</small>
              </button>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

function SignalTable({
  rows,
  signalsHref,
  sandboxBusy,
  onRescue,
}: {
  rows: DealerSignalRow[];
  signalsHref?: string;
  sandboxBusy?: boolean;
  onRescue?: (row: DealerSignalRow) => void;
}) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className={styles.srOnly}>Open Flares. Rescue posts TAKE to Signals in sandbox.</caption>
        <thead>
          <tr>
            <th>Flare</th>
            <th>Hub</th>
            <th>Boxes</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>
                <strong>{row.manufacturer} {row.mpn}</strong>
                <small>{sourceLabel(row.source)} · {row.caliber || "caliber n/a"}</small>
              </td>
              <td>{row.warehouseCode}</td>
              <td>{row.boxes}</td>
              <td><span className={styles.pill}>{row.status.replaceAll("_", " ")}</span></td>
              <td>
                <div className={styles.rowActions}>
                  {row.status === "OPEN" && onRescue ? (
                    <button type="button" disabled={sandboxBusy} onClick={() => onRescue(row)}>
                      {signalAction(row.source)}
                    </button>
                  ) : (
                    <DeskControl link={signalsHref ? { href: signalsHref } : undefined}>
                      {`${signalAction(row.source)} on Signals`}
                    </DeskControl>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SignalsPanel({
  signals,
  deskLink,
  sandboxBusy,
  onRescue,
  onRescueNext,
}: {
  signals: DealerSignalRow[];
  deskLink?: PortalDeskLink;
  sandboxBusy: boolean;
  onRescue: (row: DealerSignalRow) => void;
  onRescueNext: () => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="signals-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Signals</p>
          <h2 id="signals-panel-title">Four signal lanes</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} disabled={sandboxBusy} onClick={onRescueNext}>
            Rescue a Flare
          </button>
          <DeskControl className={styles.textLink} link={deskLink}>
            Open Signals →
          </DeskControl>
        </div>
      </header>
      <p className={styles.emptyCopy}>
        Four lanes only: Customer Flare, Listed for shops, Shop Flare, Sold from our vault.
        Rescue marks CUSTOMER_SEARCH RESERVED. Rescue marks other rows TAKEN.
        List stock for shops is shop-to-shop, not a customer listing.
        Hub is where those boxes sit. Nearest-shop routing is not live.
        Customers never see this board.
      </p>
      {signals.length === 0 ? (
        <EmptyState
          title="Signals board is empty"
          body="When a customer cannot find a SKU, a Customer Flare from Release a Flare lands here. Empty books stay empty."
        />
      ) : (
        <SignalTable
          rows={signals}
          signalsHref={deskLink?.href}
          sandboxBusy={sandboxBusy}
          onRescue={onRescue}
        />
      )}
    </section>
  );
}

function BuyConsignPanel({
  consignments,
  buyLink,
  consignLink,
  onFailClosed,
}: {
  consignments: DealerConsignRow[];
  buyLink?: PortalDeskLink;
  consignLink?: PortalDeskLink;
  onFailClosed: (action: string) => void;
}) {
  return (
    <div className={styles.bentoPrimary}>
      <section className={styles.heroCard} aria-labelledby="buy-panel-title">
        <header className={styles.cardHeader}>
          <div>
            <p>Dealer Buy</p>
            <h2 id="buy-panel-title">Wholesale pickup</h2>
          </div>
          <DeskControl className={styles.textLink} link={buyLink}>
            Open Dealer Buy →
          </DeskControl>
        </header>
        <p className={styles.emptyCopy}>
          Wholesale pickup from a Four Peaks warehouse (FP-*). Customer pays AmmoSync only.
          The shop is not paid from this rail. Not List stock for shops.
          There is no dealer Deliver page. Client Request Delivery stays on /app/deliver.
        </p>
        <EmptyState
          title="Dealer Buy stays on Dealer Buy"
          body="This shell does not quote or capture. Open Dealer Buy to pick up from a live hub."
          actionLabel="Open Dealer Buy"
          href={buyLink?.href}
        />
      </section>
      <section className={styles.card} aria-labelledby="consign-panel-title">
        <header className={styles.cardHeader}>
          <div>
            <p>Consign</p>
            <h2 id="consign-panel-title">Sell to us</h2>
          </div>
          <div className={styles.headerActions}>
            <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Create consign")}>
              Create consign
            </button>
            <DeskControl className={styles.textLink} link={consignLink}>
              Open Consign →
            </DeskControl>
          </div>
        </header>
        {consignments.length === 0 ? (
          <EmptyState
            title="No consign"
            body="Send sealed boxes you already have into our Vault. Payment to you is not live. Customers never see this."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Qty</th>
                  <th>Ask</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {consignments.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.manufacturer} {row.mpn}</strong>
                    </td>
                    <td>{row.quantity}</td>
                    <td>{money(row.askUnitPriceCents)}</td>
                    <td><span className={styles.pill}>{row.status.replaceAll("_", " ")}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function BatchPanel({
  batches,
  deskLink,
}: {
  batches: DealerBatchRow[];
  deskLink?: PortalDeskLink;
}) {
  return (
    <section className={styles.card} aria-labelledby="batch-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Bulk Batch</p>
          <h2 id="batch-panel-title">FFL roster</h2>
        </div>
        <DeskControl className={styles.textLink} link={deskLink}>
          Open Bulk Batch →
        </DeskControl>
      </header>
      <p className={styles.emptyCopy}>
        FFL shops commit together, then confirm into vault or pickup. Customers cannot join.
        FFL shops only — Bulk Batch, not a customer roster. Confirm does not pay your shop.
      </p>
      {batches.length === 0 ? (
        <EmptyState
          title="No bulk batch campaigns"
          body="Open Bulk Batch to commit a box count. This shell does not post commitments."
          actionLabel="Open Bulk Batch"
          href={deskLink?.href}
        />
      ) : (
        <div className={styles.frameGrid}>
          {batches.map((campaign) => {
            const target = Math.max(campaign.openingThresholdBoxes, 1);
            const pct = Math.min(100, Math.round((campaign.committedBoxes / target) * 100));
            return (
              <article key={campaign.id} className={styles.frameTile}>
                <span>Bulk Batch · {campaign.status}</span>
                <strong>{campaign.title}</strong>
                <div className={styles.progress} aria-label={`${pct}% of ${target} box threshold`}>
                  <span style={{ width: `${pct}%` }} />
                </div>
                <small>{campaign.committedBoxes} of {target} boxes</small>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function PayoutsPanel({
  payouts,
  deskLink,
  sandboxBusy,
  onRequestPayout,
}: {
  payouts: DealerPayoutRow[];
  deskLink?: PortalDeskLink;
  sandboxBusy: boolean;
  onRequestPayout: () => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="payouts-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Payouts</p>
          <h2 id="payouts-panel-title">Payouts ledger</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} disabled={sandboxBusy} onClick={onRequestPayout}>
            Request payout
          </button>
          <DeskControl className={styles.textLink} link={deskLink}>
            Open Payouts →
          </DeskControl>
        </div>
      </header>
      <p className={styles.emptyCopy}>
        Rescue of a customer Flare accrues what we owe this shop. The shop is not paid yet.
        Customer pays AmmoSync only. Not a bank transfer. Payment to you is not live.
        Request payout writes a sandbox ledger note. Status stays ACCRUED.
      </p>
      {payouts.length === 0 ? (
        <EmptyState
          title="No accrued shop payouts"
          body="The ledger stays empty until a Rescue writes an accrued row. Sandbox request will not invent a transfer."
        />
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Status</th>
                <th>Boxes</th>
                <th>Amount</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {payouts.map((row) => (
                <tr key={row.id}>
                  <td><span className={styles.pill}>{row.status}</span></td>
                  <td>{row.boxes}</td>
                  <td>{money(row.amountCents)}</td>
                  <td>{row.createdAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const TIER_LADDER = [
  { name: "Verified", note: "Default entry label. FFL/business confirmation." },
  { name: "Buying Group", note: "Commercial profile current. Allocated opportunities." },
  { name: "Connected", note: "Future unlock. Sales & inventory feeds, alerts, replenishment — not live on this shell." },
  { name: "Performance", note: "Future unlock. Scoring, POS, and bank wiring stay out of scope here." },
  { name: "Strategic", note: "Future unlock. Full live-data participation and forecasting — not live on this shell." },
] as const;

function TiersPanel({
  tierLabel,
  deskLinks,
}: {
  tierLabel: string;
  deskLinks?: DealerDashboardProps["deskLinks"];
}) {
  return (
    <section className={styles.card} aria-labelledby="tiers-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>POS / Tiers</p>
          <h2 id="tiers-panel-title">Participation ladder</h2>
        </div>
        <DeskControl className={styles.textLink} link={deskLinks?.tiers}>
          Open tiers overview →
        </DeskControl>
      </header>
      <div className={styles.frameGrid}>
        {TIER_LADDER.map((tier) => (
          <article key={tier.name} className={styles.frameTile}>
            <span>{tier.name === tierLabel ? "you are here" : "ladder"}</span>
            <strong>{tier.name}</strong>
            <p>{tier.note}</p>
          </article>
        ))}
      </div>
      <ul className={styles.linkList} style={{ marginTop: 16 }}>
        <li>
          <DeskControl link={deskLinks?.tiers}>Tiers overview</DeskControl>
        </li>
        <li>
          <DeskControl link={deskLinks?.pos}>POS orientation (read-only)</DeskControl>
        </li>
        <li>
          <DeskControl link={deskLinks?.questionnaire}>Questionnaire</DeskControl>
        </li>
        <li>
          <DeskControl link={deskLinks?.map}>Dealer map</DeskControl>
        </li>
        <li>
          <DeskControl link={deskLinks?.claim}>Claim a location</DeskControl>
        </li>
      </ul>
    </section>
  );
}
