import Link from "next/link";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import { MarketingChrome } from "../marketing-chrome";
import { PublicShelf } from "../public-shelf";
import styles from "./offers.module.css";

export const metadata = {
  title: "Shelf · AmmoSync",
  description: "Browse lots. Vault or warehouse pickup on the signed-in desk.",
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
    <MarketingChrome surface="offers" navLabel="Offers" signInHref={SIGN_IN_HREF}>
      <main id="main" className={styles.main}>
        <p className={styles.eyebrow}>Public shelf</p>
        <h1>
          Buy Ammo Smarter. Trade It Easier.
        </h1>
        <p className={styles.lede}>
          Lots on Four Peaks warehouses. Buy opens the signed-in desk for vault or pickup.
        </p>
        <PublicShelf query={query} caliber={caliber} action="/offers" />
        <p className={styles.cardActions}>
          <Link href="/app/buy" className={styles.ctaPrimary}>
            Place order
            <span aria-hidden>→</span>
          </Link>
          <Link href="/app/group-buy" className={styles.ctaSecondary}>
            Group Buy
          </Link>
        </p>
      </main>
    </MarketingChrome>
  );
}
