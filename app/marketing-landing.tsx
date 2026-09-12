import Link from "next/link";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import styles from "./marketing-landing.module.css";

const OFFERS = [
  {
    key: "BUY",
    title: "Buy",
    body: "Compare clear price signals across verified supply—not ad-weighted listings—so you know when an offer is actually strong.",
  },
  {
    key: "TRADE",
    title: "Trade",
    body: "Move eligible sealed lots privately through AmmoSync-verified counterparties without meetups or exchanging personal details.",
  },
  {
    key: "DELIVER",
    title: "Deliver",
    body: "Route purchases and exits through compliant custody and FFL handoff paths instead of fragile peer-to-peer shipping.",
  },
  {
    key: "STORE",
    title: "Store",
    body: "Keep sealed inventory in verified vault positions so your cost basis, lot identity, and availability stay intact.",
  },
  {
    key: "GROUP BUY",
    title: "Group Buy",
    body: "Commit boxes together on community buys—volume commitments, not headcount quotas—when collective demand unlocks better supply.",
  },
  {
    key: "BUYBACK",
    title: "Buyback",
    body: "Request an illustrated exit price with inspection and settlement when you need a transparent path out of a position.",
  },
] as const;

export function MarketingLanding() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="AmmoSync home">
          <span className={styles.brandMark} aria-hidden />
          <strong>Ammo</strong>
          <span>Sync</span>
        </Link>
        <nav className={styles.headerNav} aria-label="Marketing">
          <Link href="#offers">Offers</Link>
          <Link href="/dealers">Dealers</Link>
          <Link href="/dealer-map">Dealer map</Link>
          <Link href={ownerSignInPath("/app")} className={styles.headerCta}>
            Sign in
          </Link>
        </nav>
      </header>

      <section className={styles.hero} aria-labelledby="landing-hero-title">
        <div>
          <p className={styles.eyebrow}>Ammunition commerce · U.S. buyers & dealers</p>
          <h1 id="landing-hero-title">
            Buy ammo smarter. <em>Trade it easier.</em>
          </h1>
          <p className={styles.lede}>
            AmmoSync is building a fair-pricing network for verified supply, private eligible
            trade, vault custody, community buys, and dealer-connected fulfillment—so shooters
            and shops share one operating model instead of fragmented marketplaces.
          </p>
          <div className={styles.ctaRow}>
            <Link href="/app" className={styles.ctaPrimary}>
              Consumer app
              <span aria-hidden>→</span>
            </Link>
            <Link href="/dealer" className={styles.ctaSecondary}>
              Dealer portal
              <span aria-hidden>→</span>
            </Link>
          </div>
        </div>

        <aside className={styles.heroPanel} aria-label="Platform positioning">
          <p className={styles.heroPanelLabel}>Working model</p>
          <strong>One network for price, custody, and eligible exit.</strong>
          <p>
            Consumers see ranked offers and vault-backed workflows. Dealers plug into demand,
            claims, and map discovery without surrendering compliance control.
          </p>
          <div className={styles.heroStats}>
            <span>
              <small>Price</small>
              <b>Signal-led offers</b>
            </span>
            <span>
              <small>Custody</small>
              <b>Verified lots</b>
            </span>
            <span>
              <small>Trade</small>
              <b>Private eligible</b>
            </span>
            <span>
              <small>Network</small>
              <b>Dealer map</b>
            </span>
          </div>
        </aside>
      </section>

      <section id="offers" className={styles.offers} aria-labelledby="offers-title">
        <p className={styles.sectionEyebrow}>What AmmoSync offers</p>
        <h2 id="offers-title" className={styles.sectionTitle}>
          Six surfaces. One commerce loop.
        </h2>
        <p className={styles.sectionLede}>
          From first purchase through vault storage and exit, each offer is designed to stay
          exact-lot, policy-aware, and readable—whether you are buying boxes or running a shop.
        </p>
        <ul className={styles.offerGrid}>
          {OFFERS.map((offer) => (
            <li key={offer.key} className={styles.offerCard}>
              <small>{offer.key}</small>
              <h3>{offer.title}</h3>
              <p>{offer.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.network} aria-labelledby="network-title">
        <div className={styles.networkCard}>
          <div>
            <p className={styles.sectionEyebrow}>Dealer network</p>
            <h2 id="network-title">Dealers on one map—green joined, grey claimable</h2>
            <p>
              Read the public network story, preview the anonymous map teaser, then join as a
              dealer or open the full directory when you are ready to claim a shop.
            </p>
          </div>
          <div className={styles.ctaRow} style={{ marginTop: 0 }}>
            <Link href="/dealers" className={styles.ctaPrimary}>
              Dealer network
              <span aria-hidden>→</span>
            </Link>
            <Link href="/dealer-map" className={styles.ctaSecondary}>
              Full dealer map
              <span aria-hidden>→</span>
            </Link>
          </div>
        </div>
      </section>

      <footer className={styles.footer}>
        <span>© {new Date().getFullYear()} AmmoSync</span>
        <span>
          <Link href="/assets">Brand assets</Link>
          {" · "}
          <Link href="/auth/sign-in?return_to=%2Fapp">Sign in</Link>
        </span>
      </footer>
    </div>
  );
}
