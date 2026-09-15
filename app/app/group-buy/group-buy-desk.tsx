"use client";

import { useCallback, useEffect, useState } from "react";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";

export function GroupBuyDesk({ email }: { email: string }) {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState("Loading campaigns…");
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState(4);
  const load = useCallback(async () => {
    try {
      setData(await readJson("/api/group-buys?audience=CONSUMER"));
      setNotice("Commit boxes to an open campaign.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function commit(campaignId: string) {
    const accountId = data?.account?.id;
    if (!accountId) return;
    setBusy(true);
    try {
      await readJson(`/api/group-buys/${campaignId}/commitments`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          quantityBoxes: qty,
        }),
      });
      await load();
      setNotice("Commitment recorded.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Commit failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PathChrome title="Group Buy" email={email}>
      <h1>Group Buy</h1>
      <p className={styles.lede}>Volume commitments on a campaign. Not a solo cart buy.</p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>Boxes <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></label>
      </div>
      <section className={styles.layout}>
        {(data?.campaigns ?? []).map((campaign: any) => (
          <article key={campaign.id} className={styles.card}>
            <small>{campaign.status}</small>
            <strong>{campaign.title || campaign.productLabel || campaign.id}</strong>
            <p>{campaign.summary || campaign.commitmentSummary || "Open campaign"}</p>
            <div className={styles.row}>
              <button type="button" disabled={busy} onClick={() => void commit(campaign.id)}>Commit boxes</button>
            </div>
          </article>
        ))}
        {(data?.campaigns ?? []).length === 0 ? <p className={styles.empty}>No open campaigns.</p> : null}
      </section>
    </PathChrome>
  );
}
