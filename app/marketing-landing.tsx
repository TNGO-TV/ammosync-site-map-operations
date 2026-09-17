import Image from "next/image";
import Link from "next/link";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import heroImage from "../public/ammosync-home-hero.png";
import { PublicShelf } from "./public-shelf";
import styles from "./marketing-landing.module.css";

const PATHS = [
  { key: "BUY", title: "Buy", href: "/app/buy", body: "Live shelf. Vault or warehouse pickup." },
  { key: "GROUP BUY", title: "Group Buy", href: "/app/group-buy", body: "Designated roster. All commit. All confirm. Buy starts when it is full." },
  { key: "TRADE", title: "Trade", href: "/app/trade", body: "Vault to vault. No meetup." },
  { key: "BUYBACK", title: "Buyback", href: "/app/buyback", body: "Sealed boxes. Firm offer. Credit or cash with a 14-day hold." },
  { key: "DELIVER", title: "Deliver", href: "/app/deliver", body: "Vault hold or warehouse pickup across Five Four Peaks sites." },
  { key: "STORE", title: "Store", href: "/app/vault", body: "Exact lots. Cost basis. Availability." },
] as const;

export function MarketingLanding({
  query = "",
  caliber = "All",
}: {
  query?: string;
  caliber?: string;
}) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="AmmoSync home">
          <span className={styles.brandMark} aria-hidden />
          <strong>Ammo</strong>
          <span>Sync</span>
        </Link>
        <nav className={styles.headerNav} aria-label="Marketing">
          <Link href="/offers">Live shelf</Link>
          <Link href="/app/group-buy">Group Buy</Link>
          <Link href="/app/trade">Trade</Link>
          <Link href="/dealer-map">Dealer map</Link>
          <Link href={ownerSignInPath("/app/buy")} className={styles.headerCta}>
            Sign in
          </Link>
        </nav>
      </header>

      <section className={styles.hero} aria-labelledby="landing-hero-title">
        <div>
          <p className={styles.eyebrow}>U.S. ammunition · Four Peaks warehouses</p>
          <h1 id="landing-hero-title">
            If it exists <em>we will find it.</em>
          </h1>
          <p className={styles.lede}>
            Live prices on sealed boxes. Buy into vault or pickup. Group buy, trade, and
            buyback run on the same lots — not another ad-weighted search page.
          </p>
          <div className={styles.ctaRow}>
            <Link href="/app/buy" className={styles.ctaPrimary}>
              Open Buy
              <span aria-hidden>→</span>
            </Link>
            <Link href="/app/group-buy" className={styles.ctaSecondary}>
              Group Buy
            </Link>
          </div>
        </div>
        <figure className={styles.heroVisual}>
          <Image
            src={heroImage}
            alt="Sealed lots at the AmmoSync vault"
            priority
            sizes="(max-width: 1040px) 92vw, 44vw"
          />
        </figure>
      </section>

      <section className={styles.signalBand} aria-labelledby="signals-promo-title">
        <p className={styles.sectionEyebrow}>Signals</p>
        <h2 id="signals-promo-title" className={styles.sectionTitle}>
          No stock on the shelf? Release a Signal.
        </h2>
        <p className={styles.signalCopy}>
          Tell us the SKU. Licensed shops at that hub see it first. A shop Reserves — the lot is ours at their counter.
          You still pay AmmoSync. The board is not a shop storefront and customers never see dealer rows.
        </p>
        <div className={styles.ctaRow}>
          <Link href="/app/buy" className={styles.ctaPrimary}>
            Release a Signal
            <span aria-hidden>→</span>
          </Link>
          <Link href="/dealer-map" className={styles.ctaSecondary}>
            See the dealer map
          </Link>
        </div>
      </section>

      <div className={styles.offers}>
        <PublicShelf query={query} caliber={caliber} action="/" />
      </div>

      <section id="audiences" className={styles.audiences} aria-labelledby="paths-title">
        <p className={styles.sectionEyebrow}>What AmmoSync does that a cart does not</p>
        <h2 id="paths-title" className={styles.sectionTitle}>
          BUY · GROUP BUY · TRADE · DELIVER · STORE · BUYBACK
        </h2>
        <ul className={styles.offerGrid}>
          {PATHS.map((path) => (
            <li key={path.key} className={styles.offerCard}>
              <small>{path.key}</small>
              <h3>{path.title}</h3>
              <p>{path.body}</p>
              <p style={{ marginTop: 14 }}>
                <Link href={path.href} className={styles.ctaSecondary}>
                  Open {path.title}
                  <span aria-hidden>→</span>
                </Link>
              </p>
            </li>
          ))}
        </ul>
      </section>

      <footer className={styles.footer}>
        <span>© {new Date().getFullYear()} AmmoSync</span>
        <span>
          <Link href="/offers">Live shelf</Link>
          {" · "}
          <Link href="/dealer">Dealers</Link>
          {" · "}
          <Link href="/auth/sign-in?return_to=%2Fapp%2Fbuy">Sign in</Link>
        </span>
      </footer>
    </div>
  );
}
