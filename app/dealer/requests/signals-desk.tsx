"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function SignalsDesk({ email }: { email: string }) {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState("Loading buy signals…");
  const [busy, setBusy] = useState("");
  const [sku, setSku] = useState("federal-ae9ap");
  const [boxes, setBoxes] = useState(20);
  const load = useCallback(async () => {
    try {
      const body = await readJson("/api/dealer/signals");
      setData(body);
      const open = (body.signals ?? []).filter((row: any) => row.status === "OPEN").length;
      setNotice(`${open} open fills. Consumer demand is visible to shops. A consumer account cannot take a fill.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function take(id: string) {
    setBusy(id);
    setNotice("Taking this fill…");
    try {
      await readJson("/api/dealer/signals", {
        method: "POST",
        body: JSON.stringify({ action: "TAKE", signalId: id }),
      });
      await load();
      setNotice("You took that fill. Source it, then consign or pickup-buy to put it on the network.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Take failed.");
    } finally {
      setBusy("");
    }
  }

  async function postNeed() {
    setBusy("need");
    setNotice("Posting shop need…");
    try {
      await readJson("/api/dealer/signals", {
        method: "POST",
        body: JSON.stringify({ productId: sku, boxes }),
      });
      await load();
      setNotice("Need is on the board. Other shops can take the fill.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Need failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <DealerChrome title="Signals" email={email}>
      <h1>Buy signals</h1>
      <p className={styles.lede}>
        Dealer board only. Consumer purchases show as demand so an FFL shop can take the fill.
        A shopper never sees this page. They cannot take a fill. They cannot join Bulk Batch.
      </p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>
          Need SKU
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
        <button type="button" disabled={busy === "need"} onClick={() => void postNeed()}>Post need</button>
      </div>
      <section className={styles.layout}>
        {(data?.signals ?? []).map((row: any) => (
          <article key={row.id} className={styles.card}>
            <small>{row.source === "CONSUMER_ORDER" ? "Consumer demand" : "Shop need"} · {row.status}</small>
            <strong>{row.manufacturer} {row.mpn}</strong>
            <p>{row.caliber || "—"} · {row.boxes} boxes{row.amountCents ? ` · ${money.format(row.amountCents / 100)}` : ""} · {row.warehouseCode}</p>
            {row.status === "OPEN" ? (
              <div className={styles.row}>
                <button type="button" disabled={busy === row.id} onClick={() => void take(row.id)}>
                  {busy === row.id ? "Taking…" : "Take this fill"}
                </button>
              </div>
            ) : <p>Taken.</p>}
          </article>
        ))}
        {(data?.signals ?? []).length === 0 ? <p className={styles.empty}>No signals yet. A consumer Buy on AE9AP will land here as demand, not as a shopper sitting in the dealer portal.</p> : null}
      </section>
    </DealerChrome>
  );
}
