"use client";

import { useCallback, useEffect, useState } from "react";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";

export function TradeDesk({ email }: { email: string }) {
  const [model, setModel] = useState<any>(null);
  const [notice, setNotice] = useState("Loading Exchange…");
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState(1);
  const [ask, setAsk] = useState(15);
  const load = useCallback(async () => {
    try {
      setModel(await readJson("/api/model?audience=CONSUMER"));
      setNotice("List your sealed boxes, or take a Vault Verified listing.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const accountId = model?.purchasingAccount?.accountId;
  const listings = model?.exchange?.listings ?? [];
  const positions = model?.positions ?? [];

  async function listBox(productId: string) {
    if (!accountId) return;
    setBusy(true);
    try {
      await readJson("/api/exchange/listings", {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          productId,
          quantity: qty,
          askUnitPriceCents: Math.round(ask * 100),
          stateCode: "AZ",
        }),
      });
      await load();
      setNotice("Listing posted.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "List failed.");
    } finally {
      setBusy(false);
    }
  }

  async function takeListing(listingId: string) {
    if (!accountId) return;
    setBusy(true);
    try {
      await readJson("/api/exchange/trades", {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          listingId,
          quantity: qty,
          stateCode: "AZ",
          paymentInputRef: "sim-vault-trade",
        }),
      });
      await load();
      setNotice("Trade submitted.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Trade failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PathChrome title="Trade" email={email}>
      <h1>Trade</h1>
      <p className={styles.lede}>Sell from your vault or take a Vault Verified listing. Arizona pilot listings only.</p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>Boxes <input type="number" min={1} max={25} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></label>
        <label>Ask $/box <input type="number" min={1} step={0.01} value={ask} onChange={(e) => setAsk(Number(e.target.value))} /></label>
      </div>
      <section className={styles.layout}>
        {positions.map((position: any) => (
          <article key={position.productId} className={styles.card}>
            <small>Your vault</small>
            <strong>{position.manufacturer} {position.mpn}</strong>
            <p>{position.availableForBuybackBoxes ?? position.sealedBoxes} boxes free to list</p>
            <div className={styles.row}>
              <button type="button" disabled={busy} onClick={() => void listBox(position.productId)}>List for trade</button>
            </div>
          </article>
        ))}
        {listings.map((listing: any) => (
          <article key={listing.id} className={styles.card}>
            <small>{listing.status} listing</small>
            <strong>{listing.sellerLabel || listing.id}</strong>
            <p>{listing.quantityAvailable ?? listing.quantity} boxes · {(listing.askUnitPriceCents / 100).toFixed(2)} / box</p>
            <div className={styles.row}>
              <button type="button" disabled={busy} onClick={() => void takeListing(listing.id)}>Take listing</button>
            </div>
          </article>
        ))}
        {positions.length === 0 && listings.length === 0 ? <p className={styles.empty}>No vault boxes or listings yet.</p> : null}
      </section>
    </PathChrome>
  );
}
