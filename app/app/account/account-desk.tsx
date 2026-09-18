"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";
import type { DeskModel } from "../../desk-types";

const HOLD_DAYS = 14;
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function AccountDesk({ email, name }: { email: string; name: string }) {
  const [model, setModel] = useState<DeskModel | null>(null);
  const [notice, setNotice] = useState("Loading account…");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setModel(await readJson("/api/model?audience=CONSUMER"));
      setNotice("Vault lots and money on this account. Cash from buyback sits ${HOLD_DAYS} days before it can leave.".replace("${HOLD_DAYS}", String(HOLD_DAYS)));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => {
    void (async () => { await load(); })();
  }, [load]);
  const accountId = model?.purchasingAccount?.accountId;

  async function completeHold(buybackId: string) {
    if (!accountId) {
      setNotice("Account needs the purchasing book. Refresh once, then try again.");
      return;
    }
    setBusy(true);
    try {
      await readJson(`/api/buybacks/${buybackId}/release`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
        }),
      });
      await load();
      setNotice("14-day hold completed. Cash moved to available.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Hold release failed.");
    } finally {
      setBusy(false);
    }
  }

  const credit = Number(model?.balances?.storeCreditAvailableCents ?? model?.balances?.storeCreditCents ?? 0);
  const pending = Number(model?.balances?.cashPendingCents ?? 0);
  const available = Number(model?.balances?.cashAvailableCents ?? 0);
  const buybacksOnHold = (model?.buybacks ?? []).filter((item) =>
    item.status === "PAYOUT_SCHEDULED" || item.status === "SETTLED" && item.settlementStatus === "CASH_PENDING",
  );

  return (
    <PathChrome title="Account" email={email}>
      <h1>Account</h1>
      <p className={styles.lede}>{name}. Physical vault and money in one place. Credit spends on AmmoSync. Cash waits {HOLD_DAYS} days after buyback before withdraw.</p>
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
          <p>Buyback cash still inside the hold. Cannot withdraw yet.</p>
        </article>
        <article className={styles.card}>
          <small>Available to withdraw</small>
          <strong>{money.format(available / 100)}</strong>
          <p>Hold completed. This is the only cash that can leave.</p>
          <div className={styles.row}>
            <button type="button" disabled={available <= 0} onClick={() => setNotice(available > 0 ? "Withdraw requested on available cash. Payout rail attaches when PaymentCo is live." : "Nothing free to withdraw.")}>
              Withdraw available cash
            </button>
          </div>
        </article>
      </section>
      <h2 style={{ marginTop: 28 }}>Vault lots</h2>
      <section className={styles.layout}>
        {(model?.positions ?? []).map((position) => (
          <article key={position.productId} className={styles.card}>
            <small>{position.status}</small>
            <strong>{position.manufacturer} {position.mpn}</strong>
            <p>{position.sealedBoxes} sealed · free {position.availableForBuybackBoxes ?? 0} · reserved buyback {position.buybackReservedBoxes ?? 0} · reserved trade {position.exchangeReservedBoxes ?? 0}</p>
          </article>
        ))}
        {(model?.positions ?? []).length === 0 ? <p className={styles.empty}>No lots in vault.</p> : null}
      </section>
      <h2 style={{ marginTop: 28 }}>Buyback money trail</h2>
      <section className={styles.layout}>
        {(model?.buybacks ?? []).map((item) => (
          <article key={item.id} className={styles.card}>
            <small>{item.status}{item.settlementStatus ? ` · ${item.settlementStatus}` : ""}</small>
            <strong>{item.manufacturer} {item.mpn}</strong>
            <p>{item.quantity} boxes · hold {item.cashDelayDays ?? HOLD_DAYS} days · {item.settlementMethod || "not settled"}</p>
            {item.status === "PAYOUT_SCHEDULED" ? (
              <div className={styles.row}>
                <button type="button" disabled={busy} onClick={() => void completeHold(item.id)}>
                  Complete 14-day hold
                </button>
              </div>
            ) : null}
          </article>
        ))}
        {buybacksOnHold.length === 0 && (model?.buybacks ?? []).length === 0 ? <p className={styles.empty}>No buyback settlements yet.</p> : null}
      </section>
    </PathChrome>
  );
}
