"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";

const HOLD_DAYS = 14;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function AccountDesk({ email, name }: { email: string; name: string }) {
  const [model, setModel] = useState<any>(null);
  const [notice, setNotice] = useState("Loading account…");
  const load = useCallback(async () => {
    try {
      setModel(await readJson("/api/model?audience=CONSUMER"));
      setNotice(`Vaulted boxes and money on this account. Cash on hold waits ${HOLD_DAYS} days before it can leave.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const credit = Number(model?.balances?.storeCreditAvailableCents ?? model?.balances?.storeCreditCents ?? 0);
  const pending = Number(model?.balances?.cashPendingCents ?? 0);
  const available = Number(model?.balances?.cashAvailableCents ?? 0);
  return (
    <PathChrome title="Account" email={email}>
      <h1>Account</h1>
      <p className={styles.lede}>{name}. Physical vault and money in one place. Credit spends on AmmoSync. Cash on hold waits {HOLD_DAYS} days before withdraw.</p>
      <p className={styles.notice}>{notice}</p>
      <section className={styles.layout}>
        <article className={styles.card}>
          <small>AmmoSync credit</small>
          <strong>{money.format(credit / 100)}</strong>
          <p>Spends on Buy / Group Buy. Not withdrawable.</p>
          <div className={styles.row}><Link href="/app/buy">Use credit on Buy</Link></div>
        </article>
        <article className={styles.card}>
          <small>Cash on {HOLD_DAYS}-day hold</small>
          <strong>{money.format(pending / 100)}</strong>
          <p>Cash still inside the hold. Cannot withdraw yet.</p>
        </article>
        <article className={styles.card}>
          <small>Available to withdraw</small>
          <strong>{money.format(available / 100)}</strong>
          <p>Hold completed. This is the only cash that can leave.</p>
          <div className={styles.row}>
            <button type="button" disabled={available <= 0} onClick={() => setNotice(available > 0 ? "Withdraw requested. Payout is not live yet." : "Nothing available to withdraw.")}>
              Withdraw available cash
            </button>
          </div>
        </article>
      </section>
      <h2 style={{ marginTop: 28 }}>Vault</h2>
      <section className={styles.layout}>
        {(model?.positions ?? []).map((position: any) => (
          <article key={position.productId} className={styles.card}>
            <small>{position.status}</small>
            <strong>{position.manufacturer} {position.mpn}</strong>
            <p>{position.sealedBoxes} sealed · free {position.availableForBuybackBoxes ?? 0} · held {position.buybackReservedBoxes ?? 0} · listed {position.exchangeReservedBoxes ?? 0}</p>
          </article>
        ))}
        {(model?.positions ?? []).length === 0 ? <p className={styles.empty}>No boxes in Vault.</p> : null}
      </section>
    </PathChrome>
  );
}
