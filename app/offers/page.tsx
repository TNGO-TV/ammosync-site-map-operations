import Link from "next/link";
import { ownerSignInPath } from "@/lib/owner-auth-paths";
import { MarketingChrome } from "../marketing-chrome";
import { PublicShelf } from "../public-shelf";
import styles from "./offers.module.css";

export const metadata = {
  title: "Scoop · AmmoSync",
  description: "Scoop yours into Vault or pickup on the signed-in desk.",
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
    <MarketingChrome surface="offers" navLabel="Scoop" signInHref={SIGN_IN_HREF}>
      <main id="main" className={styles.main}>
        <p className={styles.eyebrow}>Scoop</p>
        <h1>
          Scoop yours. Build your Stack.
        </h1>
        <p className={styles.lede}>
          Sealed boxes on Four Peaks warehouses. Scoop yours on the signed-in desk for Vault or pickup.
        </p>
        <PublicShelf query={query} caliber={caliber} action="/offers" />
        <p className={styles.cardActions}>
          <Link href="/app/buy" className={styles.ctaPrimary}>
            Scoop yours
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
