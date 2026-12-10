"use client";

import { useMemo, useState } from "react";
import { TerminalShell } from "@/app/_terminal/TerminalShell";
import {
  SIX_HUB_NETWORK,
  formatCprFromCents,
  formatInteger,
  formatUsdFromCents,
  useDealerActions,
  useDealerPortalData,
  type DealerPalletOffer,
  type DealerTierKind,
  type HubCode,
} from "@/lib/api-client";

const TIER_MIN_CASES: Record<DealerTierKind, number> = {
  CASE: 1,
  HALF_PALLET: 25,
  FULL_PALLET: 50,
};

export function DealerPortalView() {
  const [selectedHub, setSelectedHub] = useState<HubCode | "ALL">("ALL");
  const [signalStatusFilter, setSignalStatusFilter] = useState<"ALL" | "OPEN" | "CLAIMED" | "FULFILLED">("ALL");

  // ACH Bulk Order Ticket (Strictly ACH / Bank Transfer ONLY)
  const [stagedOrder, setStagedOrder] = useState<{
    offer: DealerPalletOffer;
    tier: DealerTierKind;
    cases: number;
  } | null>(null);
  const [routingNumber, setRoutingNumber] = useState("");
  const [accountLast4, setAccountLast4] = useState("");
  const [legalEntityName, setLegalEntityName] = useState("");
  const [fflReference, setFflReference] = useState("");

  // Consignment form
  const [consignHub, setConsignHub] = useState<HubCode>("AZ");
  const [consignProductId, setConsignProductId] = useState("");
  const [consignLotRef, setConsignLotRef] = useState("");
  const [consignBoxes, setConsignBoxes] = useState("20");
  const [consignAskDollars, setConsignAskDollars] = useState("");

  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const { data, loading, error, refresh } = useDealerPortalData(selectedHub);
  const actions = useDealerActions();

  const filteredOffers = useMemo(() => {
    if (selectedHub === "ALL") return data.palletOffers;
    return data.palletOffers.filter((o) => o.hub === selectedHub);
  }, [data.palletOffers, selectedHub]);

  const filteredSignals = useMemo(() => {
    return data.signals.filter((sig) => {
      if (selectedHub !== "ALL" && sig.targetHub !== selectedHub) return false;
      if (signalStatusFilter !== "ALL" && sig.status !== signalStatusFilter) return false;
      return true;
    });
  }, [data.signals, selectedHub, signalStatusFilter]);

  const totals = useMemo(() => {
    let availableCases = 0;
    let availablePallets = 0;
    for (const h of data.hubCapacities) {
      availableCases += h.availableCases;
      availablePallets += h.availablePallets;
    }
    const openSignals = data.signals.filter((s) => s.status === "OPEN").length;
    return { availableCases, availablePallets, openSignals };
  }, [data.hubCapacities, data.signals]);

  const stagedCasePriceCents = useMemo(() => {
    if (!stagedOrder) return 0;
    if (stagedOrder.tier === "FULL_PALLET") return stagedOrder.offer.fullPalletCasePriceCents;
    if (stagedOrder.tier === "HALF_PALLET") return stagedOrder.offer.halfPalletCasePriceCents;
    return stagedOrder.offer.casePriceCents;
  }, [stagedOrder]);

  const stagedTotalCents = stagedOrder ? stagedCasePriceCents * stagedOrder.cases : 0;

  const handleStageBulk = (offer: DealerPalletOffer, tier: DealerTierKind) => {
    setFeedback(null);
    setStagedOrder({
      offer,
      tier,
      cases: TIER_MIN_CASES[tier],
    });
  };

  const handleSubmitAchOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stagedOrder) return;
    if (!/^\d{9}$/.test(routingNumber.trim())) {
      setFeedback({ ok: false, text: "Enter a valid 9-digit ABA ACH routing number." });
      return;
    }
    if (!/^\d{4}$/.test(accountLast4.trim())) {
      setFeedback({ ok: false, text: "Enter the last 4 digits of your verified settlement account." });
      return;
    }
    if (!legalEntityName.trim()) {
      setFeedback({ ok: false, text: "Enter FFL legal business entity name." });
      return;
    }

    const res = await actions.submitAchBulkOrder(data.dealerAccountId, {
      offerId: stagedOrder.offer.id,
      hub: stagedOrder.offer.hub,
      tier: stagedOrder.tier,
      quantityCases: stagedOrder.cases,
      routingNumber: routingNumber.trim(),
      accountLast4: accountLast4.trim(),
      legalEntityName: legalEntityName.trim(),
      fflReference: fflReference.trim() || data.fflNumber || "",
    });
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setStagedOrder(null);
      await refresh();
    }
  };

  const handleClaimSignal = async (signalId: string, hub: HubCode) => {
    setFeedback(null);
    const res = await actions.claimAndFulfillSignal(signalId, hub);
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) await refresh();
  };

  const handleSubmitConsignment = async (e: React.FormEvent) => {
    e.preventDefault();
    const boxes = Math.max(1, Math.round(Number(consignBoxes) || 0));
    const askCents = Math.round(Number(consignAskDollars) * 100);
    if (!consignProductId.trim()) {
      setFeedback({ ok: false, text: "Enter a valid SKU / Product ID for consignment." });
      return;
    }
    if (!Number.isFinite(askCents) || askCents <= 0) {
      setFeedback({ ok: false, text: "Enter a positive wholesale ask price per box." });
      return;
    }
    const res = await actions.submitConsignment({
      accountId: data.dealerAccountId,
      productId: consignProductId.trim(),
      hub: consignHub,
      lotReference: consignLotRef.trim(),
      boxes,
      askUnitPriceCents: askCents,
    });
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok) {
      setConsignProductId("");
      setConsignLotRef("");
      setConsignAskDollars("");
      await refresh();
    }
  };

  return (
    <TerminalShell
      activeRoute="/dealer"
      isolatedDealer
      statusBadge={data.fflVerified ? "FFL VERIFIED" : "FFL GATE"}
    >
      <div className="term-title-bar">
        <div>
          <h1 className="term-h1">Dealer Wholesale Desk · Verified FFLs Only</h1>
          <p className="term-subtitle">
            6-Hub Bulk/Pallet Desk (AZ, NV, CA, FL, TX, GA) · Out-of-Stock Signal Board · Vault Consignments · ACH / Bank Transfer Only
          </p>
        </div>
        <div className="term-actions-row">
          <span className="term-badge">
            FFL: {data.fflNumber ?? "UNVERIFIED"}
          </span>
          <button
            type="button"
            className="term-btn"
            onClick={() => void refresh()}
            disabled={loading}
          >
            {loading ? "Syncing..." : "Refresh Desk"}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="term-kpi-strip" aria-label="Dealer wholesale metrics">
        <div className="term-kpi-cell">
          <span className="term-kpi-label">6-Hub Available Cases</span>
          <span className="term-kpi-value">{formatInteger(totals.availableCases)}</span>
          <span className="term-kpi-sub">{formatInteger(totals.availablePallets)} full pallets</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Open Buy Signals</span>
          <span className="term-kpi-value">{formatInteger(totals.openSignals)}</span>
          <span className="term-kpi-sub">dealer_buy_signals live feed</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Active Consignments</span>
          <span className="term-kpi-value">{formatInteger(data.consignments.length)}</span>
          <span className="term-kpi-sub">Vault-verified listings</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Settlement Rail</span>
          <span className="term-kpi-value" style={{ fontSize: 14 }}>
            ACH / BANK WIRE
          </span>
          <span className="term-kpi-sub">Card rails disabled for FFL desk</span>
        </div>
      </section>

      {error ? (
        <div className="term-notice term-notice-err" role="alert">
          <span>Feed error: {error}</span>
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

      {/* 6-Hub Selector Matrix */}
      <section className="term-panel" aria-labelledby="hub-matrix-heading">
        <div className="term-panel-head">
          <h2 id="hub-matrix-heading" className="term-panel-title">
            6-Hub Wholesale Allocation Matrix
          </h2>
          <div className="term-actions-row">
            <button
              type="button"
              className={`term-btn ${selectedHub === "ALL" ? "term-btn-active" : ""}`}
              onClick={() => setSelectedHub("ALL")}
            >
              All 6 Hubs
            </button>
            {SIX_HUB_NETWORK.map((hub) => (
              <button
                key={hub.code}
                type="button"
                className={`term-btn ${selectedHub === hub.code ? "term-btn-active" : ""}`}
                onClick={() => setSelectedHub(hub.code)}
              >
                {hub.code}
              </button>
            ))}
          </div>
        </div>
        <div className="term-grid-6">
          {data.hubCapacities.map((cap) => (
            <div key={cap.hub} className="term-kpi-cell">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="term-badge">{cap.hub}</span>
                <span className="term-mono" style={{ fontSize: 10, color: "var(--term-text-dim)" }}>
                  {cap.warehouseCode}
                </span>
              </div>
              <span className="term-kpi-value" style={{ fontSize: 16, marginBlockStart: 4 }}>
                {formatInteger(cap.availableCases)} cases
              </span>
              <span className="term-kpi-sub">
                {formatInteger(cap.availablePallets)} pallets · {formatInteger(cap.activeSkus)} SKUs
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Bulk/Batch/Pallet Desk + ACH-Only Checkout */}
      <div className="term-split-2">
        <section className="term-panel" aria-labelledby="bulk-desk-heading">
          <div className="term-panel-head">
            <h2 id="bulk-desk-heading" className="term-panel-title">
              Bulk / Batch / Pallet Desk · Tiered Wholesale Pricing
            </h2>
            <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
              Hub Filter: {selectedHub}
            </span>
          </div>
          <div
            className="term-table-wrap"
            tabIndex={0}
            role="region"
            aria-labelledby="bulk-desk-heading"
          >
            <table className="term-table">
              <caption>Tiered case and pallet wholesale offers across 6 hubs</caption>
              <thead>
                <tr>
                  <th scope="col">SKU / Caliber</th>
                  <th scope="col">Hub</th>
                  <th scope="col" className="term-num">
                    Case (1+)
                  </th>
                  <th scope="col" className="term-num">
                    Half-Pallet (25+)
                  </th>
                  <th scope="col" className="term-num">
                    Full Pallet (50+)
                  </th>
                  <th scope="col" className="term-num">
                    Wholesale CPR
                  </th>
                  <th scope="col" className="term-num">
                    Avail Cases
                  </th>
                  <th scope="col">Stage ACH Order</th>
                </tr>
              </thead>
              <tbody>
                {filteredOffers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="term-empty-cell">
                      0 ACTIVE BULK/PALLET ALLOCATIONS FOR {selectedHub} HUB
                    </td>
                  </tr>
                ) : (
                  filteredOffers.map((offer) => (
                    <tr key={offer.id}>
                      <td>
                        <div className="term-mono" style={{ fontWeight: 600 }}>
                          {offer.mpn}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
                          {offer.manufacturer} · {offer.caliber} · {offer.roundsPerCase} rds/case
                        </div>
                      </td>
                      <td>
                        <span className="term-badge">{offer.hub}</span>
                      </td>
                      <td className="term-num">{formatUsdFromCents(offer.casePriceCents)}</td>
                      <td className="term-num">{formatUsdFromCents(offer.halfPalletCasePriceCents)}</td>
                      <td className="term-num" style={{ color: "var(--term-accent-strong)", fontWeight: 700 }}>
                        {formatUsdFromCents(offer.fullPalletCasePriceCents)}
                      </td>
                      <td className="term-num">{formatCprFromCents(offer.wholesaleCprCents)}</td>
                      <td className="term-num">{formatInteger(offer.availableCases)}</td>
                      <td>
                        <div className="term-actions-row">
                          <button
                            type="button"
                            className="term-btn"
                            onClick={() => handleStageBulk(offer, "CASE")}
                          >
                            Case
                          </button>
                          <button
                            type="button"
                            className="term-btn"
                            onClick={() => handleStageBulk(offer, "HALF_PALLET")}
                          >
                            ½ Pallet
                          </button>
                          <button
                            type="button"
                            className="term-btn term-btn-primary"
                            onClick={() => handleStageBulk(offer, "FULL_PALLET")}
                          >
                            Pallet
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* ACH / Bank Transfer ONLY Checkout */}
        <aside className="term-panel" aria-labelledby="dealer-ach-heading">
          <div className="term-panel-head">
            <h2 id="dealer-ach-heading" className="term-panel-title">
              Dealer Settlement · ACH / Bank Transfer Only
            </h2>
            <span className="term-badge term-badge-accent">ACH ONLY</span>
          </div>

          <form className="term-panel-body" onSubmit={handleSubmitAchOrder}>
            {stagedOrder ? (
              <div
                style={{
                  border: "1px solid var(--term-border-strong)",
                  padding: 10,
                  background: "var(--term-bg)",
                  marginBlockEnd: 10,
                }}
              >
                <div className="term-mono" style={{ fontWeight: 700 }}>
                  {stagedOrder.offer.mpn} · {stagedOrder.tier.replace("_", " ")}
                </div>
                <div style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
                  Hub {stagedOrder.offer.hub} · {formatUsdFromCents(stagedCasePriceCents)} / case
                </div>
                <div className="term-field" style={{ marginBlockStart: 8 }}>
                  <label htmlFor="dealer-order-cases" className="term-label">
                    Case Quantity
                  </label>
                  <input
                    id="dealer-order-cases"
                    type="number"
                    min={TIER_MIN_CASES[stagedOrder.tier]}
                    value={stagedOrder.cases}
                    onChange={(e) =>
                      setStagedOrder({
                        ...stagedOrder,
                        cases: Math.max(
                          TIER_MIN_CASES[stagedOrder.tier],
                          Math.round(Number(e.target.value) || TIER_MIN_CASES[stagedOrder.tier]),
                        ),
                      })
                    }
                    className="term-input"
                  />
                </div>
              </div>
            ) : (
              <div
                className="term-mono"
                style={{
                  padding: 10,
                  border: "1px solid var(--term-border)",
                  color: "var(--term-text-muted)",
                  fontSize: 11,
                  marginBlockEnd: 10,
                }}
              >
                Select Case, ½ Pallet, or Pallet from the Bulk Desk to stage an ACH settlement ticket.
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="term-field">
                <label htmlFor="ach-entity" className="term-label">
                  FFL Legal Entity Name
                </label>
                <input
                  id="ach-entity"
                  type="text"
                  placeholder="Registered FFL Business Name"
                  value={legalEntityName}
                  onChange={(e) => setLegalEntityName(e.target.value)}
                  className="term-input"
                />
              </div>

              <div className="term-field">
                <label htmlFor="ach-ffl" className="term-label">
                  FFL License Number
                </label>
                <input
                  id="ach-ffl"
                  type="text"
                  placeholder="X-XX-XXX-XX-XX-XXXXX"
                  value={fflReference}
                  onChange={(e) => setFflReference(e.target.value)}
                  className="term-input"
                />
              </div>

              <div className="term-field">
                <label htmlFor="ach-routing" className="term-label">
                  ABA Routing Number (9 Digits)
                </label>
                <input
                  id="ach-routing"
                  type="text"
                  inputMode="numeric"
                  maxLength={9}
                  placeholder="000000000"
                  value={routingNumber}
                  onChange={(e) => setRoutingNumber(e.target.value.replace(/\D/g, "").slice(0, 9))}
                  className="term-input"
                />
              </div>

              <div className="term-field">
                <label htmlFor="ach-acct" className="term-label">
                  Bank Account Last 4 Digits
                </label>
                <input
                  id="ach-acct"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="0000"
                  value={accountLast4}
                  onChange={(e) => setAccountLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  className="term-input"
                />
              </div>
            </div>

            <div
              style={{
                borderBlockStart: "1px solid var(--term-border)",
                marginBlockStart: 12,
                paddingBlockStart: 10,
                display: "flex",
                justifyContent: "space-between",
                fontWeight: 700,
              }}
            >
              <span className="term-label" style={{ color: "var(--term-text)" }}>
                ACH Settlement Total
              </span>
              <span className="term-num">{formatUsdFromCents(stagedTotalCents)}</span>
            </div>

            <div className="term-actions-row" style={{ marginBlockStart: 12, inlineSize: "100%" }}>
              <button
                type="submit"
                className="term-btn term-btn-primary"
                style={{ flex: 1 }}
                disabled={!stagedOrder || actions.submitting}
              >
                {actions.submitting ? "Submitting ACH..." : "Authorize ACH Transfer"}
              </button>
              {stagedOrder ? (
                <button
                  type="button"
                  className="term-btn"
                  onClick={() => setStagedOrder(null)}
                >
                  Clear
                </button>
              ) : null}
            </div>
          </form>
        </aside>
      </div>

      {/* Out-of-Stock Signal Board (dealer_buy_signals) */}
      <section className="term-panel" aria-labelledby="signal-board-heading">
        <div className="term-panel-head">
          <h2 id="signal-board-heading" className="term-panel-title">
            Out-of-Stock Signal Board · dealer_buy_signals
          </h2>
          <div className="term-actions-row">
            {(["ALL", "OPEN", "CLAIMED", "FULFILLED"] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`term-btn ${signalStatusFilter === st ? "term-btn-active" : ""}`}
                onClick={() => setSignalStatusFilter(st)}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div
          className="term-table-wrap"
          tabIndex={0}
          role="region"
          aria-labelledby="signal-board-heading"
        >
          <table className="term-table">
            <caption>Live feed of unfilled SKUs from dealer_buy_signals</caption>
            <thead>
              <tr>
                <th scope="col">Signal ID</th>
                <th scope="col">SKU / Caliber</th>
                <th scope="col" className="term-num">
                  Requested Boxes
                </th>
                <th scope="col">Target Hub</th>
                <th scope="col">Status</th>
                <th scope="col">Timestamp</th>
                <th scope="col">1-Click Fulfill</th>
              </tr>
            </thead>
            <tbody>
              {filteredSignals.length === 0 ? (
                <tr>
                  <td colSpan={7} className="term-empty-cell">
                    0 UNFILLED BUY SIGNALS IN QUEUE
                  </td>
                </tr>
              ) : (
                filteredSignals.map((sig) => (
                  <tr key={sig.id}>
                    <td className="term-mono">{sig.id}</td>
                    <td>
                      <div className="term-mono" style={{ fontWeight: 600 }}>
                        {sig.mpn}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
                        {sig.manufacturer} · {sig.caliber}
                      </div>
                    </td>
                    <td className="term-num">{formatInteger(sig.requestedBoxes)}</td>
                    <td>
                      <span className="term-badge">{sig.targetHub}</span>
                    </td>
                    <td>
                      <span
                        className={`term-badge ${
                          sig.status === "OPEN"
                            ? "term-badge-accent"
                            : sig.status === "FULFILLED"
                              ? "term-badge-ok"
                              : ""
                        }`}
                      >
                        {sig.status}
                      </span>
                    </td>
                    <td className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
                      {sig.createdAt}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="term-btn term-btn-primary"
                        disabled={sig.status !== "OPEN" || actions.submitting}
                        onClick={() => void handleClaimSignal(sig.id, sig.targetHub)}
                      >
                        Claim &amp; Fulfill
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dealer Consignments */}
      <section className="term-panel" aria-labelledby="consignments-heading">
        <div className="term-panel-head">
          <h2 id="consignments-heading" className="term-panel-title">
            Dealer Consignments · Vault-Verified Listings
          </h2>
          <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
            {formatInteger(data.consignments.length)} Active
          </span>
        </div>

        <form className="term-toolbar" onSubmit={handleSubmitConsignment}>
          <div className="term-field">
            <label htmlFor="consign-hub" className="term-label">
              Vault Hub
            </label>
            <select
              id="consign-hub"
              value={consignHub}
              onChange={(e) => setConsignHub(e.target.value as HubCode)}
              className="term-select"
            >
              {SIX_HUB_NETWORK.map((h) => (
                <option key={h.code} value={h.code}>
                  {h.code} · {h.name}
                </option>
              ))}
            </select>
          </div>
          <div className="term-field">
            <label htmlFor="consign-sku" className="term-label">
              Product ID / MPN
            </label>
            <input
              id="consign-sku"
              type="text"
              placeholder="SKU / MPN"
              value={consignProductId}
              onChange={(e) => setConsignProductId(e.target.value)}
              className="term-input"
            />
          </div>
          <div className="term-field">
            <label htmlFor="consign-lot" className="term-label">
              Vault Lot Ref
            </label>
            <input
              id="consign-lot"
              type="text"
              placeholder="LOT-REF"
              value={consignLotRef}
              onChange={(e) => setConsignLotRef(e.target.value)}
              className="term-input"
            />
          </div>
          <div className="term-field">
            <label htmlFor="consign-boxes" className="term-label">
              Sealed Boxes
            </label>
            <input
              id="consign-boxes"
              type="number"
              min={1}
              value={consignBoxes}
              onChange={(e) => setConsignBoxes(e.target.value)}
              className="term-input"
            />
          </div>
          <div className="term-field">
            <label htmlFor="consign-ask" className="term-label">
              Ask / Box (USD)
            </label>
            <input
              id="consign-ask"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              value={consignAskDollars}
              onChange={(e) => setConsignAskDollars(e.target.value)}
              className="term-input"
            />
          </div>
          <button type="submit" className="term-btn term-btn-primary" disabled={actions.submitting}>
            Submit Consignment
          </button>
        </form>

        <div
          className="term-table-wrap"
          tabIndex={0}
          role="region"
          aria-labelledby="consignments-heading"
        >
          <table className="term-table">
            <caption>Active dealer vault-verified consignments</caption>
            <thead>
              <tr>
                <th scope="col">Listing ID</th>
                <th scope="col">Hub</th>
                <th scope="col">SKU / Caliber</th>
                <th scope="col">Lot Ref</th>
                <th scope="col" className="term-num">
                  Boxes
                </th>
                <th scope="col" className="term-num">
                  Ask / Box
                </th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.consignments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="term-empty-cell">
                    0 VAULT-VERIFIED CONSIGNMENT LISTINGS
                  </td>
                </tr>
              ) : (
                data.consignments.map((c) => (
                  <tr key={c.id}>
                    <td className="term-mono">{c.id}</td>
                    <td>
                      <span className="term-badge">{c.hub}</span>
                    </td>
                    <td>
                      <span className="term-mono">{c.mpn}</span> · {c.caliber}
                    </td>
                    <td className="term-mono">{c.lotReference}</td>
                    <td className="term-num">{formatInteger(c.boxes)}</td>
                    <td className="term-num">{formatUsdFromCents(c.askUnitPriceCents)}</td>
                    <td>
                      <span className="term-badge">{c.status}</span>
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
