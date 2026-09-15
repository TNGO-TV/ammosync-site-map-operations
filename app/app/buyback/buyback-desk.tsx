"use client";

import { useCallback, useEffect, useState } from "react";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";

export function BuybackDesk({ email }: { email: string }) {
  const [model, setModel] = useState<any>(null);
  const [notice, setNotice] = useState("Loading positions…");
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState(1);
  const load = useCallback(async () => {
    try {
      setModel(await readJson("/api/model?audience=CONSUMER"));
      setNotice("Request an AmmoSync buyback on vaulted sealed boxes.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const accountId = model?.purchasingAccount?.accountId;

  async function requestBuyback(productId: string) {
    if (!accountId) return;
    setBusy(true);
    try {
      const result = await readJson("/api/buybacks", {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          productId,
          quantity: qty,
        }),
      });
      await load();
      setNotice(`Buyback ${result.buyback?.status ?? "submitted"}. Indicative ${(result.buyback?.indicativeTotalCents / 100).toFixed(2)}.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Buyback failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PathChrome title="Buyback" email={email}>
      <h1>AmmoSync buyback</h1>
      <p className={styles.lede}>You sell sealed vault boxes back to AmmoSync. Review, inspection, then settlement. Not a member-to-member trade.</p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>Boxes <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></label>
      </div>
      <section className={styles.layout}>
        {(model?.positions ?? []).map((position: any) => (
          <article key={position.productId} className={styles.card}>
            <small>Vault position</small>
            <strong>{position.manufacturer} {position.mpn}</strong>
            <p>{position.availableForBuybackBoxes ?? 0} boxes available to sell back</p>
            <div className={styles.row}>
              <button type="button" disabled={busy} onClick={() => void requestBuyback(position.productId)}>Request buyback</button>
            </div>
          </article>
        ))}
        {(model?.buybacks ?? []).map((item: any) => (
          <article key={item.id} className={styles.card}>
            <small>{item.status}</small>
            <strong>{item.manufacturer} {item.mpn}</strong>
            <p>{item.quantity} boxes · indicative {(item.indicativeTotalCents / 100).toFixed(2)}</p>
          </article>
        ))}
      </section>
    </PathChrome>
  );
}
