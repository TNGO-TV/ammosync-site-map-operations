import Link from "next/link";
import type { ReactNode } from "react";
import { ownerSignOutPath } from "@/lib/owner-auth-paths";
import type { GoogleIdentity } from "@/lib/owner-user";
import styles from "./audience-shell.module.css";

export type AudienceShellCard = {
  label: string;
  title: string;
  body: string;
  href?: string;
  cta?: string;
};

export type AudienceShellProps = {
  audience: "consumer" | "dealer";
  user: GoogleIdentity;
  accessVia: "owner" | "membership";
  membershipLabel?: string | null;
  title: string;
  lede: string;
  cards: AudienceShellCard[];
  children?: ReactNode;
};

export function AudienceShell({
  audience,
  user,
  accessVia,
  membershipLabel,
  title,
  lede,
  cards,
  children,
}: AudienceShellProps) {
  const roleLabel = audience === "consumer" ? "Client Portal" : "Dealer Portal";
  const homeHref = audience === "consumer" ? "/app" : "/dealer";
  const roleNote = membershipLabel
    ?? (accessVia === "owner" ? "Owner privilege" : `${audience.toUpperCase()} membership`);

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div>
          <p className={styles.role}>{roleLabel}</p>
          <Link href={homeHref} className={styles.brand}>
            <span className={styles.brandMark} aria-hidden />
            AmmoSync
          </Link>
        </div>
        <nav className={styles.nav} aria-label={`${roleLabel} navigation`}>
          <Link href="/">Marketing</Link>
          {audience === "dealer" ? <Link href="/dealer-map">Dealer map</Link> : <Link href="/app/buy">Scoop yours</Link>}
          <Link href="/operations">Operations</Link>
          <form method="post" action="/auth/sign-out" style={{ display: "inline" }}>
            <input type="hidden" name="return_to" value={homeHref} />
            <button type="submit" style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", font: "inherit", padding: 0, textDecoration: "underline" }}>Sign out</button>
          </form>
        </nav>
      </header>
      <main className={styles.main}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.lede}>{lede}</p>
        <p className={styles.note}>
          Signed in as <strong>{user.email}</strong> via {user.authProvider}.
          {" "}
          Access: <strong>{roleNote}</strong>
          {accessVia === "owner" ? " (owner allowlist)" : " (purchasing membership)"}.
          {" "}
          Owner tools live in{" "}
          <Link href="/operations">/operations</Link>
          . Public marketing stays on{" "}
          <Link href="/">/</Link>
          . Signed-in work is on /app or /dealer.
        </p>
        <div className={styles.chrome}>
          {cards.map((card) => (
            <article key={card.title} className={styles.card}>
              <small>{card.label}</small>
              <strong>{card.title}</strong>
              <p>{card.body}</p>
              {card.href ? (
                <Link href={card.href} className={styles.cardLink}>
                  {card.cta || "Open"}
                </Link>
              ) : null}
            </article>
          ))}
        </div>
        {children}
      </main>
    </div>
  );
}
