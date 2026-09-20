"use client";

import { useMemo, useState } from "react";
import styles from "./customer-dashboard.module.css";
import {
  DeskControl,
  EmptyState,
  IconDashboard,
  IconFeeds,
  IconNode,
  IconProviderTests,
  IconResearch,
  PORTAL_SHELL_NOTICE,
  PortalDashboardShell,
  StatusDot,
  failClosedMessage,
  firstName,
  type PortalDeskLink,
  type PortalNavItem,
  type PortalVerificationTone,
} from "./portal-dashboard-shell";
import {
  OperationsMissionControlPanels,
  type MissionControlPanelView,
} from "./operations-mission-control-panels";

/**
 * Operations dashboard SHELL (operations.ammosync.com → /operations).
 *
 * Layout + navigation. Feed refresh GETs the NEWS store. Provider-test
 * POSTs the existing diagnostics revalidation. Missing keys fail closed.
 * This shell never publishes a feed. Central-node Stripe and Delivery
 * sandbox health is live on this board.
 *
 * PRODUCTION real-money capture must remain impossible from this shell.
 */

export type OpsNavId = "dashboard" | "feeds" | "providerTests" | "researchCapture" | "centralNode";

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

export type OpsConnectionHealth = {
  id: string;
  label: string;
  status: string;
  ok: boolean;
  summary: string;
  seriesCount: number;
  honesty?: string;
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
  centralNode?: OpsConnectionHealth[];
  missionControl?: ReadonlyArray<MissionControlPanelView>;
  variant?: "portal" | "embedded";
  allowSandboxWrites?: boolean;
  deskLinks?: {
    feeds?: PortalDeskLink;
    providerTests?: PortalDeskLink;
    researchCapture?: PortalDeskLink;
    centralNode?: PortalDeskLink;
  };
};

export const OPERATIONS_DASHBOARD_NAV: ReadonlyArray<{ id: OpsNavId; label: string; href: string }> = [
  { id: "dashboard", label: "Dashboard", href: "/operations" },
  { id: "feeds", label: "Feeds", href: "/operations/feeds" },
  { id: "providerTests", label: "Provider tests", href: "/operations/provider-tests" },
  { id: "researchCapture", label: "Research capture", href: "/operations/research-capture" },
  { id: "centralNode", label: "Central node", href: "/operations/central-node" },
];

export const OPERATIONS_DESK_HREFS = {
  feeds: "/operations/feeds",
  providerTests: "/operations/provider-tests",
  researchCapture: "/operations/research-capture",
  centralNode: "/operations/central-node",
} as const;

const NAV_ICONS: Record<OpsNavId, PortalNavItem<OpsNavId>["icon"]> = {
  dashboard: <IconDashboard />,
  feeds: <IconFeeds />,
  providerTests: <IconProviderTests />,
  researchCapture: <IconResearch />,
  centralNode: <IconNode />,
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
  centralNode = [],
  missionControl = [],
  variant = "portal",
  allowSandboxWrites = false,
  deskLinks,
}: OperationsDashboardProps) {
  const [nav, setNav] = useState<OpsNavId>("dashboard");
  const [notice, setNotice] = useState<string | null>(null);
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const [localFeeds, setLocalFeeds] = useState<OpsFeedRow[] | null>(null);
  const [localChecks, setLocalChecks] = useState<OpsCheckRow[] | null>(null);
  const [feedsBase, setFeedsBase] = useState(feeds);
  const [checksBase, setChecksBase] = useState(providerChecks);
  if (feeds !== feedsBase) {
    setFeedsBase(feeds);
    setLocalFeeds(null);
  }
  if (providerChecks !== checksBase) {
    setChecksBase(providerChecks);
    setLocalChecks(null);
  }
  const feedRows = localFeeds ?? feeds;
  const checkRows = localChecks ?? providerChecks;
  const setFeedRows = setLocalFeeds;
  const setCheckRows = setLocalChecks;
  const bookLabel = dataLabel
    ?? (environmentMode === "DEMO" ? "DEMO ops book" : `${environmentMode} ops book`);

  const navItems = useMemo<ReadonlyArray<PortalNavItem<OpsNavId>>>(
    () => OPERATIONS_DASHBOARD_NAV.map((item) => ({
      ...item,
      icon: NAV_ICONS[item.id],
      href: item.id === "dashboard" ? undefined : item.href,
    })),
    [],
  );

  const publishedFeeds = feedRows.filter((row) => row.status === "PUBLISHED").length;
  const heldFeeds = feedRows.filter((row) => row.status === "HELD" || row.status === "DRAFT").length;
  const passingChecks = checkRows.filter((row) => {
    const state = row.state.toUpperCase();
    return state === "PASS" || state === "READY";
  }).length;
  const failingChecks = checkRows.filter((row) => {
    const state = row.state.toUpperCase();
    return state === "FAIL" || state === "BLOCKED";
  }).length;

  function failClosed(action: string) {
    setNotice(failClosedMessage(action, "No PRODUCTION capture. No feed publish."));
  }

  function sandboxPreviewMessage(action: string) {
    return `${action} runs on the signed-in /operations portal. ${PORTAL_SHELL_NOTICE} No PRODUCTION capture. No feed publish.`;
  }

  async function refreshFeeds() {
    if (variant !== "portal" || !allowSandboxWrites) {
      setNotice(sandboxPreviewMessage("Refresh feeds"));
      return;
    }
    setSandboxBusy(true);
    try {
      const response = await fetch("/api/feeds?channel=NEWS&all=1", {
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      const payload = await response.json().catch(() => ({})) as {
        message?: string;
        items?: Array<{
          id: string;
          status?: string;
          slug?: string;
          title?: string;
          source?: string;
          publishedAt?: string;
        }>;
      };
      if (!response.ok) {
        throw new Error(typeof payload.message === "string"
          ? payload.message
          : response.status === 401 || response.status === 403
            ? "Owner session required to refresh feeds. Sign in again."
            : `Feed refresh failed (${response.status}).`);
      }
      setFeedRows((payload.items ?? []).map((row) => ({
        id: row.id,
        status: row.status ?? "DRAFT",
        slug: row.slug ?? "",
        title: row.title ?? row.slug ?? "Untitled",
        source: row.source ?? "AMMOSYNC",
        publishedAt: row.publishedAt,
      })));
      setNotice("Feeds reloaded from the NEWS store. This shell does not publish.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Feed refresh failed. No publish. PRODUCTION capture stays off.");
    } finally {
      setSandboxBusy(false);
    }
  }

  async function runProviderTest() {
    if (variant !== "portal" || !allowSandboxWrites) {
      setNotice(sandboxPreviewMessage("Run provider test"));
      return;
    }
    setSandboxBusy(true);
    try {
      const response = await fetch("/api/operations/provider-tests", {
        method: "POST",
        credentials: "same-origin",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: "{}",
      });
      const payload = await response.json().catch(() => ({})) as {
        message?: string;
        provider?: string;
        checks?: Array<{ id: string; label: string; state: string; detail: string }>;
      };
      if (!response.ok) {
        throw new Error(typeof payload.message === "string"
          ? payload.message
          : response.status === 401 || response.status === 403
            ? "Owner session required to run provider tests. Sign in again."
            : `Provider test failed (${response.status}). Keys stay fail-closed.`);
      }
      if (Array.isArray(payload.checks)) {
        setCheckRows(payload.checks.map((row) => ({
          id: row.id,
          label: row.label,
          state: row.state,
          detail: row.detail,
        })));
      }
      setNotice("Saved provider response checked. No upstream quota was spent. PRODUCTION capture stays off.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Provider test failed. Keys stay fail-closed.");
    } finally {
      setSandboxBusy(false);
    }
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
      badgeLabel="Sandbox · capture off"
      banner="SANDBOX · Stripe and Delivery health live on the central-node board · PRODUCTION capture off · Tervory slots stay planned"
    >
      {nav === "dashboard" ? (
        <OpsHome
          operatorName={operatorName}
          publishedFeeds={publishedFeeds}
          heldFeeds={heldFeeds}
          feedCount={feedRows.length}
          passingChecks={passingChecks}
          failingChecks={failingChecks}
          checkCount={checkRows.length}
          providerLabel={providerLabel}
          captureQueued={captureQueued}
          portalHealthLabel={portalHealthLabel}
          portalHealthDetail={portalHealthDetail}
          feeds={feedRows}
          notices={notices}
          centralNode={centralNode}
          missionControl={missionControl}
          deskLinks={deskLinks}
          sandboxBusy={sandboxBusy}
          onRefreshFeeds={() => void refreshFeeds()}
          onRunProviderTest={() => void runProviderTest()}
        />
      ) : null}

      {nav === "feeds" ? (
        <FeedsPanel
          feeds={feedRows}
          deskLink={deskLinks?.feeds}
          sandboxBusy={sandboxBusy}
          onRefreshFeeds={() => void refreshFeeds()}
        />
      ) : null}

      {nav === "providerTests" ? (
        <ProviderPanel
          checks={checkRows}
          providerLabel={providerLabel}
          deskLink={deskLinks?.providerTests}
          sandboxBusy={sandboxBusy}
          onRunProviderTest={() => void runProviderTest()}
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

      {nav === "centralNode" ? (
        <CentralNodePanel rows={centralNode} deskLink={deskLinks?.centralNode} />
      ) : null}

      <p className={styles.disclosure}>
        This is the AmmoSync staff ops board. Values come from the signed-in owner book, or an honest empty state.
        Refresh feeds reloads the NEWS store. Provider test revalidates the saved diagnostics report.
        This shell does not publish feeds. Stripe and Delivery sandbox health live on the central-node board.
        Existing desks remain at Feeds, Provider tests, Research capture, and Central node.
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
  centralNode,
  missionControl,
  deskLinks,
  sandboxBusy,
  onRefreshFeeds,
  onRunProviderTest,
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
  centralNode: OpsConnectionHealth[];
  missionControl: ReadonlyArray<MissionControlPanelView>;
  deskLinks?: OperationsDashboardProps["deskLinks"];
  sandboxBusy: boolean;
  onRefreshFeeds: () => void;
  onRunProviderTest: () => void;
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
            Staff ops board for feeds, provider diagnostics, research intake, and the central node.
            Stripe and Delivery sandbox health live here. Tervory slots stay planned. PRODUCTION capture stays off.
          </p>
        </div>
        <div className={styles.welcomeActions}>
          <button
            type="button"
            className={styles.ghostButton}
            disabled={sandboxBusy}
            onClick={onRefreshFeeds}
          >
            Refresh feeds
          </button>
          <button
            type="button"
            className={styles.primaryButton}
            disabled={sandboxBusy}
            onClick={onRunProviderTest}
          >
            Run provider test
          </button>
        </div>
      </div>

      <p className={styles.creditLine}>
        Research queue {captureQueued}
        {captureQueued === 0 ? " · no open captures" : ` · queued on the research desk`}
        {heldFeeds > 0 ? ` · ${heldFeeds} draft/held NEWS row${heldFeeds === 1 ? "" : "s"}` : ""}
        . This shell does not publish.
      </p>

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
          {/* Mission Control — Four honest panels. Hermes is not attached. */}
          <OperationsMissionControlPanels panels={missionControl} />
          <section className={styles.heroCard} aria-labelledby="ops-central-node-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Central node</p>
                <h2 id="ops-central-node-title">Sandbox health</h2>
              </div>
              <DeskControl className={styles.textLink} link={deskLinks?.centralNode}>
                Open board →
              </DeskControl>
            </header>
            <div className={styles.vaultHero}>
              <div>
                <span>Portal health</span>
                <strong className={styles[`text-${healthTone}`]}>
                  <StatusDot tone={healthTone} />
                  {portalHealthLabel}
                </strong>
                <small>{portalHealthDetail}</small>
              </div>
              <p className={styles.emptyCopy}>
                Stripe and Delivery are sandbox. Tervory slots stay planned. No live money. This shell does not publish.
              </p>
            </div>
            {centralNode.length === 0 ? (
              <p className={styles.emptyCopy}>
                Connection frames stay empty until the owner snapshot returns. Nothing is invented.
              </p>
            ) : (
              <div className={styles.frameGrid}>
                {centralNode.map((row) => (
                  <article key={row.id} className={styles.frameTile}>
                    <span>{row.status}</span>
                    <strong>{row.label}</strong>
                    <p>{row.summary}</p>
                    <small>
                      {row.ok ? "ok" : "not ready"}
                      {` · ${row.seriesCount} point${row.seriesCount === 1 ? "" : "s"}`}
                      {row.honesty ? ` · ${row.honesty}` : ""}
                    </small>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className={styles.card} aria-labelledby="ops-activity-title">
            <header className={styles.cardHeader}>
              <div>
                <p>NEWS tape</p>
                <h2 id="ops-activity-title">Feeds · not a scrapbook</h2>
              </div>
              <DeskControl className={styles.textLink} link={deskLinks?.feeds}>
                Open Feeds desk →
              </DeskControl>
            </header>
            {feeds.length === 0 ? (
              <p className={styles.emptyCopy}>
                No NEWS rows on this book. Empty stays empty. Refresh reloads the store. This shell does not publish.
              </p>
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
          <section className={styles.swapCard} aria-labelledby="ops-quick-actions-title">
            <header className={styles.cardHeader}>
              <div>
                <p>Quick actions</p>
                <h2 id="ops-quick-actions-title">Refresh and test</h2>
              </div>
            </header>
            {centralNode[0] ? (
              <p className={styles.emptyCopy}>
                {centralNode[0].label} · {centralNode[0].status}. {centralNode[0].ok ? "ok" : "not ready"}.
              </p>
            ) : (
              <p className={styles.emptyCopy}>
                Central node unread until the owner snapshot returns. Tervory slots stay planned.
              </p>
            )}
            <button type="button" className={styles.primaryButton} disabled={sandboxBusy} onClick={onRefreshFeeds}>
              Refresh feeds
            </button>
            <button type="button" className={styles.ghostButton} disabled={sandboxBusy} onClick={onRunProviderTest}>
              Run provider test
            </button>
            <div className={styles.quickActions}>
              <DeskControl link={deskLinks?.researchCapture}>
                Research capture
              </DeskControl>
              <DeskControl link={deskLinks?.centralNode}>
                Central node
              </DeskControl>
              <DeskControl link={deskLinks?.feeds}>
                Open Feeds desk
              </DeskControl>
              <DeskControl link={deskLinks?.providerTests}>
                Open provider tests
              </DeskControl>
            </div>
            {notices[0] ? (
              <p className={styles.emptyCopy}>
                {notices[0].title}: {notices[0].detail}
              </p>
            ) : null}
          </section>
        </aside>
      </div>
    </>
  );
}

function FeedsPanel({
  feeds,
  deskLink,
  sandboxBusy,
  onRefreshFeeds,
}: {
  feeds: OpsFeedRow[];
  deskLink?: PortalDeskLink;
  sandboxBusy: boolean;
  onRefreshFeeds: () => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="feeds-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Feeds</p>
          <h2 id="feeds-panel-title">NEWS store</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} disabled={sandboxBusy} onClick={onRefreshFeeds}>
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
  sandboxBusy,
  onRunProviderTest,
}: {
  checks: OpsCheckRow[];
  providerLabel: string;
  deskLink?: PortalDeskLink;
  sandboxBusy: boolean;
  onRunProviderTest: () => void;
}) {
  return (
    <section className={styles.card} aria-labelledby="provider-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Provider tests</p>
          <h2 id="provider-panel-title">{providerLabel}</h2>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.ghostButton} disabled={sandboxBusy} onClick={onRunProviderTest}>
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

function CentralNodePanel({
  rows,
  deskLink,
}: {
  rows: OpsConnectionHealth[];
  deskLink?: PortalDeskLink;
}) {
  return (
    <section className={styles.heroCard} aria-labelledby="central-node-panel-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Central node</p>
          <h2 id="central-node-panel-title">Connection registry</h2>
        </div>
        <DeskControl className={styles.textLink} link={deskLink}>
          Open board →
        </DeskControl>
      </header>
      <p className={styles.emptyCopy}>
        Stripe and Delivery are sandbox. Tervory slots stay planned. Graphs stay empty or sandbox — never live money.
      </p>
      {rows.length === 0 ? (
        <p className={styles.emptyCopy}>
          Owner snapshot health lands here. This shell does not invent series points.
        </p>
      ) : (
        <div className={styles.frameGrid}>
          {rows.map((row) => (
            <article key={row.id} className={styles.frameTile}>
              <span>{row.status}</span>
              <strong>{row.label}</strong>
              <p>{row.summary}</p>
              <small>{row.ok ? "ok" : "not ready"} · {row.seriesCount} point{row.seriesCount === 1 ? "" : "s"}</small>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
