"use client";

import { useCallback, useEffect, useState } from "react";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";
import type { DeskModel } from "../../desk-types";

export function StoreDesk({ email }: { email: string }) {
  const [model, setModel] = useState<DeskModel | null>(null);
  const [notice, setNotice] = useState("Loading vault…");
  const load = useCallback(async () => {
    try {
      setModel(await readJson("/api/model?audience=CONSUMER"));
      setNotice("Sealed lots currently in this vault.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => {
    void (async () => { await load(); })();
  }, [load]);

  return (
    <PathChrome title="Vault" email={email}>
      <h1>Vault</h1>
      <p className={styles.lede}>Sealed lots in vault: free, reserved for buyback, reserved for Exchange.</p>
      <p className={styles.notice}>{notice}</p>
      <section className={styles.layout}>
        {(model?.positions ?? []).map((position) => (
          <article key={position.productId} className={styles.card}>
            <small>{position.status}</small>
            <strong>{position.manufacturer} {position.productName}</strong>
            <p>{position.mpn} · {position.sealedBoxes} sealed boxes</p>
            <p>Free {position.availableForBuybackBoxes ?? 0} · buyback reserved {position.buybackReservedBoxes ?? 0} · trade reserved {position.exchangeReservedBoxes ?? 0}</p>
          </article>
        ))}
        {(model?.positions ?? []).length === 0 ? <p className={styles.empty}>Vault is empty. Buy into storage first.</p> : null}
      </section>
    </PathChrome>
  );
}
