"use client";

import styles from "./customer-dashboard.module.css";
import type { PortalVerificationTone } from "./portal-dashboard-shell";

export type MissionControlPanelView = {
  id: string;
  label: string;
  status: string;
  tone?: PortalVerificationTone;
  detail: string;
};

export function OperationsMissionControlPanels({
  panels,
}: {
  panels: ReadonlyArray<MissionControlPanelView>;
}) {
  return (
    <section className={styles.heroCard} aria-labelledby="ops-mission-control-title">
      <header className={styles.cardHeader}>
        <div>
          <p>Mission Control</p>
          <h2 id="ops-mission-control-title">Four honest panels</h2>
        </div>
      </header>
      <p className={styles.emptyCopy}>
        Snapshot book on this navy desk. Hermes is not attached. Stripe is TEST. This shell does not invent a live agent or live cash.
      </p>
      {panels.length === 0 ? (
        <p className={styles.emptyCopy}>
          Mission Control book is unread. Empty stays empty. Hermes is not attached.
        </p>
      ) : (
        <div className={styles.frameGrid}>
          {panels.map((row) => (
            <article key={row.id} className={styles.frameTile}>
              <span>{row.status}</span>
              <strong>{row.label}</strong>
              <p>{row.detail}</p>
              <small>{row.tone ?? "pending"}</small>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
