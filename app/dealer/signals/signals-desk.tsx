"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const DEFAULT_HUB = "FP-AZ-01";

function sourceLabel(source: string) {
  if (source === "CUSTOMER_SEARCH") return "Customer signal";
  if (source === "CONSUMER_ORDER") return "Sold from our vault";
  if (source === "DEALER_OFFER") return "Listed for shops";
  return "Shop request";
}

function statusLabel(row: { source: string; status: string }) {
  if (row.status === "RESERVED") return "Reserved at this shop";
  if (row.status === "TAKEN") return "Claimed";
  return "Open";
}

export function SignalsDesk({ email }: { email: string }) {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState("Loading signals…");
  const [busy, setBusy] = useState("");
  const [sku, setSku] = useState("federal-ae9ap");
  const [boxes, setBoxes] = useState(20);
  const [hub, setHub] = useState(DEFAULT_HUB);
  const load = useCallback(async () => {
    try {
      const body = await readJson(`/api/dealer/signals?warehouseCode=${encodeURIComponent(hub)}`);
      setData(body);
      const requests = (body.signals ?? []).filter((row: any) => row.source === "CUSTOMER_SEARCH" && row.status === "OPEN").length;
      setNotice(requests
        ? `${requests} customer signal${requests === 1 ? " is" : "s are"} waiting. Same-hub rows first. Reserve records Pay the shop. We have not paid you yet.`
        : "Customer signals land here when Buy has no stock at that hub. Same-hub rows list first.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, [hub]);
  useEffect(() => { void load(); }, [load]);

  async function take(id: string, source: string) {
    setBusy(id);
    setNotice(source === "CUSTOMER_SEARCH" ? "Reserving at this shop…" : "Claiming…");
    try {
      await readJson("/api/dealer/signals", {
        method: "POST",
        body: JSON.stringify({ action: "TAKE", signalId: id }),
      });
      await load();
      setNotice(source === "CUSTOMER_SEARCH"
        ? "Reserved at your shop. Pay the shop is accrued. AmmoSync has not transferred money."
        : "Claimed.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update that row.");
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
        body: JSON.stringify({ productId: sku, boxes, warehouseCode: hub }),
      });
      await load();
      setNotice("Shop request posted. Hub is where you need the boxes. Not a sale.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not post the request.");
    } finally {
      setBusy("");
    }
  }

  async function postOffer() {
    setBusy("offer");
    setNotice("Listing stock for shops…");
    try {
      await readJson("/api/dealer/signals", {
        method: "POST",
        body: JSON.stringify({ action: "OFFER", productId: sku, boxes, warehouseCode: hub }),
      });
      await load();
      setNotice("Listed for shops. Hub is where those boxes sit. Other licensed shops can see this. Customers cannot.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not list that stock.");
    } finally {
      setBusy("");
    }
  }

  const hubs = data?.warehouses?.length
    ? data.warehouses
    : [{ code: DEFAULT_HUB, name: "Four Peaks Arizona", stateCode: "AZ" }];

  return (
    <DealerChrome title="Signals" email={email}>
      <h1>Signals</h1>
      <p className={styles.lede}>
        Licensed shops only. Same-hub rows list first, then the board expands.
        Reserve means AmmoSync owns the lot at your counter and Pay the shop is accrued.
        We have not paid you yet. A customer cannot see this page.
      </p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>
          SKU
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
        <label>
          Hub
          <select value={hub} onChange={(event) => setHub(event.target.value)}>
            {hubs.map((site: { code: string; name: string; stateCode: string }) => (
              <option key={site.code} value={site.code}>{site.name} · {site.stateCode}</option>
            ))}
          </select>
        </label>
        <button type="button" disabled={Boolean(busy)} onClick={() => void postNeed()}>
          {busy === "need" ? "Posting…" : "Post shop request"}
        </button>
        <button type="button" disabled={Boolean(busy)} onClick={() => void postOffer()}>
          {busy === "offer" ? "Listing…" : "List stock for shops"}
        </button>
      </div>
      <section className={styles.layout}>
        {(data?.signals ?? []).map((row: any) => (
          <article key={row.id} className={styles.card}>
            <small>{sourceLabel(row.source)} · {statusLabel(row)}</small>
            <strong>{row.manufacturer} {row.mpn}</strong>
            <p>{row.caliber || "Exact lot"} · {row.boxes} boxes{row.amountCents ? ` · ${money.format(row.amountCents / 100)}` : ""} · {row.warehouseCode}</p>
            {row.status === "OPEN" ? (
              <div className={styles.row}>
                <button type="button" disabled={busy === row.id} onClick={() => void take(row.id, row.source)}>
                  {busy === row.id
                    ? (row.source === "CUSTOMER_SEARCH" ? "Reserving…" : "Claiming…")
                    : (row.source === "CUSTOMER_SEARCH" ? "Reserve at this shop" : "Claim")}
                </button>
              </div>
            ) : row.status === "RESERVED" ? (
              <p>Reserved at your shop. Pay the shop is accrued. Money has not left AmmoSync.</p>
            ) : (
              <p>Claimed.</p>
            )}
          </article>
        ))}
        {(data?.signals ?? []).length === 0 ? <p className={styles.empty}>No rows yet.</p> : null}
      </section>
    </DealerChrome>
  );
}
