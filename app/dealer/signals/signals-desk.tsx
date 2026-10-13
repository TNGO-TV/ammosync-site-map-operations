"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { flareStatusLabel, signalSourceLabel } from "@/lib/clerk-vocab";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const DEFAULT_HUB = "FP-AZ-01";

function sourceLabel(source: string) {
  return signalSourceLabel(source);
}

function statusLabel(row: { source: string; status: string }) {
  return flareStatusLabel(row.status);
}

export function SignalsDesk({ email }: { email: string }) {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState("Loading Signals…");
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
        ? `${requests} Flare${requests === 1 ? " is" : "s are"} waiting. Same-hub first. Rescue of a customer Flare accrues what we owe this shop. We have not paid you yet.`
        : "Flares land here when a customer cannot find stock at that hub. Same-hub rows list first. Nearest-shop routing is not live.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, [hub]);
  useEffect(() => { void load(); }, [load]);

  async function take(id: string, source: string) {
    setBusy(id);
    setNotice("Rescuing…");
    try {
      await readJson("/api/dealer/signals", {
        method: "POST",
        body: JSON.stringify({ action: "TAKE", signalId: id }),
      });
      await load();
      setNotice(source === "CUSTOMER_SEARCH"
        ? "Rescued at your shop. AmmoSync owns the lot. Accrued on Payouts. AmmoSync has not transferred money. Payment is not live."
        : "Rescued.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update that row.");
    } finally {
      setBusy("");
    }
  }

  async function postNeed() {
    setBusy("need");
    setNotice("Sending a Flare…");
    try {
      await readJson("/api/dealer/signals", {
        method: "POST",
        body: JSON.stringify({ productId: sku, boxes, warehouseCode: hub }),
      });
      await load();
      setNotice("Flare sent. Hub is where you need the boxes. Not a sale.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not send the Flare.");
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
      setNotice("Listed for shops. Hub is where those boxes sit. Not a Four Peaks allocation. Not a sale to AmmoSync. Other licensed shops can see this. Customers never see it.");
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
        Licensed shops only. A Flare is wanting — a SKU we do not hold. A Rescue is the claim.
        Same-hub Flares list first, then the board expands. Rescue on a customer Flare accrues what we owe this shop.
        We have not paid you yet. Payment is not live. Nearest-shop routing is not live.
        List stock for shops is not a sale to AmmoSync and not a Four Peaks allocation.
        A customer cannot see this page. Customers never see it.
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
          {busy === "need" ? "Sending…" : "Send a Flare"}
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
                  {busy === row.id ? "Rescuing…" : "Rescue"}
                </button>
              </div>
            ) : row.status === "RESERVED" ? (
              <p>Rescued at your shop. AmmoSync owns the lot. Accrued on Payouts. Money has not left AmmoSync. Payment is not live.</p>
            ) : (
              <p>Rescued.</p>
            )}
          </article>
        ))}
        {(data?.signals ?? []).length === 0 ? <p className={styles.empty}>No Flares yet.</p> : null}
      </section>
    </DealerChrome>
  );
}
