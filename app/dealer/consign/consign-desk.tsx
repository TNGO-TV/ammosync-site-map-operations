"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";
import type { DeskModel } from "../../desk-types";

export function ConsignDesk({ email }: { email: string }) {
  const [model, setModel] = useState<DeskModel | null>(null);
  const [notice, setNotice] = useState("Loading dealer catalog…");
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState(100);
  const [ask, setAsk] = useState(13.25);
  const load = useCallback(async () => {
    try {
      setModel(await readJson("/api/model?audience=DEALER"));
      setNotice("Submit sealed lots for vault inspection. Payment to you is not live. Customers never see this.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => {
    void (async () => { await load(); })();
  }, [load]);

  async function consign(productId: string) {
    const accountId = model?.purchasingAccount?.accountId;
    if (!accountId) return;
    setBusy(true);
    try {
      await readJson("/api/exchange/consignments", {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          productId,
          quantity: qty,
          askUnitPriceCents: Math.round(ask * 100),
          stateCode: "AZ",
        }),
      });
      await load();
      setNotice("Consignment submitted. Inspection is the next step. Payment to you is not live.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Consign failed.");
    } finally {
      setBusy(false);
    }
  }

  async function inspect(consignmentId: string) {
    const accountId = model?.purchasingAccount?.accountId;
    if (!accountId) return;
    setBusy(true);
    try {
      await readJson(`/api/exchange/consignments/${consignmentId}/approve`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          inspectionConfirmed: true,
          note: "Factory-sealed inventory received and inspected.",
        }),
      });
      await load();
      setNotice("Inspection recorded. Vault Verified listing is live. Payment to you is not live.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Inspection failed.");
    } finally {
      setBusy(false);
    }
  }

  const consignments = model?.exchange?.consignments ?? model?.exchange?.dealerConsignments ?? [];

  return (
    <DealerChrome title="Consign" email={email}>
      <h1>Dealer consign</h1>
      <p className={styles.lede}>
        Send sealed lots you already have into our vault. This is sell-to-us, not List stock for shops and not pay-the-shop.
        AmmoSync inspects before anything is listed. Payment to you is not live. Customers never see this desk.
      </p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>Boxes <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></label>
        <label>Ask $/box <input type="number" min={1} step={0.01} value={ask} onChange={(e) => setAsk(Number(e.target.value))} /></label>
      </div>
      <section className={styles.layout}>
        {(model?.products ?? []).map((product) => (
          <article key={product.id} className={styles.card}>
            <small>SKU</small>
            <strong>{product.manufacturer} {product.mpn}</strong>
            <div className={styles.row}>
              <button type="button" disabled={busy} onClick={() => void consign(product.id)}>Submit consignment</button>
            </div>
          </article>
        ))}
        {consignments.map((item) => (
          <article key={item.id} className={styles.card}>
            <small>{item.status}</small>
            <strong>{item.manufacturer ? `${item.manufacturer} ${item.mpn}` : item.productId}</strong>
            <p>{item.quantity} boxes · {((item.askUnitPriceCents ?? 0) / 100).toFixed(2)} ask</p>
            {item.status === "SUBMITTED" ? (
              <div className={styles.row}>
                <button type="button" disabled={busy} onClick={() => void inspect(item.id)}>Inspection complete</button>
                <p>Trainer step. AmmoSync inspects in the live machine. Payment is not live.</p>
              </div>
            ) : null}
            {item.status === "LISTED" ? <p>Vault Verified listing is live on Trade for AmmoSync accounts. This is not a shop payout.</p> : null}
          </article>
        ))}
      </section>
    </DealerChrome>
  );
}
