import Link from "next/link";
import { audienceJoinPath, ownerSignInPath } from "@/lib/owner-auth-paths";
import { DealersMapTeaser } from "./dealers-map-teaser";
import styles from "./dealers.module.css";

export const metadata = {
  title: "Dealer network · AmmoSync",
  description:
    "Dealers on one map—green joined AmmoSync locations, grey claimable shops. Join the network or open the full dealer map.",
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
            Shops on one map. <em>Green joined. Grey claimable.</em>
          </h1>
          <p className={styles.lede}>
            AmmoSync puts FFLs on a shared directory so buyers see who is already on the
            network—and so shops can claim an unjoined location instead of staying invisible.
            Green markers are joined AmmoSync dealers. Grey markers are not yet joined and
            remain claimable from the full map.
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
            Demand, discovery, and compliant handoff—without giving up control
          </h2>
          <ul className={styles.valueList}>
            <li>
              <strong>Visible on the map</strong>
              <p>
                Joined locations show as green so buyers and partners can find you. Unjoined
                shops stay grey and claimable until someone owns the listing.
              </p>
            </li>
            <li>
              <strong>Network demand paths</strong>
              <p>
                Group Buy host/fulfill roles, stock-request signaling, and later read-only POS
                visibility sit behind the dealer portal—orientation first, engines on the VPS.
              </p>
            </li>
            <li>
              <strong>Participation ladder</strong>
              <p>
                Verified → Buying Group → Connected → Performance → Strategic. Climb with
                contribution; scoring and POS connectors are Coming next, not live on the Worker.
              </p>
            </li>
          </ul>
        </section>

        <section className={styles.mapSection} aria-labelledby="teaser-title">
          <p className={styles.sectionEyebrow}>Anonymous map teaser</p>
          <h2 id="teaser-title" className={styles.sectionTitle}>
            Preview the network without signing in
          </h2>
          <p className={styles.sectionLede}>
            Same MapCanvas and participation legend as the public dealer map—demo pins only
            until you open the full directory and claim path.
          </p>
          <DealersMapTeaser />
        </section>

        <section className={styles.joinBand} aria-labelledby="join-title">
          <div>
            <p className={styles.sectionEyebrow}>Ready to connect your shop?</p>
            <h2 id="join-title">Join as a dealer, then claim on the map</h2>
            <p>
              Sign in with Google, complete dealer membership, then open the dealer portal to
              claim a grey listing and work the network paths (tiers, questionnaire, Group Buy,
              stock request, POS orientation).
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
