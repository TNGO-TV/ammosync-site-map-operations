import Link from "next/link";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import { getMarketLabBrief } from "@/lib/market-lab-feed";
import heroImage from "../public/ammosync-home-hero.png";
import { PublicShelf } from "./public-shelf";
import styles from "./marketing-landing.module.css";

const PATHS = [
  { key: "PLACE ORDER", title: "Place order", href: "/app/buy", body: "Demo shelf. Vault or warehouse pickup. No stock? Release a Flare." },
  { key: "GROUP BUY", title: "Group Buy", href: "/app/group-buy", body: "Designated roster. All commit. All confirm. Buy starts when it is full." },
  { key: "TRADE", title: "Trade", href: "/app/trade", body: "Vault to vault. No meetup." },
  { key: "BUYBACK", title: "Buyback", href: "/app/buyback", body: "Sealed boxes. Firm offer. Credit or cash with a 14-day hold." },
  { key: "DELIVER", title: "Deliver", href: "/app/deliver", body: "Vault hold or warehouse pickup across Five Four Peaks sites." },
  { key: "VAULT", title: "Vault", href: "/app/vault", body: "Exact lots. Cost basis. Availability." },
] as const;

const PILLARS = [
  { title: "Demo shelf", body: "Seeded lots for orientation — not live U.S. prices or live production stock." },
  { title: "Vault custody", body: "Sealed boxes held for you with exact cost basis." },
  { title: "Trade & deliver", body: "Move vaulted lots without a meetup or stranger ship." },
] as const;

const STEPS = [
  { n: "01", title: "Read the brief", body: "Market Lab powder watch first — then the shelf." },
  { n: "02", title: "Buy the lot", body: "Place order into vault or pickup. Release a Flare when the shelf is empty." },
  { n: "03", title: "Hold or move", body: "Vault, trade, buyback, or deliver — same sealed lots." },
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
          <Link href="/offers">Demo shelf</Link>
          <a href="#how">How it works</a>
          <Link href={ownerSignInPath("/app")} className={styles.headerCta}>
            Sign in
          </Link>
        </nav>
      </header>

      <section className={styles.hero} aria-labelledby="landing-hero-title">
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>U.S. ammunition platform</p>
          <h1 id="landing-hero-title">
            Buy Ammo Smarter.
            <span className={styles.heroLine2}>Trade It Easier.</span>
          </h1>
          <p className={styles.lede}>
            AmmoSync is the central place for vault custody, group buy, trade,
            and delivery — one checkout to AmmoSync, held lots you can move later.
            The public shelf here is a seeded demo, not live U.S. prices.
          </p>
          <ul className={styles.heroFacts} aria-label="What you do here">
            <li>Morning Market Lab brief → demo shelf</li>
            <li>Vault sealed lots with exact cost basis</li>
            <li>Trade or deliver without ad-weighted search noise</li>
          </ul>
          <div className={styles.ctaRow}>
            <Link href="/app/buy" className={styles.ctaPrimary}>
              Place order
              <span aria-hidden>→</span>
            </Link>
            <Link href={`/news/${LEAD.slug}`} className={styles.ctaSecondary}>
              Today’s brief
            </Link>
          </div>
        </div>
        <figure className={styles.heroVisual}>
          <img
            src={typeof heroImage === "string" ? heroImage : heroImage.src}
            alt="Sealed lots at the AmmoSync vault"
            width={typeof heroImage === "string" ? undefined : heroImage.width}
            height={typeof heroImage === "string" ? undefined : heroImage.height}
            decoding="async"
            fetchPriority="high"
          />
          <figcaption className={styles.heroCaption}>
            <small>VAULT</small>
            <strong>Sealed lots. Exact SKU. Held for you.</strong>
          </figcaption>
        </figure>
      </section>

      <section className={styles.pillarStrip} aria-label="Why AmmoSync">
        {PILLARS.map((pillar) => (
          <article key={pillar.title} className={styles.pillarCard}>
            <h2>{pillar.title}</h2>
            <p>{pillar.body}</p>
          </article>
        ))}
      </section>

      <section id="how" className={styles.how} aria-labelledby="how-title">
        <div className={styles.sectionHead}>
          <p className={styles.sectionEyebrow}>How it works</p>
          <h2 id="how-title" className={styles.sectionTitle}>
            Brief. Buy. Hold or move.
          </h2>
          <p className={styles.sectionLede}>
            Not another search page ranked by ads. Start with the powder brief, buy real lots,
            then vault, trade, or deliver the same sealed boxes.
          </p>
        </div>
        <ol className={styles.stepGrid}>
          {STEPS.map((step) => (
            <li key={step.n} className={styles.stepCard}>
              <span className={styles.stepNum}>{step.n}</span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="market-lab" className={styles.brief} aria-labelledby="lead-title">
        <div className={styles.briefCopy}>
          <p className={styles.sectionEyebrow}>Market Lab · POWDER WATCH</p>
          <h2 id="lead-title" className={styles.sectionTitle}>
            {LEAD.title}
          </h2>
          <p className={styles.sectionLede}>{LEAD.dek}</p>
          <p className={styles.sectionLede}>{LEAD.body[0]}</p>
          <div className={styles.ctaRow}>
            <Link href={`/news/${LEAD.slug}`} className={styles.ctaPrimary}>
              Read the brief
              <span aria-hidden>→</span>
            </Link>
            <Link href="/news" className={styles.ctaSecondary}>
              All briefs
            </Link>
          </div>
        </div>
        <div className={styles.briefShelf} aria-label="Public demo shelf">
          <p className={styles.sectionEyebrow}>Then the shelf</p>
          <PublicShelf query={query} caliber={caliber} action="/" />
        </div>
      </section>

      <section id="flare" className={styles.flare} aria-labelledby="flare-promo-title">
        <div>
          <p className={styles.sectionEyebrow}>Flare</p>
          <h2 id="flare-promo-title" className={styles.sectionTitle}>
            No stock on the shelf? Release a Flare.
          </h2>
          <p className={styles.sectionLede}>
            A Flare is demand. A Rescue is the claim on the dealer Signals board. You still pay AmmoSync.
            Customers never open /dealer.
          </p>
          <div className={styles.ctaRow}>
            <Link href="/app/buy" className={styles.ctaPrimary}>
              Release a Flare
              <span aria-hidden>→</span>
            </Link>
          </div>
        </div>
      </section>

      <section id="audiences" className={styles.paths} aria-labelledby="paths-title">
        <div className={styles.sectionHead}>
          <p className={styles.sectionEyebrow}>What a cart does not do</p>
          <h2 id="paths-title" className={styles.sectionTitle}>
            Place order · Group Buy · Trade · Deliver · Vault · Buyback
          </h2>
        </div>
        <ul className={styles.offerGrid}>
          {PATHS.map((path) => (
            <li key={path.key} className={styles.offerCard}>
              <small>{path.key}</small>
              <h3>{path.title}</h3>
              <p>{path.body}</p>
              <p className={styles.offerLink}>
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
          <Link href="/offers">Demo shelf</Link>
          {" · "}
          <Link href="/app/buy">Place order</Link>
        </span>
      </footer>
    </div>
  );
}
