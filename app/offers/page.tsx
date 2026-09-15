import Link from "next/link";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import { OffersBoard } from "./offers-board";
import styles from "./offers.module.css";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Offers · AmmoSync",
  description:
    "Six AmmoSync consumer paths—Buy, Group Buy, Trade, Buyback, Deliver, Store—ready for signed-in live tests. No money movement from this page.",
};

const SIGN_IN_HREF = ownerSignInPath("/app");

export default function OffersPage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="AmmoSync home">
          <span className={styles.brandMark} aria-hidden />
          <strong>Ammo</strong>
          <span>Sync</span>
        </Link>
        <nav className={styles.headerNav} aria-label="Offers">
          <Link href="/">Home</Link>
          <Link href="/dealers">Dealers</Link>
          <Link href="/dealer-map">Dealer map</Link>
          <Link href={SIGN_IN_HREF} className={styles.headerCta}>
            Sign in
          </Link>
        </nav>
      </header>

      <main className={styles.main}>
        <p className={styles.eyebrow}>Consumer offers</p>
        <h1>
          Six paths. One loop.
          <em> Ready for live tests.</em>
        </h1>
        <p className={styles.lede}>
          This is the public Offers board. Each card opens the real signed-in consumer
          path. Checkout, pooling, Exchange matching, and payouts stay fail-closed.
          No national write. No money movement from this page.
        </p>
        <div className={styles.ctaRow}>
          <Link href="/app" className={styles.ctaPrimary}>
            Consumer app
            <span aria-hidden>→</span>
          </Link>
          <Link href="/api/offers" className={styles.ctaSecondary}>
            Catalog API
          </Link>
        </div>

        <OffersBoard />
      </main>

      <footer className={styles.footer}>
        <span>© {new Date().getFullYear()} AmmoSync</span>
        <span>
          <Link href="/">Marketing home</Link>
          {" · "}
          <Link href="/dealer-map">Dealer map</Link>
          {" · "}
          <Link href={SIGN_IN_HREF}>Sign in</Link>
        </span>
      </footer>
    </div>
  );
}
