import Link from "next/link";
import heroImage from "../public/ammosync-home-hero.png";
import { getMarketLabBrief } from "@/lib/market-lab-feed";
import { MarketingChrome } from "./marketing-chrome";
import { PublicShelf } from "./public-shelf";
import styles from "./marketing-landing.module.css";

const PATHS = [
  { key: "SCOOP", title: "Scoop", href: "/app/buy", body: "Scoop yours. Vault or warehouse pickup. Can’t find it? Release a Flare." },
  { key: "GROUP BUY", title: "Group Buy", href: "/app/group-buy", body: "A coordinated purchase with other buyers. Commit, then confirm. The buy starts when the roster is full." },
  { key: "FLOAT", title: "Float", href: "/app/trade", body: "Float ammunition from your Stack. The trade is not done until both sides confirm." },
  { key: "BUYBACK", title: "Buyback", href: "/app/buyback", body: "Sealed boxes. Firm ask. Credit or cash with a 14-day hold." },
  { key: "DELIVER", title: "Deliver", href: "/app/deliver", body: "Vault hold or warehouse pickup across Four Peaks sites." },
  { key: "STACK", title: "Stack", href: "/app/vault", body: "Your Stack, held in your Vault. Exact SKU. Cost basis. Availability." },
] as const;

const PILLARS = [
  { title: "Scoop yours", body: "Buy ammunition through AmmoSync. Scooped boxes go to your Stack." },
  { title: "Stack up", body: "Your Stack, held in your Vault. Store with us." },
  { title: "Float it", body: "Put ammunition from your Stack forward for trade. No meetup." },
] as const;

const STEPS = [
  { n: "01", title: "Scoop yours", body: "Sign in and Scoop. Scooped boxes are added to your Stack." },
  { n: "02", title: "Vaulted", body: "Your Stack sits in your Vault, or you pick it up at a Four Peaks warehouse." },
  { n: "03", title: "Stack up or Float", body: "Build your Stack over time, Float it, sell it back, or pick it up." },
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
              <p className={styles.heroBadge}>Stack up. Store with us.</p>
              <h1 id="landing-hero-title">
                Scoop yours.
                <span className={styles.heroLine2}>Build your Stack.</span>
              </h1>
              <p className={styles.lede}>
                Scoop through AmmoSync. Your Stack sits in your Vault until you
                Float it, pick it up, or sell it back.
              </p>
              <div className={styles.ctaRow}>
                <Link href="/app/buy" className={styles.ctaPrimary}>
                  Scoop yours
                  <span aria-hidden>→</span>
                </Link>
                <a href="#how" className={styles.ctaGhost}>
                  How it works
                </a>
              </div>
            </div>
            <ul className={styles.heroFacts} aria-label="What you do here">
              <li>Scoop yours, then vault or pick up</li>
              <li>Your Stack, held in your Vault</li>
              <li>Float it. No meetup. No stranger ship.</li>
            </ul>
            <p className={styles.heroCaption}>
              <small>VAULT</small>
              <strong>Your Stack, held in your Vault.</strong>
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
              Scoop. Vault. Stack up.
            </h2>
            <p className={styles.sectionLede}>
              Not another search page ranked by ads. Scoop into your Stack, then
              hold it in your Vault or Float the same boxes.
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
          <div className={styles.briefShelf} aria-label="Ammo Drop">
            <p className={styles.sectionEyebrow}>Then Scoop the Drop</p>
            <PublicShelf query={query} caliber={caliber} action="/" />
          </div>
        </section>

        <section id="flare" className={styles.flare} aria-labelledby="flare-promo-title">
          <p className={styles.flareEyebrow}>Flare</p>
          <h2 id="flare-promo-title" className={styles.flareTitle}>
            Can’t find it? Release a Flare.
          </h2>
          <p className={styles.flareLede}>
            A Flare signals demand for ammunition you cannot find available.
            You still pay AmmoSync. It is not a Scoop until a shop Rescues it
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
              Scoop · Group Buy · Float · Deliver · Stack · Buyback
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
