"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function SignalsDesk({ email }: { email: string }) {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState("Loading demand…");
  const [busy, setBusy] = useState("");
  const [sku, setSku] = useState("federal-ae9ap");
  const [boxes, setBoxes] = useState(20);
  const load = useCallback(async () => {
    try {
      const body = await readJson("/api/dealer/signals");
      setData(body);
      const open = (body.signals ?? []).filter((row: any) => row.status === "OPEN").length;
      setNotice(open === 1
        ? "1 customer order is waiting for a shop to claim it."
        : `${open} customer orders are waiting for a shop to claim them.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function take(id: string) {
    setBusy(id);
    setNotice("Claiming this order…");
    try {
      await readJson("/api/dealer/signals", {
        method: "POST",
        body: JSON.stringify({ action: "TAKE", signalId: id }),
      });
      await load();
      setNotice("You claimed this order. Next step: buy the boxes on Dealer Buy, or send stock you already have to Consign.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not claim that order.");
    } finally {
      setBusy("");
    }
  }

  async function postNeed() {
    setBusy("need");
    setNotice("Posting a shop request…");
    try {
      await readJson("/api/dealer/signals", {
        method: "POST",
        body: JSON.stringify({ productId: sku, boxes }),
      });
      await load();
      setNotice("Your shop request is on the board. Other shops can claim it.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not post the request.");
    } finally {
      setBusy("");
    }
  }

  return (
    <DealerChrome title="Demand" email={email}>
      <h1>Incoming demand</h1>
      <p className={styles.lede}>
        Licensed shops only. When a customer buys on AmmoSync, the order shows here.
        Claim it if your shop will source those boxes. Then buy them on Dealer Buy, or send stock you already have to Consign.
        You can also post what your own shop needs. A customer cannot see this page.
      </p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>
          Shop needs
          <select value={sku} onChange={(event) => setSku(event.target.value)}>
            {(data?.catalog ?? []).map((row: any) => (
              <option key={row.id} value={row.id}>{row.manufacturer} {row.mpn} · {row.caliber}</option>
            ))}
          </select>
        </label>
        <label>
          Boxes
          <input type="number" min={1} max={500} value={boxes} onChange={(event) => setBoxes(Number(event.target.value))} />
        </label>
        <button type="button" disabled={busy === "need"} onClick={() => void postNeed()}>
          {busy === "need" ? "Posting…" : "Post shop request"}
        </button>
      </div>
      <section className={styles.layout}>
        {(data?.signals ?? []).map((row: any) => (
          <article key={row.id} className={styles.card}>
            <small>
              {row.source === "CONSUMER_ORDER" ? "Customer order" : "Shop request"}
              {" · "}
              {row.status === "TAKEN" ? "Claimed" : "Open"}
            </small>
            <strong>{row.manufacturer} {row.mpn}</strong>
            <p>{row.caliber || "Exact lot"} · {row.boxes} boxes{row.amountCents ? ` · ${money.format(row.amountCents / 100)}` : ""} · {row.warehouseCode}</p>
            {row.status === "OPEN" ? (
              <div className={styles.row}>
                <button type="button" disabled={busy === row.id} onClick={() => void take(row.id)}>
                  {busy === row.id ? "Claiming…" : "Claim this order"}
                </button>
              </div>
            ) : <p>Claimed by a shop. Next step is Dealer Buy or Consign.</p>}
          </article>
        ))}
        {(data?.signals ?? []).length === 0 ? <p className={styles.empty}>No customer orders yet. When someone buys on AmmoSync, it will show here for shops.</p> : null}
      </section>
    </DealerChrome>
  );
}
