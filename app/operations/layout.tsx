import Link from "next/link";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import {
  CLIENT_PORTAL_ORIGIN,
  DEALER_PORTAL_ORIGIN,
  marketingHomeHref,
} from "@/lib/cross-portal-nav";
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

export default async function OperationsLayout({ children }: { children: ReactNode }) {
  const requestHeaders = await headers();
  const requestHost = (requestHeaders.get("host") ?? requestHeaders.get("x-forwarded-host") ?? "")
    .split(",", 1)[0]
    .trim();
  const marketingHref = marketingHomeHref(requestHost);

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
          <Link href={marketingHref} className={styles.navLink}>
            Marketing site
          </Link>
          <Link href={CLIENT_PORTAL_ORIGIN} className={styles.navLink}>
            Client portal
          </Link>
          <Link href={DEALER_PORTAL_ORIGIN} className={styles.navLink}>
            Dealer portal
          </Link>
        </nav>
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}
