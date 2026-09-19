"use client";

import { useMemo, useState } from "react";
import styles from "./customer-dashboard.module.css";
import {
  DeskControl,
  EmptyState,
  IconBatch,
  IconBuy,
  IconDashboard,
  IconPayouts,
  IconSignals,
  IconTiers,
  PortalDashboardShell,
  StatusDot,
  failClosedMessage,
  firstName,
  type PortalDeskLink,
  type PortalNavItem,
  type PortalVerificationTone,
} from "./portal-dashboard-shell";

/**
 * Dealer dashboard SHELL (dealers.ammosync.com → /dealer).
 *
 * Layout + navigation only. Quick actions are fail-closed UI stubs.
 * They must not authorize, capture, or dispatch. Payment to you is not live.
 *
 * Vocab lock: Customer signal / Listed for shops / Shop request / Sold from our vault.
 * Reserve at this shop → RESERVED on CUSTOMER_SEARCH only. Claim → TAKEN on other rows.
 * Rails: Dealer Buy, Bulk Batch (/dealer/bulk-batch), Consign, Payouts.
 * Nearest-shop routing is not live. Customer pays AmmoSync only. Shop never checkout.
 *
 * NEXT MILESTONE — live/sandbox function wiring:
 *   - Payment-provider sandbox for Request payout / consign proceeds.
 *   - Signal-response sandbox for Respond to signal (no live reserve from here).
 *   PRODUCTION real-money capture must remain impossible from this shell.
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
  };
};

export const DEALER_DASHBOARD_NAV: ReadonlyArray<{ id: DealerNavId; label: string }> = [
  { id: "dashboard", label: "Dashboard" },
  { id: "signals", label: "Signals" },
  { id: "buy", label: "Dealer Buy" },
  { id: "batch", label: "Bulk Batch" },
  { id: "payouts", label: "Payouts" },
  { id: "tiers", label: "Tiers" },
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
} as const;

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

function money(cents: number) {
  return currency.format(cents / 100);
}

function sourceLabel(source: string) {
  if (source === "CUSTOMER_SEARCH") return "Customer signal";
  if (source === "DEALER_OFFER") return "Listed for shops";
  if (source === "DEALER_NEED") return "Shop request";
  if (source === "CONSUMER_ORDER") return "Sold from our vault";
  return source;
}

function signalAction(source: string) {
  return source === "CUSTOMER_SEARCH" ? "Reserve at this shop" : "Claim";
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
  deskLinks,
}: DealerDashboardProps) {
  const [nav, setNav] = useState<DealerNavId>("dashboard");
  const [notice, setNotice] = useState<string | null>(null);
  const bookLabel = dataLabel
    ?? (environmentMode === "DEMO" ? "DEMO dealer book" : `${environmentMode} dealer book`);
  const displayName = accountDisplayName || dealerName;
  const openRequests = signals.filter(isOpenRequest);
  const awaiting = signals.filter(isAwaitingSignal);
  const pendingPayouts = payouts.filter((row) => row.status === "ACCRUED");
  const pendingPayoutCents = pendingPayouts.reduce((sum, row) => sum + (row.amountCents || 0), 0);
  const consignCents = consignments.reduce((sum, row) => sum + (row.quantity || 0) * (row.askUnitPriceCents || 0), 0);

  const navItems = useMemo<ReadonlyArray<PortalNavItem<DealerNavId>>>(
    () => DEALER_DASHBOARD_NAV.map((item) => ({ ...item, icon: NAV_ICONS[item.id] })),
    [],
  );

  function failClosed(action: string) {
    // LIVE/sandbox hook: replace this notice with sandbox-only provider calls.
    // PRODUCTION real-money capture must remain impossible from this shell.
    setNotice(failClosedMessage(action, "Payment to you is not live."));
  }

  return (
    <PortalDashboardShell
      portalLabel="Dealer portal"
      navAria="Dealer dashboard"
      navItems={navItems}
      nav={nav}
      onNav={setNav}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      signOutHref={signOutHref}
      environmentMode={environmentMode}
      bookLabel={bookLabel}
      accountName={displayName}
      accountEmail={accountEmail}
      accountSub="Dealer book"
      shellKind="dealer"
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
          signals={signals}
          payouts={payouts}
          tierLabel={tierLabel}
          deskLinks={deskLinks}
          onFailClosed={failClosed}
        />
      ) : null}

      {nav === "signals" ? (
        <SignalsPanel signals={signals} deskLink={deskLinks?.signals} onFailClosed={failClosed} />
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
        <PayoutsPanel payouts={payouts} deskLink={deskLinks?.payouts} onFailClosed={failClosed} />
      ) : null}

      {nav === "tiers" ? (
        <TiersPanel tierLabel={tierLabel} deskLinks={deskLinks} />
      ) : null}

      <p className={styles.disclosure}>
        Book values are the signed-in dealer ledger, or an honest empty state.
        Customer pays AmmoSync only. Shop never checkout. Customers never see /dealer.
        Reserve at this shop and List stock for shops stay on the Signals desk.
        Nearest-shop routing is not live. Payment to you is not live.
        Quick actions do not capture payment or move payouts.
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
  onFailClosed,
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
  onFailClosed: (action: string) => void;
}) {
  const tableRows = signals.filter((row) => row.status === "OPEN").slice(0, 8);
  return (
    <>
      <div className={styles.welcomeRow}>
        <div>
          <h1>Welcome back, {firstName(dealerName)}</h1>
          <p>
            FFL ops board for Signals, Dealer Buy, Bulk Batch, Consign, and Payouts.
            Customer pays AmmoSync only. Shop never checkout. Customers never see /dealer.
            Functions wire next through sandboxes — not DEMO theater money.
          </p>
        </div>
        <div className={styles.welcomeActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Respond to signal")}>
            Respond to signal
          </button>
          <button type="button" className={styles.primaryButton} onClick={() => onFailClosed("Create consign lot")}>
            Create consign lot
          </button>
        </div>
      </div>

      <section className={styles.kpiRow} aria-label="Dealer snapshot">
        <article>
          <span>Open requests</span>
          <strong>{openRequestCount}</strong>
          <small>
            {openRequestCount === 0
              ? "No customer signals on this book."
              : "Customer signals waiting for Reserve at this shop."}
          </small>
        </article>
        <article>
          <span>Signals awaiting</span>
          <strong>{awaitingCount}</strong>
          <small>
            {awaitingCount === 0
              ? "No open signals."
              : "Open rows on Signals. Hub is where those boxes sit."}
          </small>
        </article>
        <article>
          <span>Consign value</span>
          <strong>{money(consignCents)}</strong>
          <small>
            {consignCount === 0
              ? "No consign lots on this book."
              : `${consignCount} lot${consignCount === 1 ? "" : "s"} submitted. Payment to you is not live.`}
          </small>
        </article>
        <article>
          <span>Payouts pending</span>
          <strong>{money(pendingPayoutCents)}</strong>
          <small>
            {pendingPayoutCount === 0
              ? "No accrued shop payouts."
              : `${pendingPayoutCount} accrued row${pendingPayoutCount === 1 ? "" : "s"}. Not a bank transfer.`}
          </small>
        </article>
      </section>

      <div className={styles.bento}>
        <div className={styles.bentoPrimary}>
          <section className={styles.card} aria-labelledby="open-signals-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Open requests / signals</p>
                <h2 id="open-signals-title">Signals on this book</h2>
              </div>
              <DeskControl className={styles.textLink} link={deskLinks?.signals}>
                Open Signals desk →
              </DeskControl>
            </header>
            {tableRows.length === 0 ? (
              <EmptyState
                title="No open signals"
                body="Customer signal, Listed for shops, Shop request, and Sold from our vault land here from the signed-in book. Nothing is invented for empty books. Customers never see this board."
                actionLabel="Open Signals desk"
                href={deskLinks?.signals?.href}
              />
            ) : (
              <SignalTable rows={tableRows} onFailClosed={onFailClosed} />
            )}
          </section>
        </div>

        <aside className={styles.bentoRail}>
          <section className={styles.card} aria-labelledby="payout-rail-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Payouts</p>
                <h2 id="payout-rail-title">Accrued, not paid</h2>
              </div>
              <DeskControl className={styles.textLink} link={deskLinks?.payouts}>
                Open ledger →
              </DeskControl>
            </header>
            {payouts.length === 0 ? (
              <EmptyState
                title="No payouts on book"
                body="Reserve at this shop makes the lot ours. The shop is not paid yet. Customer still pays AmmoSync only."
              />
            ) : (
              <ul className={styles.activityList}>
                {payouts.slice(0, 4).map((row) => (
                  <li key={row.id}>
                    <div>
                      <strong>{row.status.replaceAll("_", " ")}</strong>
                      <span>{row.boxes} boxes</span>
                    </div>
                    <p>{money(row.amountCents)} · not a bank transfer</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.card} aria-labelledby="tier-rail-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Tier status</p>
                <h2 id="tier-rail-title">{tierLabel}</h2>
              </div>
            </header>
            <article className={styles.verifyBadge} data-tone="pending">
              <StatusDot tone={"pending" satisfies PortalVerificationTone} />
              <div>
                <span>You are here (default)</span>
                <strong>{tierLabel}</strong>
                <p>Membership stores CONSUMER|DEALER only. This badge is not a computed rank or live KYC result.</p>
              </div>
            </article>
            <ul className={styles.linkList} style={{ marginTop: 12 }}>
              <li>
                <DeskControl link={deskLinks?.tiers}>Tiers overview</DeskControl>
              </li>
              <li>
                <DeskControl link={deskLinks?.map}>Dealer map</DeskControl>
              </li>
              <li>
                <DeskControl link={deskLinks?.claim}>Claim a location</DeskControl>
              </li>
            </ul>
          </section>

          <section className={styles.card} aria-labelledby="dealer-quick-actions-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Quick actions</p>
                <h2 id="dealer-quick-actions-title">Fail-closed stubs</h2>
              </div>
            </header>
            <div className={styles.quickActions}>
              <button type="button" onClick={() => onFailClosed("Respond to signal")}>
                <span>Respond to signal</span>
                <small>Signal sandbox next. No reserve from this shell.</small>
              </button>
              <button type="button" onClick={() => onFailClosed("Create consign lot")}>
                <span>Create consign lot</span>
                <small>Consign desk stays live. This stub does not post a lot.</small>
              </button>
              <button type="button" onClick={() => onFailClosed("Request payout")}>
                <span>Request payout</span>
                <small>Payment-provider sandbox next. No money moved.</small>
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
  onFailClosed,
}: {
  rows: DealerSignalRow[];
  onFailClosed: (action: string) => void;
}) {
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className={styles.srOnly}>Open dealer signals with fail-closed respond actions</caption>
        <thead>
          <tr>
            <th>Signal</th>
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
                  <button type="button" onClick={() => onFailClosed(`${signalAction(row.source)} · ${row.mpn}`)}>
                    {signalAction(row.source)}
                  </button>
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
  onFailClosed,
}: {
  signals: DealerSignalRow[];
  deskLink?: PortalDeskLink;
  onFailClosed: (action: string) => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="signals-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Signals</p>
          <h2 id="signals-panel-title">Four signal lanes</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Respond to signal")}>
            Respond to signal
          </button>
          <DeskControl className={styles.textLink} link={deskLink}>
            Open Signals desk →
          </DeskControl>
        </div>
      </header>
      <p className={styles.emptyCopy}>
        Four lanes only: Customer signal, Listed for shops, Shop request, Sold from our vault.
        Reserve at this shop marks CUSTOMER_SEARCH RESERVED. Claim marks other rows TAKEN.
        List stock for shops is shop-to-shop, not a customer listing.
        Hub is where those boxes sit. Nearest-shop routing is not live.
        Customers never see this board.
      </p>
      {signals.length === 0 ? (
        <EmptyState
          title="Signals board is empty"
          body="When a customer cannot find a SKU, a Customer signal from Release a signal lands here. Empty books stay empty."
        />
      ) : (
        <SignalTable rows={signals} onFailClosed={onFailClosed} />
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
    <div className={styles.bento}>
      <section className={styles.card} aria-labelledby="buy-panel-title">
        <header className={styles.cardHeader}>
          <div>
            <p>Dealer Buy</p>
            <h2 id="buy-panel-title">Wholesale pickup</h2>
          </div>
          <DeskControl className={styles.textLink} link={buyLink}>
            Open Dealer Buy desk →
          </DeskControl>
        </header>
        <p className={styles.emptyCopy}>
          Wholesale pickup from a Four Peaks warehouse (FP-*). Customer pays AmmoSync only.
          The shop is not paid from this rail. Not List stock for shops.
          There is no dealer Deliver page.
        </p>
        <EmptyState
          title="Dealer Buy stays on the existing desk"
          body="This shell does not quote or capture. Open Dealer Buy to pick up from a live hub."
          actionLabel="Open Dealer Buy desk"
          href={buyLink?.href}
        />
      </section>
      <section className={styles.card} aria-labelledby="consign-panel-title">
        <header className={styles.cardHeader}>
          <div>
            <p>Consign</p>
            <h2 id="consign-panel-title">Sell-to-us lots</h2>
          </div>
          <div className={styles.headerActions}>
            <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Create consign lot")}>
              Create consign lot
            </button>
            <DeskControl className={styles.textLink} link={consignLink}>
              Open Consign desk →
            </DeskControl>
          </div>
        </header>
        {consignments.length === 0 ? (
          <EmptyState
            title="No consign lots"
            body="Send sealed lots you already have into our vault. Payment to you is not live. Customers never see this."
          />
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Lot</th>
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
          Open Bulk Batch desk →
        </DeskControl>
      </header>
      <p className={styles.emptyCopy}>
        FFL shops commit together, then confirm into vault or pickup. Customers cannot join.
        This is not a consumer Group Buy. Confirm does not pay your shop.
      </p>
      {batches.length === 0 ? (
        <EmptyState
          title="No bulk batch campaigns"
          body="Open Bulk Batch to commit a box count. This shell does not post commitments."
          actionLabel="Open Bulk Batch"
          href={deskLink?.href}
        />
      ) : (
        <div className={styles.groupGrid}>
          {batches.map((campaign) => {
            const target = Math.max(campaign.openingThresholdBoxes, 1);
            const pct = Math.min(100, Math.round((campaign.committedBoxes / target) * 100));
            return (
              <article key={campaign.id} className={styles.groupTile}>
                <div className={styles.groupTopline}>
                  <span>Bulk Batch</span>
                  <b>{campaign.status}</b>
                </div>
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
  onFailClosed,
}: {
  payouts: DealerPayoutRow[];
  deskLink?: PortalDeskLink;
  onFailClosed: (action: string) => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="payouts-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Payouts</p>
          <h2 id="payouts-panel-title">Payouts ledger</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Request payout")}>
            Request payout
          </button>
          <DeskControl className={styles.textLink} link={deskLink}>
            Open payouts desk →
          </DeskControl>
        </div>
      </header>
      <p className={styles.emptyCopy}>
        Reserve at this shop makes the lot ours. The shop is not paid yet.
        Customer pays AmmoSync only. Not a bank transfer. Payment to you is not live.
      </p>
      {payouts.length === 0 ? (
        <EmptyState
          title="No accrued shop payouts"
          body="The ledger stays empty until a Reserve writes an accrued row. This shell cannot request a transfer."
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
  { name: "Connected", note: "Live sales & inventory data. Alerts and replenishment." },
  { name: "Performance", note: "Future unlock. Scoring, POS, and bank wiring stay out of scope here." },
  { name: "Strategic", note: "Full live-data participation. Forecasting programmes." },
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
      <ol className={styles.timeline}>
        {TIER_LADDER.map((tier) => (
          <li key={tier.name}>
            <b>{tier.name}</b>
            <em>{tier.name === tierLabel ? "you are here" : "ladder"}</em>
            <p>{tier.note}</p>
          </li>
        ))}
      </ol>
      <ul className={styles.linkList} style={{ marginTop: 16 }}>
        <li>
          <DeskControl link={deskLinks?.tiers}>Tiers overview</DeskControl>
        </li>
        <li>
          <DeskControl link={deskLinks?.pos}>POS orientation (read-only)</DeskControl>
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
