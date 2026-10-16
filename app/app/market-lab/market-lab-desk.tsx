"use client";

import Link from "next/link";
import { MARKET_LAB, type MarketLabTag } from "@/lib/market-lab";
import type { MarketLabBrief } from "@/lib/market-lab-feed";
import { PathChrome } from "../path-chrome";
import styles from "../path-desk.module.css";

function tagLabel(tag: string) {
  if (tag in MARKET_LAB) return MARKET_LAB[tag as MarketLabTag].tag;
  return tag.replaceAll("_", " ");
}

export function MarketLabDesk({
  email,
  briefs,
  brief,
}: {
  email: string;
  briefs: MarketLabBrief[];
  brief?: MarketLabBrief | null;
}) {
  if (brief) {
    return (
      <PathChrome title="Market Lab" email={email}>
        <p className={styles.lede}>{tagLabel(brief.tag)} · {brief.published} · AmmoSync analysis</p>
        <h1>{brief.title}</h1>
        <p className={styles.lede}>{brief.dek}</p>
        {brief.body.map((paragraph) => (
          <p key={paragraph.slice(0, 48)} className={styles.lede}>{paragraph}</p>
        ))}
        <div className={styles.row}>
          <Link href="/app/market-lab">All briefs</Link>
          <Link href="/app/buy">Scoop yours</Link>
        </div>
      </PathChrome>
    );
  }

  return (
    <PathChrome title="Market Lab" email={email}>
      <h1>Market Lab</h1>
      <p className={styles.lede}>
        Powder inputs, chain notes, and hub briefs. These stay in the client portal.
        After a brief, Scoop yours is the next move.
      </p>
      <section className={styles.layout}>
        {briefs.map((row) => (
          <article key={row.slug} className={styles.card}>
            <small>{tagLabel(row.tag)}</small>
            <strong>{row.title}</strong>
            <p>{row.published} · AmmoSync analysis</p>
            <p>{row.dek}</p>
            <div className={styles.row}>
              <Link href={`/app/market-lab/${row.slug}`}>Read brief</Link>
            </div>
          </article>
        ))}
        {briefs.length === 0 ? <p className={styles.empty}>No briefs on the book.</p> : null}
      </section>
    </PathChrome>
  );
}
