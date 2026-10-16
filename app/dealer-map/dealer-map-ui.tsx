// Dealer map UI to approved Figma frame 20:1479 (geographic basemap node 93:2).
// Static by design: no data source, no registry, no API, no database. Pins show a clean empty state.
import Link from "next/link";
import styles from "./dealer-map-ui.module.css";

export const DEALER_MAP_NAV = [
  { label: "Signals", href: "/dealer/signals" },
  { label: "Rescue", href: "/dealer/signals" },
  { label: "Dealer Buy", href: "/dealer/buy" },
  { label: "Bulk Batch", href: "/dealer/bulk-batch" },
  { label: "Payouts", href: "/dealer/payouts" },
] as const;
export const DEALER_MAP_MORE_NAV = [{ label: "Consign", href: "/dealer/consign" }] as const;
export const DEALER_MAP_PINS: ReadonlyArray<never> = [];
export const DEALER_MAP_CAPTURE = false;

export function DealerMapUi() {
  const pins = DEALER_MAP_PINS;
  return (
    <div className={styles.frame} data-node-id="20:1479">
      <aside className={styles.sidebar} aria-label="Dealer Portal">
        <div className={styles.brand}><strong>AmmoSync</strong><small>Dealer Portal</small></div>
        <p className={styles.kicker}>MAIN MENU</p>
        <nav aria-label="Main menu" className={styles.nav}>
          {DEALER_MAP_NAV.map((item) => <Link key={item.label} href={item.href}>{item.label}</Link>)}
        </nav>
        <p className={styles.kicker}>MORE</p>
        <nav aria-label="More" className={styles.nav}>
          {DEALER_MAP_MORE_NAV.map((item) => <Link key={item.label} href={item.href}>{item.label}</Link>)}
        </nav>
        <p className={styles.sideBadge}>TEST · capture off</p>
      </aside>
      <main className={styles.main}>
        <header className={styles.topbar}>
          <h1>Dealer map</h1>
          <div className={styles.topActions}><span className={styles.help}>Help</span><span className={styles.badge}>TEST · capture off</span></div>
        </header>
        <div className={styles.workspace}>
          <section className={styles.command}>
            <div>
              <p className={styles.eyebrow}>DEALER MAP</p>
              <h2>Grey until claimed.</h2>
              <p>ATF publishes FFL names and premise addresses. Grey until claimed. Claim turns green. Map Claim is not a Rescue. Green when the shop joins AmmoSync.</p>
            </div>
            <button type="button" className={styles.claim} disabled aria-disabled="true" title="Claim opens when the map goes live">Claim</button>
          </section>
          <p className={styles.path}>/dealer-map</p>
          <div className={styles.legend}>
            <span><i className={styles.grey} />Grey = unjoined</span>
            <span><i className={styles.green} />Green = claimed</span>
            <span><i className={styles.amber} />Amber = paused</span>
            <span className={styles.note}>Map Claim is not a Rescue.</span>
          </div>
          <section className={styles.map} aria-label="Dealer map" data-pin-count={pins.length}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className={styles.basemap} src="/dealer-map/basemap-geographic.png" alt="Map of Nevada and neighbouring states" />
            {pins.length === 0 && (
              <div className={styles.empty} role="status" data-testid="dealer-map-empty">
                <strong>No pins yet</strong>
                <span>Dealer locations are not on the map yet. Pins appear here when the map goes live.</span>
              </div>
            )}
          </section>
          <div className={styles.detail}>
            <article className={styles.card}>
              <p className={styles.cardKicker}>UNCLAIMED</p>
              <h3>No location selected</h3>
              <p>Grey until claimed. Nothing to show until pins are on the map.</p>
            </article>
            <article className={styles.card}>
              <p className={styles.cardKickerClaimed}>CLAIMED</p>
              <h3>No claimed locations yet</h3>
              <p>Claim turns a pin green. Map Claim is not a Rescue.</p>
            </article>
          </div>
          <p className={styles.foot}>City and state only, no street. No coordinates = list only, no pin. Map Claim ≠ Rescue · TEST · capture off.</p>
        </div>
      </main>
    </div>
  );
}
