import Link from "next/link";
import heroImage from "../public/ammosync-home-hero.png";
import { getMarketLabBrief } from "@/lib/market-lab-feed";
import { MarketingChrome } from "./marketing-chrome";
import { PublicShelf } from "./public-shelf";
import styles from "./marketing-landing.module.css";

const PATHS = [
  { key: "PLACE ORDER", title: "Place order", href: "/app/buy", body: "Sealed boxes. Vault or warehouse pickup. No stock? Release a Flare." },
  { key: "GROUP BUY", title: "Group Buy", href: "/app/group-buy", body: "Designated roster. All commit. All confirm. Buy starts when it is full." },
  { key: "TRADE", title: "Trade", href: "/app/trade", body: "Vault to vault. No meetup." },
  { key: "BUYBACK", title: "Buyback", href: "/app/buyback", body: "Sealed boxes. Firm offer. Credit or cash with a 14-day hold." },
  { key: "DELIVER", title: "Deliver", href: "/app/deliver", body: "Vault hold or warehouse pickup across Four Peaks sites." },
  { key: "VAULT", title: "Vault", href: "/app/vault", body: "Exact SKU. Cost basis. Availability." },
] as const;

const PILLARS = [
  { title: "Place order", body: "Sign in and send sealed boxes to vault or pick up at a Four Peaks warehouse." },
  { title: "Vault custody", body: "Sealed boxes held for you with exact cost basis." },
  { title: "Trade & deliver", body: "Move vaulted boxes without a meetup or stranger ship." },
] as const;

const STEPS = [
  { n: "01", title: "Place order", body: "Sign in and send sealed boxes to vault or pickup." },
  { n: "02", title: "Vault or pickup", body: "Sealed boxes sit in vault custody, or you pick them up at a Four Peaks warehouse." },
  { n: "03", title: "Hold or move", body: "Keep them in the vault, trade them, sell them back, or pick them up." },
] as const;

const LEAD = getMarketLabBrief("cotton-to-powder")!;

const heroSrc = typeof heroImage === "string" ? heroImage : heroImage.src;
const heroWidth = typeof heroImage === "string" ? undefined : heroImage.width;
const heroHeight = typeof heroImage === "string" ? undefined : heroImage.height;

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
          <div className={styles.heroMedia} aria-hidden>
            <img
              src={heroSrc}
              alt=""
              width={heroWidth}
              height={heroHeight}
              decoding="async"
              fetchPriority="high"
            />
          </div>
          <div className={styles.heroShade} aria-hidden />
          <div className={styles.heroInner}>
            <div className={styles.heroCopy}>
              <p className={styles.eyebrow}>U.S. ammunition platform</p>
              <p className={styles.heroBadge}>Vault or warehouse pickup</p>
              <h1 id="landing-hero-title">
                Buy Ammo Smarter.
                <span className={styles.heroLine2}>Trade It Easier.</span>
              </h1>
              <p className={styles.lede}>
                One checkout to AmmoSync. Sealed boxes sit in vault custody until you
                trade, pick up, or sell them back.
              </p>
              <div className={styles.ctaRow}>
                <Link href="/app/buy" className={styles.ctaPrimary}>
                  Place order
                  <span aria-hidden>→</span>
                </Link>
                <a href="#how" className={styles.ctaGhost}>
                  How it works
                </a>
              </div>
            </div>
            <ul className={styles.heroFacts} aria-label="What you do here">
              <li>Place order, then vault or pick up</li>
              <li>Vault sealed boxes with exact cost basis</li>
              <li>Trade or deliver without a meetup or stranger ship</li>
            </ul>
            <p className={styles.heroCaption}>
              <small>VAULT</small>
              <strong>Sealed boxes. Exact SKU. Held for you.</strong>
            </p>
          </div>
        </section>

        <section className={styles.pillarStrip} aria-label="Why AmmoSync">
          {PILLARS.map((pillar, index) => (
            <article key={pillar.title} className={styles.pillarCard}>
              <span className={styles.pillarIndex}>0{index + 1}</span>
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
              Not another search page ranked by ads. Place an order into vault or
              pickup, then move the same sealed boxes.
            </p>
          </div>
          <ol className={styles.stepRail}>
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
              <Link href="/news" className={styles.ctaGhost}>
                All briefs
              </Link>
            </div>
          </div>
          <div className={styles.briefShelf} aria-label="Place order">
            <p className={styles.sectionEyebrow}>Then Place order</p>
            <PublicShelf query={query} caliber={caliber} action="/" />
          </div>
        </section>

        <section id="flare" className={styles.flare} aria-labelledby="flare-promo-title">
          <p className={styles.flareEyebrow}>Flare</p>
          <h2 id="flare-promo-title" className={styles.flareTitle}>
            No stock? Release a Flare.
          </h2>
          <p className={styles.flareLede}>
            A Flare tells licensed shops you need a SKU we do not hold.
            You still pay AmmoSync. It is not a purchase until a shop fills it
            and you confirm.
          </p>
          <Link href="/app/buy" className={styles.ctaInk}>
            Release a Flare
            <span aria-hidden>→</span>
          </Link>
        </section>

        <section id="audiences" className={styles.paths} aria-labelledby="paths-title">
          <div className={styles.sectionHead}>
            <p className={styles.sectionEyebrow}>What a cart does not do</p>
            <h2 id="paths-title" className={styles.sectionTitle}>
              Place order · Group Buy · Trade · Deliver · Vault · Buyback
            </h2>
          </div>
          <ul className={styles.pathIndex}>
            {PATHS.map((path) => (
              <li key={path.key} className={styles.pathRow}>
                <small>{path.key}</small>
                <div>
                  <h3>{path.title}</h3>
                  <p>{path.body}</p>
                </div>
                <Link href={path.href} className={styles.pathOpen}>
                  Open {path.title}
                  <span aria-hidden>→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </MarketingChrome>
  );
}
