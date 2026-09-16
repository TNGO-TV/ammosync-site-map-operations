"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function SignalsDesk({ email }: { email: string }) {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState("Loading signals…");
  const [busy, setBusy] = useState("");
  const [sku, setSku] = useState("federal-ae9ap");
  const [boxes, setBoxes] = useState(20);
  const load = useCallback(async () => {
    try {
      const body = await readJson("/api/dealer/signals");
      setData(body);
      const open = (body.signals ?? []).filter((row: any) => row.status === "OPEN").length;
      setNotice(open === 1
        ? "1 row is open on tonight's board. Uber routing is not live yet."
        : `${open} rows are open on tonight's board. Uber routing is not live yet.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function take(id: string) {
    setBusy(id);
    setNotice("Claiming…");
    try {
      await readJson("/api/dealer/signals", {
        method: "POST",
        body: JSON.stringify({ action: "TAKE", signalId: id }),
      });
      await load();
      setNotice("Claimed on tonight's board. This is not yet a reserve at your counter.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not claim that row.");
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
      setNotice("Shop request posted. Dead-stock reserve is not live yet.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not post the request.");
    } finally {
      setBusy("");
    }
  }

  return (
    <DealerChrome title="Signals" email={email}>
      <h1>Signals</h1>
      <p className={styles.lede}>
        Licensed shops only. Signals is becoming an Uber lane for ammo we do not hold.
        A customer who cannot find a SKU releases a Signal. It goes first to the nearest networked shop that has that stock — including dead stock you want to move.
        AmmoSync buys it and reserves it at your counter. The lot is ours. The customer pays delivery at checkout, or they do not get the ammo. That delivery is the premium.
        Tonight this board still lists what already sold from our vault. Nearest-shop reserve is not live. A customer cannot see this page.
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
              {row.source === "CONSUMER_ORDER" ? "Sold from our vault" : "Shop request"}
              {" · "}
              {row.status === "TAKEN" ? "Claimed" : "Open"}
            </small>
            <strong>{row.manufacturer} {row.mpn}</strong>
            <p>{row.caliber || "Exact lot"} · {row.boxes} boxes{row.amountCents ? ` · ${money.format(row.amountCents / 100)}` : ""} · {row.warehouseCode}</p>
            {row.status === "OPEN" ? (
              <div className={styles.row}>
                <button type="button" disabled={busy === row.id} onClick={() => void take(row.id)}>
                  {busy === row.id ? "Claiming…" : "Claim"}
                </button>
              </div>
            ) : <p>Claimed on tonight's board. Reserve-at-counter is not live.</p>}
          </article>
        ))}
        {(data?.signals ?? []).length === 0 ? <p className={styles.empty}>No rows yet.</p> : null}
      </section>
    </DealerChrome>
  );
}
