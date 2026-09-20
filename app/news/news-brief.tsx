import Link from "next/link";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import { MARKET_LAB } from "@/lib/market-lab";
import type { MarketLabBrief } from "@/lib/market-lab-feed";
import styles from "../offers/offers.module.css";

const SIGN_IN_HREF = ownerSignInPath("/app/buy");

export function NewsBrief({ brief }: { brief: MarketLabBrief }) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: brief.title,
    description: brief.dek,
    datePublished: brief.published,
    author: { "@type": "Organization", name: "AmmoSync" },
    publisher: { "@type": "Organization", name: "AmmoSync" },
    url: `https://ammosync.com/news/${brief.slug}`,
  };

  return (
    <div className={styles.page}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="AmmoSync home">
          <span className={styles.brandMark} aria-hidden />
          <strong>Ammo</strong>
          <span>Sync</span>
        </Link>
        <nav className={styles.headerNav} aria-label="Brief">
          <Link href="/news">Market Lab</Link>
          <Link href="/offers">Demo shelf</Link>
          <Link href={SIGN_IN_HREF} className={styles.headerCta}>
            Sign in
          </Link>
        </nav>
      </header>
      <main className={styles.main}>
        <p className={styles.eyebrow}>{MARKET_LAB[brief.tag].tag}</p>
        <h1>{brief.title}</h1>
        <p className={styles.lede}>{brief.dek}</p>
        <p className={styles.status}>{brief.published} · AmmoSync analysis · Not a live wire</p>
        {brief.body.map((paragraph) => (
          <p key={paragraph.slice(0, 32)} className={styles.lede}>
            {paragraph}
          </p>
        ))}
        <div className={styles.ctaRow}>
          <Link href="/news" className={styles.ctaSecondary}>All briefs</Link>
          <Link href="/app/buy" className={styles.ctaPrimary}>
            Place order<span aria-hidden>→</span>
          </Link>
        </div>
      </main>
    </div>
  );
}
