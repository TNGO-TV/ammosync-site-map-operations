import Link from "next/link";
import heroImage from "../public/ammosync-home-hero.jpg";
import { getMarketLabBrief } from "@/lib/market-lab-feed";
import { MarketingChrome } from "./marketing-chrome";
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
const heroWidth = typeof heroImage === "string" ? 1672 : heroImage.width;
const heroHeight = typeof heroImage === "string" ? 941 : heroImage.height;

export function MarketingLanding() {
  return (
    <MarketingChrome surface="home" navLabel="Marketing">
      <main id="main">
        <section className={styles.hero} aria-labelledby="landing-hero-title">
          <div className={styles.heroMedia} aria-hidden>
            <picture>
              <source srcSet="/ammosync-home-hero.avif" type="image/avif" />
              <source srcSet="/ammosync-home-hero.webp" type="image/webp" />
              <img
                src={heroSrc}
                alt=""
                width={heroWidth}
                height={heroHeight}
                decoding="async"
                fetchPriority="high"
              />
            </picture>
          </div>
          <div className={styles.heroShade} aria-hidden />
          <div className={styles.heroInner}>
            <div className={styles.heroCopy}>
              <p className={styles.eyebrow}>Scoop yours. Build your Stack.</p>
              <h1 id="landing-hero-title">
                Scoop yours.
                <span className={styles.heroLine2}>Build your Stack.</span>
              </h1>
              <p className={styles.lede}>
                Float it, pick it up, or sell it back. Scooped boxes go to your Vault.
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
              Scoop yours. Vaulted. Stack up or Float.
            </h2>
            <p className={styles.sectionLede}>
              Sign in and Scoop. Scooped boxes are added to your Stack, then held in your Vault or picked up.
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
            <p className={styles.sectionEyebrow}>Market Lab</p>
            <h2 id="lead-title" className={styles.sectionTitle}>
              Today’s brief sits next to Scoop.
            </h2>
            <p className={styles.sectionLede}>
              Market Lab is the news brief. Public assessment is Hit or Miss. After the brief, Scoop yours is the next move.
            </p>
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
        </section>

        <section id="flare" className={styles.flare} aria-labelledby="flare-promo-title">
          <p className={styles.flareEyebrow}>Flare</p>
          <h2 id="flare-promo-title" className={styles.flareTitle}>
            Can’t find it? Release a Flare.
          </h2>
          <p className={styles.flareLede}>
            A Flare signals demand for ammunition you cannot find available.
            You still pay AmmoSync.
          </p>
          <Link href="/app/buy" className={styles.ctaInk}>
            Release a Flare
            <span aria-hidden>→</span>
          </Link>
        </section>

        <section id="audiences" className={styles.paths} aria-labelledby="paths-title">
          <div className={styles.sectionHead}>
            <p className={styles.sectionEyebrow}>The paths</p>
            <h2 id="paths-title" className={styles.sectionTitle}>
              Scoop, Group Buy, Float, Deliver, Stack, Buyback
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
