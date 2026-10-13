"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  OFFER_PATHS,
  type OfferPathKey,
} from "@/lib/offers-catalog";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import styles from "./offers.module.css";

const FILTERS: Array<{ key: "ALL" | OfferPathKey; label: string }> = [
  { key: "ALL", label: "All six" },
  { key: "BUY", label: "Scoop" },
  { key: "GROUP_BUY", label: "Group Buy" },
  { key: "TRADE", label: "Float" },
  { key: "BUYBACK", label: "Buyback" },
  { key: "DELIVER", label: "Deliver" },
  { key: "STORE", label: "Stack" },
];

export function OffersBoard() {
  const [filter, setFilter] = useState<"ALL" | OfferPathKey>("ALL");

  const paths = useMemo(
    () => (filter === "ALL" ? OFFER_PATHS : OFFER_PATHS.filter((path) => path.key === filter)),
    [filter],
  );

  return (
    <>
      <div className={styles.filters} role="tablist" aria-label="Offer path filter">
        {FILTERS.map((item) => {
          const active = item.key === filter;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              className={active ? styles.filterActive : styles.filter}
              onClick={() => setFilter(item.key)}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <ul className={styles.grid}>
        {paths.map((path) => (
          <li key={path.key} className={styles.card}>
            <small>{path.label}</small>
            <p className={styles.status}>Orientation path · no money movement</p>
            <h2>{path.title}</h2>
            <p>{path.body}</p>
            <p className={styles.meta}>
              <strong>Live now.</strong> {path.liveNow}
            </p>
            <p className={styles.meta}>
              <strong>Coming next.</strong> {path.comingNext}
            </p>
            <div className={styles.cardActions}>
              <Link href={path.href} className={styles.ctaPrimary}>
                {path.cta}
                <span aria-hidden>→</span>
              </Link>
              <Link href={ownerSignInPath(path.href)} className={styles.ctaSecondary}>
                Sign in for live test
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
