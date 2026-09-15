"use client";

import { useCallback, useEffect, useState } from "react";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";

export function DeliverDesk({ email }: { email: string }) {
  const [model, setModel] = useState<any>(null);
  const [notice, setNotice] = useState("Loading handoffs…");
  const load = useCallback(async () => {
    try {
      setModel(await readJson("/api/model?audience=CONSUMER"));
      setNotice("Orders show vault storage vs warehouse pickup. Place Buy as pickup to create a handoff.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <PathChrome title="Deliver" email={email}>
      <h1>Deliver</h1>
      <p className={styles.lede}>Handoff board for purchases: vault hold or warehouse pickup. New handoffs start on Buy with fulfillment set to pickup.</p>
      <p className={styles.notice}>{notice}</p>
      <section className={styles.layout}>
        {(model?.recentOrders ?? []).map((order: any) => (
          <article key={order.id} className={styles.card}>
            <small>{order.fulfillment} · {order.status}</small>
            <strong>{order.manufacturer} {order.mpn}</strong>
            <p>{order.quantity} boxes · {(order.amountCents / 100).toFixed(2)}</p>
            <p>{order.warehouseHoldRef || order.paymentAuthorizationRef || order.id}</p>
          </article>
        ))}
        {(model?.recentOrders ?? []).length === 0 ? <p className={styles.empty}>No deliveries yet. Place a Buy first.</p> : null}
      </section>
    </PathChrome>
  );
}
