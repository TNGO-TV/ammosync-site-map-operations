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

const MARKET_LAB_CARDS = [
  {
    key: "CHAIN NOTE",
    title: "Industry chain",
    body: "News that can move supply — plants, primers, freight, and policy — not another headline dump.",
  },
  {
    key: "POWDER WATCH",
    title: "Powder inputs",
    body: "Guncotton and alpha cellulose sit under every rifle and pistol lot. Tight inputs tighten the Mark.",
  },
  {
    key: "HUB SHORT",
    title: "Hub shortage",
    body: "If Texas runs thin on Federal 9mm, Market Lab flags the hub. We do not wait for a search page to notice.",
  },
  {
    key: "HUB MOVE",
    title: "Move the lot",
    body: "If Arizona already holds that SKU, the sale stands. We move custody to the hub that needs it.",
  },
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
          <Link href="#signals">Signals</Link>
          <Link href="#market-lab">Market Lab</Link>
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

      <section id="signals" className={styles.audiences} aria-labelledby="signals-promo-title">
        <p className={styles.sectionEyebrow}>Signals</p>
        <h2 id="signals-promo-title" className={styles.sectionTitle}>
          No stock on the shelf? Send a Flare.
        </h2>
        <p className={styles.lede}>
          A Flare is wanting. Licensed shops at that hub see it first. A Rescue is the claim — the lot is ours at their counter.
          You still pay AmmoSync. Customers never see dealer rows.
        </p>
        <div className={styles.ctaRow}>
          <Link href="/app/buy" className={styles.ctaPrimary}>
            Send a Flare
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

      <section id="market-lab" className={styles.audiences} aria-labelledby="market-lab-title">
        <p className={styles.sectionEyebrow}>News · Market Lab</p>
        <h2 id="market-lab-title" className={styles.sectionTitle}>
          From guncotton to the hub that is short.
        </h2>
        <p className={styles.lede}>
          Market Lab is Tervory watching the chain — industry news, powder inputs, and which hub is running thin.
          If a market is short and we already hold the lot, we move it. Live headlines land here when the scrape is wired. Not invented tonight.
        </p>
        <ul className={styles.offerGrid}>
          {MARKET_LAB_CARDS.map((card) => (
            <li key={card.key} className={styles.offerCard}>
              <small>{card.key}</small>
              <h3>{card.title}</h3>
              <p>{card.body}</p>
            </li>
          ))}
        </ul>
      </section>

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
          <Link href="#market-lab">Market Lab</Link>
          {" · "}
          <Link href="/dealer">Dealers</Link>
          {" · "}
          <Link href="/auth/sign-in?return_to=%2Fapp%2Fbuy">Sign in</Link>
        </span>
      </footer>
    </div>
  );
}
