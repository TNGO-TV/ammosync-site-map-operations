"use client";

import { useState, type FormEvent } from "react";
import styles from "./vault-exchange.module.css";

export type ExchangeListing = {
  id: string;
  counterpartyLabel: "Your listing" | "Verified counterparty";
  productId: string;
  custodyLabel: string;
  privateTradeEligible: number | boolean;
  quantityListed: number;
  quantityAvailable: number;
  askUnitPriceCents: number;
  commissionBps: number;
  verificationStatus: "VAULT_VERIFIED";
  status: "ACTIVE" | "SOLD_OUT" | "PAUSED" | "CANCELLED";
  ownedByMe: number | boolean;
  manufacturer: string;
  productName: string;
  caliber: string;
  specification: string;
  packSize: number;
  mpn: string;
  indexPriceCents: number;
  createdAt: string;
};

export type ExchangeTrade = {
  id: string;
  listingId: string;
  productId: string;
  quantity: number;
  unitPriceCents: number;
  merchandiseSubtotalCents: number;
  commissionCents: number;
  paymentCostCents: number | null;
  taxCents: number | null;
  handlingCents: number | null;
  sellerProceedsCents: number | null;
  totalCents: number | null;
  runtimeMode?: "DEMO" | "PILOT" | "PRODUCTION";
  businessDate?: string;
  failureCode?: string | null;
  status: string;
  createdAt: string;
  participantRole: "BUYER" | "SELLER";
  counterpartyLabel: "Verified buyer" | "Verified seller";
  verificationState: "FUNDS_HELD_VERIFICATION_PENDING" | "SETTLED" | "FAILED_RELEASED" | "CANCELLED" | null;
  verificationOutcome: "PENDING" | "PASSED" | "FAILED" | null;
  exceptionOpen: boolean | number;
  stageLabel: string;
  timeline: Array<{
    sequence: number;
    eventType: string;
    state: string;
    summary: string;
    actorType: "MEMBER" | "OPERATIONS" | "SYSTEM";
    occurredAt: number;
  }>;
  receipts: Array<{
    audience: "BUYER" | "SELLER";
    receiptType: "PAYMENT_HOLD" | "SETTLEMENT" | "HOLD_RELEASE";
    receiptCode: string;
    status: "HELD" | "SETTLED" | "RELEASED";
    merchandiseSubtotalCents: number;
    commissionCents: number;
    sellerProceedsCents: number | null;
    buyerTotalCents: number | null;
    issuedAt: number;
  }>;
  manufacturer: string;
  productName: string;
  mpn: string;
};

export type DealerConsignment = {
  id: string;
  dealerDisplayName: string;
  productId: string;
  warehouseCode: string;
  stateCode: string;
  quantity: number;
  askUnitPriceCents: number;
  status: "SUBMITTED" | "LISTED" | "DECLINED" | "CANCELLED";
  operationsNote?: string | null;
  createdAt: string;
  updatedAt: string;
  manufacturer: string;
  productName: string;
  mpn: string;
  submittedByDisplayName?: string;
};

export type ExchangeModel = {
  pilotStateCode: string;
  eligible: boolean;
  commissionBps: number;
  custodyRule: string;
  realPaymentsEnabled: false;
  listings: ExchangeListing[];
  trades: ExchangeTrade[];
  consignments: DealerConsignment[];
  operationsConsignments: DealerConsignment[];
  operationsExceptions: Array<{
    tradeId: string;
    failureCode: string;
    safeSummary: string;
    detectedAt: number;
    quantity: number;
    manufacturer: string;
    productName: string;
    mpn: string;
  }>;
};

type ExchangeProduct = {
  id: string;
  manufacturer: string;
  productName: string;
  caliber: string;
  specification: string;
  mpn: string;
  market: { indexPriceCents: number };
};

type ExchangePosition = {
  productId: string;
  manufacturer: string;
  productName: string;
  mpn: string;
  sealedBoxes: number;
  reservedBoxes: number;
  exchangeReservedBoxes?: number;
  availableForBuybackBoxes: number;
  indexPriceCents: number;
};

type Tab = "browse" | "sell" | "dealer" | "activity";

export function VaultExchange({
  exchange,
  products,
  positions,
  operatorEnabled,
  audience,
  accountDisplayName,
  canTransact,
  busy,
  prefillProductId,
  onBuy,
  onCreateListing,
  onCancelListing,
  onSubmitConsignment,
  onApproveConsignment,
  onResolveException,
}: {
  exchange: ExchangeModel;
  products: ExchangeProduct[];
  positions: ExchangePosition[];
  operatorEnabled: boolean;
  audience: "CONSUMER" | "DEALER";
  accountDisplayName: string;
  canTransact: boolean;
  busy: string;
  prefillProductId?: string;
  onBuy: (listingId: string, quantity: number) => Promise<void>;
  onCreateListing: (productId: string, quantity: number, askUnitPriceCents: number) => Promise<void>;
  onCancelListing: (listingId: string) => Promise<void>;
  onSubmitConsignment: (productId: string, quantity: number, askUnitPriceCents: number) => Promise<void>;
  onApproveConsignment: (consignmentId: string) => Promise<void>;
  onResolveException: (tradeId: string) => Promise<void>;
}) {
  const initialPosition = positions.find((item) => item.productId === prefillProductId) ?? positions[0];
  const [tab, setTab] = useState<Tab>(prefillProductId && audience === "CONSUMER" ? "sell" : "browse");
  const publicListings = exchange.listings.filter((item) => item.status === "ACTIVE" && item.quantityAvailable > 0);
  const [selectedListingId, setSelectedListingId] = useState(
    publicListings.find((item) => Boolean(item.privateTradeEligible) && !Boolean(item.ownedByMe))?.id
      ?? publicListings.find((item) => !Boolean(item.ownedByMe))?.id
      ?? publicListings[0]?.id
      ?? "",
  );
  const [buyQuantity, setBuyQuantity] = useState(2);
  const [listProductId, setListProductId] = useState(initialPosition?.productId ?? "");
  const [listQuantity, setListQuantity] = useState(2);
  const [listPrice, setListPrice] = useState(initialPosition ? (initialPosition.indexPriceCents / 100).toFixed(2) : "");
  const dealerName = accountDisplayName;
  const [dealerProductId, setDealerProductId] = useState(products[0]?.id ?? "");
  const [dealerQuantity, setDealerQuantity] = useState(100);
  const [dealerPrice, setDealerPrice] = useState("");

  const selectedListing = publicListings.find((item) => item.id === selectedListingId)
    ?? publicListings.find((item) => !Boolean(item.ownedByMe))
    ?? publicListings[0];
  const merchandiseSubtotal = (selectedListing?.askUnitPriceCents ?? 0) * buyQuantity;
  const commission = Math.round(merchandiseSubtotal * exchange.commissionBps / 10_000);
  const sellerProceeds = merchandiseSubtotal - commission;
  const selectedPosition = positions.find((item) => item.productId === listProductId);
  const ownListings = exchange.listings.filter((item) => Boolean(item.ownedByMe));
  const activeListingsCount = publicListings.length;
  const verifiedBoxes = publicListings.reduce((sum, item) => sum + Number(item.quantityAvailable), 0);
  const marketValue = publicListings.reduce((sum, item) => sum + item.askUnitPriceCents * Number(item.quantityAvailable), 0);
  const completedTradeCount = exchange.trades.filter((trade) => trade.status === "ALLOCATED").length;
  const testSteps = [
    { label: "Eligible private listing available", done: publicListings.some((item) => Boolean(item.privateTradeEligible)) },
    { label: "3% merchandise-only commission locked", done: exchange.commissionBps === 300 },
    { label: "Automated verification recorded", done: exchange.trades.some((trade) => trade.verificationOutcome === "PASSED") },
    { label: "Bilateral private receipts issued", done: exchange.trades.some((trade) => trade.receipts.some((receipt) => receipt.receiptType === "SETTLEMENT")) },
  ];
  const tabs: Array<[Tab, string]> = [
    ["browse", "Browse"],
    ...(audience === "CONSUMER" ? [["sell", "Sell from vault"]] as Array<[Tab, string]> : []),
    ...(audience === "DEALER" ? [["dealer", "Dealer consignment"]] as Array<[Tab, string]> : []),
    ["activity", "My Exchange activity"],
  ];
  const visibleTab = tabs.some(([value]) => value === tab) ? tab : "browse";

  function dollarsToCents(value: string) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
  }

  async function submitMemberListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canTransact) return;
    const cents = dollarsToCents(listPrice);
    if (!listProductId || cents < 100 || listQuantity < 1) return;
    await onCreateListing(listProductId, listQuantity, cents);
  }

  async function submitDealerIntake(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canTransact || audience !== "DEALER") return;
    const cents = dollarsToCents(dealerPrice);
    if (dealerName.trim().length < 2 || !dealerProductId || cents < 100 || dealerQuantity < 1) return;
    await onSubmitConsignment(dealerProductId, dealerQuantity, cents);
  }

  return (
    <section className={styles.exchange} aria-labelledby="exchange-title">
      <header className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>TC-E2E-002 · custodial secondary market</p>
          <h1 id="exchange-title">The Vault Exchange.</h1>
          <p>Buy or sell exact-SKU ammunition already secured in controlled custody. AmmoSync automatically validates both sides; counterparties never meet or receive each other&apos;s identity.</p>
          <div className={styles.heroActions}>
            <button onClick={() => setTab("browse")}>Browse verified inventory <span>→</span></button>
            <button className={styles.secondaryAction} onClick={() => setTab(audience === "DEALER" ? "dealer" : "sell")}>{audience === "DEALER" ? "Submit dealer inventory" : "List from my vault"}</button>
          </div>
        </div>
        <aside className={styles.feeCard}>
          <span>AMMOSYNC COMMISSION</span>
          <strong>3%</strong>
          <p>Calculated only on the merchandise sale price. Payment processing, tax, inspection, storage, insurance, handling and delivery remain separate line items.</p>
          <footer><i /> Fixed in the transaction ledger at 300 basis points</footer>
        </aside>
      </header>

      <div className={styles.boundaryStrip}>
        <article><span>AZ</span><div><strong>Working pilot enabled</strong><p>Demo gating only; production requires verified customer eligibility and final legal sign-off.</p></div><b>ACTIVE</b></article>
        <article><span>✓</span><div><strong>Vault Verified only</strong><p>Factory-sealed units remain inside AmmoSync-controlled Arizona custody.</p></div><b>CONTROLLED</b></article>
        <article><span>CA</span><div><strong>Unapproved states disabled</strong><p>No listing, purchase or release path is exposed outside the configured pilot.</p></div><b>BLOCKED</b></article>
      </div>

      <section className={styles.metrics} aria-label="Exchange summary">
        <article><small>ACTIVE LISTINGS</small><strong>{activeListingsCount}</strong><span>Verified participant inventory</span></article>
        <article><small>VERIFIED BOXES</small><strong>{verifiedBoxes.toLocaleString("en-US")}</strong><span>Whole sealed units only</span></article>
        <article><small>LISTED VALUE</small><strong>{formatMoney(marketValue)}</strong><span>Merchandise asking value</span></article>
        <article><small>COMPLETED TEST TRADES</small><strong>{completedTradeCount}</strong><span>Allocated buyer records</span></article>
      </section>

      <nav className={styles.tabs} aria-label="Vault Exchange workflows">
        {tabs.map(([value, label]) => (
          <button key={value} className={visibleTab === value ? styles.activeTab : ""} onClick={() => setTab(value)}>{label}</button>
        ))}
      </nav>

      {visibleTab === "browse" && (
        <div className={styles.browseLayout}>
          <section className={styles.listingPanel}>
            <header className={styles.sectionHeader}><div><p className={styles.eyebrow}>Executable asks</p><h2>Vault Verified inventory</h2></div><span>{publicListings.length} available</span></header>
            <div className={styles.listingList}>
              {publicListings.map((listing) => {
                const selected = listing.id === selectedListing?.id;
                const priceDelta = listing.askUnitPriceCents - listing.indexPriceCents;
                return (
                  <button key={listing.id} className={selected ? styles.selectedListing : ""} onClick={() => setSelectedListingId(listing.id)}>
                    <span className={styles.verifyBadge}>✓ VAULT VERIFIED</span>
                    <div className={styles.listingIdentity}><small>{listing.manufacturer} · MPN {listing.mpn}</small><strong>{listing.productName}</strong><span>{listing.caliber} · {listing.specification}</span></div>
                    <div className={styles.listingSeller}><small>VERIFIED LISTING</small><strong>{listing.counterpartyLabel}</strong><span>{listing.custodyLabel}</span></div>
                    <div className={styles.listingQuantity}><small>AVAILABLE</small><strong>{Number(listing.quantityAvailable).toLocaleString("en-US")}</strong><span>sealed boxes</span></div>
                    <div className={styles.listingPrice}><small>ASK / BOX</small><strong>{formatMoney(listing.askUnitPriceCents)}</strong><span className={priceDelta <= 0 ? styles.positive : ""}>{priceDelta === 0 ? "At index" : `${formatMoney(Math.abs(priceDelta))} ${priceDelta < 0 ? "below" : "above"} index`}</span></div>
                  </button>
                );
              })}
            </div>
          </section>

          <aside className={styles.tradeTicket}>
            <header><div><p className={styles.eyebrow}>Server-snapshotted trade</p><h2>{selectedListing?.mpn ?? "Select a listing"}</h2></div><span>TEST</span></header>
            {selectedListing ? (
              <>
                <div className={styles.ticketProduct}><strong>{selectedListing.manufacturer} {selectedListing.productName}</strong><span>{selectedListing.counterpartyLabel} · {selectedListing.verificationStatus.replaceAll("_", " ")}</span></div>
                <label className={styles.quantityField}><span>Whole sealed boxes</span><div><button disabled={buyQuantity <= 1} onClick={() => setBuyQuantity((value) => Math.max(1, value - 1))}>−</button><strong>{buyQuantity}</strong><button disabled={buyQuantity >= Math.min(25, selectedListing.quantityAvailable)} onClick={() => setBuyQuantity((value) => Math.min(25, selectedListing.quantityAvailable, value + 1))}>+</button></div></label>
                <dl className={styles.feeLines}>
                  <div><dt>Merchandise subtotal</dt><dd>{formatMoney(merchandiseSubtotal)}</dd></div>
                  <div><dt>AmmoSync commission · 3%</dt><dd>{formatMoney(commission)}</dd></div>
                  <div><dt>Seller proceeds after commission</dt><dd>{formatMoney(sellerProceeds)}</dd></div>
                  <div><dt>Payment, tax, handling</dt><dd>Separate · $0 test</dd></div>
                </dl>
                <div className={styles.ticketTotal}><span>BUYER TEST TOTAL</span><strong>{formatMoney(merchandiseSubtotal)}</strong></div>
                <button className={styles.primaryAction} disabled={audience !== "CONSUMER" || !canTransact || Boolean(busy) || Boolean(selectedListing.ownedByMe) || !exchange.eligible} onClick={() => void onBuy(selectedListing.id, buyQuantity)}>
                  {audience !== "CONSUMER"
                    ? "Use Dealer Offers or Dealer Pool"
                    : Boolean(selectedListing.ownedByMe)
                    ? "You cannot buy your own listing"
                    : !exchange.eligible
                      ? "Exchange locked pending integrations"
                      : busy === `exchange-buy-${selectedListing.id}`
                        ? "Processing…"
                        : Boolean(selectedListing.privateTradeEligible)
                          ? "Start private trade"
                          : exchange.realPaymentsEnabled
                            ? "Submit verified purchase"
                            : "Simulate verified purchase"}<span>→</span>
                </button>
                <p className={styles.ticketNote}>AmmoSync automatically checks eligibility, listing availability, exact-lot custody and the simulated payment hold. No counterparty identity is disclosed. If a check cannot be confirmed, no ownership transfer occurs.</p>
              </>
            ) : <p className={styles.emptyState}>No active listing is available for this test account.</p>}
          </aside>
        </div>
      )}

      {visibleTab === "sell" && audience === "CONSUMER" && (
        <div className={styles.formWorkspace}>
          <form className={styles.workflowForm} onSubmit={(event) => void submitMemberListing(event)}>
            <header><p className={styles.eyebrow}>Customer inventory</p><h2>List from your vault</h2><p>Only unreserved whole boxes in Four Peaks custody can be listed. An active listing immediately reserves the quantity from buyback use.</p></header>
            <label><span>Stored exact SKU</span><select value={listProductId} onChange={(event) => { const id = event.target.value; setListProductId(id); const position = positions.find((item) => item.productId === id); if (position) setListPrice((position.indexPriceCents / 100).toFixed(2)); }}>
              {positions.map((position) => <option value={position.productId} key={position.productId}>{position.manufacturer} {position.mpn} · {position.availableForBuybackBoxes} available</option>)}
            </select></label>
            <div className={styles.twoFields}><label><span>Sealed boxes</span><input type="number" min="1" max={selectedPosition?.availableForBuybackBoxes ?? 1} value={listQuantity} onChange={(event) => setListQuantity(Number(event.target.value))} /></label><label><span>Ask per box · USD</span><input inputMode="decimal" value={listPrice} placeholder="14.46" onChange={(event) => setListPrice(event.target.value)} /></label></div>
            {selectedPosition && <div className={styles.availabilityCard}><span>{selectedPosition.availableForBuybackBoxes}</span><p><strong>boxes available to list</strong>{selectedPosition.exchangeReservedBoxes ?? 0} already on Exchange · {selectedPosition.reservedBoxes} total reserved</p></div>}
            <div className={styles.ruleBox}><b>3% seller commission</b><p>At {listPrice || "$0.00"} per box, AmmoSync records {formatMoney(Math.round(dollarsToCents(listPrice) * listQuantity * .03))}. All external transaction and fulfilment costs remain separate.</p></div>
            <button className={styles.primaryAction} type="submit" disabled={!canTransact || Boolean(busy) || !selectedPosition || listQuantity < 1 || listQuantity > selectedPosition.availableForBuybackBoxes || dollarsToCents(listPrice) < 100}>{busy.startsWith("exchange-list") ? "Creating listing…" : "Create Vault Verified listing"}<span>→</span></button>
          </form>
          <section className={styles.myListings}>
            <header className={styles.sectionHeader}><div><p className={styles.eyebrow}>Reserved inventory</p><h2>My listings</h2></div><span>{ownListings.length} records</span></header>
            {ownListings.length === 0 ? <p className={styles.emptyState}>No member inventory is listed yet.</p> : ownListings.map((listing) => (
              <article key={listing.id}><div><span>{listing.status}</span><strong>{listing.manufacturer} {listing.mpn}</strong><p>{listing.quantityAvailable} of {listing.quantityListed} boxes available · {formatMoney(listing.askUnitPriceCents)} each</p></div>{listing.status === "ACTIVE" && <button disabled={Boolean(busy)} onClick={() => void onCancelListing(listing.id)}>Cancel & release</button>}</article>
            ))}
          </section>
        </div>
      )}

      {visibleTab === "dealer" && audience === "DEALER" && (
        <div className={styles.formWorkspace}>
          <form className={styles.workflowForm} onSubmit={(event) => void submitDealerIntake(event)}>
            <header><p className={styles.eyebrow}>Dealer liquidity channel</p><h2>Submit consignment inventory</h2><p>Slow-moving stock is submitted first. It does not become tradeable until Four Peaks receives, inspects and records the sealed inventory.</p></header>
            <label><span>Verified dealer account</span><input value={dealerName} readOnly /></label>
            <label><span>Exact SKU</span><select value={dealerProductId} onChange={(event) => setDealerProductId(event.target.value)}>{products.map((product) => <option value={product.id} key={product.id}>{product.manufacturer} {product.mpn} · {product.caliber}</option>)}</select></label>
            <div className={styles.twoFields}><label><span>Sealed boxes</span><input type="number" min="1" max="100000" value={dealerQuantity} onChange={(event) => setDealerQuantity(Number(event.target.value))} /></label><label><span>Ask per box · USD</span><input inputMode="decimal" value={dealerPrice} placeholder="13.25" onChange={(event) => setDealerPrice(event.target.value)} /></label></div>
            <div className={styles.ruleBox}><b>Receipt before listing</b><p>Submission creates an operations intake record only. The Vault Verified badge is withheld until inspection is confirmed.</p></div>
            <button className={styles.primaryAction} type="submit" disabled={!canTransact || Boolean(busy) || dealerName.trim().length < 2 || dealerQuantity < 1 || dollarsToCents(dealerPrice) < 100}>{busy === "exchange-consignment" ? "Submitting…" : canTransact ? "Submit dealer intake" : "Read-only dealer preview"}<span>→</span></button>
          </form>
          <section className={styles.myListings}>
            <header className={styles.sectionHeader}><div><p className={styles.eyebrow}>Consignment trail</p><h2>Submitted inventory</h2></div><span>{exchange.consignments.length} records</span></header>
            {exchange.consignments.length === 0 ? <p className={styles.emptyState}>No dealer intake has been submitted by this test account.</p> : exchange.consignments.map((item) => (
              <article key={item.id}><div><span>{item.status}</span><strong>{item.dealerDisplayName} · {item.manufacturer} {item.mpn}</strong><p>{item.quantity} boxes · {formatMoney(item.askUnitPriceCents)} each</p></div></article>
            ))}
          </section>
        </div>
      )}

      {visibleTab === "activity" && (
        <div className={styles.activityWorkspace}>
          <section>
            <header className={styles.sectionHeader}><div><p className={styles.eyebrow}>Persistent test ledger</p><h2>Trade activity</h2></div><span>{exchange.trades.length} records</span></header>
            {exchange.trades.length === 0 ? <p className={styles.emptyState}>Complete a verified purchase or private member trade to create the first Exchange record.</p> : exchange.trades.map((trade) => {
              const latestReceipt = trade.receipts.at(-1);
              const perspective = trade.participantRole === "BUYER" ? "Bought from" : "Sold to";
              const perspectiveAmount = trade.participantRole === "BUYER"
                ? trade.totalCents
                : trade.sellerProceedsCents;
              return (
                <article className={styles.tradeRecord} key={trade.id}>
                  <span>{trade.stageLabel}</span>
                  <div>
                    <strong>{trade.manufacturer} {trade.mpn}</strong>
                    <p>{perspective} {trade.counterpartyLabel} · {trade.quantity} sealed boxes · {formatMoney(trade.merchandiseSubtotalCents)} merchandise</p>
                  </div>
                  <dl>
                    <div><dt>{trade.participantRole === "BUYER" ? "Buyer total" : "Seller proceeds"}</dt><dd>{perspectiveAmount === null ? "Pending" : formatMoney(perspectiveAmount)}</dd></div>
                    <div><dt>Commission</dt><dd>{formatMoney(trade.commissionCents)}</dd></div>
                    <div><dt>Private receipt</dt><dd>{latestReceipt?.receiptCode ?? "Generating"}</dd></div>
                  </dl>
                </article>
              );
            })}
          </section>
          <aside className={styles.testCard}><p className={styles.eyebrow}>TC-E2E-002</p><h2>Private trade safeguard test</h2><p>One guided path proves neutral matching, automatic server validation, the exact 3% calculation, separate receipts and custody allocation without counterparty contact.</p><ol>{testSteps.map((step) => <li className={step.done ? styles.done : ""} key={step.label}><i>{step.done ? "✓" : "•"}</i><span>{step.label}</span></li>)}</ol><button disabled={!publicListings.some((item) => Boolean(item.privateTradeEligible))} onClick={() => { setTab("browse"); const fixture = publicListings.find((item) => Boolean(item.privateTradeEligible) && !Boolean(item.ownedByMe)); if (fixture) setSelectedListingId(fixture.id); setBuyQuantity(2); }}>Open verified private listing <span>→</span></button></aside>
        </div>
      )}

      {visibleTab === "activity" && operatorEnabled && exchange.operationsExceptions.length > 0 && (
        <section className={styles.operationsQueue}>
          <header className={styles.sectionHeader}><div><p className={styles.eyebrow}>Exception-only Operations queue</p><h2>System-recorded safeguards</h2><p>Ordinary member trades settle automatically. Only a failed automated check appears here; this is not an approval queue.</p></div><span>{exchange.operationsExceptions.length} exceptions</span></header>
          {exchange.operationsExceptions.map((item) => {
            const requiresCustodyDisposition = item.failureCode === "VERIFIED_LOT_COVERAGE_REQUIRED";
            return (
              <article key={item.tradeId}>
                <div>
                  <span>{item.failureCode}</span>
                  <strong>{item.manufacturer} {item.mpn}</strong>
                  <p>{item.quantity} sealed boxes · {item.safeSummary}</p>
                  {requiresCustodyDisposition && <p>Inventory remains isolated. Record a custody disposition before any listing can be restored.</p>}
                </div>
                <button
                  disabled={Boolean(busy) || requiresCustodyDisposition}
                  onClick={() => void onResolveException(item.tradeId)}
                >
                  {requiresCustodyDisposition
                    ? "Custody disposition required"
                    : busy === `exchange-exception-${item.tradeId}`
                      ? "Resolving…"
                      : "Release hold safely"}
                  <span>→</span>
                </button>
              </article>
            );
          })}
        </section>
      )}

      {visibleTab === "dealer" && operatorEnabled && exchange.operationsConsignments.length > 0 && (
        <section className={styles.operationsQueue}>
          <header className={styles.sectionHeader}><div><p className={styles.eyebrow}>Dealer consignment intake only</p><h2>Dealer inventory awaiting inspection</h2><p>Ordinary member trades are automated. Operations handles only exceptions and this separate physical dealer-intake workflow.</p></div><span>{exchange.operationsConsignments.length} pending</span></header>
          {exchange.operationsConsignments.map((item) => (
            <article key={item.id}><div><span>INSPECTION REQUIRED</span><strong>{item.dealerDisplayName} · {item.manufacturer} {item.mpn}</strong><p>{item.quantity} sealed boxes · {formatMoney(item.askUnitPriceCents)} ask · submitted by {item.submittedByDisplayName || "test member"}</p></div><button disabled={Boolean(busy)} onClick={() => void onApproveConsignment(item.id)}>{busy === `exchange-approve-${item.id}` ? "Recording…" : "Confirm receipt & list"}<span>→</span></button></article>
          ))}
        </section>
      )}
    </section>
  );
}

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
function formatMoney(cents: number) {
  return money.format(Number(cents || 0) / 100);
}
