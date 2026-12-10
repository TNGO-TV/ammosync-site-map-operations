"use client";

import { useMemo, useState } from "react";
import { TerminalShell } from "@/app/_terminal/TerminalShell";
import {
  formatCprFromCents,
  formatInteger,
  formatUsdFromCents,
  useClientActions,
  useClientPortalData,
  type ClientCheckoutMethod,
  type ClientFulfillmentAction,
  type ClientOrderDraft,
  type ClientSkuOffer,
  type ClientVaultLot,
} from "@/lib/api-client";

type SortKey =
  | "trueLandedCprCents"
  | "spotPriceCents"
  | "caliber"
  | "grain"
  | "availableBoxes"
  | "transitDays";

type SortDir = "ascending" | "descending";

const CALIBER_OPTIONS = [
  "ALL",
  "9mm",
  "5.56 NATO",
  ".223 Rem",
  "7.62x39",
  ".308 Win",
  ".45 ACP",
  "12 Gauge",
  ".22 LR",
] as const;

const CASING_OPTIONS = ["ALL", "Brass", "Steel", "Aluminum", "Nickel"] as const;

const PAYMENT_OPTIONS: ReadonlyArray<{
  id: ClientCheckoutMethod;
  label: string;
  detail: string;
}> = [
  {
    id: "CARD_2A_GATEWAY",
    label: "2A-Friendly Card Processor",
    detail: "Firearms-compliant merchant gateway (Visa / Mastercard / Discover)",
  },
  {
    id: "ECHECK_ACH",
    label: "eCheck / ACH Debit",
    detail: "Direct bank settlement · Zero card surcharge",
  },
  {
    id: "AMMOSYNC_CREDIT",
    label: "AMMOSYNC_CREDIT",
    detail: "Instant vault & trade ledger balance",
  },
];

export function ClientPortalView() {
  const [buyerZip, setBuyerZip] = useState("");
  const [caliberFilter, setCaliberFilter] = useState<string>("ALL");
  const [grainFilter, setGrainFilter] = useState<string>("");
  const [casingFilter, setCasingFilter] = useState<string>("ALL");
  const [sortKey, setSortKey] = useState<SortKey>("trueLandedCprCents");
  const [sortDir, setSortDir] = useState<SortDir>("ascending");
  const [sortAnnouncement, setSortAnnouncement] = useState("");

  const [orderDraft, setOrderDraft] = useState<ClientOrderDraft | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<ClientCheckoutMethod>("CARD_2A_GATEWAY");
  const [exchangeDraft, setExchangeDraft] = useState<{
    lot: ClientVaultLot;
    boxes: number;
    askPriceDollars: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const { data, loading, error, refresh } = useClientPortalData(buyerZip);
  const actions = useClientActions();

  const filteredSkus = useMemo(() => {
    const grainNum = grainFilter.trim().length > 0 ? Number(grainFilter.trim()) : null;
    const rows = data.skus.filter((sku) => {
      if (caliberFilter !== "ALL" && sku.caliber.toLowerCase() !== caliberFilter.toLowerCase()) {
        return false;
      }
      if (casingFilter !== "ALL" && sku.casing.toLowerCase() !== casingFilter.toLowerCase()) {
        return false;
      }
      if (grainNum !== null && Number.isFinite(grainNum) && sku.grain !== grainNum) {
        return false;
      }
      return true;
    });

    const factor = sortDir === "ascending" ? 1 : -1;
    const collator = new Intl.Collator("en-US", { numeric: true, sensitivity: "base" });
    return [...rows].sort((a, b) => {
      if (sortKey === "caliber") {
        return factor * collator.compare(a.caliber, b.caliber);
      }
      return factor * (a[sortKey] - b[sortKey]);
    });
  }, [data.skus, caliberFilter, grainFilter, casingFilter, sortKey, sortDir]);

  const handleSort = (key: SortKey, label: string) => {
    const nextDir: SortDir =
      sortKey === key && sortDir === "ascending" ? "descending" : "ascending";
    setSortKey(key);
    setSortDir(nextDir);
    setSortAnnouncement(`Sorted by ${label}, ${nextDir}, ${filteredSkus.length} rows`);
  };

  const bestLandedCpr = useMemo(() => {
    if (filteredSkus.length === 0) return 0;
    return Math.min(...filteredSkus.map((s) => s.trueLandedCprCents));
  }, [filteredSkus]);

  const vaultSummary = useMemo(() => {
    let boxes = 0;
    let rounds = 0;
    let markValueCents = 0;
    for (const lot of data.vaultLots) {
      boxes += lot.sealedBoxes;
      rounds += lot.sealedBoxes * lot.roundsPerBox;
      markValueCents += lot.sealedBoxes * lot.markPriceCents;
    }
    return { boxes, rounds, markValueCents };
  }, [data.vaultLots]);

  const stageAction = (sku: ClientSkuOffer, action: ClientFulfillmentAction) => {
    setFeedback(null);
    setOrderDraft({
      sku,
      action,
      boxes: sku.minBoxes,
      buyerZip,
      paymentMethod,
    });
  };

  const handleExecuteCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderDraft) return;
    const result = await actions.submitOrder({
      accountId: data.accountId,
      sku: orderDraft.sku,
      boxes: orderDraft.boxes,
      action: orderDraft.action,
      paymentMethod,
      buyerZip,
    });
    setFeedback({ ok: result.ok, text: result.message });
    if (result.ok) {
      setOrderDraft(null);
      await refresh();
    }
  };

  const handleVaultShip = async (lot: ClientVaultLot) => {
    const available = Math.max(0, lot.sealedBoxes - lot.reservedBoxes);
    const result = await actions.shipFromVault({
      accountId: data.accountId,
      lot,
      boxes: Math.max(1, available),
    });
    setFeedback({ ok: result.ok, text: result.message });
    if (result.ok) await refresh();
  };

  const handleVaultBuyback = async (lot: ClientVaultLot) => {
    const available = Math.max(0, lot.sealedBoxes - lot.reservedBoxes);
    const result = await actions.requestBuybackQuote({
      accountId: data.accountId,
      lot,
      boxes: Math.max(1, available),
    });
    setFeedback({ ok: result.ok, text: result.message });
    if (result.ok) await refresh();
  };

  const handleConfirmExchangeListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exchangeDraft) return;
    const askCents = Math.round(Number(exchangeDraft.askPriceDollars) * 100);
    if (!Number.isFinite(askCents) || askCents <= 0) {
      setFeedback({ ok: false, text: "Enter a valid positive ask price per box." });
      return;
    }
    const result = await actions.listVaultOnExchange({
      accountId: data.accountId,
      lot: exchangeDraft.lot,
      boxes: exchangeDraft.boxes,
      askUnitPriceCents: askCents,
    });
    setFeedback({ ok: result.ok, text: result.message });
    if (result.ok) {
      setExchangeDraft(null);
      await refresh();
    }
  };

  const ticketSubtotalCents = orderDraft
    ? orderDraft.sku.spotPriceCents * orderDraft.boxes
    : 0;
  const ticketFreightCents =
    orderDraft && orderDraft.action === "SHIP"
      ? orderDraft.sku.freightEstimateCents * orderDraft.boxes
      : 0;
  const ticketTotalCents = ticketSubtotalCents + ticketFreightCents;

  return (
    <TerminalShell activeRoute="/client" statusBadge="CLIENT DESK">
      <div className="term-title-bar">
        <div>
          <h1 className="term-h1">Client Trading Desk &amp; Vault</h1>
          <p className="term-subtitle">
            Live SKU book sorted by True Landed CPR · 1-click Ship / Store / Trade execution
          </p>
        </div>
        <div className="term-actions-row">
          <button
            type="button"
            className="term-btn"
            onClick={() => void refresh()}
            disabled={loading}
          >
            {loading ? "Syncing..." : "Refresh Feed"}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="term-kpi-strip" aria-label="Client summary metrics">
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Active SKUs</span>
          <span className="term-kpi-value">{formatInteger(filteredSkus.length)}</span>
          <span className="term-kpi-sub">Live book matches</span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">Best True Landed CPR</span>
          <span className="term-kpi-value">
            {bestLandedCpr > 0 ? formatCprFromCents(bestLandedCpr) : "—"}
          </span>
          <span className="term-kpi-sub">
            {buyerZip.length === 5 ? `ZIP ${buyerZip}` : "Enter ZIP for freight"}
          </span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">My Vault Custody</span>
          <span className="term-kpi-value">{formatInteger(vaultSummary.boxes)}</span>
          <span className="term-kpi-sub">
            {formatInteger(vaultSummary.rounds)} rds · {formatUsdFromCents(vaultSummary.markValueCents)}
          </span>
        </div>
        <div className="term-kpi-cell">
          <span className="term-kpi-label">AMMOSYNC_CREDIT</span>
          <span className="term-kpi-value">{formatUsdFromCents(data.creditBalanceCents)}</span>
          <span className="term-kpi-sub">Available settlement credit</span>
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

      {/* Above the fold: Live SKU Trading Table + Checkout Ticket */}
      <div className="term-split-2">
        <section className="term-panel" aria-labelledby="sku-table-heading">
          <div className="term-panel-head">
            <h2 id="sku-table-heading" className="term-panel-title">
              Live SKU Trading Table · Sorted by True Landed CPR
            </h2>
            <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
              {formatInteger(filteredSkus.length)} SKUs
            </span>
          </div>

          <div className="term-toolbar" role="search" aria-label="Filter SKU table">
            <div className="term-field">
              <label htmlFor="client-buyer-zip" className="term-label">
                Buyer ZIP
              </label>
              <input
                id="client-buyer-zip"
                type="text"
                inputMode="numeric"
                maxLength={5}
                placeholder="85001"
                value={buyerZip}
                onChange={(e) => setBuyerZip(e.target.value.replace(/\D/g, "").slice(0, 5))}
                className="term-input"
              />
            </div>

            <div className="term-field">
              <label htmlFor="client-caliber-filter" className="term-label">
                Caliber
              </label>
              <select
                id="client-caliber-filter"
                value={caliberFilter}
                onChange={(e) => setCaliberFilter(e.target.value)}
                className="term-select"
              >
                {CALIBER_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === "ALL" ? "All Calibers" : opt}
                  </option>
                ))}
              </select>
            </div>

            <div className="term-field">
              <label htmlFor="client-grain-filter" className="term-label">
                Grain (gr)
              </label>
              <input
                id="client-grain-filter"
                type="text"
                inputMode="numeric"
                placeholder="Any"
                value={grainFilter}
                onChange={(e) => setGrainFilter(e.target.value.replace(/\D/g, "").slice(0, 4))}
                className="term-input"
              />
            </div>

            <div className="term-field">
              <label htmlFor="client-casing-filter" className="term-label">
                Casing
              </label>
              <select
                id="client-casing-filter"
                value={casingFilter}
                onChange={(e) => setCasingFilter(e.target.value)}
                className="term-select"
              >
                {CASING_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === "ALL" ? "All Casings" : opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            className="term-table-wrap"
            tabIndex={0}
            role="region"
            aria-labelledby="sku-table-heading"
          >
            <table className="term-table">
              <caption>Live ammunition SKUs sorted by True Landed CPR</caption>
              <thead>
                <tr>
                  <th scope="col">SKU / MPN</th>
                  <th
                    scope="col"
                    aria-sort={sortKey === "caliber" ? sortDir : undefined}
                  >
                    <button
                      type="button"
                      className="term-sort-btn"
                      onClick={() => handleSort("caliber", "Caliber")}
                    >
                      Caliber <span className="term-sort-indicator" aria-hidden="true" />
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortKey === "grain" ? sortDir : undefined}
                  >
                    <button
                      type="button"
                      className="term-sort-btn"
                      onClick={() => handleSort("grain", "Grain")}
                    >
                      Grain / Case <span className="term-sort-indicator" aria-hidden="true" />
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortKey === "spotPriceCents" ? sortDir : undefined}
                  >
                    <button
                      type="button"
                      className="term-sort-btn"
                      onClick={() => handleSort("spotPriceCents", "Spot per Box")}
                    >
                      Spot / Box <span className="term-sort-indicator" aria-hidden="true" />
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortKey === "trueLandedCprCents" ? sortDir : undefined}
                  >
                    <button
                      type="button"
                      className="term-sort-btn"
                      onClick={() => handleSort("trueLandedCprCents", "True Landed CPR")}
                    >
                      True Landed CPR <span className="term-sort-indicator" aria-hidden="true" />
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortKey === "transitDays" ? sortDir : undefined}
                  >
                    <button
                      type="button"
                      className="term-sort-btn"
                      onClick={() => handleSort("transitDays", "Optimal Hub & Transit")}
                    >
                      Optimal Hub / Transit <span className="term-sort-indicator" aria-hidden="true" />
                    </button>
                  </th>
                  <th
                    scope="col"
                    aria-sort={sortKey === "availableBoxes" ? sortDir : undefined}
                  >
                    <button
                      type="button"
                      className="term-sort-btn"
                      onClick={() => handleSort("availableBoxes", "Available Boxes")}
                    >
                      Avail <span className="term-sort-indicator" aria-hidden="true" />
                    </button>
                  </th>
                  <th scope="col">1-Click Execute</th>
                </tr>
              </thead>
              <tbody>
                {filteredSkus.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="term-empty-cell">
                      {loading
                        ? "LOADING LIVE SKU BOOK..."
                        : "0 LIVE SKU OFFERS — AWAITING EXCHANGE PRICING FEED"}
                    </td>
                  </tr>
                ) : (
                  filteredSkus.map((sku) => (
                    <tr key={sku.id}>
                      <td>
                        <div className="term-mono" style={{ fontWeight: 600 }}>
                          {sku.mpn}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
                          {sku.manufacturer} · {sku.roundsPerBox} rds/box
                        </div>
                      </td>
                      <td className="term-mono">{sku.caliber}</td>
                      <td className="term-mono">
                        {sku.grain > 0 ? `${sku.grain}gr` : "—"} · {sku.casing}
                      </td>
                      <td className="term-num">{formatUsdFromCents(sku.spotPriceCents)}</td>
                      <td className="term-num" style={{ color: "var(--term-accent-strong)", fontWeight: 700 }}>
                        {formatCprFromCents(sku.trueLandedCprCents)}
                      </td>
                      <td className="term-mono">
                        <span className="term-badge">{sku.optimalHub}</span>{" "}
                        <span>{sku.transitDays > 0 ? `${sku.transitDays}d` : "—"}</span>
                      </td>
                      <td className="term-num">{formatInteger(sku.availableBoxes)}</td>
                      <td>
                        <div className="term-actions-row">
                          <button
                            type="button"
                            className="term-btn term-btn-primary"
                            onClick={() => stageAction(sku, "SHIP")}
                          >
                            Ship
                          </button>
                          <button
                            type="button"
                            className="term-btn"
                            onClick={() => stageAction(sku, "STORE")}
                          >
                            Store
                          </button>
                          <button
                            type="button"
                            className="term-btn"
                            onClick={() => stageAction(sku, "TRADE")}
                          >
                            Trade
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div role="status" className="term-sr-only">
            {sortAnnouncement}
          </div>
        </section>

        {/* Checkout Execution Ticket */}
        <aside className="term-panel" aria-labelledby="client-checkout-heading">
          <div className="term-panel-head">
            <h2 id="client-checkout-heading" className="term-panel-title">
              Checkout · 2A Payment &amp; Credit
            </h2>
            <span className="term-badge">2A COMPLIANT</span>
          </div>

          <form className="term-panel-body" onSubmit={handleExecuteCheckout}>
            {orderDraft ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div
                  style={{
                    border: "1px solid var(--term-border-strong)",
                    padding: 10,
                    background: "var(--term-bg)",
                  }}
                >
                  <div className="term-mono" style={{ fontWeight: 700 }}>
                    {orderDraft.sku.mpn} · {orderDraft.action}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--term-text-muted)", marginBlockStart: 2 }}>
                    {orderDraft.sku.caliber} · Hub {orderDraft.sku.optimalHub} ·{" "}
                    {formatCprFromCents(orderDraft.sku.trueLandedCprCents)} CPR
                  </div>
                </div>

                <div className="term-field">
                  <label htmlFor="checkout-boxes" className="term-label">
                    Quantity (Sealed Boxes)
                  </label>
                  <input
                    id="checkout-boxes"
                    type="number"
                    min={orderDraft.sku.minBoxes}
                    max={Math.max(orderDraft.sku.minBoxes, orderDraft.sku.maxBoxes)}
                    value={orderDraft.boxes}
                    onChange={(e) =>
                      setOrderDraft({
                        ...orderDraft,
                        boxes: Math.max(1, Math.round(Number(e.target.value) || 1)),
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
                  padding: 12,
                  border: "1px solid var(--term-border)",
                  color: "var(--term-text-muted)",
                  fontSize: 11,
                  marginBlockEnd: 12,
                }}
              >
                Select Ship, Store, or Trade on any live SKU row to stage an execution ticket.
              </div>
            )}

            <fieldset
              style={{
                border: 0,
                padding: 0,
                margin: "12px 0",
              }}
            >
              <legend className="term-label" style={{ marginBlockEnd: 6 }}>
                Settlement Method
              </legend>
              <div className="term-method-group">
                {PAYMENT_OPTIONS.map((opt) => (
                  <label
                    key={opt.id}
                    className="term-method-option"
                    data-selected={paymentMethod === opt.id ? "true" : "false"}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input
                        type="radio"
                        name="client-payment-method"
                        value={opt.id}
                        checked={paymentMethod === opt.id}
                        onChange={() => setPaymentMethod(opt.id)}
                      />
                      <span>
                        <strong className="term-mono" style={{ display: "block", fontSize: 12 }}>
                          {opt.label}
                        </strong>
                        <span style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
                          {opt.detail}
                        </span>
                      </span>
                    </span>
                    {opt.id === "AMMOSYNC_CREDIT" ? (
                      <span className="term-mono" style={{ fontSize: 11 }}>
                        {formatUsdFromCents(data.creditBalanceCents)}
                      </span>
                    ) : null}
                  </label>
                ))}
              </div>
            </fieldset>

            <div
              style={{
                borderBlockStart: "1px solid var(--term-border)",
                paddingBlockStart: 10,
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span className="term-label">Subtotal</span>
                <span className="term-num">{formatUsdFromCents(ticketSubtotalCents)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span className="term-label">Hazmat Freight</span>
                <span className="term-num">{formatUsdFromCents(ticketFreightCents)}</span>
              </div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  paddingBlockStart: 6,
                  borderBlockStart: "1px solid var(--term-border)",
                  fontWeight: 700,
                }}
              >
                <span className="term-label" style={{ color: "var(--term-text)" }}>
                  Total Settlement
                </span>
                <span className="term-num">{formatUsdFromCents(ticketTotalCents)}</span>
              </div>
            </div>

            <div className="term-actions-row" style={{ marginBlockStart: 12, inlineSize: "100%" }}>
              <button
                type="submit"
                className="term-btn term-btn-primary"
                style={{ flex: 1 }}
                disabled={!orderDraft || actions.submitting}
              >
                {actions.submitting ? "Authorizing..." : "Authorize Order"}
              </button>
              {orderDraft ? (
                <button
                  type="button"
                  className="term-btn"
                  onClick={() => setOrderDraft(null)}
                >
                  Clear
                </button>
              ) : null}
            </div>
          </form>
        </aside>
      </div>

      {/* My Vault Section */}
      <section className="term-panel" aria-labelledby="my-vault-heading">
        <div className="term-panel-head">
          <h2 id="my-vault-heading" className="term-panel-title">
            My Vault · Stored Custody by Hub &amp; Lot
          </h2>
          <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
            {formatInteger(vaultSummary.boxes)} Boxes · {formatUsdFromCents(vaultSummary.markValueCents)}
          </span>
        </div>

        <div
          className="term-table-wrap"
          tabIndex={0}
          role="region"
          aria-labelledby="my-vault-heading"
        >
          <table className="term-table">
            <caption>Stored vault boxes by hub and lot</caption>
            <thead>
              <tr>
                <th scope="col">Hub</th>
                <th scope="col">Lot ID</th>
                <th scope="col">SKU / Caliber</th>
                <th scope="col" className="term-num">
                  Sealed Boxes
                </th>
                <th scope="col" className="term-num">
                  Available
                </th>
                <th scope="col" className="term-num">
                  Unit Cost
                </th>
                <th scope="col" className="term-num">
                  Mark Value
                </th>
                <th scope="col">Vault Actions</th>
              </tr>
            </thead>
            <tbody>
              {data.vaultLots.length === 0 ? (
                <tr>
                  <td colSpan={8} className="term-empty-cell">
                    0 STORED BOXES IN VAULT CUSTODY · $0.00 MARK VALUE
                  </td>
                </tr>
              ) : (
                data.vaultLots.map((lot) => {
                  const unreserved = Math.max(0, lot.sealedBoxes - lot.reservedBoxes);
                  return (
                    <tr key={lot.lotId}>
                      <td>
                        <span className="term-badge">{lot.hub}</span>
                      </td>
                      <td className="term-mono">{lot.lotId}</td>
                      <td>
                        <div className="term-mono" style={{ fontWeight: 600 }}>
                          {lot.mpn}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
                          {lot.caliber} · {lot.grain > 0 ? `${lot.grain}gr` : "—"} · {lot.casing}
                        </div>
                      </td>
                      <td className="term-num">{formatInteger(lot.sealedBoxes)}</td>
                      <td className="term-num">{formatInteger(unreserved)}</td>
                      <td className="term-num">{formatUsdFromCents(lot.unitCostCents)}</td>
                      <td className="term-num">
                        {formatUsdFromCents(lot.sealedBoxes * lot.markPriceCents)}
                      </td>
                      <td>
                        <div className="term-actions-row">
                          <button
                            type="button"
                            className="term-btn"
                            disabled={unreserved === 0 || actions.submitting}
                            onClick={() => void handleVaultShip(lot)}
                          >
                            Ship from Vault
                          </button>
                          <button
                            type="button"
                            className="term-btn"
                            disabled={unreserved === 0 || actions.submitting}
                            onClick={() =>
                              setExchangeDraft({
                                lot,
                                boxes: Math.max(1, unreserved),
                                askPriceDollars: ((lot.markPriceCents || lot.unitCostCents) / 100).toFixed(2),
                              })
                            }
                          >
                            List on Exchange
                          </button>
                          <button
                            type="button"
                            className="term-btn"
                            disabled={unreserved === 0 || actions.submitting}
                            onClick={() => void handleVaultBuyback(lot)}
                          >
                            Buyback Quote
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {exchangeDraft ? (
          <form
            className="term-toolbar"
            style={{ borderBlockStart: "1px solid var(--term-border-strong)", borderBlockEnd: 0 }}
            onSubmit={handleConfirmExchangeListing}
          >
            <div className="term-field">
              <span className="term-label">Exchange Listing Lot</span>
              <span className="term-mono">
                {exchangeDraft.lot.mpn} ({exchangeDraft.lot.hub})
              </span>
            </div>
            <div className="term-field">
              <label htmlFor="exchange-boxes" className="term-label">
                Boxes
              </label>
              <input
                id="exchange-boxes"
                type="number"
                min={1}
                max={Math.max(1, exchangeDraft.lot.sealedBoxes - exchangeDraft.lot.reservedBoxes)}
                value={exchangeDraft.boxes}
                onChange={(e) =>
                  setExchangeDraft({
                    ...exchangeDraft,
                    boxes: Math.max(1, Math.round(Number(e.target.value) || 1)),
                  })
                }
                className="term-input"
              />
            </div>
            <div className="term-field">
              <label htmlFor="exchange-ask" className="term-label">
                Ask / Box (USD)
              </label>
              <input
                id="exchange-ask"
                type="text"
                inputMode="decimal"
                value={exchangeDraft.askPriceDollars}
                onChange={(e) =>
                  setExchangeDraft({ ...exchangeDraft, askPriceDollars: e.target.value })
                }
                className="term-input"
              />
            </div>
            <div className="term-actions-row">
              <button type="submit" className="term-btn term-btn-primary" disabled={actions.submitting}>
                Post Exchange Ask
              </button>
              <button
                type="button"
                className="term-btn"
                onClick={() => setExchangeDraft(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : null}
      </section>
    </TerminalShell>
  );
}
