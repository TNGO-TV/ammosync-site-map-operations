"use client";

import { useState } from "react";
import { TerminalShell } from "@/app/_terminal/TerminalShell";
import { PriceForecastChart, ShortageProbabilityChart } from "@/app/_terminal/MarketChart";
import {
  formatCprFromCents,
  formatPct,
  useMarketLabData,
  type MarketLabHorizon,
} from "@/lib/api-client";

const HORIZONS: readonly MarketLabHorizon[] = ["7d", "30d", "90d"];

export function MarketLabView() {
  const [horizon, setHorizon] = useState<MarketLabHorizon>("30d");
  const { data, loading, error, refresh } = useMarketLabData(horizon);

  return (
    <TerminalShell activeRoute="/lab" statusBadge="MARKET LAB">
      <div className="term-title-bar">
        <div>
          <h1 className="term-h1">Market Lab · Shortage &amp; Price Forecast</h1>
          <p className="term-subtitle">
            7d / 30d / 90d horizon forecasts · Tiger Spot vs. Market Index · Shortage probability &amp; macro supply drivers
          </p>
        </div>
        <div className="term-actions-row">
          <div className="term-actions-row" role="group" aria-label="Forecast horizon">
            {HORIZONS.map((h) => (
              <button
                key={h}
                type="button"
                className={`term-btn ${horizon === h ? "term-btn-primary" : ""}`}
                aria-pressed={horizon === h}
                onClick={() => setHorizon(h)}
              >
                {h.toUpperCase()}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="term-btn"
            onClick={() => void refresh()}
            disabled={loading}
          >
            {loading ? "Syncing..." : "Refresh"}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="term-kpi-strip" aria-label="Market Lab indicators">
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Tiger Spot CPR</span>
          <span className="term-kpi-value">{formatCprFromCents(data.tigerSpotCprCents)}</span>
          <span className="term-kpi-sub">Live institutional spot</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Market Index CPR</span>
          <span className="term-kpi-value">{formatCprFromCents(data.marketIndexCprCents)}</span>
          <span className="term-kpi-sub">Delivered reference index</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Spot vs. Index Spread</span>
          <span className="term-kpi-value">
            {data.spreadBps > 0 ? `+${data.spreadBps}` : `${data.spreadBps}`} bps
          </span>
          <span className="term-kpi-sub">Basis points delta</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Shortage Probability ({horizon.toUpperCase()})</span>
          <span className="term-kpi-value">{formatPct(data.shortageProbabilityPct)}</span>
          <span className="term-kpi-sub">Aggregate regime probability</span>
        </div>
      </section>

      {error ? (
        <div className="term-notice term-notice-err" role="alert">
          <span>Feed error: {error}</span>
        </div>
      ) : null}

      {/* Real SVG Charts */}
      <div className="term-grid-2">
        <section className="term-panel" aria-labelledby="price-chart-heading">
          <div className="term-panel-head">
            <h2 id="price-chart-heading" className="term-panel-title">
              Tiger Spot vs. Market Index &amp; {horizon.toUpperCase()} Forecast (CPR)
            </h2>
            <span className="term-badge">{horizon.toUpperCase()}</span>
          </div>
          <div className="term-panel-body">
            <PriceForecastChart series={data.series} horizon={horizon} />
          </div>
        </section>

        <section className="term-panel" aria-labelledby="shortage-chart-heading">
          <div className="term-panel-head">
            <h2 id="shortage-chart-heading" className="term-panel-title">
              Shortage Probability Curve ({horizon.toUpperCase()})
            </h2>
            <span className="term-badge">0%–100%</span>
          </div>
          <div className="term-panel-body">
            <ShortageProbabilityChart series={data.series} horizon={horizon} />
          </div>
        </section>
      </div>

      {/* Macro Drivers: Shipping Disruptions, Weather, Geopolitics */}
      <section className="term-panel" aria-labelledby="macro-drivers-heading">
        <div className="term-panel-head">
          <h2 id="macro-drivers-heading" className="term-panel-title">
            Macro Supply Drivers · Shipping · Weather · Geopolitics
          </h2>
          <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
            3 Active Vectors
          </span>
        </div>
        <div className="term-panel-body">
          <div className="term-grid-3">
            {data.macroDrivers.map((driver) => (
              <article
                key={driver.category}
                style={{
                  border: "1px solid var(--term-border)",
                  background: "var(--term-bg)",
                  padding: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className="term-badge">{driver.category}</span>
                  <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
                    Impact: {driver.impactScore}/100 ({driver.direction})
                  </span>
                </div>
                <h3
                  className="term-mono"
                  style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "var(--term-text)" }}
                >
                  {driver.title}
                </h3>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <span className="term-label">{driver.metricLabel}</span>
                  <span className="term-kpi-value" style={{ fontSize: 16 }}>
                    {driver.metricValue}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 12, color: "var(--term-text-muted)" }}>
                  {driver.summary}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Caliber / SKU Forecast Matrix */}
      <section className="term-panel" aria-labelledby="sku-forecast-heading">
        <div className="term-panel-head">
          <h2 id="sku-forecast-heading" className="term-panel-title">
            Caliber &amp; SKU Forecast Matrix (7d / 30d / 90d)
          </h2>
          <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
            {data.skuForecasts.length} Tracked SKUs
          </span>
        </div>
        <div
          className="term-table-wrap"
          tabIndex={0}
          role="region"
          aria-labelledby="sku-forecast-heading"
        >
          <table className="term-table">
            <caption>Tiger spot, market index, 7d/30d/90d CPR forecasts, and shortage probability by SKU</caption>
            <thead>
              <tr>
                <th scope="col">Caliber / MPN</th>
                <th scope="col" className="term-num">
                  Tiger Spot CPR
                </th>
                <th scope="col" className="term-num">
                  Market Index CPR
                </th>
                <th scope="col" className="term-num">
                  Spread
                </th>
                <th scope="col" className="term-num">
                  7d Forecast
                </th>
                <th scope="col" className="term-num">
                  30d Forecast
                </th>
                <th scope="col" className="term-num">
                  90d Forecast
                </th>
                <th scope="col" className="term-num">
                  Shortage Prob
                </th>
                <th scope="col">Regime</th>
              </tr>
            </thead>
            <tbody>
              {data.skuForecasts.length === 0 ? (
                <tr>
                  <td colSpan={9} className="term-empty-cell">
                    0 FORECAST SERIES POPULATED · AWAITING LIVE MARKET LAB TELEMETRY
                  </td>
                </tr>
              ) : (
                data.skuForecasts.map((row) => (
                  <tr key={`${row.caliber}-${row.mpn}`}>
                    <td>
                      <div className="term-mono" style={{ fontWeight: 600 }}>
                        {row.caliber}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--term-text-muted)" }}>{row.mpn}</div>
                    </td>
                    <td className="term-num">{formatCprFromCents(row.tigerSpotCprCents)}</td>
                    <td className="term-num">{formatCprFromCents(row.marketIndexCprCents)}</td>
                    <td className="term-num">
                      {row.spreadBps > 0 ? `+${row.spreadBps}` : row.spreadBps} bps
                    </td>
                    <td className="term-num">{formatCprFromCents(row.forecast7dCprCents)}</td>
                    <td className="term-num">{formatCprFromCents(row.forecast30dCprCents)}</td>
                    <td className="term-num">{formatCprFromCents(row.forecast90dCprCents)}</td>
                    <td className="term-num">{formatPct(row.shortageProbabilityPct)}</td>
                    <td>
                      <span
                        className={`term-badge ${
                          row.regime === "SHORTAGE"
                            ? "term-badge-danger"
                            : row.regime === "TIGHTENING"
                              ? "term-badge-warn"
                              : row.regime === "SURPLUS"
                                ? "term-badge-ok"
                                : ""
                        }`}
                      >
                        {row.regime}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </TerminalShell>
  );
}
