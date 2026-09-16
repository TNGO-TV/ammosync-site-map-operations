"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";

export function DealerPoolDesk({ email }: { email: string }) {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState("Loading dealer pool…");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    try {
      setData(await readJson("/api/group-buys?audience=DEALER"));
      setNotice("Dealer Pool: designated shops commit, then all confirm.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function commit(campaign: any) {
    const accountId = data?.account?.id;
    if (!accountId) return;
    setBusy(campaign.id);
    try {
      await readJson(`/api/group-buys/${campaign.id}/commitments`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          quantityBoxes: campaign.minimumCommitmentBoxes ?? 20,
        }),
      });
      await load();
      setNotice("Pool commitment recorded.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Commit failed.");
    } finally {
      setBusy("");
    }
  }

  async function confirm(campaign: any) {
    const accountId = data?.account?.id;
    if (!accountId) return;
    setBusy(campaign.id);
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
      await load();
      const status = (body as { order?: { status?: string } })?.order?.status;
      setNotice(status ? `Pool confirmed. Pickup order is ${status}. Open Deliver.` : "You confirmed your pool share.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Confirm failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <DealerChrome title="Dealer Pool" email={email}>
      <h1>Dealer Pool</h1>
      <p className={styles.lede}>Same roster rule as consumer Group Buy, dealer volume and pickup.</p>
      <p className={styles.notice}>{notice}</p>
      <section className={styles.layout}>
        {(data?.campaigns ?? []).map((campaign: any) => (
          <article key={campaign.id} className={styles.card}>
            <small>{campaign.status} · {campaign.experienceLabel}</small>
            <strong>{campaign.title}</strong>
            <p>{campaign.participantCount ?? 0} shops · {campaign.committedBoxes}/{campaign.openingThresholdBoxes} boxes</p>
            <p>Yours: {campaign.myCommitment ? `${campaign.myCommitment.quantityBoxes} · ${campaign.myCommitment.status}` : "none"}</p>
            {campaign.myAcceptance?.status === "ACCEPTED" ? <p>Share confirmed. Pickup order is on this dealer account. Open Deliver.</p> : null}
            <div className={styles.row}>
              {campaign.status === "OPEN" ? <button type="button" disabled={busy === campaign.id} onClick={() => void commit(campaign)}>Commit</button> : null}
              {campaign.myAcceptance?.status === "PENDING" ? <button type="button" disabled={busy === campaign.id} onClick={() => void confirm(campaign)}>Confirm share</button> : null}
            </div>
          </article>
        ))}
        {(data?.campaigns ?? []).length === 0 ? <p className={styles.empty}>No dealer pool campaigns.</p> : null}
      </section>
    </DealerChrome>
  );
}
