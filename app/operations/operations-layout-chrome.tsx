"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import styles from "./operations-shell.module.css";

export function OperationsLayoutChrome({
  nav,
  ariaLabel,
  children,
}: {
  nav: ReadonlyArray<{ href: string; label: string }>;
  ariaLabel: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  if (pathname === "/operations") return children;

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>AmmoSync owner</p>
        <nav className={styles.nav} aria-label={ariaLabel}>
          {nav.map((item) => (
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
