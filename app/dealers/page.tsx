import Link from "next/link";
import { audienceJoinPath, ownerSignInPath } from "@/lib/owner-auth-paths";
import { DealersMapTeaser } from "./dealers-map-teaser";
import styles from "./dealers.module.css";

export const metadata = {
  title: "Dealer network · AmmoSync",
  description:
    "ATF publishes U.S. FFL names and premise addresses. Claim turns the shop green on the AmmoSync map. Enrichment is in progress — not a live field on every pin.",
};

const JOIN_DEALER_HREF = audienceJoinPath("DEALER", "/dealer");
const SIGN_IN_DEALER_HREF = ownerSignInPath("/dealer");

export default function DealersNetworkPage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="AmmoSync home">
          <span className={styles.brandMark} aria-hidden />
          <strong>Ammo</strong>
          <span>Sync</span>
        </Link>
        <nav className={styles.headerNav} aria-label="Dealers">
          <Link href="/">Home</Link>
          <Link href="/dealer-map">Full map</Link>
          <Link href={SIGN_IN_DEALER_HREF} className={styles.headerCta}>
            Sign in
          </Link>
        </nav>
      </header>

      <main className={styles.main}>
        <section className={styles.hero} aria-labelledby="dealers-hero-title">
          <p className={styles.eyebrow}>Dealer network</p>
          <h1 id="dealers-hero-title">
            Grey until claimed. <em>Green on the network.</em>
          </h1>
          <p className={styles.lede}>
            ATF publishes every U.S. FFL each month as a company name and a premise address. That is the public file.
            AmmoSync starts from that list. Website, phone, and email are enrichment in progress — not a live field on every pin tonight.
            When a shop claims the listing, the pin goes green and the dealer is on AmmoSync.
          </p>
          <div className={styles.ctaRow}>
            <Link href={JOIN_DEALER_HREF} className={styles.ctaPrimary}>
              Join as a dealer
              <span aria-hidden>→</span>
            </Link>
            <Link href="/dealer-map" className={styles.ctaSecondary}>
              Open full dealer map
              <span aria-hidden>→</span>
            </Link>
          </div>
        </section>

        <section className={styles.valueGrid} aria-labelledby="why-join-title">
          <p className={styles.sectionEyebrow}>Why dealers join</p>
          <h2 id="why-join-title" className={styles.sectionTitle}>
            Claim the listing. Join the network.
          </h2>
          <ul className={styles.valueList}>
            <li>
              <strong>Visible on the map</strong>
              <p>
                Unjoined shops stay grey. Claim turns the pin green. Buyers and other licensed shops can find you.
              </p>
            </li>
            <li>
              <strong>Signals and Bulk Batch</strong>
              <p>
                Customer demand lands on Signals. Volume for FFLs is Bulk Batch. Customers never see those boards.
              </p>
            </li>
            <li>
              <strong>ATF first, enrichment next</strong>
              <p>
                The registry starts as name and address. Phone, web, and email are enrichment in progress — not a live field on every pin tonight.
              </p>
            </li>
          </ul>
        </section>

        <section className={styles.mapSection} aria-labelledby="teaser-title">
          <p className={styles.sectionEyebrow}>Map</p>
          <h2 id="teaser-title" className={styles.sectionTitle}>
            Preview the network without signing in
          </h2>
          <p className={styles.sectionLede}>
            Same legend as the full map. Green joined. Grey claimable. Open the directory to claim a listing.
          </p>
          <DealersMapTeaser />
        </section>

        <section className={styles.joinBand} aria-labelledby="join-title">
          <div>
            <p className={styles.sectionEyebrow}>Ready to connect your shop?</p>
            <h2 id="join-title">Join as a dealer, then claim on the map</h2>
            <p>
              Sign in, take dealer membership, claim the grey listing that is your shop. The pin goes green.
            </p>
          </div>
          <div className={styles.ctaRow}>
            <Link href={JOIN_DEALER_HREF} className={styles.ctaPrimary}>
              Join as a dealer
              <span aria-hidden>→</span>
            </Link>
            <Link href="/dealer-map" className={styles.ctaSecondary}>
              Browse dealer map
              <span aria-hidden>→</span>
            </Link>
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <span>© {new Date().getFullYear()} AmmoSync</span>
        <span>
          <Link href="/">Marketing home</Link>
          {" · "}
          <Link href="/dealer-map">Dealer map</Link>
          {" · "}
          <Link href={SIGN_IN_DEALER_HREF}>Sign in</Link>
        </span>
      </footer>
    </div>
  );
}
