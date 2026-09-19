"use client";

import "./globals.css";
import { useState } from "react";
import Link from "next/link";
import styles from "./customer-dashboard.module.css";
import {
  DeskControl,
  EmptyState,
  NavGlyph,
  StatusDot,
  countFormat,
  failClosedMessage,
  firstName,
  initials,
  money,
  type DashboardDeskLink,
  type DashboardTone,
} from "./dashboard-shell-ui";

/**
 * Dealer dashboard SHELL (dealers.ammosync.com → /dealer).
 *
 * Layout + navigation only. Quick actions are fail-closed UI stubs.
 * They must not respond to a signal, create a consign lot, or move payouts.
 *
 * NEXT MILESTONE — live/sandbox function wiring:
 *   - Signal / shop-reserve sandbox for Respond to signal.
 *   - Consign / vault-inspection sandbox for Create consign lot.
 *   - Payment-provider sandbox for Request payout. Never flip PRODUCTION
 *     real-money capture or a bank transfer from this shell.
 */

export type DealerDashboardNavId =
  | "dashboard"
  | "signals"
  | "buy"
  | "consign"
  | "groups"
  | "payouts"
  | "tiers";

export type DealerSignalRow = {
  id: string;
  source: string;
  manufacturer: string;
  mpn: string;
  caliber: string;
  boxes: number;
  warehouseCode: string;
  status: string;
  createdAt?: string;
};

export type DealerConsignRow = {
  id: string;
  manufacturer: string;
  mpn: string;
  quantity: number;
  askUnitPriceCents: number;
  status: string;
};

export type DealerPayoutRow = {
  id: string;
  boxes: number;
  amountCents: number;
  status: string;
  createdAt?: string;
};

export type DealerBulkBatchRow = {
  id: string;
  title: string;
  status: string;
  committedBoxes: number;
  openingThresholdBoxes: number;
  boxesRemaining: number;
};

export type DealerOfferRow = {
  id: string;
  manufacturer: string;
  productName: string;
  mpn: string;
  caliber: string;
  offerPriceCents: number;
};

export type DealerDashboardProps = {
  shopName: string;
  dealerName: string;
  accountEmail?: string;
  signOutHref?: string;
  environmentMode?: "DEMO" | "PILOT" | "PRODUCTION";
  dataLabel?: string;
  variant?: "portal" | "embedded";
  signals?: DealerSignalRow[];
  consignments?: DealerConsignRow[];
  payouts?: DealerPayoutRow[];
  bulkBatches?: DealerBulkBatchRow[];
  offers?: DealerOfferRow[];
  tierLabel?: string;
  deskLinks?: {
    signals?: DashboardDeskLink;
    buy?: DashboardDeskLink;
    consign?: DashboardDeskLink;
    groups?: DashboardDeskLink;
    payouts?: DashboardDeskLink;
    pos?: DashboardDeskLink;
    tiers?: DashboardDeskLink;
    map?: DashboardDeskLink;
    claim?: DashboardDeskLink;
  };
};

export const DEALER_DASHBOARD_NAV: ReadonlyArray<{
  id: DealerDashboardNavId;
  label: string;
}> = [
  { id: "dashboard", label: "Dashboard" },
  { id: "signals", label: "Signals" },
  { id: "buy", label: "Buy" },
  { id: "consign", label: "Consign" },
  { id: "groups", label: "Group Buys" },
  { id: "payouts", label: "Payouts" },
  { id: "tiers", label: "POS / Tiers" },
];

export const DEALER_DESK_HREFS = {
  signals: "/dealer/signals",
  buy: "/dealer/buy",
  consign: "/dealer/consign",
  groups: "/dealer/bulk-batch",
  payouts: "/dealer/payouts",
  pos: "/dealer/pos",
  tiers: "/dealer/tiers",
  map: "/dealer-map",
  claim: "/dealer-map/claim",
} as const;

export const DEALER_SHELL_NOTICE =
  "Shell only. No money moved. Request payout does not send a bank transfer. PRODUCTION capture stays off.";

function sourceLabel(source: string) {
  if (source === "CUSTOMER_SEARCH") return "Customer request";
  if (source === "CONSUMER_ORDER") return "Sold from vault";
  if (source === "DEALER_OFFER") return "Listed for shops";
  return "Shop request";
}

function isOpenRequest(row: DealerSignalRow) {
  return row.source === "CUSTOMER_SEARCH" && row.status === "OPEN";
}

function isWaitingSignal(row: DealerSignalRow) {
  return row.status === "OPEN" && row.source !== "CUSTOMER_SEARCH";
}

function NavIcon({ id }: { id: DealerDashboardNavId }) {
  if (id === "dashboard") {
    return (
      <NavGlyph>
        <rect x="3" y="3" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
        <rect x="13" y="3" width="8" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
        <rect x="13" y="10" width="8" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
        <rect x="3" y="13" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
      </NavGlyph>
    );
  }
  if (id === "signals") {
    return (
      <NavGlyph>
        <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        <path d="M7.2 7.2a6.8 6.8 0 0 1 9.6 0M5 5a10 10 0 0 1 14 0M7.2 16.8a6.8 6.8 0 0 0 9.6 0M5 19a10 10 0 0 0 14 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </NavGlyph>
    );
  }
  if (id === "buy") {
    return (
      <NavGlyph>
        <path d="M4 7h16l-1.4 10.2A2 2 0 0 1 16.6 19H7.4a2 2 0 0 1-2-1.8L4 7Z" stroke="currentColor" strokeWidth="1.7" />
        <path d="M8 7V5.5A4 4 0 0 1 16 5.5V7" stroke="currentColor" strokeWidth="1.7" />
      </NavGlyph>
    );
  }
  if (id === "consign") {
    return (
      <NavGlyph>
        <path d="M12 4v10M8.5 8.5 12 5l3.5 3.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M5 14.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3.5" stroke="currentColor" strokeWidth="1.7" />
      </NavGlyph>
    );
  }
  if (id === "groups") {
    return (
      <NavGlyph>
        <circle cx="9" cy="9" r="3" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="16" cy="10" r="2.4" stroke="currentColor" strokeWidth="1.7" />
        <path d="M4.5 18c.6-2.6 2.6-4 4.5-4s3.9 1.4 4.5 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M13.5 18c.4-1.6 1.6-2.6 3-2.6 1.5 0 2.6 1 3 2.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </NavGlyph>
    );
  }
  if (id === "payouts") {
    return (
      <NavGlyph>
        <rect x="4" y="5" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.7" />
        <path d="M8 9h8M8 12.5h5M8 16h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </NavGlyph>
    );
  }
  return (
    <NavGlyph>
      <path d="M6 18V8l6-3 6 3v10" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M10 18v-5h4v5" stroke="currentColor" strokeWidth="1.7" />
    </NavGlyph>
  );
}

export function DealerDashboard({
  shopName,
  dealerName,
  accountEmail,
  signOutHref,
  environmentMode = "DEMO",
  dataLabel,
  variant = "portal",
  signals = [],
  consignments = [],
  payouts = [],
  bulkBatches = [],
  offers = [],
  tierLabel = "Verified",
  deskLinks,
}: DealerDashboardProps) {
  const [nav, setNav] = useState<DealerDashboardNavId>("dashboard");
  const [notice, setNotice] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const openRequests = signals.filter(isOpenRequest);
  const waitingSignals = signals.filter(isWaitingSignal);
  const pendingPayouts = payouts.filter((row) => row.status === "ACCRUED");
  const consignValueCents = consignments.reduce(
    (sum, row) => sum + Math.max(0, row.askUnitPriceCents) * Math.max(0, row.quantity),
    0,
  );
  const pendingPayoutCents = pendingPayouts.reduce((sum, row) => sum + Math.max(0, row.amountCents), 0);
  const bookLabel = dataLabel
    ?? (environmentMode === "DEMO" ? "DEMO dealer book" : `${environmentMode} dealer book`);

  function failClosed(action: string) {
    // LIVE/sandbox hook: replace this notice with sandbox-only provider calls.
    // PRODUCTION real-money capture must remain impossible from this shell.
    setNotice(failClosedMessage(action, DEALER_SHELL_NOTICE));
  }

  function openNav(id: DealerDashboardNavId) {
    setNav(id);
    setMobileNavOpen(false);
  }

  const navLabel = DEALER_DASHBOARD_NAV.find((item) => item.id === nav)?.label ?? "Dashboard";

  return (
    <div className={styles.shell} data-dashboard-shell="dealer" data-environment={environmentMode}>
      <aside className={`${styles.sidebar} ${mobileNavOpen ? styles.sidebarOpen : ""}`}>
        <div className={styles.brandBlock}>
          <span className={styles.brandMark} aria-hidden />
          <div>
            <strong>AmmoSync</strong>
            <small>Dealer portal</small>
          </div>
        </div>
        <p className={styles.navKicker}>Main menu</p>
        <nav className={styles.sideNav} aria-label="Dealer dashboard">
          {DEALER_DASHBOARD_NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={nav === item.id ? styles.navActive : undefined}
              aria-current={nav === item.id ? "page" : undefined}
              onClick={() => openNav(item.id)}
            >
              <NavIcon id={item.id} />
              {item.label}
            </button>
          ))}
        </nav>
        <div className={styles.sideFooter}>
          <p className={styles.shellBadge}><StatusDot tone="pending" /> Shell only · capture off</p>
          {signOutHref ? <Link className={styles.signOut} href={signOutHref}>Log out</Link> : null}
        </div>
      </aside>

      {mobileNavOpen ? (
        <button
          type="button"
          className={styles.navScrim}
          aria-label="Close menu"
          onClick={() => setMobileNavOpen(false)}
        />
      ) : null}

      <div className={styles.mainColumn}>
        <header className={styles.topbar}>
          <div className={styles.topbarLead}>
            <button
              type="button"
              className={styles.menuButton}
              aria-label="Open menu"
              onClick={() => setMobileNavOpen(true)}
            >
              <span />
              <span />
              <span />
            </button>
            <p className={styles.breadcrumb}>Dealer / {navLabel}</p>
          </div>
          <div className={styles.topbarMeta}>
            <span className={styles.modePill}>{environmentMode} · {bookLabel}</span>
            <button type="button" className={styles.accountChip} onClick={deskLinks?.tiers?.onClick}>
              <b>{initials(dealerName)}</b>
              <span>
                <strong>{shopName}</strong>
                <small>{accountEmail || "FFL / dealer book"}</small>
              </span>
            </button>
          </div>
        </header>

        {notice ? (
          <div className={styles.notice} role="status">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)}>Dismiss</button>
          </div>
        ) : null}

        <div className={styles.content}>
          {nav === "dashboard" ? (
            <DealerHome
              dealerName={dealerName}
              openRequests={openRequests}
              waitingSignals={waitingSignals}
              consignments={consignments}
              consignValueCents={consignValueCents}
              pendingPayouts={pendingPayouts}
              pendingPayoutCents={pendingPayoutCents}
              payouts={payouts}
              tierLabel={tierLabel}
              deskLinks={deskLinks}
              onFailClosed={failClosed}
            />
          ) : null}

          {nav === "signals" ? (
            <SignalsPanel
              openRequests={openRequests}
              waitingSignals={waitingSignals}
              deskLink={deskLinks?.signals}
              onFailClosed={failClosed}
            />
          ) : null}

          {nav === "buy" ? (
            <BuyPanel offers={offers} deskLink={deskLinks?.buy} />
          ) : null}

          {nav === "consign" ? (
            <ConsignPanel
              consignments={consignments}
              deskLink={deskLinks?.consign}
              onFailClosed={failClosed}
            />
          ) : null}

          {nav === "groups" ? (
            <GroupBuyPanel batches={bulkBatches} deskLink={deskLinks?.groups} />
          ) : null}

          {nav === "payouts" ? (
            <PayoutsPanel
              payouts={payouts}
              deskLink={deskLinks?.payouts}
              onFailClosed={failClosed}
            />
          ) : null}

          {nav === "tiers" ? (
            <TiersPanel
              tierLabel={tierLabel}
              tiersLink={deskLinks?.tiers}
              posLink={deskLinks?.pos}
            />
          ) : null}

          <p className={styles.disclosure}>
            Book values are this FFL shop ledger, or an honest empty state.
            Quick actions do not capture payment, reserve a lot, or dispatch freight.
            Payment to you is not live.
            {" "}
            <DeskControl className={styles.textLink} link={deskLinks?.map}>
              Open dealer map
            </DeskControl>
            {" · "}
            <DeskControl className={styles.textLink} link={deskLinks?.claim}>
              Claim a location
            </DeskControl>
          </p>
        </div>
      </div>

      {variant === "portal" ? (
        <nav className={styles.mobileNav} aria-label="Dealer dashboard mobile" data-items="7">
          {DEALER_DASHBOARD_NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={nav === item.id ? styles.navActive : undefined}
              onClick={() => openNav(item.id)}
            >
              <NavIcon id={item.id} />
              {item.label}
            </button>
          ))}
        </nav>
      ) : null}
    </div>
  );
}

function DealerHome({
  dealerName,
  openRequests,
  waitingSignals,
  consignments,
  consignValueCents,
  pendingPayouts,
  pendingPayoutCents,
  payouts,
  tierLabel,
  deskLinks,
  onFailClosed,
}: {
  dealerName: string;
  openRequests: DealerSignalRow[];
  waitingSignals: DealerSignalRow[];
  consignments: DealerConsignRow[];
  consignValueCents: number;
  pendingPayouts: DealerPayoutRow[];
  pendingPayoutCents: number;
  payouts: DealerPayoutRow[];
  tierLabel: string;
  deskLinks?: DealerDashboardProps["deskLinks"];
  onFailClosed: (action: string) => void;
}) {
  return (
    <>
      <div className={styles.welcomeRow}>
        <div>
          <h1>Welcome back, {firstName(dealerName)}</h1>
          <p>
            Requests, signals, consign, and shop payouts on one FFL board.
            Reserve at this shop. List stock for shops. Customers never see this board.
            Hub is where those boxes sit. Functions wire next through sandboxes — not DEMO theater money.
          </p>
        </div>
        <div className={styles.welcomeActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Create consign lot")}>
            Create consign lot
          </button>
          <button type="button" className={styles.primaryButton} onClick={() => onFailClosed("Respond to signal")}>
            Respond to signal
          </button>
        </div>
      </div>

      <section className={styles.kpiRow} aria-label="Dealer snapshot">
        <article>
          <span>Open requests</span>
          <strong>{countFormat.format(openRequests.length)}</strong>
          <small>
            {openRequests.length === 0
              ? "No customer flares waiting on this book."
              : "Customer search flares still OPEN. Same-hub first."}
          </small>
        </article>
        <article>
          <span>Signals waiting</span>
          <strong>{countFormat.format(waitingSignals.length)}</strong>
          <small>
            {waitingSignals.length === 0
              ? "No shop or vault signals waiting."
              : "Open shop-need, list-stock, or vault-sold rows."}
          </small>
        </article>
        <article>
          <span>Consign value</span>
          <strong>{money(consignValueCents)}</strong>
          <small>
            {consignments.length === 0
              ? "No consign lots on this book."
              : `${consignments.length} lot${consignments.length === 1 ? "" : "s"} · ask × boxes. Payment to you is not live.`}
          </small>
        </article>
        <article>
          <span>Payouts pending</span>
          <strong>{pendingPayouts.length === 0 ? "0" : money(pendingPayoutCents)}</strong>
          <small>
            {pendingPayouts.length === 0
              ? "No accrued shop payouts."
              : `${pendingPayouts.length} accrued · not a bank transfer.`}
          </small>
        </article>
      </section>

      <div className={styles.bento}>
        <div className={styles.bentoPrimary}>
          <section className={styles.card} aria-labelledby="dealer-requests-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Requests / Signals</p>
                <h2 id="dealer-requests-title">Flares on this hub</h2>
              </div>
              <DeskControl className={styles.textLink} link={deskLinks?.signals}>
                Open Signals desk →
              </DeskControl>
            </header>
            {openRequests.length > 0 || waitingSignals.length > 0 ? (
              <SignalList rows={[...openRequests, ...waitingSignals].slice(0, 6)} />
            ) : (
              <EmptyState
                title="No open flares"
                body="Customer requests and shop signals land here. Nothing is invented for an empty book. Customers never see this board."
                actionLabel="Open Signals desk"
                href={deskLinks?.signals?.href}
              />
            )}
          </section>
        </div>

        <aside className={styles.bentoRail}>
          <section className={styles.card} aria-labelledby="dealer-payout-tier-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Payouts / tier</p>
                <h2 id="dealer-payout-tier-title">Accrued ledger · {tierLabel}</h2>
              </div>
              <DeskControl className={styles.textLink} link={deskLinks?.payouts}>
                Open payouts →
              </DeskControl>
            </header>
            {payouts.length > 0 ? (
              <ul className={styles.activityList}>
                {payouts.slice(0, 4).map((row) => (
                  <li key={row.id}>
                    <div>
                      <strong>{row.boxes} boxes</strong>
                      <span>{row.status}</span>
                    </div>
                    <p>{row.amountCents ? money(row.amountCents) : "Amount pending quote"}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title="No shop payouts accrued"
                body="Reserve records what we owe this shop. Customer pays AmmoSync only. This shell does not send payouts."
              />
            )}
            <p className={styles.emptyCopy}>
              Default entry label is {tierLabel}. Membership stores CONSUMER|DEALER only — not a computed rank.
            </p>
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
                <small>Signal sandbox next. No reserve or TAKE today.</small>
              </button>
              <button type="button" onClick={() => onFailClosed("Create consign lot")}>
                <span>Create consign lot</span>
                <small>Consign sandbox next. Payment to you is not live.</small>
              </button>
              <button type="button" onClick={() => onFailClosed("Request payout")}>
                <span>Request payout</span>
                <small>Payment-provider sandbox next. No bank transfer today.</small>
              </button>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

function SignalList({ rows }: { rows: DealerSignalRow[] }) {
  return (
    <ul className={styles.stream}>
      {rows.map((row) => (
        <li key={row.id}>
          <span className={row.source === "CUSTOMER_SEARCH" ? styles.ask : styles.tape}>
            {row.source === "CUSTOMER_SEARCH" ? "req" : "sig"}
          </span>
          <div>
            <strong>{row.manufacturer} {row.mpn}</strong>
            <small>{sourceLabel(row.source)} · {row.caliber} · {row.boxes} box{row.boxes === 1 ? "" : "es"} · {row.warehouseCode}</small>
          </div>
          <b>{row.status}</b>
        </li>
      ))}
    </ul>
  );
}

function SignalsPanel({
  openRequests,
  waitingSignals,
  deskLink,
  onFailClosed,
}: {
  openRequests: DealerSignalRow[];
  waitingSignals: DealerSignalRow[];
  deskLink?: DashboardDeskLink;
  onFailClosed: (action: string) => void;
}) {
  const rows = [...openRequests, ...waitingSignals];
  return (
    <section className={styles.card} aria-labelledby="signals-table-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Requests / Signals</p>
          <h2 id="signals-table-title">Same-hub flares</h2>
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
        Reserve at this shop. List stock for shops. Customers never see this board.
        Hub is where those boxes sit.
      </p>
      {rows.length === 0 ? (
        <EmptyState
          title="No signals waiting"
          body="When a customer flare or shop row is OPEN on this book, it appears here. Respond stays fail-closed until the signal sandbox is wired."
        />
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className={styles.srOnly}>Dealer signals with fail-closed respond action</caption>
            <thead>
              <tr>
                <th>Row</th>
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
                    <small>{sourceLabel(row.source)} · {row.caliber}</small>
                  </td>
                  <td>{row.warehouseCode}</td>
                  <td>{row.boxes}</td>
                  <td><span className={styles.pill}>{row.status}</span></td>
                  <td>
                    <div className={styles.rowActions}>
                      <button type="button" onClick={() => onFailClosed(`Respond to signal · ${row.mpn}`)}>Respond</button>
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

function BuyPanel({ offers, deskLink }: { offers: DealerOfferRow[]; deskLink?: DashboardDeskLink }) {
  return (
    <section className={styles.card} aria-labelledby="dealer-buy-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Buy</p>
          <h2 id="dealer-buy-title">Wholesale pickup</h2>
        </div>
        <DeskControl className={styles.textLink} link={deskLink}>
          Open Buy desk →
        </DeskControl>
      </header>
      {offers.length === 0 ? (
        <EmptyState
          title="No dealer offers on this book"
          body="Wholesale pickup from a Four Peaks hub lives on the Buy desk. Not pay-the-shop. Not List stock."
          actionLabel="Open Buy desk"
          href={deskLink?.href}
        />
      ) : (
        <ul className={styles.stream}>
          {offers.slice(0, 8).map((offer) => (
            <li key={offer.id}>
              <span className={styles.tape}>sku</span>
              <div>
                <strong>{offer.manufacturer} {offer.productName}</strong>
                <small>{offer.caliber} · {offer.mpn}</small>
              </div>
              <b>{money(offer.offerPriceCents)}</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ConsignPanel({
  consignments,
  deskLink,
  onFailClosed,
}: {
  consignments: DealerConsignRow[];
  deskLink?: DashboardDeskLink;
  onFailClosed: (action: string) => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="consign-table-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Consign</p>
          <h2 id="consign-table-title">Sealed lots into vault</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Create consign lot")}>
            Create consign lot
          </button>
          <DeskControl className={styles.textLink} link={deskLink}>
            Open Consign desk →
          </DeskControl>
        </div>
      </header>
      {consignments.length === 0 ? (
        <EmptyState
          title="No consign lots"
          body="Send sealed lots you already have into our vault. Payment to you is not live. Create consign lot stays fail-closed on this shell."
        />
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className={styles.srOnly}>Dealer consignments</caption>
            <thead>
              <tr>
                <th>Lot</th>
                <th>Boxes</th>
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
  );
}

function GroupBuyPanel({
  batches,
  deskLink,
}: {
  batches: DealerBulkBatchRow[];
  deskLink?: DashboardDeskLink;
}) {
  return (
    <section className={styles.card} aria-labelledby="dealer-groups-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Group Buys</p>
          <h2 id="dealer-groups-title">Bulk Batch progress</h2>
        </div>
        <DeskControl className={styles.textLink} link={deskLink}>
          Open Bulk Batch desk →
        </DeskControl>
      </header>
      {batches.length === 0 ? (
        <EmptyState
          title="No Bulk Batch campaigns"
          body="FFL shops commit together, then confirm into vault or pickup. Customers cannot join. The live desk is Bulk Batch — not the retired Group Buy URL."
          actionLabel="Open Bulk Batch desk"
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
                <small>{campaign.committedBoxes} of {target} boxes · {campaign.boxesRemaining} remaining</small>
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
  deskLink?: DashboardDeskLink;
  onFailClosed: (action: string) => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="payouts-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Payouts</p>
          <h2 id="payouts-title">Pay the shop ledger</h2>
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
        Accrued when you Reserve. Not a bank transfer. Customer pays AmmoSync only.
      </p>
      {payouts.length === 0 ? (
        <EmptyState
          title="No accrued shop payouts"
          body="Request payout stays fail-closed. This shell does not move money."
        />
      ) : (
        <ul className={styles.activityList}>
          {payouts.map((row) => (
            <li key={row.id}>
              <div>
                <strong>{row.boxes} boxes</strong>
                <span>{row.status}</span>
              </div>
              <p>{row.amountCents ? money(row.amountCents) : "Amount pending quote"}</p>
              {row.createdAt ? <time>{row.createdAt}</time> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TiersPanel({
  tierLabel,
  tiersLink,
  posLink,
}: {
  tierLabel: string;
  tiersLink?: DashboardDeskLink;
  posLink?: DashboardDeskLink;
}) {
  const steps = [
    { title: "Verified", state: tierLabel === "Verified" ? "you are here" : "ladder 1", note: "Default entry label. No stored dealer tier on the membership record." },
    { title: "Buying Group", state: "ladder 2", note: "Commercial profile. Unlock described on the tiers desk — not computed here." },
    { title: "Connected", state: "ladder 3", note: "Read-only sales & inventory story. POS connectors are not live." },
    { title: "Performance", state: "future", note: "Scoring, POS, and bank wiring stay out of this shell." },
    { title: "Strategic", state: "ladder 5", note: "Programme engagement. No engine work on this board." },
  ];
  const tone: DashboardTone = "pending";
  return (
    <section className={styles.card} aria-labelledby="dealer-tiers-title">
      <header className={styles.cardHeader}>
        <div>
          <p>POS / Tiers</p>
          <h2 id="dealer-tiers-title">Participation ladder</h2>
        </div>
        <div className={styles.headerActions}>
          <DeskControl className={styles.textLink} link={tiersLink}>
            Open tiers desk →
          </DeskControl>
          <DeskControl className={styles.textLink} link={posLink}>
            Open POS desk →
          </DeskControl>
        </div>
      </header>
      <article className={styles.verifyBadge} data-tone={tone}>
        <StatusDot tone={tone} />
        <div>
          <span>You are here (default)</span>
          <strong>{tierLabel}</strong>
          <p>Not a computed rank. Questionnaire and POS stay on their existing desks.</p>
        </div>
      </article>
      <ol className={styles.timeline}>
        {steps.slice(0, 4).map((step) => (
          <li key={step.title}>
            <b>{step.title}</b>
            <em>{step.state}</em>
            <p>{step.note}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
