"use client";

import { useCallback, useEffect, useState } from "react";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";
import type { DeskModel } from "../../desk-types";

const STEPS = ["Offer", "Accept", "Pay", "Payment confirmed", "Custody moved"];

function stepIndex(status: string) {
  const value = (status || "").toUpperCase();
  if (value.includes("SETTLED") || value.includes("COMPLETED") || value.includes("CUSTODY") || value.includes("ALLOCATED")) return 4;
  if (value.includes("CAPTURE") || value.includes("CONFIRMED") || value.includes("AUTHORIZED")) return 3;
  if (value.includes("PAYMENT") || value.includes("PROCESSING")) return 2;
  if (value.includes("ACCEPTED") || value.includes("RESERVED")) return 1;
  return 0;
}

export function TradeDesk({ email }: { email: string }) {
  const [model, setModel] = useState<DeskModel | null>(null);
  const [notice, setNotice] = useState("Loading Exchange…");
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState(1);
  const [ask, setAsk] = useState(15);
  const load = useCallback(async () => {
    try {
      setModel(await readJson("/api/model?audience=CONSUMER"));
      setNotice("Offer a listing, or take one. Then watch accept → pay → confirm → custody move.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => {
    void (async () => { await load(); })();
  }, [load]);
  const accountId = model?.purchasingAccount?.accountId;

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
      setNotice("Offer listed. Waiting for a buyer to accept.");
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
      setNotice("Accepted and payment sent. Confirm and custody move follow on the stepper.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Trade failed.");
    } finally {
      setBusy(false);
    }
  }

  const listings = model?.exchange?.listings ?? [];
  const trades = model?.exchange?.trades ?? [];
  const positions = model?.positions ?? [];

  return (
    <PathChrome title="Trade" email={email}>
      <h1>Trade</h1>
      <p className={styles.lede}>Member-to-member through the vault. Offer → accept → pay → payment confirmed → custody moves. No hand-to-hand.</p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>Boxes <input type="number" min={1} max={25} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></label>
        <label>Ask $/box <input type="number" min={1} step={0.01} value={ask} onChange={(e) => setAsk(Number(e.target.value))} /></label>
      </div>
      <section className={styles.layout}>
        {positions.map((position) => (
          <article key={position.productId} className={styles.card}>
            <small>Offer from vault</small>
            <strong>{position.manufacturer} {position.mpn}</strong>
            <p>{position.availableForBuybackBoxes ?? position.sealedBoxes} boxes free</p>
            <div className={styles.row}>
              <button type="button" disabled={busy} onClick={() => void listBox(position.productId)}>Post offer</button>
            </div>
          </article>
        ))}
        {listings.map((listing) => (
          <article key={listing.id} className={styles.card}>
            <small>{listing.sellerMemberId ? "Member offer" : "Dealer vault offer"} · {listing.status}</small>
            <strong>{listing.sellerLabel || listing.productId}</strong>
            <p>{listing.quantityAvailable ?? listing.quantityListed} boxes · {((listing.askUnitPriceCents ?? 0) / 100).toFixed(2)} / box</p>
            <div className={styles.row}>
              <button type="button" disabled={busy} onClick={() => void takeListing(listing.id)}>Accept and pay</button>
            </div>
          </article>
        ))}
        {trades.map((trade) => {
          const active = stepIndex(trade.status ?? "");
          return (
            <article key={trade.id} className={styles.card}>
              <small>Trade · {trade.status}</small>
              <strong>{trade.productId || trade.id}</strong>
              <p>{STEPS.map((label, index) => `${index <= active ? "●" : "○"} ${label}`).join("  ")}</p>
            </article>
          );
        })}
      </section>
    </PathChrome>
  );
}
