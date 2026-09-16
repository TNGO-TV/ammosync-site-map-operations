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
        ? "1 sold SKU is showing as restock demand."
        : `${open} sold SKUs are showing as restock demand.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function take(id: string) {
    setBusy(id);
    setNotice("Claiming this restock…");
    try {
      await readJson("/api/dealer/signals", {
        method: "POST",
        body: JSON.stringify({ action: "TAKE", signalId: id }),
      });
      await load();
      setNotice("You claimed this restock. Put more of that SKU into our vault with Dealer Buy or Consign. The customer already has their boxes.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not claim that restock.");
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
      setNotice("Your shop request is on the board. Other shops can help restock our vault.");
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
        Licensed shops only. Every item sold on AmmoSync is already in our custody.
        When a customer buys, their boxes stay in our vault. This board shows what sold so your shop can put more of that SKU into our vault.
        Claim a restock, then use Dealer Buy or Consign. You are not delivering the customer’s boxes. A customer cannot see this page.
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
              {row.source === "CONSUMER_ORDER" ? "Sold — restock" : "Shop request"}
              {" · "}
              {row.status === "TAKEN" ? "Claimed" : "Open"}
            </small>
            <strong>{row.manufacturer} {row.mpn}</strong>
            <p>{row.caliber || "Exact lot"} · {row.boxes} boxes{row.amountCents ? ` · ${money.format(row.amountCents / 100)}` : ""} · {row.warehouseCode}</p>
            {row.status === "OPEN" ? (
              <div className={styles.row}>
                <button type="button" disabled={busy === row.id} onClick={() => void take(row.id)}>
                  {busy === row.id ? "Claiming…" : "Claim this restock"}
                </button>
              </div>
            ) : <p>Claimed. Put more of this SKU into our vault. The sold lot is already in custody.</p>}
          </article>
        ))}
        {(data?.signals ?? []).length === 0 ? <p className={styles.empty}>Nothing sold yet to restock. Customer purchases will show here as demand to refill the vault.</p> : null}
      </section>
    </DealerChrome>
  );
}
