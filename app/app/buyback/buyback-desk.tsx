"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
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
      setNotice("Request. AmmoSync reviews. You accept or cancel the firm offer. Then inspection and 14-day cash hold.");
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
      setNotice(`Buyback ${result.buyback?.status ?? "submitted"}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Buyback failed.");
    } finally {
      setBusy(false);
    }
  }

  async function acceptOffer(id: string, settlementMethod: "AMMOSYNC_CREDIT" | "CASH_PAYOUT") {
    if (!accountId) return;
    setBusy(true);
    try {
      const body = await readJson(`/api/buybacks/${id}/accept`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          settlementMethod,
        }),
      });
      await load();
      const status = (body as { buyback?: { status?: string } })?.buyback?.status;
      setNotice(
        settlementMethod === "AMMOSYNC_CREDIT"
          ? `Accepted as credit${status ? ` · ${status}` : ""}. Open Account.`
          : `Accepted as cash on the 14-day hold${status ? ` · ${status}` : ""}. Open Account to complete the hold.`,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Accept failed.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelOffer(id: string) {
    if (!accountId) return;
    setBusy(true);
    try {
      await readJson(`/api/buybacks/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
        }),
      });
      await load();
      setNotice("Buyback cancelled.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Cancel failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PathChrome title="Buyback" email={email}>
      <h1>AmmoSync buyback</h1>
      <p className={styles.lede}>You sell sealed vault boxes to AmmoSync. Not a member trade.</p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>Boxes <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></label>
      </div>
      <section className={styles.layout}>
        {(model?.positions ?? []).length === 0 && (model?.buybacks ?? []).length === 0 ? (
          <p className={styles.empty}>No vault boxes to sell back. <Link href="/app/buy">Scoop yours</Link> first.</p>
        ) : null}
        {(model?.positions ?? []).map((position: any) => (
          <article key={position.productId} className={styles.card}>
            <small>Vault position</small>
            <strong>{position.manufacturer} {position.mpn}</strong>
            <p>{position.availableForBuybackBoxes ?? 0} boxes free to sell back</p>
            <div className={styles.row}>
              <button type="button" disabled={busy} onClick={() => void requestBuyback(position.productId)}>Request buyback</button>
            </div>
          </article>
        ))}
        {(model?.buybacks ?? []).map((item: any) => (
          <article key={item.id} className={styles.card}>
            <small>{item.status}</small>
            <strong>{item.manufacturer} {item.mpn}</strong>
            <p>{item.quantity} boxes · indicative {((item.indicativeTotalCents ?? 0) / 100).toFixed(2)}</p>
            {item.status === "OFFERED" ? (
              <div className={styles.row}>
                <button type="button" disabled={busy} onClick={() => void acceptOffer(item.id, "AMMOSYNC_CREDIT")}>Accept as credit</button>
                <button type="button" disabled={busy} onClick={() => void acceptOffer(item.id, "CASH_PAYOUT")}>Accept as cash</button>
                <button type="button" disabled={busy} onClick={() => void cancelOffer(item.id)}>Cancel</button>
              </div>
            ) : null}
          </article>
        ))}
      </section>
    </PathChrome>
  );
}
