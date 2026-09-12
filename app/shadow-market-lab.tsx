"use client";

import { useEffect, useState } from "react";
import { QuickResearchCapture } from "./quick-research-capture";
import styles from "./shadow-market-lab.module.css";

type LabStatus = {
  generatedAt: string;
  scope: string;
  featureSchemaVersion: string;
  draftMethodVersion: string;
  policy: {
    status: string;
    priceBasis: string;
    truthLabels: string[];
    indicators: string[];
  };
  boundaries: {
    ownerOnly: boolean;
    shadowOnly: boolean;
    modelExecutionEnabled: boolean;
    customerPublicationEnabled: boolean;
    quoteInfluenceEnabled: boolean;
    inventoryInfluenceEnabled: boolean;
    procurementExecutionEnabled: boolean;
    commercialRankingInputsAllowed: boolean;
  };
  connectorRegistry: {
    certifiedConnectorCount: number;
    executionEnabled: boolean;
    credentialsStoredInCode: boolean;
    ingestionBoundary: string;
  };
  modelRegistry: { registeredModelCount: number; executionEnabled: boolean };
  metrics: {
    approvedMethodologies: number;
    approvedSources: number;
    approvedUseGrants: number;
    rawEvidence: number;
    normalizedOffers: number;
    approvedIdentityDecisions: number;
    sealedFeatureSnapshots: number;
    predictions: number;
    recordedOutcomes: number;
    completedEvaluations: number;
    promotionEvents: number;
  };
  pipeline: Array<{
    key: string;
    label: string;
    count: number;
    status: "EVIDENCE_PRESENT" | "AWAITING_INPUT" | "LOCKED";
  }>;
};

const indicatorLabels: Record<string, string> = {
  LIMITED_MARKET_DATA: "Limited market data",
  BETTER_OFFERS_AVAILABLE: "Better offers available",
  GREAT_OPPORTUNITY: "Great opportunity",
  ABOVE_CURRENT_RANGE: "Above current range",
  WITHIN_MARKET_PRICE: "Within market price",
};

function pretty(value: string) {
  return value.toLowerCase().replaceAll("_", " ").replace(/^./, (character) => character.toUpperCase());
}

export function ShadowMarketLab() {
  const [lab, setLab] = useState<LabStatus | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch("/api/operations/market-lab", {
      headers: { accept: "application/json" },
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("market lab unavailable");
        return await response.json() as LabStatus;
      })
      .then((next) => { if (active) setLab(next); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  const metrics = lab?.metrics;
  return (
    <section className={styles.lab} aria-labelledby="market-lab-title">
      <QuickResearchCapture />

      <header className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>Owner workspace · private research</p>
          <h1 id="market-lab-title">Shadow Market Lab.</h1>
          <p>Build the neutral US ammunition benchmark, train challengers against frozen evidence, and learn from realised outcomes without touching a customer price.</p>
        </div>
        <aside>
          <small>METHOD</small>
          <strong>{lab?.draftMethodVersion ?? "Loading private method…"}</strong>
          <span>{lab?.policy.priceBasis ?? "Arizona delivered-price scope"}</span>
        </aside>
      </header>

      <div className={styles.lockBanner}>
        <span aria-hidden="true">S</span>
        <div><strong>Fail-closed by design</strong><p>Owner-only, shadow-only and separated from customer publication, executable quotes, inventory and money.</p></div>
        <b>{failed ? "STATUS UNAVAILABLE" : "CUSTOMER RELEASE LOCKED"}</b>
      </div>

      <section className={styles.metrics} aria-label="Shadow engine summary">
        <article><small>APPROVED METHODS</small><strong>{metrics?.approvedMethodologies ?? "—"}</strong><span>Draft does not count as approval</span></article>
        <article><small>CERTIFIED CONNECTORS</small><strong>{lab?.connectorRegistry.certifiedConnectorCount ?? "—"}</strong><span>Distributor adapters</span></article>
        <article><small>SEALED FEATURES</small><strong>{metrics?.sealedFeatureSnapshots ?? "—"}</strong><span>Immutable as-of sets</span></article>
        <article><small>SHADOW PREDICTIONS</small><strong>{metrics?.predictions ?? "—"}</strong><span>Never used for quotes</span></article>
      </section>

      <section className={styles.pipeline} aria-labelledby="learning-pipeline-title">
        <header><div><p className={styles.eyebrow}>Evidence-to-learning path</p><h2 id="learning-pipeline-title">The engine learns through a locked ledger.</h2></div><span>{lab ? new Date(lab.generatedAt).toLocaleString("en-US") : "Checking durable state…"}</span></header>
        <div className={styles.pipelineGrid}>
          {(lab?.pipeline ?? []).map((stage, index) => (
            <article key={stage.key} className={stage.status === "LOCKED" ? styles.locked : ""}>
              <i>{String(index + 1).padStart(2, "0")}</i>
              <div><strong>{stage.label}</strong><span>{pretty(stage.status)}</span></div>
              <b>{stage.count}</b>
            </article>
          ))}
          {!lab && !failed && <p className={styles.loading}>Reading the private ledger…</p>}
          {failed && <p className={styles.loading}>The owner-only Market Lab status could not be read. Its release boundary remains locked.</p>}
        </div>
      </section>

      <div className={styles.workspace}>
        <section className={styles.panel}>
          <header><div><p className={styles.eyebrow}>Distributor API intake</p><h2>One connector contract.</h2></div><b>{lab?.connectorRegistry.executionEnabled ? "ENABLED" : "DISABLED"}</b></header>
          <p>Every approved distributor adapter ends at the same raw-evidence-first ingestion boundary. It cannot write observations, rankings, quotes or customer figures directly.</p>
          <dl>
            <div><dt>Registry</dt><dd>{lab?.connectorRegistry.certifiedConnectorCount ?? 0} certified</dd></div>
            <div><dt>Credentials in code</dt><dd>{lab?.connectorRegistry.credentialsStoredInCode ? "Present" : "Never"}</dd></div>
            <div><dt>Training rights</dt><dd>{metrics?.approvedUseGrants ?? 0} explicit grant records</dd></div>
            <div><dt>Execution</dt><dd>Fail-closed until certification</dd></div>
          </dl>
          <ol>
            <li><span>01</span><div><strong>Contract and rights</strong><small>Permitted ingestion, training and derived-use scopes are separate.</small></div></li>
            <li><span>02</span><div><strong>Sandbox adapter</strong><small>Secrets stay in deployment configuration; responses remain raw first.</small></div></li>
            <li><span>03</span><div><strong>Parser certification</strong><small>Exact identity, full mandatory fees, pack maths and replay tests.</small></div></li>
            <li><span>04</span><div><strong>Shadow observation</strong><small>No public or executable effect while coverage and accuracy accumulate.</small></div></li>
            <li><span>05</span><div><strong>Owner research folder · planned</strong><small>Google Drive evidence trains source reliability, seasonality and private buying-window forecasts.</small></div></li>
          </ol>
        </section>

        <section className={styles.panel}>
          <header><div><p className={styles.eyebrow}>Neutral customer language</p><h2>Commercial influence has no input.</h2></div><b>RULE-OWNED</b></header>
          <p>Market evidence shapes the reference. Only a real, fresh and quantity-sufficient AmmoSync offer can create a better-offer prompt.</p>
          <div className={styles.indicators}>
            {(lab?.policy.indicators ?? Object.keys(indicatorLabels)).map((indicator) => (
              <span key={indicator}>{indicatorLabels[indicator] ?? pretty(indicator)}</span>
            ))}
          </div>
          <ul className={styles.boundaries}>
            <li><i />No dealer, wholesaler or private-seller identity in customer analysis</li>
            <li><i />No sponsorship, commission, affiliate or paid-placement ranking input</li>
            <li><i />Comparable products require a human-approved equivalence basis</li>
            <li><i />Unknown tax or mandatory cost means the engine abstains</li>
          </ul>
        </section>
      </div>

      <section className={styles.promotion}>
        <header><p className={styles.eyebrow}>Model promotion gate</p><h2>Learning is continuous. Authority is not.</h2></header>
        <div>
          <article><span>01</span><strong>Frozen features</strong><p>Every input was known at the cutoff and retains rights, identity and ownership-group provenance.</p></article>
          <article><span>02</span><strong>7 · 30 · 90 day forecasts</strong><p>Point and interval predictions are immutable; shortage risk may rise or fall independently by horizon.</p></article>
          <article><span>03</span><strong>Realised outcomes</strong><p>Outcomes arrive only after maturity. Corrections append a new event and preserve the original.</p></article>
          <article><span>04</span><strong>Human promotion</strong><p>Only a passing out-of-time evaluation plus an Operations decision can promote a challenger.</p></article>
          <article><span>05</span><strong>Procurement decision support</strong><p>Brand/SKU timing stays private and evidence-backed; AI cannot place orders, alter inventory or commit money.</p></article>
        </div>
      </section>
    </section>
  );
}

export default ShadowMarketLab;
