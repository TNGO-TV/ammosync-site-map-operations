import Link from "next/link";
import { requireOwnerUser } from "@/lib/owner-user";
import styles from "./operations-hub.module.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Operations · AmmoSync",
  robots: { index: false, follow: false },
};

const SURFACES = [
  {
    href: "/operations/research-capture",
    title: "Research capture",
    body: "Feed the engine — private owner intake for Market Lab / research.",
  },
  {
    href: "/operations/provider-tests",
    title: "Provider tests",
    body: "Owner diagnostics for launch / provider readiness.",
  },
  {
    href: "/tervory",
    title: "Tervory",
    body: "Owner FFL registry and map tools (engine work stays on VPS).",
  },
  {
    href: "/dealer-map/claim",
    title: "Dealer claim",
    body: "Owner/dealer claim flow behind Google session.",
  },
] as const;

export default async function OperationsHubPage() {
  const user = await requireOwnerUser("/operations");

  return (
    <section className={styles.panel}>
      <h1 className={styles.title}>Owner operations</h1>
      <p className={styles.lede}>
        Signed in as <strong>{user.email}</strong> via {user.authProvider}.
        These routes are product/owner surfaces — not the public demo.
      </p>
      <ul className={styles.grid}>
        {SURFACES.map((surface) => (
          <li key={surface.href} className={styles.card}>
            <Link href={surface.href} className={styles.cardLink}>
              <h2>{surface.title}</h2>
              <p>{surface.body}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
