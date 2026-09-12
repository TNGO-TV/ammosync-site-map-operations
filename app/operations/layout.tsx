import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./operations-shell.module.css";

export const dynamic = "force-dynamic";

const OWNER_NAV = [
  { href: "/operations", label: "Hub" },
  { href: "/operations/research-capture", label: "Research capture" },
  { href: "/operations/provider-tests", label: "Provider tests" },
  { href: "/tervory", label: "Tervory" },
  { href: "/dealer-map/claim", label: "Dealer claim" },
  { href: "/auth/sign-out", label: "Sign out" },
] as const;

export default function OperationsLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>AmmoSync owner</p>
        <nav className={styles.nav} aria-label="Owner operations">
          {OWNER_NAV.map((item) => (
            <Link key={item.href} href={item.href} className={styles.navLink}>
              {item.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
