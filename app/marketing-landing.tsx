import Link from "next/link";
import {
  CLIENT_PORTAL_ORIGIN,
  DEALER_PORTAL_ORIGIN,
  OPERATIONS_PORTAL_ORIGIN,
} from "@/lib/cross-portal-nav";
import { audienceJoinPath, ownerSignInPath } from "@/lib/owner-auth-paths";
import styles from "./marketing-landing.module.css";

const JOIN_CONSUMER_HREF = audienceJoinPath("CONSUMER", "/app");
const JOIN_DEALER_HREF = audienceJoinPath("DEALER", "/dealer");

const OFFERS = [
  {
    key: "BUY",
    title: "Buy",
    body: "Compare clear price signals across verified supply—not ad-weighted listings—so you know when an offer is actually strong.",
  },
  {
    key: "GROUP BUY",
    title: "Group Buy",
    body: "Commit boxes together on community buys—volume commitments, not headcount quotas—when collective demand unlocks better supply.",
  },
  {
    key: "TRADE",
    title: "Trade",
    body: "Move eligible sealed lots privately through AmmoSync-verified counterparties without meetups or exchanging personal details.",
  },
  {
    key: "BUYBACK",
    title: "Buyback",
    body: "Request an illustrated exit price with inspection and settlement when you need a transparent path out of a position.",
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
          <Link href="#audiences">Who it is for</Link>
          <Link href="/dealers">Dealers</Link>
          <Link href="/dealer-map">Dealer map</Link>
          <Link href={JOIN_CONSUMER_HREF}>Join</Link>
          <Link href={ownerSignInPath("/app")} className={styles.headerCta}>
            Sign in
          </Link>
        </nav>
      </header>

      <section className={styles.hero} aria-labelledby="landing-hero-title">
        <div>
          <p className={styles.eyebrow}>Ammunition commerce · U.S. buyers & dealers</p>
          <h1 id="landing-hero-title">
            One network for shooters <em>and</em> shops.
          </h1>
          <p className={styles.lede}>
            AmmoSync connects consumer offerings—Buy, Group Buy, Trade, Buyback, Deliver,
            Store—with a dealer network that claims locations, hosts volume, and fulfills
            through compliant FFL paths. Fair price signals, vault custody, and eligible exit
            on one operating model—not another ad-weighted marketplace.
          </p>
          <div className={styles.ctaRow}>
            <Link href={CLIENT_PORTAL_ORIGIN} className={styles.ctaPrimary}>
              Client portal
              <span aria-hidden>→</span>
            </Link>
            <Link href={DEALER_PORTAL_ORIGIN} className={styles.ctaSecondary}>
              Dealer portal
              <span aria-hidden>→</span>
            </Link>
          </div>
          <p className={styles.ctaHint}>
            New here?{" "}
            <Link href={JOIN_CONSUMER_HREF}>Join as a buyer</Link>
            {" · "}
            <Link href="/dealers">Read the dealer network story</Link>
            {" · "}
            <Link href={JOIN_DEALER_HREF}>Join as a dealer</Link>
          </p>
        </div>

        <aside className={styles.heroPanel} aria-label="Platform positioning">
          <p className={styles.heroPanelLabel}>Dual audience</p>
          <strong>Price, custody, and eligible exit—shared by buyers and dealers.</strong>
          <p>
            Consumers get ranked offers and vault-backed workflows. Dealers plug into demand,
            claims, and map discovery without surrendering compliance control.
          </p>
          <div className={styles.heroStats}>
            <span>
              <small>Buyers</small>
              <b>Six offer paths</b>
            </span>
            <span>
              <small>Dealers</small>
              <b>Claim · fulfill</b>
            </span>
            <span>
              <small>Custody</small>
              <b>Verified lots</b>
            </span>
            <span>
              <small>Network</small>
              <b>Dealer map</b>
            </span>
          </div>
        </aside>
      </section>

      <section id="audiences" className={styles.audiences} aria-labelledby="audiences-title">
        <p className={styles.sectionEyebrow}>Who AmmoSync is for</p>
        <h2 id="audiences-title" className={styles.sectionTitle}>
          Two doors. One commerce loop.
        </h2>
        <p className={styles.sectionLede}>
          Start where you belong—member app for shooters and collectors, dealer portal for shops
          that want network demand and a claimable map presence. Owner operations stay
          allowlist-gated (not a public third door).
        </p>
        <div className={styles.audienceGrid}>
          <article className={styles.audienceCard}>
            <small>CONSUMERS</small>
            <h3>Buyers & collectors</h3>
            <p>
              Clear price signals, community volume buys, private eligible trade, illustrated
              buyback, FFL handoff, and vault storage—six paths that stay exact-lot and policy-aware.
            </p>
            <Link href={CLIENT_PORTAL_ORIGIN} className={styles.ctaPrimary}>
              Open client portal
              <span aria-hidden>→</span>
            </Link>
            <Link href={JOIN_CONSUMER_HREF} className={styles.ctaText}>
              Join as a buyer
            </Link>
          </article>
          <article className={styles.audienceCard}>
            <small>DEALERS</small>
            <h3>FFLs & shops</h3>
            <p>
              Join the map (green joined, grey claimable), climb the participation ladder, host
              group buys, signal stock needs, and connect later POS visibility—without losing
              compliance control.
            </p>
            <Link href={DEALER_PORTAL_ORIGIN} className={styles.ctaSecondary}>
              Open dealer portal
              <span aria-hidden>→</span>
            </Link>
            <Link href={JOIN_DEALER_HREF} className={styles.ctaText}>
              Join as a dealer
            </Link>
          </article>
        </div>
        <p className={styles.sectionLede} style={{ marginTop: "1rem" }}>
          Owners: allowlisted Google sign-in opens the Working Model on this marketing host, or the{" "}
          <Link href={OPERATIONS_PORTAL_ORIGIN}>operations portal</Link>
          {" "}desk—membership alone does not unlock operations.
        </p>
      </section>

      <section id="offers" className={styles.offers} aria-labelledby="offers-title">
        <p className={styles.sectionEyebrow}>What AmmoSync offers</p>
        <h2 id="offers-title" className={styles.sectionTitle}>
          Six consumer surfaces. One commerce loop.
        </h2>
        <p className={styles.sectionLede}>
          From first purchase through vault storage and exit, each offer is designed to stay
          exact-lot, policy-aware, and readable—whether you are buying boxes or running a shop
          that fulfills them.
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
              Shops share a public directory so buyers see who is already on AmmoSync and dealers
              can claim an unjoined location. Read the network story, preview the anonymous map
              teaser, then join or open the full directory when you are ready.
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
          <Link href="/dealers">Dealers</Link>
          {" · "}
          <Link href={JOIN_CONSUMER_HREF}>Join</Link>
          {" · "}
          <Link href={ownerSignInPath("/app")}>Sign in</Link>
          {" · "}
          <Link href={CLIENT_PORTAL_ORIGIN}>Client portal</Link>
          {" · "}
          <Link href={DEALER_PORTAL_ORIGIN}>Dealer portal</Link>
        </span>
      </footer>
    </div>
  );
}
