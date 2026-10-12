"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import styles from "./commercial-modules.module.css";

export type CommercialModuleId = "source" | "range" | "groups" | "tested";
export type CommerceAudience = "CONSUMER" | "DEALER";

export type GroupBuyQuote = {
  id: string;
  productId: string;
  merchantId: string;
  quantity: number;
  fulfillment: "STORAGE" | "PICKUP";
  unitPriceCents: number;
  subtotalCents: number;
  marketReferenceCents: number;
  status: string;
  expiresAt: number;
  createdAt: string;
  source: "GROUP_BUY";
  paymentMethod: "PAYMENTCO";
  termsLocked: true;
};

export type GroupBuyCampaign = {
  id: string;
  audience: CommerceAudience;
  experienceLabel: "Community Buy" | "Group Buy" | "Bulk Batch";
  title: string;
  status: "DRAFT" | "OPEN" | "LOCKED" | "EXPIRED" | "CANCELLED" | "CONVERTED" | "SCHEDULED";
  product: {
    id: string;
    manufacturer: string;
    productName: string;
    caliber: string;
    specification: string;
    packSize: number;
    mpn: string;
  };
  openingThresholdBoxes: number;
  committedBoxes: number;
  boxesRemaining: number;
  participantCount: number;
  thresholdReached: boolean;
  minimumCommitmentBoxes: number;
  commitmentIncrementBoxes: number;
  maximumCommitmentBoxes: number;
  opensAt: number;
  closesAt: number;
  offerPricePerBoxCents: number;
  tiers: Array<{ sequence: number; thresholdBoxes: number; pricePerBoxCents: number; unlocked: boolean }>;
  myCommitment: null | { id: string; quantityBoxes: number; status: string; version: number; updatedAt: number };
  conversion: null | {
    snapshotId: string;
    status: "ACCEPTING" | "READY" | "CONVERTING" | "CONVERTED" | "CANCELLED" | "MANUAL_REVIEW";
    lockedBoxes: number;
    lockedUnitPricePerBoxCents: number;
    acceptanceExpiresAt: number;
    acceptedBoxes: number;
    pendingParticipantCount: number;
    participantCount: number;
    quoteCount: number;
    orderCount: number;
    reasonCode: string | null;
  };
  myAcceptance: null | {
    id: string;
    status: "PENDING" | "ACCEPTED" | "DECLINED" | "EXPIRED" | "CANCELLED" | "CONVERTED";
    committedQuantityBoxes: number;
    acceptedQuantityBoxes: number | null;
    fulfillment: "STORAGE" | "PICKUP" | null;
    expiresAt: number;
    quoteCount: number;
    orderIds: string[];
    nextQuote: GroupBuyQuote | null;
  };
  demoControls: null | {
    backgroundCommitmentBoxes: number;
    demandCapacityBoxes: number;
    stockAvailableBoxes: number;
    canAddBackgroundCommitment: boolean;
    canClose: boolean;
    closeWillRequireReview: boolean;
  };
  commitmentOnly: boolean;
  fundsCaptured: boolean;
  stockReserved: boolean;
  orderCreated: boolean;
};

type CatalogStatus = "IN_STOCK" | "SUPPLIER_STOCK" | "REQUEST_SOURCING";

type CatalogResult = {
  id: string;
  brand: string;
  family: string;
  description: string;
  sku: string;
  gtin: string;
  status: CatalogStatus;
  location: string;
  availability: string;
};

export type CommercialModulesProps = {
  activeModule?: CommercialModuleId;
  initialModule?: CommercialModuleId;
  onModuleChange?: (module: CommercialModuleId) => void;
  onCreateOrder?: (catalogResultId: string) => void;
  onRequestSourcing?: (query: string) => void;
  onAllocateToRange?: () => void;
  onViewTestedReview?: () => void;
  audience: CommerceAudience;
  accountDisplayName: string;
  canTransact: boolean;
  operationsPreview: boolean;
  environmentMode: "DEMO" | "PILOT" | "PRODUCTION";
  campaigns: GroupBuyCampaign[];
  groupBusyId?: string;
  onCommitGroupBuy: (campaignId: string, quantityBoxes: number) => Promise<void>;
  onWithdrawGroupBuy: (campaignId: string) => Promise<void>;
  onAddDemoGroupBuyCommitment: (campaignId: string) => Promise<void>;
  onCloseDemoGroupBuy: (campaignId: string) => Promise<void>;
  onRespondGroupBuy: (campaignId: string, decision: "ACCEPT" | "DECLINE" | "CANCEL", fulfillment?: "STORAGE" | "PICKUP") => Promise<void>;
  onOpenGroupBuyQuote: (campaignId: string, quote: GroupBuyQuote) => void;
};

const modules: Array<{ id: CommercialModuleId; number: string; label: string; description: string }> = [
  { id: "source", number: "01", label: "Universal source", description: "Search to order" },
  { id: "range", number: "02", label: "RangeSync", description: "Allocate to delivery" },
  { id: "groups", number: "03", label: "Group buys", description: "Demand to offer" },
  { id: "tested", number: "04", label: "AmmoSync Tested", description: "Evidence to score" },
];

const catalogResults: CatalogResult[] = [
  {
    id: "demo-norma-124",
    brand: "Norma",
    family: "Range & Training",
    description: "9mm Luger · 124 grain · 50-round sealed box",
    sku: "620340050",
    gtin: "810036150262",
    status: "IN_STOCK",
    location: "Four Peaks test inventory · FP-AZ-01",
    availability: "Illustrative warehouse balance",
  },
  {
    id: "demo-federal-115",
    brand: "Federal",
    family: "American Eagle",
    description: "9mm Luger · 115 grain · 50-round sealed box",
    sku: "DEMO-FED-AE-115",
    gtin: "0000000000002",
    status: "SUPPLIER_STOCK",
    location: "Illustrative supplier feed",
    availability: "Lead time requires confirmation",
  },
  {
    id: "demo-canyon-223",
    brand: "Canyon Forge",
    family: "Training Series",
    description: ".223 Remington · 55 grain · 20-round sealed box",
    sku: "DEMO-CF-223-55",
    gtin: "0000000000003",
    status: "REQUEST_SOURCING",
    location: "No verified source connected",
    availability: "Open a sourcing request",
  },
];

const statusLabels: Record<CatalogStatus, string> = {
  IN_STOCK: "In stock",
  SUPPLIER_STOCK: "Supplier stock",
  REQUEST_SOURCING: "Request sourcing",
};

const reviewScores = [
  { label: "Function & reliability", value: 91, note: "Controlled-cycle protocol" },
  { label: "Velocity consistency", value: 88, note: "Instrumented sample" },
  { label: "Lot traceability", value: 94, note: "Pack and lot captured" },
  { label: "Value evidence", value: 86, note: "Like-for-like SKU basis" },
];

function progressStyle(value: number) {
  return { "--progress": `${Math.max(0, Math.min(100, value))}%` } as CSSProperties;
}

function formatCountdown(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function CommercialModules({
  activeModule,
  initialModule = "source",
  onModuleChange,
  onCreateOrder,
  onRequestSourcing,
  onAllocateToRange,
  onViewTestedReview,
  audience,
  accountDisplayName,
  canTransact,
  operationsPreview,
  environmentMode,
  campaigns,
  groupBusyId,
  onCommitGroupBuy,
  onWithdrawGroupBuy,
  onAddDemoGroupBuyCommitment,
  onCloseDemoGroupBuy,
  onRespondGroupBuy,
  onOpenGroupBuyQuote,
}: CommercialModulesProps) {
  const [localModule, setLocalModule] = useState<CommercialModuleId>(initialModule);
  const [query, setQuery] = useState("");
  const [selectedResultId, setSelectedResultId] = useState(catalogResults[0].id);
  const [sourcingRequest, setSourcingRequest] = useState("");
  const [rangeStep, setRangeStep] = useState(1);
  const [selectedCampaignId, setSelectedCampaignId] = useState("");
  const [commitmentDrafts, setCommitmentDrafts] = useState<Record<string, number>>({});
  const [groupFulfillmentDrafts, setGroupFulfillmentDrafts] = useState<Record<string, "STORAGE" | "PICKUP">>({});
  const [nowSeconds, setNowSeconds] = useState(() => Math.floor(Date.now() / 1000));
  const currentModule = activeModule ?? localModule;
  const selectedCampaign = campaigns.find((campaign) => campaign.id === selectedCampaignId) ?? campaigns[0] ?? null;
  const selectedCommitmentQuantity = selectedCampaign
    ? commitmentDrafts[selectedCampaign.id]
      ?? selectedCampaign.myCommitment?.quantityBoxes
      ?? selectedCampaign.minimumCommitmentBoxes
    : 0;
  const selectedCommitmentIsValid = Boolean(selectedCampaign
    && Number.isInteger(selectedCommitmentQuantity)
    && selectedCommitmentQuantity >= selectedCampaign.minimumCommitmentBoxes
    && selectedCommitmentQuantity <= selectedCampaign.maximumCommitmentBoxes
    && (selectedCommitmentQuantity - selectedCampaign.minimumCommitmentBoxes)
      % selectedCampaign.commitmentIncrementBoxes === 0);
  const selectedGroupFulfillment = selectedCampaign
    ? groupFulfillmentDrafts[selectedCampaign.id] ?? (selectedCampaign.audience === "DEALER" ? "PICKUP" : "STORAGE")
    : "STORAGE";

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowSeconds(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const filteredResults = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return catalogResults;
    return catalogResults.filter((result) => [
      result.brand,
      result.family,
      result.description,
      result.sku,
      result.gtin,
    ].join(" ").toLowerCase().includes(normalized));
  }, [query]);

  const selectedResult = filteredResults.find((result) => result.id === selectedResultId) ?? filteredResults[0] ?? null;

  function selectModule(module: CommercialModuleId) {
    setLocalModule(module);
    onModuleChange?.(module);
  }

  function actOnSelectedResult() {
    if (!selectedResult) {
      const request = query.trim();
      setSourcingRequest(request);
      onRequestSourcing?.(request);
      return;
    }
    if (selectedResult.status === "REQUEST_SOURCING") {
      const request = query.trim() || selectedResult.sku;
      setSourcingRequest(request);
      onRequestSourcing?.(request);
      return;
    }
    onCreateOrder?.(selectedResult.id);
  }

  function advanceRangeDemo() {
    setRangeStep((current) => Math.min(4, current + 1));
    onAllocateToRange?.();
  }

  return (
    <section className={styles.experience} aria-labelledby="commercial-modules-title">
      <header className={styles.intro}>
        <div>
          <p className={styles.eyebrow}>Commercial product lab · illustrative records</p>
          <h2 id="commercial-modules-title">Four ways to move from <em>signal</em> to action.</h2>
        </div>
        <p>
          Explore proposed AmmoSync commercial workflows using transparent demo data. Commitments record demand only;
          confirmed Group Buys can issue signed checkout quotes, while orders and simulated payment remain explicit checkout actions.
        </p>
      </header>

      <nav className={styles.moduleTabs} aria-label="Commercial product modules" role="tablist">
        {modules.map((module) => (
          <button
            type="button"
            role="tab"
            id={`commercial-tab-${module.id}`}
            aria-controls={`commercial-panel-${module.id}`}
            aria-selected={currentModule === module.id}
            className={currentModule === module.id ? styles.activeTab : ""}
            key={module.id}
            onClick={() => selectModule(module.id)}
          >
            <span>{module.number}</span>
            <strong>{module.label}</strong>
            <small>{module.description}</small>
          </button>
        ))}
      </nav>

      {currentModule === "source" && (
        <section
          className={styles.modulePanel}
          id="commercial-panel-source"
          role="tabpanel"
          aria-labelledby="commercial-tab-source"
        >
          <div className={styles.panelHeading}>
            <div><p className={styles.eyebrow}>Universal search</p><h3>One search. Every source state.</h3></div>
            <span className={styles.demoBadge}>ILLUSTRATIVE CATALOG</span>
          </div>

          <div className={styles.sourceLayout}>
            <div className={styles.sourceResults}>
              <label className={styles.searchField}>
                <span aria-hidden="true">⌕</span>
                <span className={styles.srOnly}>Search exact product records</span>
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search brand, family, SKU or GTIN"
                  type="search"
                />
                <kbd>DEMO</kbd>
              </label>

              <div className={styles.resultMeta}>
                <span>{filteredResults.length} exact demo {filteredResults.length === 1 ? "match" : "matches"}</span>
                <span>Brand · family · SKU · GTIN</span>
              </div>

              <div className={styles.resultList} aria-live="polite">
                {filteredResults.map((result) => (
                  <button
                    type="button"
                    key={result.id}
                    className={selectedResult?.id === result.id ? styles.selectedResult : ""}
                    aria-pressed={selectedResult?.id === result.id}
                    onClick={() => setSelectedResultId(result.id)}
                  >
                    <span className={styles.resultIdentity}>
                      <small>{result.brand}</small>
                      <strong>{result.family}</strong>
                      <span>{result.description}</span>
                    </span>
                    <span className={styles.resultCodes}>
                      <small>EXACT SKU</small><b>{result.sku}</b>
                      <small>DEMO GTIN</small><b>{result.gtin}</b>
                    </span>
                    <span className={`${styles.stockState} ${styles[result.status.toLowerCase()]}`}>
                      <i aria-hidden="true" />{statusLabels[result.status]}
                    </span>
                    <span className={styles.resultArrow} aria-hidden="true">→</span>
                  </button>
                ))}
                {filteredResults.length === 0 && (
                  <div className={styles.noResults}>
                    <strong>{sourcingRequest === query.trim() ? "Sourcing request staged." : "No exact demo match."}</strong>
                    <p>{sourcingRequest === query.trim() ? "The exact query is now attached to this local operations concept." : "Keep the query intact and open a sourcing request for catalog review."}</p>
                    <button type="button" disabled={!query.trim() || sourcingRequest === query.trim()} onClick={actOnSelectedResult}>{sourcingRequest === query.trim() ? "Request staged" : "Request sourcing"} <span>→</span></button>
                  </div>
                )}
              </div>
            </div>

            <aside className={styles.orderRail} aria-label="Selected source record">
              {selectedResult ? (
                <>
                  <header><span>Selected source</span><b>{statusLabels[selectedResult.status]}</b></header>
                  <div className={styles.orderProduct}>
                    <span>{selectedResult.brand}</span>
                    <h4>{selectedResult.family}</h4>
                    <p>{selectedResult.description}</p>
                  </div>
                  <dl className={styles.orderFacts}>
                    <div><dt>Exact SKU</dt><dd>{selectedResult.sku}</dd></div>
                    <div><dt>Demo GTIN</dt><dd>{selectedResult.gtin}</dd></div>
                    <div><dt>Source</dt><dd>{selectedResult.location}</dd></div>
                    <div><dt>Availability</dt><dd>{selectedResult.availability}</dd></div>
                  </dl>
                  <div className={styles.orderBoundary}>
                    <strong>SOURCE ≠ ORDER</strong>
                    <p>A source status is not an executable offer. Price, quantity and expiry must come from a server-issued quote.</p>
                  </div>
                  <button type="button" className={styles.primaryAction} disabled={selectedResult.status === "REQUEST_SOURCING" && sourcingRequest === (query.trim() || selectedResult.sku)} onClick={actOnSelectedResult}>
                    {selectedResult.status === "REQUEST_SOURCING" ? sourcingRequest === (query.trim() || selectedResult.sku) ? "Request staged" : "Open sourcing request" : "Continue to server quote"}<span>→</span>
                  </button>
                </>
              ) : (
                <>
                  <header><span>Search request</span><b>{sourcingRequest === query.trim() ? "REQUEST STAGED" : "NO EXACT MATCH"}</b></header>
                  <div className={styles.orderProduct}>
                    <span>Unmatched query</span>
                    <h4>{query.trim() || "Enter a brand, SKU or GTIN"}</h4>
                    <p>No demo catalog record matches this search. Keep the exact query attached to a sourcing review.</p>
                  </div>
                  <div className={styles.orderBoundary}>
                    <strong>REQUEST ≠ AVAILABILITY</strong>
                    <p>Operations must verify product identity, lawful source, stock and terms before an executable quote can exist.</p>
                  </div>
                  <button type="button" className={styles.primaryAction} disabled={!query.trim()} onClick={actOnSelectedResult}>
                    {sourcingRequest === query.trim() ? "Request staged" : "Open sourcing request"}<span>→</span>
                  </button>
                </>
              )}
              <small className={styles.actionNote}>Local demo state only; it resets on reload. No inventory or payment is committed.</small>
            </aside>
          </div>
        </section>
      )}

      {currentModule === "range" && (
        <section
          className={styles.modulePanel}
          id="commercial-panel-range"
          role="tabpanel"
          aria-labelledby="commercial-tab-range"
        >
          <div className={styles.panelHeading}>
            <div><p className={styles.eyebrow}>RangeSync</p><h3>Turn stored inventory into a planned range day.</h3></div>
            <span className={styles.demoBadge}>PROPOSED WORKFLOW</span>
          </div>

          <div className={styles.rangeLayout}>
            <article className={styles.allocationCard}>
              <header>
                <div><small>DEMO CUSTODY POSITION</small><strong>Norma Range & Training</strong></div>
                <span>AVAILABLE</span>
              </header>
              <div className={styles.allocationQuantity}><strong>06</strong><span>sealed boxes<small>300 illustrative rounds</small></span></div>
              <dl className={styles.allocationFacts}>
                <div><dt>Exact Norma SKU</dt><dd>620340050</dd></div>
                <div><dt>Lot</dt><dd>DEMO-NR-2408-A</dd></div>
                <div><dt>Custody node</dt><dd>FP-AZ-01</dd></div>
              </dl>
              <button type="button" className={styles.secondaryAction} disabled={rangeStep >= 4} onClick={advanceRangeDemo}>{rangeStep >= 4 ? "Demo lifecycle complete" : rangeStep === 1 ? "Start test allocation" : "Advance test hand-off"} <span>→</span></button>
            </article>

            <div className={styles.lifecycleCard}>
              <header><div><small>ALLOCATION / DELIVERY LIFECYCLE</small><strong>A visible hand-off at every boundary.</strong></div><b>{rangeStep} / 4</b></header>
              <ol className={styles.rangeSteps}>
                <li className={styles.completeStep}>
                  <span>01</span><div><strong>Choose sealed units</strong><p>Member selects exact SKU, lot and whole-box quantity from available custody.</p></div><b>READY</b>
                </li>
                <li className={rangeStep >= 2 ? styles.completeStep : styles.currentStep}>
                  <span>02</span><div><strong>Request range allocation</strong><p>The selected range, date and recipient details are checked before any instruction.</p></div><b>{rangeStep >= 2 ? "STAGED" : "NEXT"}</b>
                </li>
                <li className={rangeStep >= 3 ? styles.completeStep : rangeStep === 2 ? styles.currentStep : ""}>
                  <span>03</span><div><strong>Confirm delivery plan</strong><p>Range acceptance, permitted hand-off method and operational timing become recorded events.</p></div><b>{rangeStep >= 3 ? "STAGED" : rangeStep === 2 ? "NEXT" : "PENDING"}</b>
                </li>
                <li className={rangeStep >= 4 ? styles.completeStep : rangeStep === 3 ? styles.currentStep : ""}>
                  <span>04</span><div><strong>Reconcile custody</strong><p>Completion or return updates the sealed-unit ledger with a correlated audit trail.</p></div><b>{rangeStep >= 4 ? "STAGED" : rangeStep === 3 ? "NEXT" : "PENDING"}</b>
                </li>
              </ol>
            </div>
          </div>

          <div className={styles.rangeBoundary}>
            <span aria-hidden="true">⌁</span>
            <div><strong>RangeSync is an orchestration layer.</strong><p>This prototype advances local proposed allocation states only; the sequence resets on reload. It does not dispatch product, validate a range, or replace required operational checks.</p></div>
            <b>NO LIVE DISPATCH</b>
          </div>
        </section>
      )}

      {currentModule === "groups" && (
        <section
          className={styles.modulePanel}
          id="commercial-panel-groups"
          role="tabpanel"
          aria-labelledby="commercial-tab-groups"
        >
          <div className={styles.panelHeading}>
            <div><p className={styles.eyebrow}>{audience === "DEALER" ? "Bulk Batch" : "Group Buy"}</p><h3>Combine demand by quantity—not by a fixed headcount.</h3></div>
            <span className={styles.demoBadge}>{operationsPreview ? "OPERATIONS PREVIEW" : `${audience} ACCOUNT`}</span>
          </div>

          {!selectedCampaign ? (
            <div className={styles.noResults}>
              <strong>No {audience === "DEALER" ? "Bulk Batch" : "Group Buy"} is open.</strong>
              <p>Only campaigns approved for this account market will appear here.</p>
            </div>
          ) : (
            <div className={styles.groupLayout}>
              <article className={styles.groupOffer}>
                <header><span>{selectedCampaign.experienceLabel.toUpperCase()}</span><b>{environmentMode} · {selectedCampaign.conversion?.status ?? selectedCampaign.status}</b></header>
                {campaigns.length > 1 && (
                  <label className={styles.campaignPicker}>Campaign<select value={selectedCampaign.id} onChange={(event) => setSelectedCampaignId(event.target.value)}>{campaigns.map((campaign) => <option value={campaign.id} key={campaign.id}>{campaign.title}</option>)}</select></label>
                )}
                <div className={styles.groupIdentity}>
                  <small>{selectedCampaign.product.manufacturer.toUpperCase()} {selectedCampaign.product.productName.toUpperCase()} · SKU {selectedCampaign.product.mpn}</small>
                  <h4>{selectedCampaign.title}</h4>
                  <p>{selectedCampaign.conversion
                    ? `Terms are frozen at $${(selectedCampaign.conversion.lockedUnitPricePerBoxCents / 100).toFixed(2)} per box. Each invited account decides independently before checkout.`
                    : `${selectedCampaign.openingThresholdBoxes.toLocaleString("en-US")} committed boxes unlock the opening volume tier. Participant count never replaces the quantity threshold.`}</p>
                </div>
                <div className={styles.groupPulse}>
                  <div className={styles.memberStack} aria-label={`${selectedCampaign.participantCount} anonymous participating accounts`}>
                    {Array.from({ length: Math.min(3, selectedCampaign.participantCount) }, (_, index) => <span key={index}>●</span>)}
                    <span>+{Math.max(0, selectedCampaign.participantCount - 3)}</span>
                  </div>
                  <div><strong>{selectedCampaign.committedBoxes.toLocaleString("en-US")} boxes committed</strong><small>{selectedCampaign.participantCount} anonymous participating {selectedCampaign.participantCount === 1 ? "account" : "accounts"}</small></div>
                </div>
                <div className={styles.thresholdBlock}>
                  <div><span>Opening quantity threshold</span><b>{Math.min(100, Math.round(selectedCampaign.committedBoxes / selectedCampaign.openingThresholdBoxes * 100))}%</b></div>
                  <div className={styles.progressTrack} role="progressbar" aria-label="Committed boxes toward opening threshold" aria-valuemin={0} aria-valuemax={selectedCampaign.openingThresholdBoxes} aria-valuenow={Math.min(selectedCampaign.committedBoxes, selectedCampaign.openingThresholdBoxes)}><i style={progressStyle(selectedCampaign.committedBoxes / selectedCampaign.openingThresholdBoxes * 100)} /></div>
                  <div className={styles.progressLabels}><span>0</span><b>{selectedCampaign.openingThresholdBoxes.toLocaleString("en-US")} OPEN</b><span>{selectedCampaign.boxesRemaining.toLocaleString("en-US")} left</span></div>
                </div>
                <div className={styles.principalFacts}>
                  <span><small>MINIMUM</small><b>{selectedCampaign.minimumCommitmentBoxes} boxes</b></span>
                  <span><small>INCREMENT</small><b>{selectedCampaign.commitmentIncrementBoxes} boxes</b></span>
                  <span><small>MAXIMUM / ACCOUNT</small><b>{selectedCampaign.maximumCommitmentBoxes} boxes</b></span>
                  <span><small>YOUR COMMITMENT</small><b>{selectedCampaign.myCommitment && selectedCampaign.myCommitment.status !== "WITHDRAWN" ? `${selectedCampaign.myCommitment.quantityBoxes} boxes` : "None"}</b></span>
                </div>
                <div className={styles.countdown}><small>{selectedCampaign.myAcceptance ? "RESPONSE WINDOW" : "COMMITMENT WINDOW"}</small><strong>{formatCountdown(Math.max(0, (selectedCampaign.myAcceptance?.expiresAt ?? selectedCampaign.closesAt) - nowSeconds))}</strong><span>hours · minutes · seconds</span></div>
                {selectedCampaign.status === "OPEN" && (
                  <div className={styles.commitmentControls}>
                    <label>Boxes<input type="number" min={selectedCampaign.minimumCommitmentBoxes} max={selectedCampaign.maximumCommitmentBoxes} step={selectedCampaign.commitmentIncrementBoxes} value={selectedCommitmentQuantity} onChange={(event) => setCommitmentDrafts((current) => ({ ...current, [selectedCampaign.id]: Number(event.target.value) }))} /></label>
                    <button type="button" className={styles.primaryAction} disabled={!canTransact || !selectedCommitmentIsValid || groupBusyId === selectedCampaign.id} onClick={() => void onCommitGroupBuy(selectedCampaign.id, selectedCommitmentQuantity)}>{groupBusyId === selectedCampaign.id ? "Saving commitment…" : selectedCampaign.myCommitment?.status === "ACTIVE" ? "Update commitment" : `Join ${selectedCampaign.experienceLabel}`} <span>→</span></button>
                    {selectedCampaign.myCommitment?.status === "ACTIVE" && <button type="button" className={styles.secondaryAction} disabled={!canTransact || groupBusyId === selectedCampaign.id} onClick={() => void onWithdrawGroupBuy(selectedCampaign.id)}>Withdraw</button>}
                  </div>
                )}
                {selectedCampaign.status === "OPEN" && selectedCampaign.demoControls && (
                  <div className={styles.commitmentControls}>
                    <div>
                      <strong>Private Demo controls</strong>
                      <small>Anonymous background demand is isolated from your account and never moves stock or money.</small>
                    </div>
                    <button
                      type="button"
                      className={styles.secondaryAction}
                      disabled={!canTransact || !selectedCampaign.demoControls.canAddBackgroundCommitment || groupBusyId === selectedCampaign.id}
                      onClick={() => void onAddDemoGroupBuyCommitment(selectedCampaign.id)}
                    >
                      {selectedCampaign.demoControls.canAddBackgroundCommitment
                        ? `Add Demo participant · ${selectedCampaign.demoControls.backgroundCommitmentBoxes} boxes`
                        : `Demo demand cap · ${selectedCampaign.demoControls.demandCapacityBoxes} boxes`}
                    </button>
                    <button
                      type="button"
                      className={styles.primaryAction}
                      disabled={!canTransact || !selectedCampaign.demoControls.canClose || groupBusyId === selectedCampaign.id}
                      onClick={() => void onCloseDemoGroupBuy(selectedCampaign.id)}
                    >
                      {selectedCampaign.demoControls.closeWillRequireReview ? "Close Demo · stock review" : "Close Demo & lock terms"} <span>→</span>
                    </button>
                  </div>
                )}
                {selectedCampaign.conversion?.status === "ACCEPTING" && selectedCampaign.myAcceptance?.status === "PENDING" && (
                  <div className={styles.commitmentControls}>
                    <label>Fulfilment<select value={selectedGroupFulfillment} disabled={selectedCampaign.audience === "DEALER"} onChange={(event) => setGroupFulfillmentDrafts((current) => ({ ...current, [selectedCampaign.id]: event.target.value as "STORAGE" | "PICKUP" }))}><option value="STORAGE">AmmoSync storage</option><option value="PICKUP">Verified pickup</option></select></label>
                    <button type="button" className={styles.primaryAction} disabled={!canTransact || groupBusyId === selectedCampaign.id} onClick={() => void onRespondGroupBuy(selectedCampaign.id, "ACCEPT", selectedGroupFulfillment)}>{groupBusyId === selectedCampaign.id ? "Recording response…" : `Accept ${selectedCampaign.myAcceptance.committedQuantityBoxes} boxes at $${(selectedCampaign.conversion.lockedUnitPricePerBoxCents / 100).toFixed(2)}`} <span>→</span></button>
                    <button type="button" className={styles.secondaryAction} disabled={!canTransact || groupBusyId === selectedCampaign.id} onClick={() => void onRespondGroupBuy(selectedCampaign.id, "DECLINE")}>Decline</button>
                    <small className={styles.actionNote}>Locked total: ${((selectedCampaign.myAcceptance.committedQuantityBoxes * selectedCampaign.conversion.lockedUnitPricePerBoxCents) / 100).toFixed(2)} · {selectedGroupFulfillment === "STORAGE" ? "AmmoSync storage" : "Verified pickup"} · PaymentCo</small>
                  </div>
                )}
                {selectedCampaign.myAcceptance?.status === "ACCEPTED" && selectedCampaign.conversion?.status === "ACCEPTING" && (
                  <div className={styles.commitmentControls}>
                    <div />
                    <button type="button" className={styles.primaryAction} disabled>Response recorded · waiting for {selectedCampaign.conversion.pendingParticipantCount} {selectedCampaign.conversion.pendingParticipantCount === 1 ? "account" : "accounts"}</button>
                    <button type="button" className={styles.secondaryAction} disabled={!canTransact || groupBusyId === selectedCampaign.id} onClick={() => void onRespondGroupBuy(selectedCampaign.id, "CANCEL")}>Cancel response</button>
                  </div>
                )}
                {selectedCampaign.myAcceptance?.nextQuote && (
                  <div className={styles.commitmentControls}>
                    <div />
                    <button type="button" className={styles.primaryAction} disabled={!canTransact || groupBusyId === selectedCampaign.id} onClick={() => onOpenGroupBuyQuote(selectedCampaign.id, selectedCampaign.myAcceptance!.nextQuote!)}>Continue with signed checkout quote <span>→</span></button>
                    <div />
                  </div>
                )}
                {selectedCampaign.myAcceptance && ["DECLINED", "EXPIRED", "CANCELLED"].includes(selectedCampaign.myAcceptance.status) && <div className={styles.orderBoundary}><strong>NO ORDER CREATED</strong><p>{selectedCampaign.myAcceptance.status === "EXPIRED" ? "The response window expired." : "Your response is closed."} No payment or inventory movement was created for this commitment.</p></div>}
                {selectedCampaign.conversion?.status === "CONVERTING" && <div className={styles.orderBoundary}><strong>BUILDING SIGNED QUOTES</strong><p>Your response is saved. The same acceptance request is continuing the bounded conversion until every checkout item is accounted for.</p></div>}
                {selectedCampaign.myAcceptance?.status === "CONVERTED" && !selectedCampaign.myAcceptance.nextQuote && <div className={styles.orderBoundary}><strong>{selectedCampaign.myAcceptance.orderIds.length ? "ORDER RECORD CREATED" : "NO ACTIVE QUOTE"}</strong><p>{selectedCampaign.myAcceptance.orderIds.length ? `${selectedCampaign.myAcceptance.orderIds.length} order ${selectedCampaign.myAcceptance.orderIds.length === 1 ? "record is" : "records are"} linked to this Group Buy; capture and allocation are tracked separately.` : "The Group Buy converted, but no unexpired unused quote is available. No checkout completion is being claimed."}</p></div>}
                {selectedCampaign.conversion?.status === "MANUAL_REVIEW" && <div className={styles.orderBoundary}><strong>STOCK CONFIRMATION REQUIRED</strong><p>Availability recorded at close did not cover locked demand. No invitation, order, or payment can proceed until supply is confirmed.</p></div>}
                {operationsPreview && <div className={styles.orderBoundary}><strong>READ-ONLY MARKET PREVIEW</strong><p>Operations can inspect this audience but cannot place a commitment without a verified purchasing account.</p></div>}
                <small className={styles.actionNote}>{selectedCampaign.conversion
                  ? environmentMode === "DEMO" ? "Demo decisions and signed quotes are persistent; PaymentCo and provider events remain simulated. Availability is rechecked before conversion and no quote reserves stock." : "Final terms are server-locked. External execution remains fail-closed until every provider and launch gate passes."
                  : "A commitment records demand only. It does not capture funds, reserve stock, or create an order. Explicit Demo close freezes the earned price and participant roster, records current availability, and leaves stock unreserved."}</small>
              </article>

              <aside className={styles.tierCard}>
                <header><small>VOLUME TIERS</small><strong>Transparent quantity-based pricing.</strong></header>
                <ol>
                  {selectedCampaign.tiers.map((tier) => <li className={!tier.unlocked && tier.thresholdBoxes === selectedCampaign.tiers.find((candidate) => !candidate.unlocked)?.thresholdBoxes ? styles.nextTier : ""} key={tier.sequence}><span>{tier.thresholdBoxes.toLocaleString("en-US")}</span><div><strong>Volume tier {String(tier.sequence).padStart(2, "0")}</strong><small>Illustrative basis: ${(tier.pricePerBoxCents / 100).toFixed(2)} / box</small></div><b>{tier.unlocked ? "UNLOCKED" : "PENDING"}</b></li>)}
                </ol>
                <div className={styles.tierNote}><strong>Neutral threshold rule</strong><p>Progress comes only from active committed box quantities. No paid placement, brand preference, or participant identity changes the result.</p></div>
                <small className={styles.actionNote}>Account: {accountDisplayName}</small>
              </aside>
            </div>
          )}
        </section>
      )}

      {currentModule === "tested" && (
        <section
          className={styles.modulePanel}
          id="commercial-panel-tested"
          role="tabpanel"
          aria-labelledby="commercial-tab-tested"
        >
          <div className={styles.panelHeading}>
            <div><p className={styles.eyebrow}>AmmoSync Tested</p><h3>Reviews anchored to the exact SKU and lot.</h3></div>
            <span className={styles.demoBadge}>ILLUSTRATIVE SCORECARD</span>
          </div>

          <div className={styles.testedLayout}>
            <article className={styles.scorecard}>
              <header>
                <div><small>NORMA · RANGE & TRAINING</small><strong>9mm Luger · 124 grain</strong><span>SKU 620340050 · LOT DEMO-NR-2408-A</span></div>
                <div className={styles.overallScore}><small>DEMO SCORE</small><strong>90</strong><span>/ 100</span></div>
              </header>
              <div className={styles.scoreRows}>
                {reviewScores.map((score) => (
                  <div key={score.label}>
                    <span><strong>{score.label}</strong><small>{score.note}</small></span>
                    <i aria-hidden="true"><b style={progressStyle(score.value)} /></i>
                    <b>{score.value}</b>
                  </div>
                ))}
              </div>
              <footer><span>Illustrative weighted methodology · v0.1</span><button type="button" onClick={onViewTestedReview}>Open review anatomy <span>→</span></button></footer>
            </article>

            <aside className={styles.evidenceCard}>
              <header><small>EVIDENCE LEDGER</small><b>4 / 6 DEMO GATES</b></header>
              <div className={styles.evidenceStatus}>
                <span aria-hidden="true">US</span>
                <div><small>MADE-IN-USA EVIDENCE</small><strong>Claim captured · not independently verified</strong><p>Illustrative packaging text is recorded as manufacturer-supplied evidence. Factory origin and component provenance have not been substantiated in this demo.</p></div>
              </div>
              <dl className={styles.evidenceFacts}>
                <div><dt>Sample identity</dt><dd>Exact SKU + lot recorded</dd></div>
                <div><dt>Sample size</dt><dd>Demo protocol: 500 rounds</dd></div>
                <div><dt>Test environment</dt><dd>Method fields captured</dd></div>
                <div><dt>Independence</dt><dd>Reviewer relationship disclosed</dd></div>
              </dl>
              <p className={styles.evidenceNote}>A score can describe only the disclosed sample and method. It is not a blanket claim about every lot or use case.</p>
            </aside>
          </div>

          <section className={styles.emergingBrands}>
            <header><div><p className={styles.eyebrow}>Emerging-brand desk</p><h4>Make evidence—not familiarity—the entry point.</h4></div><p>Illustrative candidates shown to demonstrate an evidence-readiness workflow.</p></header>
            <div>
              <article><span>CF</span><div><small>CANYON FORGE · DEMO BRAND</small><strong>Training Series</strong><p>Lot map supplied; controlled sample not yet scheduled.</p></div><b>METHOD PENDING</b></article>
              <article><span>PC</span><div><small>PRAIRIE CORE · DEMO BRAND</small><strong>Defensive Line</strong><p>Packaging and origin statements captured; substantiation review open.</p></div><b>EVIDENCE REVIEW</b></article>
              <article><span>RM</span><div><small>RED MESA · DEMO BRAND</small><strong>Match Series</strong><p>Blind sample accepted; reviewer disclosure complete.</p></div><b>TEST QUEUED</b></article>
            </div>
          </section>
        </section>
      )}
    </section>
  );
}

export default CommercialModules;
