"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import styles from "./operations-shell.module.css";

const OWNER_NAV = [
  { href: "/operations", label: "Hub" },
  { href: "/operations/research-capture", label: "Research capture" },
  { href: "/operations/provider-tests", label: "Provider tests" },
  { href: "/operations/feeds", label: "Feeds" },
  { href: "/dealer-map/claim", label: "Dealer claim" },
  { href: "/auth/sign-out", label: "Sign out" },
] as const;

export function OperationsDeskFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/operations") return children;

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>Owner operations</p>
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
