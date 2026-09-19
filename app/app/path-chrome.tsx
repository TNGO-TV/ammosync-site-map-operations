import Link from "next/link";
import { ownerSignOutPath } from "@/lib/owner-auth-paths";
import styles from "./path-desk.module.css";

const LINKS = [
  ["/app", "Dashboard"],
  ["/app/buy", "Place order"],
  ["/app/vault", "Vault"],
  ["/app/group-buy", "Group Buy"],
  ["/app/trade", "Trade"],
  ["/app/deliver", "Deliver"],
  ["/app/range", "RangeSync"],
  ["/app/buyback", "Buyback"],
  ["/app/account", "Account"],
] as const;

export function PathChrome({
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
          <p className={styles.role}>Client portal</p>
          <Link href="/app" className={styles.brand}>
            <span className={styles.brandMark} aria-hidden />
            AmmoSync {title}
          </Link>
        </div>
        <nav className={styles.nav}>
          {LINKS.map(([href, label]) => (
            <Link key={href} href={href}>{label}</Link>
          ))}
          <Link href={ownerSignOutPath("/app")}>Sign out</Link>
        </nav>
      </header>
      <main className={styles.main}>
        <p className={styles.lede}>Signed in as <strong>{email}</strong>.</p>
        {children}
      </main>
    </div>
  );
}
