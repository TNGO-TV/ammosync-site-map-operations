import type { CentralNodeSnapshot, ConnectionStatus, GraphSeries } from "@/lib/central-node";
import styles from "./central-node.module.css";

function statusClass(status: ConnectionStatus): string {
  if (status === "sandbox") return styles.sandbox;
  if (status === "live") return styles.live;
  return styles.planned;
}

function EmptyGraph({ series }: { series: GraphSeries }) {
  return (
    <div className={styles.graph}>
      <svg viewBox="0 0 160 48" role="img" aria-label={`${series.label} graph`}>
        <title>{series.label}</title>
        <line x1="4" y1="40" x2="156" y2="40" stroke="#2a3a4f" strokeDasharray="3 3" />
        {series.points.length > 1 ? (
          <polyline
            fill="none"
            stroke="#f3b42a"
            strokeWidth="1.5"
            points={series.points.map((point, index) => {
              const x = 4 + (index / (series.points.length - 1)) * 152;
              const max = Math.max(...series.points.map((row) => row.v), 1);
              const y = 40 - (point.v / max) * 32;
              return `${x},${y}`;
            }).join(" ")}
          />
        ) : null}
      </svg>
      <p className={styles.graphEmpty}>
        {series.points.length === 0
          ? (series.emptyReason ?? "No points yet.")
          : `${series.points.length} ${series.honesty} point${series.points.length === 1 ? "" : "s"}.`}
      </p>
    </div>
  );
}

export function CentralNodeBoard({ snapshot }: { snapshot: CentralNodeSnapshot }) {
  const seriesById = new Map(snapshot.series.map((row) => [row.connectionId, row]));

  return (
    <section className={styles.board}>
      <header>
        <p className={styles.eyebrow}>Central node</p>
        <h1 className={styles.title}>Connection registry</h1>
        <p className={styles.lede}>
          AmmoSync is the node. Stripe and Delivery sandbox health and series
          update when client Deposit / Request Delivery and dealer Request payout
          fire. Tervory (Base / Tiger / Market Lab) stay planned until those
          engines attach. Graphs stay empty or sandbox — never live money.
          Customer pays AmmoSync only.
        </p>
      </header>

      <ul className={styles.rules}>
        <li>Client and dealer portals never mix</li>
        <li>PRODUCTION capture off</li>
        <li>No national DB writes</li>
        <li>Dealer sell stays on /dealer</li>
      </ul>

      <ul className={styles.grid}>
        {snapshot.connections.map((connection) => {
          const series = seriesById.get(connection.id);
          return (
            <li key={connection.id} className={styles.card}>
              <span className={`${styles.status} ${statusClass(connection.status)}`}>
                {connection.status}
              </span>
              <h2>{connection.label}</h2>
              <p>{connection.opsSummary}</p>
              <p>
                Last health: {connection.lastHealth
                  ? `${connection.lastHealth.ok ? "ok" : "not ready"} · ${connection.lastHealth.summary}`
                  : "No health row yet."}
              </p>
              {series ? <EmptyGraph series={series} /> : null}
              <p>Plug in: {connection.plug.attach}</p>
            </li>
          );
        })}
      </ul>

      <section className={styles.card}>
        <h2 className={styles.sectionTitle}>Four Peaks hub display</h2>
        <p>{snapshot.hubs.note}</p>
        <ul className={styles.hubs}>
          {snapshot.hubs.hubs.map((hub) => (
            <li key={hub.code}>{hub.code} · {hub.stateCode}</li>
          ))}
        </ul>
      </section>

      <section className={styles.card}>
        <h2 className={styles.sectionTitle}>Dealer map</h2>
        <p>{snapshot.dealerMap.note}</p>
        <p>Audience: dealer portal only. Customer visible: no.</p>
      </section>

      <section>
        <h2 className={styles.sectionTitle}>Tervory feed slots</h2>
        <ul className={styles.grid}>
          {snapshot.tervory.map((slot) => (
            <li key={slot.slot} className={styles.card}>
              <span className={`${styles.status} ${styles.planned}`}>{slot.status}</span>
              <h3>{slot.connectionId}</h3>
              <p>{slot.detail}</p>
              <p>Transport: {slot.transport} {slot.path}. National writes: {slot.nationalDbWrites}.</p>
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
