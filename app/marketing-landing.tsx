import Image from "next/image";
import Link from "next/link";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import { getMarketLabBrief } from "@/lib/market-lab-feed";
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

const LEAD = getMarketLabBrief("cotton-to-powder")!;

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
          <Link href="/news">News</Link>
          <Link href="/offers">Live shelf</Link>
          <Link href="/dealer-map">Dealer map</Link>
          <Link href={ownerSignInPath("/app/buy")} className={styles.headerCta}>
            Sign in
          </Link>
        </nav>
      </header>

      <section className={styles.hero} aria-labelledby="landing-hero-title">
        <div>
          <p className={styles.eyebrow}>First read · then the shelf</p>
          <h1 id="landing-hero-title">
            If it exists <em>we will find it.</em>
          </h1>
          <p className={styles.lede}>
            Morning brief from Market Lab. Live lots underneath. Not another ad-weighted search page.
          </p>
          <div className={styles.ctaRow}>
            <Link href={`/news/${LEAD.slug}`} className={styles.ctaPrimary}>
              Today’s brief
              <span aria-hidden>→</span>
            </Link>
            <Link href="/app/buy" className={styles.ctaSecondary}>
              Open Buy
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

      <section id="market-lab" className={styles.audiences} aria-labelledby="lead-title">
        <p className={styles.sectionEyebrow}>Market Lab · POWDER WATCH</p>
        <h2 id="lead-title" className={styles.sectionTitle}>
          {LEAD.title}
        </h2>
        <p className={styles.lede}>{LEAD.dek}</p>
        <p className={styles.lede}>{LEAD.body[0]}</p>
        <div className={styles.ctaRow}>
          <Link href={`/news/${LEAD.slug}`} className={styles.ctaPrimary}>
            Read the brief
            <span aria-hidden>→</span>
          </Link>
          <Link href="/news" className={styles.ctaSecondary}>
            All briefs
          </Link>
        </div>
      </section>

      <div className={styles.offers}>
        <PublicShelf query={query} caliber={caliber} action="/" />
      </div>

      <section id="signals" className={styles.audiences} aria-labelledby="signals-promo-title">
        <p className={styles.sectionEyebrow}>Signals</p>
        <h2 id="signals-promo-title" className={styles.sectionTitle}>
          No stock on the shelf? Send a Flare.
        </h2>
        <p className={styles.lede}>
          A Flare is wanting. A Rescue is the claim. You still pay AmmoSync.
        </p>
        <div className={styles.ctaRow}>
          <Link href="/app/buy" className={styles.ctaPrimary}>
            Send a Flare
            <span aria-hidden>→</span>
          </Link>
        </div>
      </section>

      <section id="audiences" className={styles.audiences} aria-labelledby="paths-title">
        <p className={styles.sectionEyebrow}>What a cart does not do</p>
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
          <Link href="/news">News</Link>
          {" · "}
          <Link href="/offers">Live shelf</Link>
          {" · "}
          <Link href="/dealer">Dealers</Link>
          {" · "}
          <Link href="/dealers">Dealer network</Link>
        </span>
      </footer>
    </div>
  );
}
