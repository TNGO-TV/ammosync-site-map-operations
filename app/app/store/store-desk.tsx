"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PathChrome } from "../path-chrome";
import { readJson } from "../path-api";
import styles from "../path-desk.module.css";

export function StoreDesk({ email }: { email: string }) {
  const [model, setModel] = useState<any>(null);
  const [notice, setNotice] = useState("Loading vault…");
  const load = useCallback(async () => {
    try {
      setModel(await readJson("/api/model?audience=CONSUMER"));
      setNotice("Sealed boxes currently in this Vault.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Load failed.");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <PathChrome title="Vault" email={email}>
      <h1>Vault</h1>
      <p className={styles.lede}>Sealed boxes in Vault: free, held, or listed.</p>
      <p className={styles.notice}>{notice}</p>
      <section className={styles.layout}>
        {(model?.positions ?? []).map((position: any) => (
          <article key={position.productId} className={styles.card}>
            <small>{position.status}</small>
            <strong>{position.manufacturer} {position.productName}</strong>
            <p>{position.mpn} · {position.sealedBoxes} sealed boxes</p>
            <p>Free {position.availableForBuybackBoxes ?? 0} · held {position.buybackReservedBoxes ?? 0} · listed {position.exchangeReservedBoxes ?? 0}</p>
          </article>
        ))}
        {(model?.positions ?? []).length === 0 ? (
          <p className={styles.empty}>Vault is empty. <Link href="/app/buy">Buy boxes</Link> into storage and the sealed boxes land here.</p>
        ) : null}
      </section>
    </PathChrome>
  );
}
