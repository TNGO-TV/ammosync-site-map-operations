"use client";

import "./globals.css";
import styles from "./customer-dashboard.module.css";

export type DashboardHotDeal = {
  id: string;
  brand: string;
  productLine: string;
  caliber: string;
  specification: string;
  packSize: number;
  sku: string;
  priceCents: number;
  marketPriceCents?: number;
  trendLabel: string;
  trendDirection?: "up" | "down" | "steady";
  inventoryLabel?: string;
};

export type DashboardActivity = {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  status?: string;
};

export type CustomerDashboardProps = {
  audience: "CONSUMER" | "DEALER";
  accountDisplayName: string;
  customerName: string;
  storedMarketCents: number;
  storeCreditCents: number;
  cashPendingCents: number;
  cashAvailableCents: number;
  activeBuybacks: number;
  hotDeals: DashboardHotDeal[];
  recentActivity: DashboardActivity[];
  onShop: () => void;
  onStored: () => void;
  onAccount: () => void;
  onActivity: () => void;
  onIntelligence: () => void;
  onHotDeal: (id: string) => void;
  onRange: () => void;
  onGroupBuy: () => void;
};

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

function money(cents: number) {
  return currency.format(cents / 100);
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || "there";
}

function trendArrow(direction: DashboardHotDeal["trendDirection"]) {
  if (direction === "up") return "↗";
  if (direction === "down") return "↘";
  return "→";
}

export function CustomerDashboard({
  audience,
  accountDisplayName,
  customerName,
  storedMarketCents,
  storeCreditCents,
  cashPendingCents,
  cashAvailableCents,
  activeBuybacks,
  hotDeals,
  recentActivity,
  onShop,
  onStored,
  onAccount,
  onActivity,
  onIntelligence,
  onHotDeal,
  onRange,
  onGroupBuy,
}: CustomerDashboardProps) {
  const totalPositionCents =
    storedMarketCents + storeCreditCents + cashPendingCents + cashAvailableCents;

  return (
    <section className={styles.dashboard} aria-labelledby="dashboard-title">
      <div className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.kicker}>YOUR AMMO, IN SYNC</p>
          <h1 id="dashboard-title">
            Good to see you, <em>{firstName(customerName)}.</em>
          </h1>
          <p className={styles.heroText}>
            {audience === "DEALER"
              ? "Buy verified case quantities at dealer terms, combine purchasing power through Dealer Pool, and manage commercial inventory from one account."
              : "Buy at the right price, join transparent Community Buys, hold securely, or turn stored inventory into AmmoSync Credit."}
          </p>
          <div className={styles.heroActions}>
            <button className={styles.primaryButton} type="button" onClick={onShop}>
              Shop inventory <span aria-hidden="true">→</span>
            </button>
            <button className={styles.secondaryButton} type="button" onClick={onStored}>
              Manage stored ammo
            </button>
            <button className={styles.secondaryButton} type="button" onClick={onGroupBuy}>
              Open {audience === "DEALER" ? "Dealer Pool" : "Community Buy"}
            </button>
          </div>
        </div>

        <aside className={styles.positionCard} aria-label="Total account position">
          <div className={styles.positionHeading}>
            <span>ACCOUNT POSITION</span>
            <span className={styles.livePill}><i aria-hidden="true" /> {audience} DEMO</span>
          </div>
          <strong>{money(totalPositionCents)}</strong>
          <p>{accountDisplayName} · stored market value plus wallet balances</p>
          <div className={styles.positionFooter}>
            <span>
              <small>ACTIVE BUYBACKS</small>
              <b>{activeBuybacks}</b>
            </span>
            <button type="button" onClick={onAccount}>View wallet ledger →</button>
          </div>
        </aside>
      </div>

      <div className={styles.balanceGrid} aria-label="Account balances">
        <article>
          <div className={styles.balanceIcon} aria-hidden="true">▦</div>
          <div>
            <span>STORED MARKET VALUE</span>
            <strong>{money(storedMarketCents)}</strong>
            <small>Indicative value of stored positions</small>
          </div>
        </article>
        <article>
          <div className={`${styles.balanceIcon} ${styles.amberIcon}`} aria-hidden="true">◆</div>
          <div>
            <span>AMMOSYNC CREDIT</span>
            <strong>{money(storeCreditCents)}</strong>
            <small>Available now for AmmoSync purchases</small>
          </div>
        </article>
        <article>
          <div className={styles.balanceIcon} aria-hidden="true">◷</div>
          <div>
            <span>CASH PAYOUT PENDING</span>
            <strong>{money(cashPendingCents)}</strong>
            <small>Subject to review and payout schedule</small>
          </div>
        </article>
        <article>
          <div className={`${styles.balanceIcon} ${styles.greenIcon}`} aria-hidden="true">↓</div>
          <div>
            <span>AVAILABLE TO WITHDRAW</span>
            <strong>{money(cashAvailableCents)}</strong>
            <small>Eligible demo-account cash balance</small>
          </div>
        </article>
      </div>

      <div className={styles.contentGrid}>
        <section className={styles.dealsSection} aria-labelledby="hot-deals-title">
          <header className={styles.sectionHeader}>
            <div>
              <p>{audience === "DEALER" ? "COMMERCIAL QUANTITIES" : "PRICED TO MOVE"}</p>
              <h2 id="hot-deals-title">{audience === "DEALER" ? "Dealer Offers" : "Hot Deals"}</h2>
            </div>
            <button type="button" onClick={onShop}>View all inventory →</button>
          </header>

          {hotDeals.length > 0 ? (
            <div className={styles.dealGrid}>
              {hotDeals.slice(0, 3).map((deal, index) => {
                const savings = audience === "CONSUMER" && deal.marketPriceCents
                  ? Math.max(0, deal.marketPriceCents - deal.priceCents)
                  : 0;
                return (
                  <article className={styles.dealCard} key={deal.id}>
                    <div className={styles.dealTopline}>
                      <span>{index === 0 ? "FEATURED" : audience === "DEALER" ? "DEALER OFFER" : "HOT DEAL"}</span>
                      {deal.inventoryLabel ? <small>{deal.inventoryLabel}</small> : null}
                    </div>
                    <p className={styles.brandName}>{deal.brand}</p>
                    <h3>{deal.productLine}</h3>
                    <p className={styles.productIdentity}>
                      {deal.caliber} · {deal.specification} · {deal.packSize}-round box
                    </p>
                    <dl className={styles.skuLine}>
                      <div><dt>SKU / MPN</dt><dd>{deal.sku}</dd></div>
                    </dl>
                    <div className={styles.priceLine}>
                      <div>
                        <small>{audience === "DEALER" ? "PRICE / BOX" : "YOUR PRICE"}</small>
                        <strong>{money(deal.priceCents)}{audience === "DEALER" ? " / box" : ""}</strong>
                      </div>
                      {audience === "CONSUMER" && deal.marketPriceCents ? (
                        <div className={styles.marketPrice}>
                          <small>DEMO MARKET REF.</small>
                          <s>{money(deal.marketPriceCents)}</s>
                        </div>
                      ) : null}
                    </div>
                    <div className={styles.dealFooter}>
                      <span className={styles.trendSignal}>
                        <b aria-hidden="true">{trendArrow(deal.trendDirection)}</b>
                        {deal.trendLabel}
                      </span>
                      {savings > 0 ? <span>Save {money(savings)}</span> : null}
                    </div>
                    <button type="button" onClick={() => onHotDeal(deal.id)}>
                      View deal <span aria-hidden="true">→</span>
                    </button>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className={styles.emptyState}>
              <strong>Fresh offers are being prepared.</strong>
              <span>Explore the complete demo inventory in the meantime.</span>
              <button type="button" onClick={onShop}>Browse inventory</button>
            </div>
          )}
          <p className={styles.disclosure}>
            {audience === "DEALER" ? "Dealer offers" : "Hot Deals"}, availability, market references and buying activity are seeded
            demonstration data until verified supplier and transaction feeds are connected.
          </p>
        </section>

        <aside className={styles.activityPanel} aria-labelledby="activity-title">
          <header>
            <div>
              <p>ACCOUNT LEDGER</p>
              <h2 id="activity-title">Latest activity</h2>
            </div>
            <button type="button" onClick={onActivity}>View all</button>
          </header>
          {recentActivity.length > 0 ? (
            <ol className={styles.activityList}>
              {recentActivity.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <i aria-hidden="true" />
                  <div>
                    <div className={styles.activityTitle}>
                      <strong>{item.title}</strong>
                      {item.status ? <span>{item.status}</span> : null}
                    </div>
                    <p>{item.detail}</p>
                    <time>{item.timestamp}</time>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.emptyActivity}>Your verified account events will appear here.</p>
          )}
        </aside>
      </div>

      <section className={styles.trendSection} aria-labelledby="trend-title">
        <header className={styles.sectionHeader}>
          <div>
            <p>DEMAND PULSE</p>
            <h2 id="trend-title">What buyers are watching</h2>
          </div>
          <button type="button" onClick={onIntelligence}>Open Market Intelligence →</button>
        </header>
        <div className={styles.trendGrid}>
          <article className={styles.trendFeature}>
            <div className={styles.trendLabel}>
              <span>AMMOSYNC BUYING ACTIVITY</span>
              <b>SEEDED DEMO</b>
            </div>
            <strong>9mm range ammunition leads demo demand</strong>
            <p>
              The current working dataset shows training loads drawing the most interest,
              with price and immediately available inventory driving selection.
            </p>
            <div className={styles.barChart} aria-label="Seeded demonstration demand: 9mm 82 percent, 5.56 NATO 61 percent, 22 LR 47 percent">
              <span><b style={{ width: "82%" }} /><i>9mm</i><em>82</em></span>
              <span><b style={{ width: "61%" }} /><i>5.56</i><em>61</em></span>
              <span><b style={{ width: "47%" }} /><i>.22 LR</i><em>47</em></span>
            </div>
          </article>
          <article className={styles.marketSignal}>
            <div className={styles.trendLabel}>
              <span>BROADER MARKET SIGNAL</span>
              <b>SEEDED DEMO</b>
            </div>
            <strong>Supply appears stable in the pilot model</strong>
            <p>
              This is an illustrative signal—not a live forecast or executable price.
              Verified retailer, distributor and manufacturer feeds will replace it.
            </p>
            <button type="button" onClick={onIntelligence}>See methodology and sources →</button>
          </article>
        </div>
      </section>

      <section className={styles.lifecycle} aria-labelledby="lifecycle-title">
        <header>
          <p>ONE CONNECTED PLATFORM</p>
          <h2 id="lifecycle-title">Every round has a next move.</h2>
          <span>Explore the complete AmmoSync lifecycle from purchase to range.</span>
        </header>
        <div className={styles.lifecycleGrid}>
          <button type="button" onClick={onShop}>
            <b>01</b><strong>Buy</strong><span>Live stock, sourced inventory and Hot Deals.</span><i>→</i>
          </button>
          <button type="button" onClick={onStored}>
            <b>02</b><strong>Store</strong><span>Track every sealed box and its indicative value.</span><i>→</i>
          </button>
          <button type="button" onClick={onStored}>
            <b>03</b><strong>Trade or buy back</strong><span>Move stored inventory into another product, AmmoSync Credit or a reviewed cash payout.</span><i>→</i>
          </button>
          <button type="button" onClick={onRange}>
            <b>04</b><strong>Send to a range</strong><span>Allocate stored inventory to a participating location.</span><i>→</i>
          </button>
        </div>
      </section>

      <section className={styles.pillars} aria-labelledby="pillars-title">
        <header className={styles.sectionHeader}>
          <div>
            <p>THE AMMOSYNC DIFFERENCE</p>
            <h2 id="pillars-title">Built around how ammunition moves</h2>
          </div>
        </header>
        <div className={styles.pillarGrid}>
          <article><span>⌕</span><strong>Find any SKU</strong><p>Search by brand, SKU, calibre or specification—even when it is not yet in AmmoSync stock.</p></article>
          <article><span>⇄</span><strong>Trade &amp; Buyback</strong><p>Move stored inventory into another product, AmmoSync Credit or a reviewed cash payout.</p></article>
          <article><span>◎</span><strong>RangeSync</strong><p>Plan a range visit and route eligible stored ammunition to a participating location.</p></article>
          <article><span>◇</span><strong>{audience === "DEALER" ? "Dealer Pool" : "Community Buy"}</strong><p>Join transparent volume offers that unlock when committed box quantities reach the stated threshold.</p></article>
          <article><span>✓</span><strong>AmmoSync Tested</strong><p>Discover exact products reviewed using a disclosed methodology, lot and test platform.</p></article>
          <article><span>⌁</span><strong>Market Intelligence</strong><p>Compare observed prices, availability and trends with visible sources and confidence.</p></article>
        </div>
      </section>
    </section>
  );
}
