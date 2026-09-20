import Link from "next/link";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import { PublicShelf } from "../public-shelf";
import styles from "./offers.module.css";

export const metadata = {
  title: "Public demo shelf · AmmoSync",
  description: "Seeded demo shelf. Not live U.S. prices. Vault or warehouse pickup on the signed-in desk.",
};

const SIGN_IN_HREF = ownerSignInPath("/app/buy");

export default async function OffersPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = searchParams ? await searchParams : {};
  const query = typeof params.q === "string" ? params.q : "";
  const caliber = typeof params.caliber === "string" ? params.caliber : "All";
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/" className={styles.brand} aria-label="AmmoSync home">
          <span className={styles.brandMark} aria-hidden />
          <strong>Ammo</strong>
          <span>Sync</span>
        </Link>
        <nav className={styles.headerNav} aria-label="Offers">
          <Link href="/">Home</Link>
          <Link href="/app/buy">Place order</Link>
          <Link href="/news">News</Link>
          <Link href={SIGN_IN_HREF} className={styles.headerCta}>
            Sign in
          </Link>
        </nav>
      </header>

      <main className={styles.main}>
        <p className={styles.eyebrow}>Public demo shelf</p>
        <h1>
          Buy Ammo Smarter. Trade It Easier.
        </h1>
        <p className={styles.lede}>
          Seeded demo lots on Four Peaks warehouses. Not live U.S. prices and not a live production shelf.
          Buy opens the signed-in desk for vault or pickup.
        </p>
        <PublicShelf query={query} caliber={caliber} action="/offers" />
      </main>

      <footer className={styles.footer}>
        <span>© {new Date().getFullYear()} AmmoSync</span>
        <span>
          <Link href="/">Home</Link>
          {" · "}
          <Link href="/app/group-buy">Group Buy</Link>
          {" · "}
          <Link href={SIGN_IN_HREF}>Sign in</Link>
        </span>
      </footer>
    </div>
  );
}
