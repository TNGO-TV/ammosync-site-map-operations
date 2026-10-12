import Link from "next/link";
import heroImage from "../public/ammosync-home-hero.png";
import { getMarketLabBrief } from "@/lib/market-lab-feed";
import { MarketingChrome } from "./marketing-chrome";
import { PublicShelf } from "./public-shelf";
import styles from "./marketing-landing.module.css";

const PATHS = [
  { key: "PLACE ORDER", title: "Place order", href: "/app/buy", body: "Demo shelf. Vault or warehouse pickup. No stock? Release a Flare." },
  { key: "GROUP BUY", title: "Group Buy", href: "/app/group-buy", body: "Designated roster. All commit. All confirm. Buy starts when it is full." },
  { key: "TRADE", title: "Trade", href: "/app/trade", body: "Vault to vault. No meetup." },
  { key: "BUYBACK", title: "Buyback", href: "/app/buyback", body: "Sealed boxes. Firm offer. Credit or cash with a 14-day hold." },
  { key: "DELIVER", title: "Deliver", href: "/app/deliver", body: "Vault hold or warehouse pickup across Four Peaks sites." },
  { key: "VAULT", title: "Vault", href: "/app/vault", body: "Exact lots. Cost basis. Availability." },
] as const;

const PILLARS = [
  { title: "Demo shelf", body: "Seeded lots for orientation — not live U.S. prices or live production stock." },
  { title: "Vault custody", body: "Sealed boxes held for you with exact cost basis." },
  { title: "Trade & deliver", body: "Move vaulted lots without a meetup or stranger ship." },
] as const;

const STEPS = [
  { n: "01", title: "Browse the shelf", body: "Start with seeded demo lots — honest prices for orientation, not a live U.S. catalog." },
  { n: "02", title: "Place the order", body: "Sign in and send the lot to vault or pickup. Release a Flare when the shelf is empty." },
  { n: "03", title: "Hold or move", body: "Keep it in the vault, trade it, sell it back, or pick it up — same sealed lots." },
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
    <MarketingChrome surface="home" navLabel="Marketing">
      <main id="main">
        <section className={styles.hero} aria-labelledby="landing-hero-title">
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>U.S. ammunition platform</p>
            <p className={styles.demoBadge}>Seeded demo, not live U.S. prices</p>
            <h1 id="landing-hero-title">
              Buy Ammo Smarter.
              <span className={styles.heroLine2}>Trade It Easier.</span>
            </h1>
            <p className={styles.lede}>
              One checkout to AmmoSync. Sealed lots sit in vault custody until you
              trade, pick up, or sell them back. The public shelf here is a
              seeded demo, not live U.S. prices.
            </p>
            <ul className={styles.heroFacts} aria-label="What you do here">
              <li>Browse the demo shelf, then sign in to place an order</li>
              <li>Vault sealed lots with exact cost basis</li>
              <li>Trade or deliver without a meetup or stranger ship</li>
            </ul>
            <div className={styles.ctaRow}>
              <Link href="/app/buy" className={styles.ctaPrimary}>
                Place order
                <span aria-hidden>→</span>
              </Link>
              <Link href="/offers" className={styles.ctaSecondary}>
                Browse demo shelf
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
              Browse. Order. Hold or move.
            </h2>
            <p className={styles.sectionLede}>
              Not another search page ranked by ads. Start with the demo shelf,
              place an order into vault or pickup, then move the same sealed boxes.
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
            <div className={styles.ctaRow}>
              <Link href={`/news/${LEAD.slug}`} className={styles.ctaPrimary}>
                Today’s brief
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
              A Flare tells licensed shops you need a SKU we do not hold.
              You still pay AmmoSync. It is not a purchase until a shop fills it
              and you confirm.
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
      </main>
    </MarketingChrome>
  );
}
