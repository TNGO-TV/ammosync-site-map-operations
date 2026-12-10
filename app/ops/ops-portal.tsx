"use client";

import { useMemo, useState } from "react";
import { TerminalShell } from "@/app/_terminal/TerminalShell";
import {
  formatInteger,
  formatPct,
  formatUsdFromCents,
  useOpsActions,
  useOpsPortalData,
} from "@/lib/api-client";

export function OpsPortalView() {
  const { data, loading, error, refresh } = useOpsPortalData();
  const actions = useOpsActions();
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const summary = useMemo(() => {
    let availableBoxes = 0;
    let custodyBoxes = 0;
    let activeSkus = 0;
    for (const h of data.hubs) {
      availableBoxes += h.availableBoxes;
      custodyBoxes += h.custodyBoxes;
      activeSkus += h.activeSkus;
    }
    return { availableBoxes, custodyBoxes, activeSkus };
  }, [data.hubs]);

  const handleDailyClose = async () => {
    setFeedback(null);
    const res = await actions.runDailyClose();
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) await refresh();
  };

  return (
    <TerminalShell activeRoute="/ops" statusBadge="OPS CONTROL">
      <div className="term-title-bar">
        <div>
          <h1 className="term-h1">Operations Control · 6-Hub Network &amp; Queues</h1>
          <p className="term-subtitle">
            Inventory across AZ · NV · CA · FL · TX · GA, FFL verification, buyback inspection/settlement, signal routing, and daily close
          </p>
        </div>
        <div className="term-actions-row">
          <button
            type="button"
            className="term-btn"
            onClick={() => void refresh()}
            disabled={loading}
          >
            {loading ? "Syncing..." : "Refresh Telemetry"}
          </button>
          <button
            type="button"
            className="term-btn term-btn-primary"
            onClick={() => void handleDailyClose()}
            disabled={actions.submitting}
          >
            {actions.submitting ? "Closing..." : "Run Daily Close"}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="term-kpi-strip" aria-label="Operations metrics">
        <div className="term-kpi-cell">
          <span className="term-kpi-label">6-Hub Available Boxes</span>
          <span className="term-kpi-value">{formatInteger(summary.availableBoxes)}</span>
          <span className="term-kpi-sub">{formatInteger(summary.activeSkus)} active hub SKUs</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Vault Custody Boxes</span>
          <span className="term-kpi-value">{formatInteger(summary.custodyBoxes)}</span>
          <span className="term-kpi-sub">Segregated lot custody</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">FFL Verification Queue</span>
          <span className="term-kpi-value">{formatInteger(data.fflQueue.length)}</span>
          <span className="term-kpi-sub">Pending ATF review</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Buyback Settlement Queue</span>
          <span className="term-kpi-value">{formatInteger(data.buybackQueue.length)}</span>
          <span className="term-kpi-sub">Inspection &amp; payout</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Signal Routing Active</span>
          <span className="term-kpi-value">{formatInteger(data.signalRoutes.length)}</span>
          <span className="term-kpi-sub">dealer_buy_signals</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Daily Reconciliation</span>
          <span className="term-kpi-value" style={{ fontSize: 15 }}>
            {data.reconciliation.status === "UNAVAILABLE" ? "—" : data.reconciliation.status}
          </span>
          <span className="term-kpi-sub">
            {data.reconciliation.businessDate ?? "No closed business date"}
          </span>
        </div>
      </section>

      {error ? (
        <div className="term-notice term-notice-err" role="alert">
          <span>Telemetry error: {error}</span>
        </div>
      ) : null}

      {feedback ? (
        <div
          className={`term-notice ${feedback.ok ? "term-notice-ok" : "term-notice-err"}`}
          role="status"
        >
          <span>{feedback.text}</span>
          <button type="button" className="term-btn" onClick={() => setFeedback(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      {/* 6-Hub Inventory Overview */}
      <section className="term-panel" aria-labelledby="ops-hubs-heading">
        <div className="term-panel-head">
          <h2 id="ops-hubs-heading" className="term-panel-title">
            6-Hub Inventory Overview (AZ · NV · CA · FL · TX · GA)
          </h2>
          <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
            6 Hubs Configured
          </span>
        </div>
        <div
          className="term-table-wrap"
          tabIndex={0}
          role="region"
          aria-labelledby="ops-hubs-heading"
        >
          <table className="term-table">
            <caption>Inventory and vault custody levels across all 6 hubs</caption>
            <thead>
              <tr>
                <th scope="col">Hub</th>
                <th scope="col">Warehouse Code</th>
                <th scope="col">Facility</th>
                <th scope="col" className="term-num">
                  Active SKUs
                </th>
                <th scope="col" className="term-num">
                  Available Boxes
                </th>
                <th scope="col" className="term-num">
                  Vault Custody
                </th>
                <th scope="col" className="term-num">
                  Inbound
                </th>
                <th scope="col" className="term-num">
                  Utilization
                </th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.hubs.map((hub) => (
                <tr key={hub.hub}>
                  <td>
                    <span className="term-badge">{hub.hub}</span>
                  </td>
                  <td className="term-mono">{hub.warehouseCode}</td>
                  <td>{hub.name}</td>
                  <td className="term-num">{formatInteger(hub.activeSkus)}</td>
                  <td className="term-num">{formatInteger(hub.availableBoxes)}</td>
                  <td className="term-num">{formatInteger(hub.custodyBoxes)}</td>
                  <td className="term-num">{formatInteger(hub.inboundBoxes)}</td>
                  <td className="term-num">{formatPct(hub.utilizationPct)}</td>
                  <td>
                    <span
                      className={`term-badge ${
                        hub.status === "ONLINE"
                          ? "term-badge-ok"
                          : hub.status === "DEGRADED"
                            ? "term-badge-warn"
                            : hub.status === "OFFLINE"
                              ? "term-badge-danger"
                              : ""
                      }`}
                    >
                      {hub.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* FFL Verification Queue & Buyback Queue */}
      <div className="term-grid-2">
        <section className="term-panel" aria-labelledby="ops-ffl-heading">
          <div className="term-panel-head">
            <h2 id="ops-ffl-heading" className="term-panel-title">
              FFL Verification Queue
            </h2>
            <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
              {formatInteger(data.fflQueue.length)} Queued
            </span>
          </div>
          <div
            className="term-table-wrap"
            tabIndex={0}
            role="region"
            aria-labelledby="ops-ffl-heading"
          >
            <table className="term-table" style={{ minInlineSize: 540 }}>
              <caption>FFL license verification queue</caption>
              <thead>
                <tr>
                  <th scope="col">FFL #</th>
                  <th scope="col">Business Name</th>
                  <th scope="col">State</th>
                  <th scope="col">ATF Check</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.fflQueue.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="term-empty-cell">
                      0 FFL VERIFICATIONS PENDING
                    </td>
                  </tr>
                ) : (
                  data.fflQueue.map((item) => (
                    <tr key={item.id}>
                      <td className="term-mono">{item.fflNumber}</td>
                      <td>{item.businessName}</td>
                      <td className="term-mono">{item.state}</td>
                      <td>
                        <span className="term-badge">{item.atfStatus}</span>
                      </td>
                      <td>
                        <span className="term-badge">{item.reviewStatus}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="term-panel" aria-labelledby="ops-buyback-heading">
          <div className="term-panel-head">
            <h2 id="ops-buyback-heading" className="term-panel-title">
              Buyback Inspection &amp; Settlement Queue
            </h2>
            <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
              {formatInteger(data.buybackQueue.length)} Open
            </span>
          </div>
          <div
            className="term-table-wrap"
            tabIndex={0}
            role="region"
            aria-labelledby="ops-buyback-heading"
          >
            <table className="term-table" style={{ minInlineSize: 540 }}>
              <caption>Vault buyback inspection and settlement queue</caption>
              <thead>
                <tr>
                  <th scope="col">SKU / Hub</th>
                  <th scope="col" className="term-num">
                    Boxes
                  </th>
                  <th scope="col" className="term-num">
                    Quote Total
                  </th>
                  <th scope="col">Inspection</th>
                  <th scope="col">Settlement</th>
                </tr>
              </thead>
              <tbody>
                {data.buybackQueue.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="term-empty-cell">
                      0 BUYBACK REQUESTS IN QUEUE · $0.00 PENDING
                    </td>
                  </tr>
                ) : (
                  data.buybackQueue.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <span className="term-mono">{item.mpn}</span>{" "}
                        <span className="term-badge">{item.hub}</span>
                      </td>
                      <td className="term-num">{formatInteger(item.boxes)}</td>
                      <td className="term-num">{formatUsdFromCents(item.quoteTotalCents)}</td>
                      <td>
                        <span className="term-badge">{item.inspectionStatus}</span>
                      </td>
                      <td>
                        <span className="term-badge">{item.settlementStatus}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Signal Routing Monitor & Daily Reconciliation */}
      <div className="term-split-2">
        <section className="term-panel" aria-labelledby="ops-signals-heading">
          <div className="term-panel-head">
            <h2 id="ops-signals-heading" className="term-panel-title">
              Signal Routing Monitor · dealer_buy_signals
            </h2>
            <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
              {formatInteger(data.signalRoutes.length)} Signals
            </span>
          </div>
          <div
            className="term-table-wrap"
            tabIndex={0}
            role="region"
            aria-labelledby="ops-signals-heading"
          >
            <table className="term-table">
              <caption>Signal routing latency and dealer fulfillment status</caption>
              <thead>
                <tr>
                  <th scope="col">Signal ID</th>
                  <th scope="col">SKU / Caliber</th>
                  <th scope="col">Origin Hub</th>
                  <th scope="col" className="term-num">
                    Boxes
                  </th>
                  <th scope="col">Matched FFL</th>
                  <th scope="col" className="term-num">
                    Latency
                  </th>
                  <th scope="col">State</th>
                </tr>
              </thead>
              <tbody>
                {data.signalRoutes.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="term-empty-cell">
                      0 ACTIVE SIGNAL ROUTES
                    </td>
                  </tr>
                ) : (
                  data.signalRoutes.map((sig) => (
                    <tr key={sig.signalId}>
                      <td className="term-mono">{sig.signalId}</td>
                      <td>
                        <span className="term-mono">{sig.mpn}</span> · {sig.caliber}
                      </td>
                      <td>
                        <span className="term-badge">{sig.originHub}</span>
                      </td>
                      <td className="term-num">{formatInteger(sig.requestedBoxes)}</td>
                      <td className="term-mono">{sig.matchedFfl ?? "—"}</td>
                      <td className="term-num">
                        {sig.routingLatencyMs > 0 ? `${sig.routingLatencyMs}ms` : "—"}
                      </td>
                      <td>
                        <span className="term-badge">{sig.status}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="term-panel" aria-labelledby="ops-recon-heading">
          <div className="term-panel-head">
            <h2 id="ops-recon-heading" className="term-panel-title">
              Daily Reconciliation Status
            </h2>
            <span
              className={`term-badge ${
                data.reconciliation.status === "CLEAN"
                  ? "term-badge-ok"
                  : data.reconciliation.status === "EXCEPTION"
                    ? "term-badge-danger"
                    : ""
              }`}
            >
              {data.reconciliation.status}
            </span>
          </div>
          <div className="term-panel-body" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span className="term-label">Business Date</span>
              <span className="term-mono">{data.reconciliation.businessDate ?? "—"}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span className="term-label">Stock Imbalances</span>
              <span className="term-num">
                {formatInteger(data.reconciliation.stockImbalanceCount)}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span className="term-label">Custody Imbalances</span>
              <span className="term-num">
                {formatInteger(data.reconciliation.custodyImbalanceCount)}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span className="term-label">Money Imbalance</span>
              <span className="term-num">
                {formatUsdFromCents(data.reconciliation.moneyImbalanceCents)}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span className="term-label">Unresolved Commands</span>
              <span className="term-num">
                {formatInteger(data.reconciliation.unresolvedCommandCount)}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span className="term-label">Workflow Exceptions</span>
              <span className="term-num">
                {formatInteger(data.reconciliation.workflowExceptionCount)}
              </span>
            </div>
            <div
              style={{
                borderBlockStart: "1px solid var(--term-border)",
                paddingBlockStart: 8,
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <span className="term-label">Evidence SHA-256</span>
              <span
                className="term-mono"
                style={{ fontSize: 11, wordBreak: "break-all", color: "var(--term-text-muted)" }}
              >
                {data.reconciliation.evidenceSha256 ?? "—"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span className="term-label">Closed At</span>
              <span className="term-mono" style={{ fontSize: 11 }}>
                {data.reconciliation.closedAt ?? "—"}
              </span>
            </div>
          </div>
        </section>
      </div>
    </TerminalShell>
  );
}
