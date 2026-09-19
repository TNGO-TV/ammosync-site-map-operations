"use client";

import { useMemo, useState } from "react";
import styles from "./customer-dashboard.module.css";
import {
  DeskControl,
  EmptyState,
  IconDashboard,
  IconFeeds,
  IconProviderTests,
  IconResearch,
  PortalDashboardShell,
  StatusDot,
  failClosedMessage,
  firstName,
  type PortalDeskLink,
  type PortalNavItem,
  type PortalVerificationTone,
} from "./portal-dashboard-shell";

/**
 * Operations dashboard SHELL (operations.ammosync.com → /operations).
 *
 * Layout + navigation only. Quick actions are fail-closed UI stubs.
 * They must not publish feeds, run live provider tests, or capture research.
 *
 * NEXT MILESTONE — live/sandbox function wiring:
 *   - Provider-test sandbox for Run provider test.
 *   - Research-capture sandbox (existing desk stays; this stub does not POST).
 *   - Feed refresh sandbox. No PRODUCTION capture from this shell.
 */

export type OpsNavId = "dashboard" | "feeds" | "providerTests" | "researchCapture";

export type OpsFeedRow = {
  id: string;
  status: string;
  slug: string;
  title: string;
  source: string;
  publishedAt?: string;
};

export type OpsCheckRow = {
  id: string;
  label: string;
  state: string;
  detail: string;
};

export type OpsCaptureRow = {
  submissionId: string;
  receivedAt: string;
  status: string;
};

export type OpsNotice = {
  id: string;
  title: string;
  detail: string;
  tone?: PortalVerificationTone;
};

export type OperationsDashboardProps = {
  operatorName: string;
  accountEmail?: string;
  signOutHref?: string;
  environmentMode?: "DEMO" | "PILOT" | "PRODUCTION";
  dataLabel?: string;
  feeds?: OpsFeedRow[];
  providerChecks?: OpsCheckRow[];
  providerLabel?: string;
  captureQueued?: number;
  captures?: OpsCaptureRow[];
  portalHealthLabel?: string;
  portalHealthDetail?: string;
  notices?: OpsNotice[];
  deskLinks?: {
    feeds?: PortalDeskLink;
    providerTests?: PortalDeskLink;
    researchCapture?: PortalDeskLink;
  };
};

export const OPERATIONS_DASHBOARD_NAV: ReadonlyArray<{ id: OpsNavId; label: string }> = [
  { id: "dashboard", label: "Dashboard" },
  { id: "feeds", label: "Feeds" },
  { id: "providerTests", label: "Provider tests" },
  { id: "researchCapture", label: "Research capture" },
];

export const OPERATIONS_DESK_HREFS = {
  feeds: "/operations/feeds",
  providerTests: "/operations/provider-tests",
  researchCapture: "/operations/research-capture",
} as const;

const NAV_ICONS: Record<OpsNavId, PortalNavItem<OpsNavId>["icon"]> = {
  dashboard: <IconDashboard />,
  feeds: <IconFeeds />,
  providerTests: <IconProviderTests />,
  researchCapture: <IconResearch />,
};

function checkTone(state: string): PortalVerificationTone {
  const normalized = state.toUpperCase();
  if (normalized === "PASS" || normalized === "READY") return "verified";
  if (normalized === "FAIL" || normalized === "BLOCKED") return "blocked";
  return "pending";
}

export function OperationsDashboard({
  operatorName,
  accountEmail,
  signOutHref,
  environmentMode = "DEMO",
  dataLabel,
  feeds = [],
  providerChecks = [],
  providerLabel = "Provider",
  captureQueued = 0,
  captures = [],
  portalHealthLabel = "Unknown",
  portalHealthDetail = "Portal health is unread until launch-readiness loads.",
  notices = [],
  deskLinks,
}: OperationsDashboardProps) {
  const [nav, setNav] = useState<OpsNavId>("dashboard");
  const [notice, setNotice] = useState<string | null>(null);
  const bookLabel = dataLabel
    ?? (environmentMode === "DEMO" ? "DEMO ops book" : `${environmentMode} ops book`);

  const navItems = useMemo<ReadonlyArray<PortalNavItem<OpsNavId>>>(
    () => OPERATIONS_DASHBOARD_NAV.map((item) => ({ ...item, icon: NAV_ICONS[item.id] })),
    [],
  );

  const publishedFeeds = feeds.filter((row) => row.status === "PUBLISHED").length;
  const heldFeeds = feeds.filter((row) => row.status === "HELD" || row.status === "DRAFT").length;
  const passingChecks = providerChecks.filter((row) => {
    const state = row.state.toUpperCase();
    return state === "PASS" || state === "READY";
  }).length;
  const failingChecks = providerChecks.filter((row) => {
    const state = row.state.toUpperCase();
    return state === "FAIL" || state === "BLOCKED";
  }).length;

  function failClosed(action: string) {
    // LIVE/sandbox hook: replace this notice with sandbox-only ops calls.
    // PRODUCTION real-money capture must remain impossible from this shell.
    setNotice(failClosedMessage(action, "No PRODUCTION capture. No feed publish."));
  }

  return (
    <PortalDashboardShell
      portalLabel="Operations"
      navAria="Operations dashboard"
      navItems={navItems}
      nav={nav}
      onNav={setNav}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      signOutHref={signOutHref}
      environmentMode={environmentMode}
      bookLabel={bookLabel}
      accountName={operatorName}
      accountEmail={accountEmail}
      accountSub="Owner ops book"
      shellKind="operations"
    >
      {nav === "dashboard" ? (
        <OpsHome
          operatorName={operatorName}
          publishedFeeds={publishedFeeds}
          heldFeeds={heldFeeds}
          feedCount={feeds.length}
          passingChecks={passingChecks}
          failingChecks={failingChecks}
          checkCount={providerChecks.length}
          providerLabel={providerLabel}
          captureQueued={captureQueued}
          portalHealthLabel={portalHealthLabel}
          portalHealthDetail={portalHealthDetail}
          feeds={feeds}
          notices={notices}
          deskLinks={deskLinks}
          onFailClosed={failClosed}
        />
      ) : null}

      {nav === "feeds" ? (
        <FeedsPanel feeds={feeds} deskLink={deskLinks?.feeds} onFailClosed={failClosed} />
      ) : null}

      {nav === "providerTests" ? (
        <ProviderPanel
          checks={providerChecks}
          providerLabel={providerLabel}
          deskLink={deskLinks?.providerTests}
          onFailClosed={failClosed}
        />
      ) : null}

      {nav === "researchCapture" ? (
        <CapturePanel
          captures={captures}
          queued={captureQueued}
          deskLink={deskLinks?.researchCapture}
          onFailClosed={failClosed}
        />
      ) : null}

      <p className={styles.disclosure}>
        This is the AmmoSync staff ops board. Values come from the signed-in owner book, or an honest empty state.
        Quick actions do not publish, capture, or run live provider traffic.
        Existing desks remain at Feeds, Provider tests, and Research capture.
      </p>
    </PortalDashboardShell>
  );
}

function OpsHome({
  operatorName,
  publishedFeeds,
  heldFeeds,
  feedCount,
  passingChecks,
  failingChecks,
  checkCount,
  providerLabel,
  captureQueued,
  portalHealthLabel,
  portalHealthDetail,
  feeds,
  notices,
  deskLinks,
  onFailClosed,
}: {
  operatorName: string;
  publishedFeeds: number;
  heldFeeds: number;
  feedCount: number;
  passingChecks: number;
  failingChecks: number;
  checkCount: number;
  providerLabel: string;
  captureQueued: number;
  portalHealthLabel: string;
  portalHealthDetail: string;
  feeds: OpsFeedRow[];
  notices: OpsNotice[];
  deskLinks?: OperationsDashboardProps["deskLinks"];
  onFailClosed: (action: string) => void;
}) {
  const healthTone = portalHealthLabel.toUpperCase() === "READY"
    ? "verified"
    : portalHealthLabel.toUpperCase() === "BLOCKED"
      ? "blocked"
      : "pending";

  return (
    <>
      <div className={styles.welcomeRow}>
        <div>
          <h1>Welcome back, {firstName(operatorName)}</h1>
          <p>
            Staff ops board for feeds, provider diagnostics, and research intake.
            Functions wire next through sandboxes — this pack is layout only.
          </p>
        </div>
        <div className={styles.welcomeActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Refresh feeds")}>
            Refresh feeds
          </button>
          <button type="button" className={styles.primaryButton} onClick={() => onFailClosed("Run provider test")}>
            Run provider test
          </button>
        </div>
      </div>

      <section className={styles.kpiRow} aria-label="Operations snapshot">
        <article>
          <span>Feeds health</span>
          <strong>{feedCount === 0 ? "Empty" : `${publishedFeeds} live`}</strong>
          <small>
            {feedCount === 0
              ? "No feed rows on this book."
              : `${heldFeeds} draft/held · ${feedCount} total NEWS rows.`}
          </small>
        </article>
        <article>
          <span>Provider tests</span>
          <strong className={styles[`text-${failingChecks > 0 ? "blocked" : checkCount === 0 ? "pending" : "verified"}`]}>
            <StatusDot tone={failingChecks > 0 ? "blocked" : checkCount === 0 ? "pending" : "verified"} />
            {checkCount === 0 ? "Unread" : `${passingChecks}/${checkCount}`}
          </strong>
          <small>
            {checkCount === 0
              ? "Provider diagnostic report is empty or unavailable."
              : `${providerLabel} · ${failingChecks} failing check${failingChecks === 1 ? "" : "s"}.`}
          </small>
        </article>
        <article>
          <span>Research captures</span>
          <strong>{captureQueued}</strong>
          <small>
            {captureQueued === 0
              ? "No open captures in queue."
              : "Queued owner captures waiting on the research desk."}
          </small>
        </article>
        <article>
          <span>Portal health</span>
          <strong className={styles[`text-${healthTone}`]}>
            <StatusDot tone={healthTone} />
            {portalHealthLabel}
          </strong>
          <small>{portalHealthDetail}</small>
        </article>
      </section>

      <div className={styles.bento}>
        <div className={styles.bentoPrimary}>
          <section className={styles.card} aria-labelledby="ops-activity-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Ops activity / feeds</p>
                <h2 id="ops-activity-title">NEWS channel</h2>
              </div>
              <DeskControl className={styles.textLink} link={deskLinks?.feeds}>
                Open Feeds desk →
              </DeskControl>
            </header>
            {feeds.length === 0 ? (
              <EmptyState
                title="No feed activity"
                body="Published and draft NEWS rows from the signed-in owner book appear here. Empty stays empty."
                actionLabel="Open Feeds desk"
                href={deskLinks?.feeds?.href}
              />
            ) : (
              <ul className={styles.stream}>
                {feeds.slice(0, 8).map((row) => (
                  <li key={row.id}>
                    <span className={row.status === "PUBLISHED" ? styles.bid : styles.tape}>
                      {row.status}
                    </span>
                    <div>
                      <strong>{row.title}</strong>
                      <small>{row.slug} · {row.source}</small>
                    </div>
                    <b>{row.publishedAt ? row.publishedAt.slice(0, 10) : "—"}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className={styles.bentoRail}>
          <section className={styles.card} aria-labelledby="ops-notices-title">
            <header className={styles.cardHeader}>
              <div>
                <p>System notices</p>
                <h2 id="ops-notices-title">Fail-closed reminders</h2>
              </div>
            </header>
            {notices.length === 0 ? (
              <EmptyState
                title="No system notices"
                body="Launch-readiness and provider blockers land here when the book returns them."
              />
            ) : (
              <ul className={styles.noticeList}>
                {notices.slice(0, 5).map((item) => (
                  <li key={item.id}>
                    <strong>
                      <StatusDot tone={item.tone ?? "pending"} /> {item.title}
                    </strong>
                    <p>{item.detail}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.card} aria-labelledby="ops-links-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Quick links</p>
                <h2 id="ops-links-title">Existing desks</h2>
              </div>
            </header>
            <ul className={styles.linkList}>
              <li>
                <DeskControl link={deskLinks?.feeds}>Feeds</DeskControl>
              </li>
              <li>
                <DeskControl link={deskLinks?.providerTests}>Provider tests</DeskControl>
              </li>
              <li>
                <DeskControl link={deskLinks?.researchCapture}>Research capture</DeskControl>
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
              <button type="button" onClick={() => onFailClosed("Run provider test")}>
                <span>Run provider test</span>
                <small>Does not call upstream. Provider-test sandbox next.</small>
              </button>
              <button type="button" onClick={() => onFailClosed("Open research capture")}>
                <span>Open research capture</span>
                <small>Does not POST ciphertext. Use the existing desk to capture.</small>
              </button>
              <button type="button" onClick={() => onFailClosed("Refresh feeds")}>
                <span>Refresh feeds</span>
                <small>Does not publish. Feed sandbox next.</small>
              </button>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}

function FeedsPanel({
  feeds,
  deskLink,
  onFailClosed,
}: {
  feeds: OpsFeedRow[];
  deskLink?: PortalDeskLink;
  onFailClosed: (action: string) => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="feeds-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Feeds</p>
          <h2 id="feeds-panel-title">NEWS store</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Refresh feeds")}>
            Refresh feeds
          </button>
          <DeskControl className={styles.textLink} link={deskLink}>
            Open Feeds desk →
          </DeskControl>
        </div>
      </header>
      {feeds.length === 0 ? (
        <EmptyState
          title="Feed table is empty"
          body="PUBLISHED hits /news. DRAFT and HELD do not. This shell does not insert rows."
        />
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Status</th>
                <th>Title</th>
                <th>Slug</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {feeds.map((row) => (
                <tr key={row.id}>
                  <td><span className={styles.pill}>{row.status}</span></td>
                  <td><strong>{row.title}</strong></td>
                  <td>{row.slug}</td>
                  <td>{row.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ProviderPanel({
  checks,
  providerLabel,
  deskLink,
  onFailClosed,
}: {
  checks: OpsCheckRow[];
  providerLabel: string;
  deskLink?: PortalDeskLink;
  onFailClosed: (action: string) => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="provider-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Provider tests</p>
          <h2 id="provider-panel-title">{providerLabel}</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Run provider test")}>
            Run provider test
          </button>
          <DeskControl className={styles.textLink} link={deskLink}>
            Open provider tests →
          </DeskControl>
        </div>
      </header>
      {checks.length === 0 ? (
        <EmptyState
          title="No diagnostic checks"
          body="The owner diagnostics report is empty or unavailable. This stub does not spend upstream quota."
        />
      ) : (
        <ul className={styles.noticeList}>
          {checks.map((check) => (
            <li key={check.id}>
              <strong>
                <StatusDot tone={checkTone(check.state)} /> {check.label}
              </strong>
              <p>{check.state} · {check.detail}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CapturePanel({
  captures,
  queued,
  deskLink,
  onFailClosed,
}: {
  captures: OpsCaptureRow[];
  queued: number;
  deskLink?: PortalDeskLink;
  onFailClosed: (action: string) => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="capture-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Research capture</p>
          <h2 id="capture-panel-title">Owner intake queue</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} onClick={() => onFailClosed("Open research capture")}>
            Open research capture
          </button>
          <DeskControl className={styles.textLink} link={deskLink}>
            Open capture desk →
          </DeskControl>
        </div>
      </header>
      <p className={styles.emptyCopy}>
        {queued} queued. This shell never POSTs ciphertext. Capture stays on the existing desk.
      </p>
      {captures.length === 0 ? (
        <EmptyState
          title="No research captures"
          body="Private owner intake for Market Lab / research appears here when the queue has rows."
        />
      ) : (
        <ul className={styles.activityList}>
          {captures.slice(0, 10).map((row) => (
            <li key={row.submissionId}>
              <div>
                <strong>{row.status}</strong>
                <span>{row.submissionId.slice(0, 8)}</span>
              </div>
              <time>{row.receivedAt}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
