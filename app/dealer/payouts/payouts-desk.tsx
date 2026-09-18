"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";
import type { DeskModel } from "../../desk-types";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function PayoutsDesk({ email }: { email: string }) {
  const [data, setData] = useState<DeskModel | null>(null);
  const [notice, setNotice] = useState("Loading pay-the-shop ledger…");
  const load = useCallback(async () => {
    try {
      const body = await readJson("/api/dealer/payouts");
      setData(body);
      setNotice("Customer pays AmmoSync. Reserve records what we owe this shop. Money has not left AmmoSync.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => {
    void (async () => { await load(); })();
  }, [load]);
  return (
    <DealerChrome title="Pay the shop" email={email}>
      <h1>Pay the shop</h1>
      <p className={styles.lede}>Accrued when you Reserve a customer signal. Not a bank transfer.</p>
      <p className={styles.notice}>{notice}</p>
      <section className={styles.layout}>
        {(data?.payouts ?? []).map((row) => (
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
