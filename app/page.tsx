import Link from "next/link";
import { TerminalShell } from "@/app/_terminal/TerminalShell";
import { SIX_HUB_NETWORK } from "@/lib/api-client";

const PORTAL_DESKS = [
  {
    href: "/client",
    code: "01 · CLIENT",
    title: "Client Portal",
    summary:
      "Live SKU trading table sorted by True Landed CPR, Caliber/Grain/Casing filters, Buyer ZIP freight routing, My Vault custody, and 2A-friendly / AMMOSYNC_CREDIT checkout.",
    cta: "Open Client Portal",
  },
  {
    href: "/dealer",
    code: "02 · DEALER (FFL)",
    title: "Dealer Portal · Verified FFLs Only",
    summary:
      "Strictly separated wholesale desk. 6-hub Bulk/Batch/Pallet ordering, live dealer_buy_signals out-of-stock board, vault-verified consignments, and ACH / Bank Transfer settlement only.",
    cta: "Open Dealer Portal",
  },
  {
    href: "/ops",
    code: "03 · OPS",
    title: "Operations Portal",
    summary:
      "6-hub inventory overview, FFL verification queue, buyback inspection & settlement queue, signal routing monitor, and daily reconciliation close.",
    cta: "Open Operations",
  },
  {
    href: "/lab",
    code: "04 · LAB",
    title: "Market Lab",
    summary:
      "7d / 30d / 90d shortage and price forecast dashboard, Tiger spot vs. market index, shortage probability curves, and macro drivers (shipping, weather, geopolitics).",
    cta: "Open Market Lab",
  },
] as const;

export default function TerminalHomePage() {
  return (
    <TerminalShell activeRoute="/" statusBadge="LIVE PRODUCTION">
      <div className="term-title-bar">
        <div>
          <h1 className="term-h1">AmmoSync Exchange Terminal · ammosync.co.za</h1>
          <p className="term-subtitle">
            Institutional ammunition commerce, 6-hub vault custody, verified FFL wholesale, and Market Lab telemetry
          </p>
        </div>
        <div className="term-actions-row">
          <Link href="/client" className="term-btn term-btn-primary">
            Launch Client Desk
          </Link>
          <Link href="/dealer" className="term-btn">
            Dealer FFL Desk
          </Link>
        </div>
      </div>

      <section className="term-grid-2" aria-label="Production portals">
        {PORTAL_DESKS.map((desk) => (
          <article key={desk.href} className="term-panel">
            <div className="term-panel-head">
              <h2 className="term-panel-title">{desk.title}</h2>
              <span className="term-badge">{desk.code}</span>
            </div>
            <div
              className="term-panel-body"
              style={{
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 14,
                flex: 1,
              }}
            >
              <p style={{ margin: 0, color: "var(--term-text-muted)", fontSize: 12 }}>
                {desk.summary}
              </p>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-dim)" }}>
                  ROUTE: {desk.href}
                </span>
                <Link href={desk.href} className="term-btn term-btn-primary">
                  {desk.cta}
                </Link>
              </div>
            </div>
          </article>
        ))}
      </section>

      <section className="term-panel" aria-labelledby="network-hubs-heading">
        <div className="term-panel-head">
          <h2 id="network-hubs-heading" className="term-panel-title">
            6-Hub Custody &amp; Fulfillment Network
          </h2>
          <span className="term-mono" style={{ fontSize: 11, color: "var(--term-text-muted)" }}>
            AZ · NV · CA · FL · TX · GA
          </span>
        </div>
        <div className="term-grid-6">
          {SIX_HUB_NETWORK.map((hub) => (
            <div key={hub.code} className="term-kpi-cell">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="term-badge">{hub.code}</span>
                <span className="term-mono" style={{ fontSize: 10, color: "var(--term-text-dim)" }}>
                  {hub.warehouseCode}
                </span>
              </div>
              <span className="term-mono" style={{ fontSize: 12, marginBlockStart: 4 }}>
                {hub.name}
              </span>
              <span className="term-kpi-sub">{hub.city}</span>
            </div>
          ))}
        </div>
      </section>
    </TerminalShell>
  );
}
