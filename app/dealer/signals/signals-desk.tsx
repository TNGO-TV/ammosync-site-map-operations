"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { flareStatusLabel, signalSourceLabel } from "@/lib/clerk-vocab";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";
import board from "./signals.module.css";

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
        : "Flares land here when a customer cannot find stock at that hub. Same-hub first, then Flares fan to shops by location — nearest hub next.");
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

  const rows = data?.signals ?? [];
  const lane = (source: string) => source === "CUSTOMER_SEARCH" || source === "CONSUMER_ORDER" ? "Customer Flare" : source === "DEALER_OFFER" ? "Listed for shops" : "Shop Flare";
  const pill = (status: string) => status === "OPEN" ? board.open : status === "RESERVED" ? board.reserved : board.taken;

  return (
    <DealerChrome title="Signals" email={email}>
      <div className={board.topbar}>
        <a className={board.help} href="#signals-help">Help</a>
        <span className={board.test}>TEST · capture off</span>
      </div>
      <section className={board.hero}>
        <div>
          <small className={board.eyebrow}>SIGNALS</small>
          <h1>Flares land here. Claim a Rescue.</h1>
          <p>A Flare is wanting — a SKU we do not hold. A Rescue is the claim. Same-hub first. Customers never see this board.</p>
        </div>
        <button type="button" className={board.cta} onClick={() => document.getElementById("signals-board")?.scrollIntoView()}>Rescue a Flare</button>
      </section>
      <p id="signals-help" className={styles.lede}>
        Licensed shops only. Flares fan to shops by location: same-hub first, then the nearest hub, then the next.
        Rescue on a customer Flare accrues what we owe this shop. We have not paid you yet. Payment is not live.
        List stock for shops is not a sale to AmmoSync and not a Four Peaks allocation.
        A customer cannot see this page. Customers never see it.
      </p>
      <div className={board.legend}>
        <strong>Internal status</strong>
        <span className={board.open}>OPEN</span><span className={board.reserved}>RESERVED</span><span className={board.taken}>TAKEN</span>
        <span>Customers never see this board.</span>
      </div>
      <div className={board.lanes}>
        {["Customer Flare", "Listed for shops", "Shop Flare", "Sold from our vault"].map((name) => (
          <div key={name} className={board.lane}><small>LANE</small><strong>{name}</strong></div>
        ))}
      </div>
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
      <table id="signals-board" className={board.table}>
        <thead><tr><th>Flare</th><th>Hub</th><th>Boxes</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {rows.map((row: any) => (
            <tr key={row.id}>
              <td><strong>{row.manufacturer} {row.mpn}</strong><small>{lane(row.source)} · {row.caliber || "Exact lot"}{row.amountCents ? ` · ${money.format(row.amountCents / 100)}` : ""}</small></td>
              <td>{row.warehouseCode}{row.ring > 0 ? <small>Nearest hub +{row.ring}</small> : null}</td>
              <td>{row.boxes}</td>
              <td><span className={pill(row.status)}>{row.status}</span></td>
              <td>
                {row.status === "OPEN" ? (
                  <button type="button" className={board.rescue} disabled={busy === row.id} onClick={() => void take(row.id, row.source)}>
                    {busy === row.id ? "Rescuing…" : "Rescue"}
                  </button>
                ) : row.status === "RESERVED" ? (
                  <span title="Rescued at your shop. AmmoSync owns the lot. Money has not left AmmoSync. Payment is not live.">Accrued on Payouts</span>
                ) : (
                  <span>Rescued</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? <p className={styles.empty}>No Flares yet.</p> : null}
    </DealerChrome>
  );
}
