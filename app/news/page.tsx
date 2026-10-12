import Link from "next/link";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import { MARKET_LAB } from "@/lib/market-lab";
import { listMarketLabFeed } from "@/lib/market-lab-feed";
import { MarketingChrome } from "../marketing-chrome";
import styles from "../offers/offers.module.css";

export const metadata = {
  title: "Market Lab · News · AmmoSync",
  description:
    "AmmoSync Market Lab: powder inputs, supply-chain briefs, and what is coming. Cotton to guncotton, hub shorts, honest analysis.",
  robots: { index: true, follow: true },
};

const SIGN_IN_HREF = ownerSignInPath("/app/buy");

export default function NewsPage() {
  const feed = listMarketLabFeed();
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "AmmoSync Market Lab",
    description: metadata.description,
    url: "https://ammosync.com/news",
    hasPart: feed.map((row) => ({
      "@type": "Article",
      headline: row.title,
      datePublished: row.published,
      url: `https://ammosync.com/news/${row.slug}`,
    })),
  };

  return (
    <MarketingChrome surface="news" navLabel="News" signInHref={SIGN_IN_HREF}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <main id="main" className={styles.main}>
        <p className={styles.eyebrow}>Market Lab</p>
        <h1>News that can move a box.</h1>
        <p className={styles.lede}>
          Powder starts in a field. Primers, freight, and policy move before the shelf does.
          These are AmmoSync briefs. The world wire lands when Tervory is wired — not invented tonight.
        </p>
        <p className={styles.lede}>
          After a brief, open the <Link href="/offers">Demo shelf</Link> to see seeded lots — not live U.S. prices.
        </p>
        <ul className={styles.grid}>
          {feed.map((row) => (
            <li key={row.slug} className={styles.card}>
              <small>{MARKET_LAB[row.tag].tag}</small>
              <p className={styles.status}>{row.published} · AmmoSync analysis</p>
              <h2>{row.title}</h2>
              <p>{row.dek}</p>
              <p className={styles.cardActions}>
                <Link href={`/news/${row.slug}`} className={styles.ctaSecondary}>
                  Read brief
                  <span aria-hidden>→</span>
                </Link>
              </p>
            </li>
          ))}
        </ul>
      </main>
    </MarketingChrome>
  );
}
