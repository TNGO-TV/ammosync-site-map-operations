"use client";

import { useCallback, useEffect, useState } from "react";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";

export function GroupBuyDesk({ email }: { email: string }) {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState("Loading campaigns…");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    try {
      setData(await readJson("/api/group-buys?audience=CONSUMER"));
      setNotice("Commit first. The buy only proceeds when the designated roster has all confirmed.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const accountId = data?.account?.id;

  async function commit(campaign: any) {
    if (!accountId) return;
    setBusy(campaign.id);
    try {
      await readJson(`/api/group-buys/${campaign.id}/commitments`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          quantityBoxes: campaign.openingThresholdBoxes ?? campaign.minimumCommitmentBoxes ?? 4,
        }),
      });
      await load();
      setNotice("Your commitment is on the roster.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Commit failed.");
    } finally {
      setBusy("");
    }
  }

  async function confirm(campaign: any) {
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
          fulfillment: "STORAGE",
          paymentMethod: "PAYMENTCO",
          paymentInputRef: "sim-vault-group-buy",
        }),
      });
      await load();
      const status = (body as { order?: { status?: string } })?.order?.status;
      setNotice(status ? `Confirmed. Vault order is ${status}. Open Vault.` : "You confirmed. Waiting on the rest of the roster if anyone is still pending.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Confirm failed.");
    } finally {
      setBusy("");
    }
  }

  return (
    <PathChrome title="Group Buy" email={email}>
      <h1>Group Buy</h1>
      <p className={styles.lede}>
        Designated roster. Commit demand. Everyone confirms. Conversion starts only when the threshold is met and pending confirms are clear.
      </p>
      <p className={styles.notice}>{notice}</p>
      <section className={styles.layout}>
        {(data?.campaigns ?? []).map((campaign: any) => {
          const needed = campaign.openingThresholdBoxes ?? 0;
          const have = campaign.committedBoxes ?? 0;
          const people = campaign.participantCount ?? 0;
          const pending = campaign.conversion?.pendingParticipantCount ?? 0;
          return (
            <article key={campaign.id} className={styles.card}>
              <small>{campaign.status} · {campaign.experienceLabel || "Community Buy"}</small>
              <strong>{campaign.title}</strong>
              <p>{campaign.product?.manufacturer} {campaign.product?.mpn}</p>
              <p>Roster {people} people · {have}/{needed} boxes committed{campaign.thresholdReached ? " · threshold met" : ""}</p>
              <p>Your commitment: {campaign.myCommitment ? `${campaign.myCommitment.quantityBoxes} boxes · ${campaign.myCommitment.status}` : "none"}</p>
              <p>Confirmations pending: {pending}</p>
              {campaign.myAcceptance?.status === "ACCEPTED" ? <p>Your share is confirmed. Vault order is on this account.</p> : null}
              <div className={styles.row}>
                {campaign.status === "OPEN" ? (
                  <button type="button" disabled={busy === campaign.id} onClick={() => void commit(campaign)}>Commit to roster</button>
                ) : null}
                {campaign.conversion && campaign.myAcceptance?.status === "PENDING" ? (
                  <button type="button" disabled={busy === campaign.id} onClick={() => void confirm(campaign)}>Confirm my share</button>
                ) : null}
              </div>
            </article>
          );
        })}
        {(data?.campaigns ?? []).length === 0 ? <p className={styles.empty}>No campaigns on this account.</p> : null}
      </section>
    </PathChrome>
  );
}
