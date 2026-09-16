"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { BUY_SHELF_SEED } from "@/lib/buy-shelf-catalog";
import styles from "./public-shelf.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const CALIBERS = ["All", ...Array.from(new Set(BUY_SHELF_SEED.map((row) => row.caliber)))];

export function PublicShelf() {
  const [query, setQuery] = useState("");
  const [caliber, setCaliber] = useState("All");
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return BUY_SHELF_SEED.filter((row) => {
      if (caliber !== "All" && row.caliber !== caliber) return false;
      if (!needle) return true;
      return [row.caliber, row.manufacturer, row.productName, row.mpn, row.warehouseCode]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [caliber, query]);

  return (
    <section className={styles.board} aria-label="Live shelf">
      <form className={styles.seek} onSubmit={(event) => event.preventDefault()}>
        <label>
          Find ammo
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="9mm, 5.56, AE9AP, Federal…"
            autoComplete="off"
          />
        </label>
        <div className={styles.calibers} role="group" aria-label="Caliber">
          {CALIBERS.map((item) => (
            <button
              key={item}
              type="button"
              className={item === caliber ? styles.caliberOn : styles.caliber}
              onClick={() => setCaliber(item)}
            >
              {item}
            </button>
          ))}
        </div>
      </form>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Caliber</th>
              <th>Lot</th>
              <th>Pack</th>
              <th>Box</th>
              <th>$/rd</th>
              <th>Network on hand</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.caliber}</td>
                <td>
                  <strong>{row.manufacturer} {row.productName}</strong>
                  <span>{row.mpn} · {row.specification}</span>
                </td>
                <td>{row.packSize} rd</td>
                <td className={styles.price}>{money.format(row.offerPriceCents / 100)}</td>
                <td>{money.format(row.offerPriceCents / 100 / row.packSize)}</td>
                <td>
                  {(row.warehouses ?? [{ code: row.warehouseCode, state: row.warehouseCode, boxes: row.inventoryBoxes }]).map((site) => (
                    <span key={site.code}>{site.state} {site.boxes}</span>
                  ))}
                </td>
                <td>
                  <Link href="/app/buy">Buy</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p className={styles.empty}>Nothing on this filter. Try another caliber.</p> : null}
      </div>

      <p className={styles.warehouses}>
        Four Peaks warehouses: Arizona · Wyoming · Florida · Georgia · California
      </p>
    </section>
  );
}
