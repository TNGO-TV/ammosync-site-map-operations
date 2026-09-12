import Link from "next/link";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import {
  marketingHomeHref,
  operationsEntryHref,
} from "@/lib/cross-portal-nav";
import { ownerSignOutPath } from "@/lib/owner-auth-paths";
import type { GoogleIdentity } from "@/lib/owner-user";
import styles from "./audience-shell.module.css";

export type AudienceShellCard = {
  label: string;
  title: string;
  body: string;
  href?: string;
  cta?: string;
  /** Optional status line under the body (e.g. orientation vs Coming next). */
  meta?: string;
};

export type AudienceShellStatusChip = {
  label: string;
  value: string;
};

export type AudienceShellNextAction = {
  label: string;
  body: string;
  href?: string;
  cta?: string;
  badge?: string;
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
  /**
   * Optional member-desk chrome (Ops Web M30+). Used by consumer `/app` and
   * dealer `/dealer`. Owner `/operations` ships its own desk UX (M32) inside
   * the operations layout so owner nav is not doubled.
   */
  roleLabelOverride?: string;
  statusChips?: AudienceShellStatusChip[];
  nextActions?: AudienceShellNextAction[];
  nextActionsTitle?: string;
  deskMode?: boolean;
  /** Optional workflow strip under next actions (Ops Web M33). */
  workflowNote?: string;
};

export async function AudienceShell({
  audience,
  user,
  accessVia,
  membershipLabel,
  title,
  lede,
  cards,
  children,
  roleLabelOverride,
  statusChips,
  nextActions,
  nextActionsTitle = "Next actions",
  deskMode = false,
  workflowNote,
}: AudienceShellProps) {
  const roleLabel =
    roleLabelOverride
    ?? (audience === "consumer" ? "Consumer app" : "Dealer portal");
  const homeHref = audience === "consumer" ? "/app" : "/dealer";
  const roleNote = membershipLabel
    ?? (accessVia === "owner" ? "Owner privilege" : `${audience.toUpperCase()} membership`);
  const showDesk = deskMode || Boolean(statusChips?.length) || Boolean(nextActions?.length);

  const requestHeaders = await headers();
  const requestHost = (requestHeaders.get("host") ?? requestHeaders.get("x-forwarded-host") ?? "")
    .split(",", 1)[0]
    .trim();
  const marketingHref = marketingHomeHref(requestHost);
  const operationsHref = operationsEntryHref(requestHost);
  const showOwnerOpsLink = accessVia === "owner";

  return (
    <div className={`${styles.shell}${showDesk ? ` ${styles.desk}` : ""}`}>
      <header className={styles.header}>
        <div>
          <p className={styles.role}>{roleLabel}</p>
          <Link href={homeHref} className={styles.brand}>
            <span className={styles.brandMark} aria-hidden />
            AmmoSync
          </Link>
        </div>
        <nav className={styles.nav} aria-label={`${roleLabel} navigation`}>
          <Link href={marketingHref}>Marketing site</Link>
          <Link href="/dealer-map">Dealer map</Link>
          {showOwnerOpsLink ? (
            <Link href={operationsHref}>Operations</Link>
          ) : null}
          <Link href={ownerSignOutPath(homeHref)}>Sign out</Link>
        </nav>
      </header>
      <main className={styles.main}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.lede}>{lede}</p>

        {statusChips && statusChips.length > 0 ? (
          <section className={styles.statusStrip} aria-label="Membership status">
            {statusChips.map((chip) => (
              <div key={`${chip.label}:${chip.value}`} className={styles.statusChip}>
                <small>{chip.label}</small>
                <strong>{chip.value}</strong>
              </div>
            ))}
          </section>
        ) : (
          <p className={styles.note}>
            Signed in as <strong>{user.email}</strong> via {user.authProvider}.
            {" "}
            Access: <strong>{roleNote}</strong>
            {accessVia === "owner" ? " (owner allowlist)" : " (purchasing membership)"}.
            {" "}
            {showOwnerOpsLink ? (
              <>
                Owner tools live in{" "}
                <Link href={operationsHref}>/operations</Link>
                {" "}(owner allowlist).
                {" "}
              </>
            ) : (
              <>Operations is owner-gated—not part of this membership desk. </>
            )}
            Public story stays on the{" "}
            <Link href={marketingHref}>marketing site</Link>
            {" "}(absolute on portal hosts so `/` does not loop into this portal).
          </p>
        )}

        {nextActions && nextActions.length > 0 ? (
          <section className={styles.nextActions} aria-label={nextActionsTitle}>
            <div className={styles.nextActionsHeader}>
              <h2>{nextActionsTitle}</h2>
              <span>Orientation-honest · engines on VPS</span>
            </div>
            <ol className={styles.nextActionList}>
              {nextActions.map((action, index) => (
                <li key={action.label} className={styles.nextAction}>
                  <span className={styles.nextActionIndex} aria-hidden>
                    {index + 1}
                  </span>
                  <div className={styles.nextActionBody}>
                    <div className={styles.nextActionTitleRow}>
                      <strong>{action.label}</strong>
                      {action.badge ? (
                        <em className={styles.nextActionBadge}>{action.badge}</em>
                      ) : null}
                    </div>
                    <p>{action.body}</p>
                    {action.href ? (
                      <Link href={action.href} className={styles.nextActionLink}>
                        {action.cta || "Open"}
                      </Link>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {workflowNote ? (
          <p className={styles.workflowNote} data-testid="workflow-orientation">
            {workflowNote}
          </p>
        ) : null}

        <div className={styles.chrome}>
          {cards.map((card) => (
            <article key={card.title} className={styles.card}>
              <small>{card.label}</small>
              <strong>{card.title}</strong>
              <p>{card.body}</p>
              {card.meta ? <span className={styles.cardMeta}>{card.meta}</span> : null}
              {card.href ? (
                <Link
                  href={card.href}
                  className={showDesk ? styles.cardCta : styles.cardLink}
                >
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
