import Link from "next/link";
import { BUY_SHELF_SEED } from "@/lib/buy-shelf-catalog";
import styles from "./public-shelf.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const CALIBERS = ["All", ...Array.from(new Set(BUY_SHELF_SEED.map((row) => row.caliber)))];

export function PublicShelf({
  query = "",
  caliber = "All",
  action = "/offers",
}: {
  query?: string;
  caliber?: string;
  action?: string;
}) {
  const needle = query.trim().toLowerCase();
  const rows = BUY_SHELF_SEED.filter((row) => {
    if (caliber !== "All" && row.caliber !== caliber) return false;
    if (!needle) return true;
    return [row.caliber, row.manufacturer, row.productName, row.mpn, row.warehouseCode]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  return (
    <section className={styles.board} aria-label="Public demo shelf">
      <form className={styles.seek} method="GET" action={action}>
        <label>
          Find ammo
          <input
            name="q"
            defaultValue={query}
            placeholder="9mm, 5.56, AE9AP, Federal…"
            autoComplete="off"
          />
        </label>
        <button type="submit">Find</button>
        <input type="hidden" name="caliber" value={caliber} />
        <div className={styles.calibers} role="group" aria-label="Caliber">
          {CALIBERS.map((item) => {
            const href = item === "All" ? action : `${action}?caliber=${encodeURIComponent(item)}`;
            return (
              <Link
                key={item}
                href={href}
                className={item === caliber ? styles.caliberOn : styles.caliber}
              >
                {item}
              </Link>
            );
          })}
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
              <th>Group Buy</th>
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
                <td>
                  {"groupBuyPriceCents" in row && row.groupBuyPriceCents
                    ? <Link href="/app/group-buy" className={styles.group}>{money.format(row.groupBuyPriceCents / 100)}</Link>
                    : "—"}
                </td>
                <td>{money.format(row.offerPriceCents / 100 / row.packSize)}</td>
                <td>
                  {row.warehouses.map((site) => (
                    <span key={site.code}>{site.state} {site.boxes}</span>
                  ))}
                </td>
                <td>
                  <Link href="/app/buy" className={styles.buy}>Buy</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p className={styles.empty}>Nothing on this filter. Try another caliber.</p> : null}
      </div>

      <p className={styles.warehouses}>
        Seeded demo shelf — not live U.S. prices and not live production stock.
        Four Peaks warehouses: Arizona · Wyoming · Florida · Georgia · California.
        Network map is catalog display. Allocation still runs from Four Peaks Arizona until hub stock is live.
      </p>
    </section>
  );
}
