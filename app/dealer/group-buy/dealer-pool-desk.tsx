"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";

export function DealerPoolDesk({ email }: { email: string }) {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState("Loading bulk batch…");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    try {
      setData(await readJson("/api/group-buys?audience=DEALER"));
      setNotice("Bulk Batch is FFL only. Designated shops commit, then all confirm. Consumers cannot join this roster.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function commit(campaign: any) {
    const accountId = data?.account?.id;
    if (!accountId || busy) return;
    setBusy(campaign.id);
    setNotice("Committing bulk batch…");
    try {
      await readJson(`/api/group-buys/${campaign.id}/commitments`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          quantityBoxes: campaign.minimumCommitmentBoxes ?? 20,
        }),
      });
      setNotice("Bulk Batch commitment recorded.");
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Commit failed.");
    } finally {
      setBusy("");
    }
  }

  async function confirm(campaign: any) {
    const accountId = data?.account?.id;
    if (!accountId || busy) return;
    setBusy(campaign.id);
    setNotice("Confirming bulk batch. Wait — do not press again.");
    try {
      const body = await readJson(`/api/group-buys/${campaign.id}/acceptances`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          decision: "ACCEPT",
          acceptedQuantityBoxes: campaign.myCommitment?.quantityBoxes ?? campaign.minimumCommitmentBoxes,
          fulfillment: "PICKUP",
          paymentMethod: "PAYMENTCO",
          paymentInputRef: "sim-vault-dealer-pool",
        }),
      });
      const status = (body as { order?: { status?: string } })?.order?.status;
      setNotice(status ? `Bulk Batch confirmed. Pickup order is ${status}. Open Deliver.` : "You confirmed your bulk batch share.");
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Confirm failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <DealerChrome title="Bulk Batch" email={email}>
      <h1>Bulk Batch</h1>
      <p className={styles.lede}>
        FFL shops only. Same roster rule as consumer Group Buy, dealer volume, warehouse pickup.
        A consumer account cannot commit here.
      </p>
      <p className={styles.notice}>{notice}</p>
      <section className={styles.layout}>
        {(data?.campaigns ?? []).map((campaign: any) => (
          <article key={campaign.id} className={styles.card}>
            <small>{campaign.status} · Bulk Batch</small>
            <strong>{String(campaign.title ?? "").replace(/dealer pool/ig, "bulk batch")}</strong>
            <p>{campaign.participantCount ?? 0} shops · {campaign.committedBoxes}/{campaign.openingThresholdBoxes} boxes</p>
            <p>Yours: {campaign.myCommitment ? `${campaign.myCommitment.quantityBoxes} · ${campaign.myCommitment.status}` : "none"}</p>
            {campaign.myAcceptance?.status === "ACCEPTED" ? <p>Share confirmed. Pickup order is on this dealer account. Open Deliver.</p> : null}
            <div className={styles.row}>
              {campaign.status === "OPEN" ? (
                <button type="button" disabled={Boolean(busy)} onClick={() => void commit(campaign)}>
                  {busy === campaign.id ? "Committing…" : "Commit"}
                </button>
              ) : null}
              {campaign.myAcceptance?.status === "PENDING" ? (
                <button type="button" disabled={Boolean(busy)} onClick={() => void confirm(campaign)}>
                  {busy === campaign.id ? "Confirming…" : "Confirm share"}
                </button>
              ) : null}
            </div>
          </article>
        ))}
        {(data?.campaigns ?? []).length === 0 ? <p className={styles.empty}>No bulk batch campaigns.</p> : null}
      </section>
    </DealerChrome>
  );
}
