"use client";

import { useEffect, useMemo, useState } from "react";
import {
  normaPilotSegments,
  normaPilotSkus,
  type NormaPilotSku,
  type NormaSegment,
} from "@/lib/norma-pilot";

type Metric = "box" | "round";

type RetailObservation = {
  id: string;
  observedAt: string;
  sourceId: string;
  sourceName: string;
  retailer: string;
  sourceUrl: string;
  landedPriceCents: number;
  packRounds: number;
  evidenceStatus: "OBSERVED_PUBLIC" | "LICENSED_BACKFILL";
  rightsBasis: "LICENSED_API" | "AFFILIATE_FEED" | "DIRECT_MERCHANT" | "PARTNER_EXPORT";
  confidencePct: number;
};

type IntelligenceProduct = NormaPilotSku & {
  referenceLabel?: string;
  referencePeriod?: string;
  history?: RetailObservation[];
};

type IntelligenceResponse = {
  summary: {
    trackedSkuCount: number;
    observationCount: number;
    distinctSourceCount: number;
    dataMode: "REFERENCE_ONLY" | "SEEDED_DEMO";
  };
  products: IntelligenceProduct[];
};

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const historyMonths = ["SEP", "OCT", "NOV", "DEC", "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG"];

function referenceValue(product: NormaPilotSku, metric: Metric) {
  return metric === "box" ? product.msrpCents : product.msrpCents / product.roundsPerBox;
}

function formatReference(product: NormaPilotSku, metric: Metric) {
  return money.format(referenceValue(product, metric) / 100);
}

function HistoryLedger({ product, metric }: { product: IntelligenceProduct; metric: Metric }) {
  const chartWidth = 760;
  const left = 48;
  const right = 724;
  const observations = product.history ?? [];
  const reference = referenceValue(product, metric);
  const observedValues = observations.map((item) => metric === "box" ? item.landedPriceCents : item.landedPriceCents / item.packRounds);
  const minimumValue = Math.min(reference, ...observedValues) * .82;
  const maximumValue = Math.max(reference, ...observedValues) * 1.18;
  const valueRange = Math.max(1, maximumValue - minimumValue);
  const yForValue = (value: number) => 42 + ((maximumValue - value) / valueRange) * 116;
  const benchmarkY = yForValue(reference);
  const startMs = Date.UTC(2025, 8, 1);
  const endMs = Date.UTC(2026, 7, 31, 23, 59, 59);
  const xForDate = (value: string) => {
    const dateMs = new Date(value).getTime();
    const ratio = Number.isFinite(dateMs) ? (dateMs - startMs) / (endMs - startMs) : 0;
    return left + Math.max(0, Math.min(1, ratio)) * (right - left);
  };

  return (
    <div className="history-ledger">
      <div className="history-heading">
        <div>
          <span>12-MONTH OBSERVATION LEDGER</span>
          <strong>Norma {product.family} · {product.caliber}</strong>
        </div>
        <div className="history-value">
          <small>2025 MANUFACTURER MSRP / {metric.toUpperCase()}</small>
          <b>{formatReference(product, metric)}</b>
        </div>
      </div>

      <svg className="history-chart" viewBox={`0 0 ${chartWidth} 220`} role="img" aria-labelledby="norma-history-title norma-history-desc">
        <title id="norma-history-title">Twelve-month evidence ledger for Norma SKU {product.sku}</title>
        <desc id="norma-history-desc">A verified 2025 manufacturer reference is displayed as a benchmark. Monthly public retail observations have not yet been collected and no market curve is fabricated.</desc>
        {[44, 88, 132, 176].map((y) => <line key={y} className="history-gridline" x1={left} x2={right} y1={y} y2={y} />)}
        <line className="history-benchmark" x1={left} x2={right} y1={benchmarkY} y2={benchmarkY} />
        <path className="history-anchor" d={`M${left + 2} ${benchmarkY - 7} l7 7 -7 7 -7 -7Z`} />
        <text className="history-benchmark-label" x={left + 18} y={benchmarkY - 11}>VERIFIED MANUFACTURER REFERENCE</text>
        {observations.map((observation) => {
          const observationValue = metric === "box" ? observation.landedPriceCents : observation.landedPriceCents / observation.packRounds;
          return <circle key={observation.id} className="history-observation" cx={xForDate(observation.observedAt)} cy={yForValue(observationValue)} r="5" />;
        })}
        {historyMonths.map((month, index) => {
          const x = left + (index * (right - left)) / (historyMonths.length - 1);
          return (
            <g key={month + index}>
              <line className="history-month-tick" x1={x} x2={x} y1="178" y2="184" />
              <text className="history-month-label" x={x} y="205" textAnchor="middle">{month}</text>
            </g>
          );
        })}
        <text className="history-year-label" x={left} y="218">2025</text>
        <text className="history-year-label" x={right} y="218" textAnchor="end">2026</text>
        {observations.length === 0 && (
          <g className="history-empty-state">
            <rect x="254" y="112" width="300" height="42" rx="21" />
            <text x="404" y="138" textAnchor="middle">PUBLIC RETAIL HISTORY COLLECTION STARTS HERE</text>
          </g>
        )}
      </svg>

      <div className="history-legend">
        <span><i className="legend-reference" /> Manufacturer reference</span>
        <span><i className="legend-observed" /> Verified retail observation</span>
        <span><i className="legend-missing" /> Missing—not interpolated</span>
      </div>
      <p className="history-disclosure">{observations.length === 0
        ? "The supplied workbook establishes exact product identity and a 2025 manufacturer reference. It contains no monthly public-retail observations, so AmmoSync deliberately leaves the market series blank until traceable evidence is ingested."
        : `${observations.length} licensed or directly permitted retail observations are shown as discrete evidence points. Gaps remain unfilled.`}
      </p>
    </div>
  );
}

export function NormaIntelligence({ onOpenCommerce }: { onOpenCommerce: () => void }) {
  const [selectedId, setSelectedId] = useState("norma-620340050");
  const [segment, setSegment] = useState<"All" | NormaSegment>("All");
  const [query, setQuery] = useState("");
  const [metric, setMetric] = useState<Metric>("box");
  const [products, setProducts] = useState<IntelligenceProduct[]>(normaPilotSkus);
  const [summary, setSummary] = useState<IntelligenceResponse["summary"]>({ trackedSkuCount: 18, observationCount: 0, distinctSourceCount: 0, dataMode: "REFERENCE_ONLY" });
  const [dataState, setDataState] = useState<"LOADING" | "PERSISTED" | "FALLBACK">("LOADING");

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/intelligence", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as IntelligenceResponse & { message?: string };
        if (!response.ok) throw new Error(data.message ?? "The intelligence product master could not be loaded.");
        if (data.products.length > 0) setProducts(data.products);
        setSummary(data.summary);
        setDataState("PERSISTED");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setDataState("FALLBACK");
      });
    return () => controller.abort();
  }, []);

  const selected = products.find((product) => product.id === selectedId) ?? products[0];
  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return products.filter((product) => {
      const matchesSegment = segment === "All" || product.segment === segment;
      const haystack = [product.sku, product.upc, product.segment, product.family, product.caliber, product.load, product.useCase, product.rawDescription].join(" ").toLowerCase();
      return matchesSegment && (!normalizedQuery || haystack.includes(normalizedQuery));
    });
  }, [products, query, segment]);

  const selectedObservationCount = selected.history?.length ?? 0;
  const selectedSourceCount = new Set((selected.history ?? []).map((item) => item.sourceId)).size;
  const readiness = Math.round(50 + Math.min(25, (selectedObservationCount / 30) * 25) + Math.min(25, (selectedSourceCount / 5) * 25));

  return (
    <section className="intelligence-view">
      <div className="intel-hero">
        <div className="intel-hero-copy">
          <p className="eyebrow">Norma USA pilot · verified product master</p>
          <h1>Real SKUs.<br /><em>A market history we can defend.</em></h1>
          <p>
            AmmoSync begins with exact product identity, then builds a traceable price and availability record from public observations. Every missing month stays missing—AI is never allowed to invent the evidence.
          </p>
          <div className="intel-actions">
            <a href="#norma-board">Explore the SKU board <span>↓</span></a>
            <button onClick={onOpenCommerce}>Open commerce test <span>→</span></button>
          </div>
        </div>

        <aside className="pilot-card" aria-label="Norma pilot data status">
          <div className="pilot-card-title"><span>NORMA / PILOT 01</span><b>REAL PRODUCT DATA</b></div>
          <strong>156</strong>
          <p>priced supplier SKUs mapped from the source workbook</p>
          <div className="pilot-stats">
            <span><small>SHOWCASE BASKET</small><b>{summary.trackedSkuCount} exact SKUs</b></span>
            <span><small>UPC COVERAGE</small><b>100%</b></span>
            <span><small>SEGMENTS</small><b>4</b></span>
            <span><small>FABRICATED POINTS</small><b className="verified-number">0</b></span>
          </div>
          <footer><i /> {dataState === "PERSISTED" ? "Persistent product master active" : dataState === "FALLBACK" ? "Local reference fallback active" : "Connecting persistent product master"} · {summary.observationCount} retail observations</footer>
        </aside>
      </div>

      <div className="intel-strip" aria-label="Market intelligence pipeline status">
        <article className="complete"><span>01</span><div><small>IDENTITY</small><strong>SKU + UPC verified</strong></div><b>READY</b></article>
        <article className="complete"><span>02</span><div><small>REFERENCE</small><strong>2025 MSRP loaded</strong></div><b>READY</b></article>
        <article><span>03</span><div><small>OBSERVATIONS</small><strong>Retail feed backfill</strong></div><b>BUILDING</b></article>
        <article className="gated"><span>04</span><div><small>AI OUTLOOK</small><strong>Evidence threshold</strong></div><b>GATED</b></article>
      </div>

      <div className="intel-workbench" id="norma-board">
        <section className="history-panel">
          <header className="product-identity">
            <div>
              <p className="eyebrow">Selected exact product</p>
              <h2><small className="product-brand-name">NORMA</small>{selected.family} <span>{selected.caliber}</span></h2>
              <p>{selected.load} · {selected.useCase}</p>
            </div>
            <div className="metric-toggle" aria-label="History price unit">
              <button className={metric === "box" ? "active" : ""} onClick={() => setMetric("box")}>Per box</button>
              <button className={metric === "round" ? "active" : ""} onClick={() => setMetric("round")}>Per round</button>
            </div>
          </header>

          <div className="identity-facts">
            <span><small>NORMA SKU</small><b>{selected.sku}</b></span>
            <span><small>UPC / EAN</small><b>{selected.upc}</b></span>
            <span><small>SEALED PACK</small><b>{selected.roundsPerBox} rounds</b></span>
            <span><small>CASE</small><b>{selected.boxesPerCase} boxes</b></span>
          </div>

          <HistoryLedger product={selected} metric={metric} />
        </section>

        <aside className="signal-panel">
          <div className="signal-heading"><div><p className="eyebrow">Forecast gate</p><h2>No signal before evidence.</h2></div><span>LOCKED</span></div>
          <p className="signal-copy">AmmoSync will activate a price outlook and shortage probability only after the exact SKU clears minimum evidence rules.</p>
          <div className="signal-gates">
            <article className="passed"><span>✓</span><div><small>PRODUCT MATCH</small><strong>Exact SKU + UPC</strong></div></article>
            <article className="passed"><span>✓</span><div><small>PACK NORMALIZATION</small><strong>{selected.roundsPerBox} rounds / box</strong></div></article>
            <article><span>{selectedObservationCount}</span><div><small>RETAIL OBSERVATIONS</small><strong>30 required</strong></div></article>
            <article><span>{selectedSourceCount}</span><div><small>QUALIFIED SOURCES</small><strong>5 required</strong></div></article>
          </div>
          <div className="model-readiness">
            <div><span>MODEL READINESS</span><b>{readiness}%</b></div>
            <i><span style={{ width: readiness + "%" }} /></i>
          </div>
          <div className="signal-principle"><b>AI ROLE</b><p>Explain deterministic outputs, identify anomalies, and summarize evidence. Never manufacture prices, sources, or confidence.</p></div>
        </aside>
      </div>

      <section className="norma-catalogue">
        <div className="catalogue-heading">
          <div><p className="eyebrow">Pilot product universe</p><h2>18 exact identities. One comparable market language.</h2></div>
          <label className="intel-search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search SKU, UPC, calibre or family" aria-label="Search Norma pilot SKUs" /></label>
        </div>
        <div className="segment-tabs" aria-label="Filter Norma products by segment">
          {normaPilotSegments.map((item) => <button key={item} className={segment === item ? "active" : ""} onClick={() => setSegment(item)}>{item}</button>)}
        </div>
        <div className="norma-sku-list">
          {filtered.map((product) => (
            <button key={product.id} className={selected.id === product.id ? "selected" : ""} onClick={() => setSelectedId(product.id)}>
              <span className="sku-segment">{product.segment}</span>
              <div className="sku-name"><strong>Norma {product.family}</strong><small>{product.caliber} · {product.load} · {product.useCase}</small></div>
              <div className="sku-code"><small>NORMA SKU</small><b>{product.sku}</b></div>
              <div className="sku-pack"><small>PACK</small><b>{product.roundsPerBox} / {product.boxesPerCase}</b></div>
              <div className="sku-reference"><small>2025 MSRP</small><b>{money.format(product.msrpCents / 100)}</b></div>
              <span className="sku-arrow">→</span>
            </button>
          ))}
          {filtered.length === 0 && <div className="empty-sku-result">No exact Norma SKU matches this filter.</div>}
        </div>
        <footer className="catalogue-note">
          <span><b>Public catalog fields:</b> identity, pack configuration and manufacturer MSRP.</span>
          <span><b>Private commercial fields:</b> dealer cost and margin remain ring-fenced.</span>
        </footer>
      </section>
    </section>
  );
}
