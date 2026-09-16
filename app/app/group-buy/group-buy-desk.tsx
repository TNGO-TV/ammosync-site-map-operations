"use client";

import { useCallback, useEffect, useState } from "react";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";

function money(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function clampCommit(campaign: { id: string; openingThresholdBoxes?: number; minimumCommitmentBoxes?: number; maximumCommitmentBoxes?: number; commitmentIncrementBoxes?: number }, chosen?: number) {
  const min = campaign.minimumCommitmentBoxes ?? 4;
  const max = campaign.maximumCommitmentBoxes ?? 40;
  const step = campaign.commitmentIncrementBoxes ?? 4;
  const fallback = campaign.openingThresholdBoxes ?? 8;
  const raw = chosen ?? fallback;
  const snapped = Math.round(raw / step) * step;
  return Math.min(max, Math.max(min, snapped));
}

export function GroupBuyDesk({ email }: { email: string }) {
  const [data, setData] = useState<any>(null);
  const [notice, setNotice] = useState("Loading campaigns…");
  const [busy, setBusy] = useState("");
  const [qtyByCampaign, setQtyByCampaign] = useState<Record<string, number>>({});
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
    const quantityBoxes = clampCommit(campaign, qtyByCampaign[campaign.id]);
    setBusy(campaign.id);
    try {
      await readJson(`/api/group-buys/${campaign.id}/commitments`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          quantityBoxes,
        }),
      });
      await load();
      setNotice(`Your commitment is on the roster: ${quantityBoxes} boxes at ${money(campaign.offerPricePerBoxCents ?? 1380)}.`);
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
        Designated roster. Federal AE9AP is $13.80 on this roster, $14.28 by the box.
        Threshold is 8 boxes. Commit 8 to fill the roster yourself, then confirm.
        Conversion starts only when the threshold is met and pending confirms are clear.
        Confirmed shares land in Vault at the group price — not the box price.
      </p>
      <p className={styles.notice}>{notice}</p>
      <section className={styles.layout}>
        {(data?.campaigns ?? []).map((campaign: any) => {
          const needed = campaign.openingThresholdBoxes ?? 8;
          const have = campaign.committedBoxes ?? 0;
          const people = campaign.participantCount ?? 0;
          const pending = campaign.conversion?.pendingParticipantCount ?? 0;
          const groupCents = campaign.offerPricePerBoxCents ?? 1380;
          const boxCents = campaign.boxPricePerBoxCents ?? 1428;
          const qty = clampCommit(campaign, qtyByCampaign[campaign.id]);
          const options: number[] = [];
          const min = campaign.minimumCommitmentBoxes ?? 4;
          const max = campaign.maximumCommitmentBoxes ?? 40;
          const step = campaign.commitmentIncrementBoxes ?? 4;
          for (let n = min; n <= max; n += step) options.push(n);
          return (
            <article key={campaign.id} className={styles.card}>
              <small>{campaign.status} · {campaign.experienceLabel || "Community Buy"}</small>
              <strong>{campaign.title}</strong>
              <p>{campaign.product?.manufacturer} {campaign.product?.productName} · {campaign.product?.mpn} · {campaign.product?.specification}</p>
              <p>Box {money(boxCents)} · Group Buy {money(groupCents)} · save {money(boxCents - groupCents)} a box</p>
              <p>Roster {people} people · {have}/{needed} boxes committed{campaign.thresholdReached ? " · threshold met" : ` · ${Math.max(0, needed - have)} boxes still needed`}</p>
              <p>Your commitment: {campaign.myCommitment ? `${campaign.myCommitment.quantityBoxes} boxes · ${campaign.myCommitment.status}` : "none"}</p>
              <p>Confirmations pending: {pending}</p>
              {campaign.myAcceptance?.status === "ACCEPTED" ? <p>Your share is confirmed. Vault order is on this account at {money(groupCents)} a box.</p> : null}
              <div className={styles.row}>
                {campaign.status === "OPEN" && !campaign.myCommitment ? (
                  <>
                    <select
                      aria-label="Boxes to commit"
                      value={qty}
                      onChange={(event) => setQtyByCampaign((current) => ({ ...current, [campaign.id]: Number(event.target.value) }))}
                    >
                      {options.map((n) => (
                        <option key={n} value={n}>{n} boxes{n === needed ? " · fills roster" : ""}</option>
                      ))}
                    </select>
                    <button type="button" disabled={busy === campaign.id} onClick={() => void commit(campaign)}>Commit to roster</button>
                  </>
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
