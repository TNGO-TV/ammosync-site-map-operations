"use client";

import { useCallback, useEffect, useState } from "react";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";

type DeskOrder = {
  id: string;
  productId: string;
  quantity: number;
  amountCents: number;
  status: string;
  fulfillment: string;
  warehouseHoldRef?: string | null;
  paymentAuthorizationRef?: string | null;
  manufacturer: string;
  mpn: string;
};

function actionFor(order: DeskOrder): "RESERVE" | "CONFIRM" | null {
  if (order.status === "ALLOCATED" && order.fulfillment === "STORAGE") return "RESERVE";
  if (order.status === "PICKUP_RESERVED") return "CONFIRM";
  return null;
}

function actionLabel(action: "RESERVE" | "CONFIRM") {
  return action === "RESERVE" ? "Request warehouse pickup" : "Confirm handoff";
}

export function DeliverDesk({ email }: { email: string }) {
  const [model, setModel] = useState<{ purchasingAccount?: { accountId?: string } | null; recentOrders?: DeskOrder[] } | null>(null);
  const [warehouses, setWarehouses] = useState<Array<{ code: string; name: string; stateCode: string }>>([]);
  const [notice, setNotice] = useState("Loading handoffs…");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const [nextModel, network] = await Promise.all([
        readJson("/api/model?audience=CONSUMER"),
        readJson("/api/warehouses"),
      ]);
      setModel(nextModel);
      setWarehouses(Array.isArray(network.warehouses) ? network.warehouses : []);
      setNotice("Vault-held orders can request pickup. Reserved pickup can be confirmed for FFL handoff.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => {
    void (async () => { await load(); })();
  }, [load]);
  const accountId = model?.purchasingAccount?.accountId;
  const orders: DeskOrder[] = model?.recentOrders ?? [];

  async function handoff(order: DeskOrder, action: "RESERVE" | "CONFIRM") {
    if (!accountId) {
      setNotice("Deliver needs the purchasing account. Refresh once, then try the button again.");
      return;
    }
    setBusy(true);
    try {
      const result = await readJson(`/api/orders/${order.id}/handoff`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          action,
        }),
      });
      await load();
      setNotice(
        result.order?.status === "READY_FOR_HANDOFF"
          ? `${order.manufacturer} ${order.mpn} is ready at the warehouse for FFL pickup.`
          : `${order.manufacturer} ${order.mpn} is reserved for warehouse pickup. Confirm when you want it handed off.`,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Handoff failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PathChrome title="Deliver" email={email}>
      <h1>Deliver</h1>
      <p className={styles.lede}>
        Handoff board for purchases: vault hold or warehouse pickup. Request pickup from a vault order,
        then confirm the handoff. Boxes stay exact-lot. No meetup.
      </p>
      <p className={styles.notice}>{notice}</p>
      <section className={styles.layout}>
        {orders.map((order) => {
          const action = actionFor(order);
          return (
            <article key={order.id} className={styles.card}>
              <small>{order.fulfillment} · {order.status}</small>
              <strong>{order.manufacturer} {order.mpn}</strong>
              <p>{order.quantity} boxes · {(order.amountCents / 100).toFixed(2)}</p>
              <p>{order.warehouseHoldRef || order.paymentAuthorizationRef || order.id}</p>
              {action ? (
                <div className={styles.row}>
                  <button type="button" disabled={busy} onClick={() => void handoff(order, action)}>
                    {actionLabel(action)}
                  </button>
                </div>
              ) : order.status === "READY_FOR_HANDOFF" ? (
                <p>Ready at the warehouse for FFL pickup.</p>
              ) : null}
            </article>
          );
        })}
        {orders.length === 0 ? <p className={styles.empty}>No deliveries yet. A vault Buy order will show here.</p> : null}
      </section>
      <section className={styles.layout}>
        <article className={styles.card}>
          <small>NETWORK</small>
          <strong>Warehouses</strong>
          {warehouses.map((warehouse) => (
            <p key={warehouse.code}>{warehouse.name} · {warehouse.stateCode} · {warehouse.code}</p>
          ))}
          {warehouses.length === 0 ? <p>Warehouse list loads with this desk.</p> : null}
        </article>
      </section>
    </PathChrome>
  );
}
