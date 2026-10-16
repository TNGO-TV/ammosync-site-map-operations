import Link from "next/link";
import { ownerSignOutPath, safeRelativeReturnPath } from "@/lib/owner-auth-paths";
import styles from "../path-desk.module.css";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "App unavailable · AmmoSync",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstParam(value: string | string[] | undefined): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return null;
}

export default async function ConsumerAppUnavailablePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const code = firstParam(params.code) || "APP_UNAVAILABLE";
  const returnTo = safeRelativeReturnPath(firstParam(params.return_to) || "/app");

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div>
          <p className={styles.role}>Client Portal</p>
          <Link href="/app" className={styles.brand}>
            <span className={styles.brandMark} aria-hidden />
            AmmoSync
          </Link>
        </div>
        <nav className={styles.nav}>
          <Link href="/app">Retry home</Link>
          <Link href="/app/buy">Scoop</Link>
          <form method="post" action="/auth/sign-out" style={{ display: "inline" }}>
            <input type="hidden" name="return_to" value={returnTo} />
            <button type="submit" style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", font: "inherit", padding: 0, textDecoration: "underline" }}>Sign out</button>
          </form>
        </nav>
      </header>
      <main className={styles.main}>
        <h1 className={styles.title}>The Client Portal could not load your account</h1>
        <p className={styles.lede}>
          Sign-in worked. The account behind it did not. Code:{" "}
          <strong>{code}</strong>.
        </p>
        <p className={styles.lede}>
          Open <Link href="/app">/app</Link> again. If this page comes back, stay here and send us that code.
        </p>
      </main>
    </div>
  );
}
