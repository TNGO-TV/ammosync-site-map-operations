import Link from "next/link";
import { ownerSignOutPath } from "@/lib/owner-auth-paths";
import styles from "../app/path-desk.module.css";

const LINKS = [
  ["/dealer", "Home"],
  ["/dealer/signals", "Signals"],
  ["/dealer/payouts", "Pay the shop"],
  ["/dealer/buy", "Buy"],
  ["/dealer/bulk-batch", "Bulk Batch"],
  ["/dealer/consign", "Consign"],
  ["/dealer-map", "Map"],
] as const;

export function DealerChrome({
  title,
  email,
  children,
}: {
  title: string;
  email: string;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div>
          <p className={styles.role}>Dealer portal</p>
          <Link href="/dealer" className={styles.brand}>
            <span className={styles.brandMark} aria-hidden />
            AmmoSync {title}
          </Link>
        </div>
        <nav className={styles.nav}>
          {LINKS.map(([href, label]) => (
            <Link key={href} href={href}>{label}</Link>
          ))}
          <Link href={ownerSignOutPath("/dealer")}>Sign out</Link>
        </nav>
      </header>
      <main className={styles.main}>
        <p className={styles.lede}>Signed in as <strong>{email}</strong>.</p>
        {children}
      </main>
    </div>
  );
}
