"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function sourceLabel(source: string) {
  if (source === "CUSTOMER_SEARCH") return "Customer signal";
  if (source === "CONSUMER_ORDER") return "Sold from our vault";
  return "Shop request";
}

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
      const requests = (body.signals ?? []).filter((row: any) => row.source === "CUSTOMER_SEARCH" && row.status === "OPEN").length;
      setNotice(requests
        ? `${requests} customer signal${requests === 1 ? " is" : "s are"} waiting. Reserve-at-counter is not live.`
        : "Customer signals land here when Buy has no stock at that hub.");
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
      setNotice("Claimed. This is not a reserve at your counter yet.");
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
      setNotice("Shop request posted.");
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
        Licensed shops only. When a customer cannot find a SKU on Buy, they release a Signal.
        It shows here as a customer signal. Claim it if you have that stock — including dead stock.
        Next: AmmoSync buys it and reserves it at your counter. Delivery is the premium, quoted later.
        Nearest-shop routing is not live. A customer cannot see this page.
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
            <small>{sourceLabel(row.source)} · {row.status === "TAKEN" ? "Claimed" : "Open"}</small>
            <strong>{row.manufacturer} {row.mpn}</strong>
            <p>{row.caliber || "Exact lot"} · {row.boxes} boxes{row.amountCents ? ` · ${money.format(row.amountCents / 100)}` : ""} · {row.warehouseCode}</p>
            {row.status === "OPEN" ? (
              <div className={styles.row}>
                <button type="button" disabled={busy === row.id} onClick={() => void take(row.id)}>
                  {busy === row.id ? "Claiming…" : "Claim"}
                </button>
              </div>
            ) : (
              <p>
                {row.source === "CUSTOMER_SEARCH"
                  ? "Claimed customer signal. Reserve-at-counter is not live."
                  : "Claimed. Reserve-at-counter is not live."}
              </p>
            )}
          </article>
        ))}
        {(data?.signals ?? []).length === 0 ? <p className={styles.empty}>No rows yet.</p> : null}
      </section>
    </DealerChrome>
  );
}
