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
  type DashboardDeskLink,
} from "./dashboard-shell-ui";

/**
 * Operations dashboard SHELL (operations.ammosync.com → /operations).
 *
 * Layout + navigation only. Quick actions are fail-closed UI stubs.
 * They must not publish a feed, revalidate a provider, or store a capture.
 *
 * NEXT MILESTONE — live/sandbox function wiring:
 *   - Feed publish sandbox for draft → published (owner desk already exists).
 *   - Provider-diagnostics sandbox for saved-response revalidation.
 *   - Research-capture sandbox for intake. No Tervory engines in this pack.
 */

export type OperationsDashboardNavId =
  | "dashboard"
  | "feeds"
  | "providers"
  | "research"
  | "health";

export type OperationsFeedRow = {
  id: string;
  slug: string;
  title: string;
  status: string;
  source: string;
  publishedAt?: string;
};

export type OperationsProviderCheck = {
  id: string;
  label: string;
  state: string;
  detail: string;
};

export type OperationsCaptureRow = {
  submissionId: string;
  status: string;
  receivedAt?: string;
  safeCode?: string | null;
};

export type OperationsHealthGate = {
  key: string;
  label: string;
  status: string;
  evidence: string;
};

export type OperationsDashboardProps = {
  operatorName: string;
  accountEmail?: string;
  signOutHref?: string;
  environmentMode?: "DEMO" | "PILOT" | "PRODUCTION";
  dataLabel?: string;
  variant?: "portal" | "embedded";
  feeds?: OperationsFeedRow[];
  providerChecks?: OperationsProviderCheck[];
  providerLabel?: string;
  captures?: OperationsCaptureRow[];
  captureCounts?: {
    queued: number;
    reading: number;
    needsYou: number;
    ready: number;
    issue: number;
  };
  healthGates?: OperationsHealthGate[];
  readyForPilot?: boolean | null;
  deskLinks?: {
    feeds?: DashboardDeskLink;
    providers?: DashboardDeskLink;
    research?: DashboardDeskLink;
    claim?: DashboardDeskLink;
  };
};

export const OPERATIONS_DASHBOARD_NAV: ReadonlyArray<{
  id: OperationsDashboardNavId;
  label: string;
}> = [
  { id: "dashboard", label: "Dashboard" },
  { id: "feeds", label: "Feeds" },
  { id: "providers", label: "Provider tests" },
  { id: "research", label: "Research capture" },
  { id: "health", label: "Portal health" },
];

export const OPERATIONS_DESK_HREFS = {
  feeds: "/operations/feeds",
  providers: "/operations/provider-tests",
  research: "/operations/research-capture",
  claim: "/dealer-map/claim",
} as const;

export const OPERATIONS_SHELL_NOTICE =
  "Shell only. These actions do not publish, revalidate a provider, or store a capture. Sandbox wiring is next.";

function NavIcon({ id }: { id: OperationsDashboardNavId }) {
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
  if (id === "feeds") {
    return (
      <NavGlyph>
        <path d="M5 6h14M5 12h10M5 18h12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </NavGlyph>
    );
  }
  if (id === "providers") {
    return (
      <NavGlyph>
        <path d="M8 8h8v8H8z" stroke="currentColor" strokeWidth="1.7" />
        <path d="M12 4v4M12 16v4M4 12h4M16 12h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </NavGlyph>
    );
  }
  if (id === "research") {
    return (
      <NavGlyph>
        <circle cx="11" cy="11" r="5.5" stroke="currentColor" strokeWidth="1.7" />
        <path d="M16 16 20 20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </NavGlyph>
    );
  }
  return (
    <NavGlyph>
      <path d="M4 13h3l2-6 3 10 2-4h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </NavGlyph>
  );
}

export function OperationsDashboard({
  operatorName,
  accountEmail,
  signOutHref,
  environmentMode = "DEMO",
  dataLabel,
  variant = "portal",
  feeds = [],
  providerChecks = [],
  providerLabel,
  captures = [],
  captureCounts,
  healthGates = [],
  readyForPilot = null,
  deskLinks,
}: OperationsDashboardProps) {
  const [nav, setNav] = useState<OperationsDashboardNavId>("dashboard");
  const [notice, setNotice] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const published = feeds.filter((row) => row.status === "PUBLISHED");
  const heldOrDraft = feeds.filter((row) => row.status !== "PUBLISHED");
  const passed = providerChecks.filter((row) => row.state === "PASS").length;
  const captureTotal = captureCounts
    ? captureCounts.queued + captureCounts.reading + captureCounts.needsYou + captureCounts.ready + captureCounts.issue
    : captures.length;
  const blockedGates = healthGates.filter((gate) => gate.status !== "READY");
  const bookLabel = dataLabel
    ?? (environmentMode === "DEMO" ? "DEMO operations book" : `${environmentMode} operations book`);

  function failClosed(action: string) {
    // LIVE/sandbox hook: replace this notice with sandbox-only ops calls.
    // This shell must not publish, revalidate a live provider, or store capture bytes.
    setNotice(failClosedMessage(action, OPERATIONS_SHELL_NOTICE));
  }

  function openNav(id: OperationsDashboardNavId) {
    setNav(id);
    setMobileNavOpen(false);
  }

  const navLabel = OPERATIONS_DASHBOARD_NAV.find((item) => item.id === nav)?.label ?? "Dashboard";

  return (
    <div className={styles.shell} data-dashboard-shell="operations" data-environment={environmentMode}>
      <aside className={`${styles.sidebar} ${mobileNavOpen ? styles.sidebarOpen : ""}`}>
        <div className={styles.brandBlock}>
          <span className={styles.brandMark} aria-hidden />
          <div>
            <strong>AmmoSync</strong>
            <small>Operations</small>
          </div>
        </div>
        <p className={styles.navKicker}>Main menu</p>
        <nav className={styles.sideNav} aria-label="Operations dashboard">
          {OPERATIONS_DASHBOARD_NAV.map((item) => (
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
            <p className={styles.breadcrumb}>Operations / {navLabel}</p>
          </div>
          <div className={styles.topbarMeta}>
            <span className={styles.modePill}>{environmentMode} · {bookLabel}</span>
            <button type="button" className={styles.accountChip}>
              <b>{initials(operatorName)}</b>
              <span>
                <strong>{operatorName}</strong>
                <small>{accountEmail || "Staff ops book"}</small>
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
            <OperationsHome
              operatorName={operatorName}
              feeds={feeds}
              published={published}
              heldOrDraft={heldOrDraft}
              providerChecks={providerChecks}
              passed={passed}
              providerLabel={providerLabel}
              captureTotal={captureTotal}
              captureCounts={captureCounts}
              captures={captures}
              healthGates={healthGates}
              blockedGates={blockedGates}
              readyForPilot={readyForPilot}
              deskLinks={deskLinks}
              onFailClosed={failClosed}
            />
          ) : null}

          {nav === "feeds" ? (
            <FeedsPanel feeds={feeds} deskLink={deskLinks?.feeds} />
          ) : null}

          {nav === "providers" ? (
            <ProvidersPanel
              checks={providerChecks}
              providerLabel={providerLabel}
              deskLink={deskLinks?.providers}
              onFailClosed={failClosed}
            />
          ) : null}

          {nav === "research" ? (
            <ResearchPanel
              captures={captures}
              captureCounts={captureCounts}
              deskLink={deskLinks?.research}
              onFailClosed={failClosed}
            />
          ) : null}

          {nav === "health" ? (
            <HealthPanel
              healthGates={healthGates}
              readyForPilot={readyForPilot}
              claimLink={deskLinks?.claim}
            />
          ) : null}

          <p className={styles.disclosure}>
            Counts are the signed-in operations book, or an honest empty state.
            Quick actions do not publish feeds, call a live provider, or store capture bytes.
            Existing desks stay at Feeds, Provider tests, and Research capture.
          </p>
        </div>
      </div>

      {variant === "portal" ? (
        <nav className={styles.mobileNav} aria-label="Operations dashboard mobile" data-items="5">
          {OPERATIONS_DASHBOARD_NAV.map((item) => (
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

function OperationsHome({
  operatorName,
  feeds,
  published,
  heldOrDraft,
  providerChecks,
  passed,
  providerLabel,
  captureTotal,
  captureCounts,
  captures,
  healthGates,
  blockedGates,
  readyForPilot,
  deskLinks,
  onFailClosed,
}: {
  operatorName: string;
  feeds: OperationsFeedRow[];
  published: OperationsFeedRow[];
  heldOrDraft: OperationsFeedRow[];
  providerChecks: OperationsProviderCheck[];
  passed: number;
  providerLabel?: string;
  captureTotal: number;
  captureCounts?: OperationsDashboardProps["captureCounts"];
  captures: OperationsCaptureRow[];
  healthGates: OperationsHealthGate[];
  blockedGates: OperationsHealthGate[];
  readyForPilot: boolean | null;
  deskLinks?: OperationsDashboardProps["deskLinks"];
  onFailClosed: (action: string) => void;
}) {
  const feedHealth = feeds.length === 0
    ? "No feed rows on this book."
    : `${published.length} published · ${heldOrDraft.length} draft/held.`;
  const providerHealth = providerChecks.length === 0
    ? "No saved provider diagnostics on this book."
    : `${passed} / ${providerChecks.length} checks passed${providerLabel ? ` · ${providerLabel}` : ""}.`;
  const captureHealth = captureCounts
    ? `${captureCounts.queued} queued · ${captureCounts.needsYou} need you.`
    : captureTotal === 0
      ? "No research captures on this book."
      : `${captureTotal} capture row${captureTotal === 1 ? "" : "s"}.`;
  const portalHealth = readyForPilot === null && healthGates.length === 0
    ? "Portal health unread — empty shell."
    : readyForPilot
      ? "Launch gates report ready."
      : `${blockedGates.length} gate${blockedGates.length === 1 ? "" : "s"} blocked.`;

  return (
    <>
      <div className={styles.welcomeRow}>
        <div>
          <h1>Welcome back, {firstName(operatorName)}</h1>
          <p>
            Feeds, provider evidence, research intake, and portal health on one staff board.
            This is layout only. Sandbox function wiring is next — no live provider pull and no capture write from these stubs.
          </p>
        </div>
        <div className={styles.welcomeActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Revalidate provider evidence")}>
            Revalidate provider evidence
          </button>
          <button type="button" className={styles.primaryButton} onClick={() => onFailClosed("Publish feed draft")}>
            Publish feed draft
          </button>
        </div>
      </div>

      <section className={styles.kpiRow} aria-label="Operations snapshot">
        <article>
          <span>Feeds health</span>
          <strong>{countFormat.format(published.length)}</strong>
          <small>{feedHealth}</small>
        </article>
        <article>
          <span>Provider tests</span>
          <strong>
            {providerChecks.length === 0 ? "0" : `${passed}/${providerChecks.length}`}
          </strong>
          <small>{providerHealth}</small>
        </article>
        <article>
          <span>Research captures</span>
          <strong>{countFormat.format(captureTotal)}</strong>
          <small>{captureHealth}</small>
        </article>
        <article>
          <span>Portal health</span>
          <strong className={readyForPilot ? styles["text-verified"] : styles["text-pending"]}>
            <StatusDot tone={readyForPilot ? "verified" : "pending"} />
            {readyForPilot === null && healthGates.length === 0 ? "Unread" : readyForPilot ? "Ready" : "Blocked"}
          </strong>
          <small>{portalHealth}</small>
        </article>
      </section>

      <div className={styles.bento}>
        <div className={styles.bentoPrimary}>
          <section className={styles.card} aria-labelledby="ops-feeds-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Feeds / activity</p>
                <h2 id="ops-feeds-title">Central publish store</h2>
              </div>
              <DeskControl className={styles.textLink} link={deskLinks?.feeds}>
                Open Feeds desk →
              </DeskControl>
            </header>
            {feeds.length > 0 ? (
              <ul className={styles.stream}>
                {feeds.slice(0, 6).map((row) => (
                  <li key={row.id}>
                    <span className={row.status === "PUBLISHED" ? styles.bid : styles.tape}>{row.status.slice(0, 4)}</span>
                    <div>
                      <strong>{row.title}</strong>
                      <small>{row.slug} · {row.source}</small>
                    </div>
                    <b>{row.status}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title="No feed rows"
                body="PUBLISHED hits /news. DRAFT and HELD do not. Nothing is invented for an empty store."
                actionLabel="Open Feeds desk"
                href={deskLinks?.feeds?.href}
              />
            )}
          </section>
        </div>

        <aside className={styles.bentoRail}>
          <section className={styles.card} aria-labelledby="ops-notices-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Notices / links</p>
                <h2 id="ops-notices-title">Existing desks</h2>
              </div>
            </header>
            <ul className={styles.activityList}>
              <li>
                <div>
                  <strong>Provider tests</strong>
                  <DeskControl className={styles.textLink} link={deskLinks?.providers}>
                    Open desk
                  </DeskControl>
                </div>
                <p>Saved-response diagnostics. This shell does not poll a live provider.</p>
              </li>
              <li>
                <div>
                  <strong>Research capture</strong>
                  <DeskControl className={styles.textLink} link={deskLinks?.research}>
                    Open desk
                  </DeskControl>
                </div>
                <p>Private owner intake. Queue counts only — no ciphertext on this board.</p>
              </li>
              <li>
                <div>
                  <strong>Dealer claim</strong>
                  <DeskControl className={styles.textLink} link={deskLinks?.claim}>
                    Open claim
                  </DeskControl>
                </div>
                <p>Existing owner/dealer claim flow. Not a new engine.</p>
              </li>
            </ul>
          </section>

          <section className={styles.card} aria-labelledby="ops-quick-actions-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Quick actions</p>
                <h2 id="ops-quick-actions-title">Fail-closed stubs</h2>
              </div>
            </header>
            <div className={styles.quickActions}>
              <button type="button" onClick={() => onFailClosed("Publish feed draft")}>
                <span>Publish feed draft</span>
                <small>Feed sandbox next. No publish write today.</small>
              </button>
              <button type="button" onClick={() => onFailClosed("Revalidate provider evidence")}>
                <span>Revalidate provider evidence</span>
                <small>Diagnostics sandbox next. No live provider pull today.</small>
              </button>
              <button type="button" onClick={() => onFailClosed("Queue research capture")}>
                <span>Queue research capture</span>
                <small>Capture sandbox next. No intake stored today.</small>
              </button>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

function FeedsPanel({ feeds, deskLink }: { feeds: OperationsFeedRow[]; deskLink?: DashboardDeskLink }) {
  return (
    <section className={styles.card} aria-labelledby="feeds-table-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Feeds</p>
          <h2 id="feeds-table-title">NEWS channel</h2>
        </div>
        <DeskControl className={styles.textLink} link={deskLink}>
          Open Feeds desk →
        </DeskControl>
      </header>
      {feeds.length === 0 ? (
        <EmptyState
          title="Feed store is empty"
          body="One D1 table. PUBLISHED hits /news. DRAFT and HELD do not. Publish stays fail-closed on this shell."
        />
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className={styles.srOnly}>Operations feed rows</caption>
            <thead>
              <tr>
                <th>Title</th>
                <th>Slug</th>
                <th>Source</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {feeds.map((row) => (
                <tr key={row.id}>
                  <td><strong>{row.title}</strong></td>
                  <td>{row.slug}</td>
                  <td>{row.source}</td>
                  <td><span className={styles.pill}>{row.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ProvidersPanel({
  checks,
  providerLabel,
  deskLink,
  onFailClosed,
}: {
  checks: OperationsProviderCheck[];
  providerLabel?: string;
  deskLink?: DashboardDeskLink;
  onFailClosed: (action: string) => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="provider-checks-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Provider tests</p>
          <h2 id="provider-checks-title">{providerLabel || "Saved diagnostics"}</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Revalidate provider evidence")}>
            Revalidate provider evidence
          </button>
          <DeskControl className={styles.textLink} link={deskLink}>
            Open Provider tests →
          </DeskControl>
        </div>
      </header>
      {checks.length === 0 ? (
        <EmptyState
          title="No provider checks"
          body="The provider-tests desk reads saved evidence. This shell does not poll the provider or refresh its data."
        />
      ) : (
        <ul className={styles.activityList}>
          {checks.map((check) => (
            <li key={check.id}>
              <div>
                <strong>{check.label}</strong>
                <span>{check.state}</span>
              </div>
              <p>{check.detail}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ResearchPanel({
  captures,
  captureCounts,
  deskLink,
  onFailClosed,
}: {
  captures: OperationsCaptureRow[];
  captureCounts?: OperationsDashboardProps["captureCounts"];
  deskLink?: DashboardDeskLink;
  onFailClosed: (action: string) => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="research-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Research capture</p>
          <h2 id="research-title">Owner intake queue</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Queue research capture")}>
            Queue research capture
          </button>
          <DeskControl className={styles.textLink} link={deskLink}>
            Open Research capture →
          </DeskControl>
        </div>
      </header>
      {captureCounts ? (
        <div className={styles.complianceGrid}>
          <article className={styles.ledgerSummary}>
            <span>Queue snapshot</span>
            <p>
              {captureCounts.queued} queued · {captureCounts.reading} reading · {captureCounts.needsYou} need you
            </p>
            <small>{captureCounts.ready} ready · {captureCounts.issue} issue. Ciphertext never lands on this board.</small>
          </article>
        </div>
      ) : null}
      {captures.length === 0 ? (
        <EmptyState
          title="No research captures"
          body="Private owner intake stays on the existing desk. This shell does not store a capture."
        />
      ) : (
        <ul className={styles.activityList}>
          {captures.slice(0, 8).map((row) => (
            <li key={row.submissionId}>
              <div>
                <strong>{row.safeCode || row.submissionId.slice(0, 8)}</strong>
                <span>{row.status}</span>
              </div>
              {row.receivedAt ? <time>{row.receivedAt}</time> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function HealthPanel({
  healthGates,
  readyForPilot,
  claimLink,
}: {
  healthGates: OperationsHealthGate[];
  readyForPilot: boolean | null;
  claimLink?: DashboardDeskLink;
}) {
  return (
    <section className={styles.card} aria-labelledby="portal-health-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Portal health</p>
          <h2 id="portal-health-title">Launch gates</h2>
        </div>
        <DeskControl className={styles.textLink} link={claimLink}>
          Open dealer claim →
        </DeskControl>
      </header>
      <article className={styles.verifyBadge} data-tone={readyForPilot ? "verified" : "pending"}>
        <StatusDot tone={readyForPilot ? "verified" : "pending"} />
        <div>
          <span>Pilot readiness</span>
          <strong>{readyForPilot === null && healthGates.length === 0 ? "Unread" : readyForPilot ? "Ready" : "Blocked"}</strong>
          <p>Read-only view of stored launch gates. This shell does not approve a launch.</p>
        </div>
      </article>
      {healthGates.length === 0 ? (
        <EmptyState
          title="No launch gates loaded"
          body="When launch-readiness is readable for this session, gates appear here. An unread book stays empty."
        />
      ) : (
        <ul className={styles.activityList}>
          {healthGates.slice(0, 8).map((gate) => (
            <li key={gate.key}>
              <div>
                <strong>{gate.label}</strong>
                <span>{gate.status}</span>
              </div>
              <p>{gate.evidence}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
