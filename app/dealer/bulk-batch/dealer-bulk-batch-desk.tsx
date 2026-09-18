"use client";

import { useCallback, useEffect, useState } from "react";
import { DealerChrome } from "../dealer-chrome";
import { readJson } from "../../app/path-api";
import styles from "../../app/path-desk.module.css";
import type { DeskModel, DeskRow } from "../../desk-types";

export function DealerBulkBatchDesk({ email }: { email: string }) {
  const [data, setData] = useState<DeskModel | null>(null);
  const [notice, setNotice] = useState("Loading bulk batch…");
  const [busy, setBusy] = useState("");
  const [fulfillment, setFulfillment] = useState<"STORAGE" | "PICKUP">("PICKUP");
  const [qty, setQty] = useState(20);
  const load = useCallback(async () => {
    try {
      const body = await readJson("/api/bulk-batch");
      setData(body);
      const floor = Number(body?.campaigns?.[0]?.minimumCommitmentBoxes ?? 20);
      setQty((current) => (current < floor ? floor : current));
      setNotice("Bulk Batch is FFL only. Commit a box count, then confirm to vault or warehouse pickup. Consumers cannot join this roster. Payment is not a shop payout.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => {
    void (async () => { await load(); })();
  }, [load]);

  async function commit(campaign: DeskRow) {
    const accountId = data?.account?.id;
    if (!accountId || busy) return;
    const floor = Number(campaign.minimumCommitmentBoxes ?? 1);
    const boxes = Math.max(floor, Number(qty) || floor);
    setBusy(campaign.id);
    setNotice("Committing bulk batch…");
    try {
      await readJson(`/api/bulk-batch/${campaign.id}/commitments`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          quantityBoxes: boxes,
        }),
      });
      setNotice(`Bulk Batch commitment recorded · ${boxes} boxes. Confirm when the roster opens.`);
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Commit failed.");
    } finally {
      setBusy("");
    }
  }

  async function confirm(campaign: DeskRow, chosen: "STORAGE" | "PICKUP") {
    const accountId = data?.account?.id;
    if (!accountId || busy) return;
    setFulfillment(chosen);
    setBusy(campaign.id);
    setNotice(chosen === "STORAGE" ? "Confirming to vault. Wait — do not press again." : "Confirming for pickup. Wait — do not press again.");
    try {
      const body = await readJson(`/api/bulk-batch/${campaign.id}/acceptances`, {
        method: "POST",
        body: JSON.stringify({
          accountId,
          clientRequestId: crypto.randomUUID(),
          decision: "ACCEPT",
          acceptedQuantityBoxes: campaign.myCommitment?.quantityBoxes ?? campaign.minimumCommitmentBoxes,
          fulfillment: chosen,
          paymentMethod: "PAYMENTCO",
          paymentInputRef: "sim-vault-bulk-batch",
        }),
      });
      const status = (body as { order?: { status?: string } })?.order?.status;
      setNotice(
        status
          ? chosen === "STORAGE"
            ? `Bulk Batch confirmed. Vault order is ${status}. Open /app/vault.`
            : `Bulk Batch confirmed. Pickup order is ${status}. Open /app/deliver.`
          : "You confirmed your bulk batch share.",
      );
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
        FFL shops only. Commit the boxes you will take. Confirm into the AmmoSync vault or warehouse pickup.
        A consumer account cannot commit here. This is not pay-the-shop and not List stock for shops.
        Confirm does not pay your shop.
      </p>
      <p className={styles.notice}>{notice}</p>
      <div className={styles.row}>
        <label>
          Boxes
          <input type="number" min={1} max={500} value={qty} onChange={(event) => setQty(Number(event.target.value))} />
        </label>
      </div>
      <section className={styles.layout}>
        {(data?.campaigns ?? []).map((campaign) => (
          <article key={campaign.id} className={styles.card}>
            <small>{campaign.status} · Bulk Batch</small>
            <strong>{String(campaign.title ?? "").replace(/dealer pool/ig, "Bulk Batch")}</strong>
            <p>{campaign.participantCount ?? 0} shops · {campaign.committedBoxes}/{campaign.openingThresholdBoxes} boxes</p>
            <p>Yours: {campaign.myCommitment ? `${campaign.myCommitment.quantityBoxes} · ${campaign.myCommitment.status}` : "none"}</p>
            {campaign.myAcceptance?.status === "ACCEPTED" ? <p>Share confirmed. Open /app/vault or /app/deliver for this account.</p> : null}
            <div className={styles.row}>
              {campaign.status === "OPEN" ? (
                <button type="button" disabled={Boolean(busy)} onClick={() => void commit(campaign)}>
                  {busy === campaign.id ? "Committing…" : "Commit"}
                </button>
              ) : null}
              {campaign.myAcceptance?.status === "PENDING" ? (
                <>
                  <button type="button" disabled={Boolean(busy)} onClick={() => void confirm(campaign, "STORAGE")}>
                    {busy === campaign.id && fulfillment === "STORAGE" ? "Confirming…" : "Confirm to vault"}
                  </button>
                  <button type="button" disabled={Boolean(busy)} onClick={() => void confirm(campaign, "PICKUP")}>
                    {busy === campaign.id && fulfillment === "PICKUP" ? "Confirming…" : "Confirm for pickup"}
                  </button>
                </>
              ) : null}
            </div>
          </article>
        ))}
        {(data?.campaigns ?? []).length === 0 ? <p className={styles.empty}>No bulk batch campaigns.</p> : null}
      </section>
    </DealerChrome>
  );
}
