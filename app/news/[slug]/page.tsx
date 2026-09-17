import Link from "next/link";
import { notFound } from "next/navigation";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import { MARKET_LAB } from "@/lib/market-lab";
import { getMarketLabBrief, listMarketLabFeed } from "@/lib/market-lab-feed";
import styles from "../../offers/offers.module.css";

const SIGN_IN_HREF = ownerSignInPath("/app/buy");

export function generateStaticParams() {
  return listMarketLabFeed().map((row) => ({ slug: row.slug }));
}

export function generateMetadata({
  params,
}: {
  params: { slug: string };
}) {
  const brief = getMarketLabBrief(params.slug);
  if (!brief) return { title: "Market Lab · AmmoSync" };
  return {
    title: `${brief.title} · Market Lab · AmmoSync`,
    description: brief.dek,
    robots: { index: true, follow: true },
  };
}

export default function NewsBriefPage({
  params,
}: {
  params: { slug: string };
}) {
  const brief = getMarketLabBrief(params.slug);
  if (!brief) notFound();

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
          <Link href="/offers">Live shelf</Link>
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
          <p key={paragraph.slice(0, 24)} className={styles.lede}>
            {paragraph}
          </p>
        ))}
        <div className={styles.ctaRow}>
          <Link href="/news" className={styles.ctaSecondary}>
            All briefs
          </Link>
          <Link href="/app/buy" className={styles.ctaPrimary}>
            Open Buy
            <span aria-hidden>→</span>
          </Link>
        </div>
      </main>

      <footer className={styles.footer}>
        <span>© {new Date().getFullYear()} AmmoSync</span>
        <span>
          <Link href="/news">Market Lab</Link>
          {" · "}
          <Link href="/">Home</Link>
        </span>
      </footer>
    </div>
  );
}
