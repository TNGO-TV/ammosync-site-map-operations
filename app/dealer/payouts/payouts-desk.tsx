"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function PayoutsDesk({ email }: { email: string }) {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState("Loading payouts ledger…");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const body = await readJson("/api/dealer/payouts");
      setData(body);
      setNotice(body?.sandbox?.message ?? "Customer pays AmmoSync. Rescue records what we owe this shop. Request payout is sandbox-only. Money has not left AmmoSync.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function requestPayout() {
    setBusy(true);
    try {
      const body = await readJson("/api/dealer/payouts/request", {
        method: "POST",
        body: "{}",
      });
      setNotice(typeof body.message === "string" ? body.message : "Sandbox payout request recorded.");
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Payout sandbox failed. Payment to you is not live.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <DealerChrome title="Payouts" email={email}>
      <h1>Payouts</h1>
      <p className={styles.lede}>
        Accrued when you Rescue a customer Flare. Not a bank transfer. Not a live Pay the shop product rail.
        Payment to you is not live. Request payout is a sandbox ledger note. Status stays ACCRUED.
      </p>
      <p className={styles.notice}>{notice}</p>
      <p>
        <button type="button" disabled={busy} onClick={() => void requestPayout()}>
          Request payout
        </button>
      </p>
      <section className={styles.layout}>
        {(data?.payouts ?? []).map((row: any) => (
          <article key={row.id} className={styles.card}>
            <small>{row.status}</small>
            <strong>{row.boxes} boxes</strong>
            <p>{row.amountCents ? money.format(row.amountCents / 100) : "Amount pending quote"}</p>
          </article>
        ))}
        {(data?.payouts ?? []).length === 0 ? <p className={styles.empty}>No accrued shop payouts.</p> : null}
      </section>
    </DealerChrome>
  );
}
