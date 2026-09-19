import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./customer-dashboard.module.css";

export type DashboardDeskLink = {
  href?: string;
  onClick?: () => void;
};

export type DashboardTone = "verified" | "pending" | "blocked" | "preview" | "empty" | "open" | "ask" | "bid" | "good" | "bad";

export const DASHBOARD_SHELL_NOTICE =
  "Shell only. No money moved. Next milestone wires payment-provider and delivery sandboxes. PRODUCTION capture stays off.";

export const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

export const countFormat = new Intl.NumberFormat("en-US");

export function money(cents: number) {
  return currency.format(cents / 100);
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || "there";
}

export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "AS";
}

export function failClosedMessage(action: string, extra = DASHBOARD_SHELL_NOTICE) {
  return `${action} is a UI stub. ${extra}`;
}

export function DeskControl({
  link,
  children,
  className,
}: {
  link?: DashboardDeskLink;
  children: string;
  className?: string;
}) {
  if (!link?.href && !link?.onClick) return null;
  if (link.href) {
    return (
      <Link className={className} href={link.href} onClick={link.onClick}>
        {children}
      </Link>
    );
  }
  return (
    <button className={className} type="button" onClick={link.onClick}>
      {children}
    </button>
  );
}

export function StatusDot({ tone }: { tone: DashboardTone }) {
  return <i className={`${styles.statusDot} ${styles[`tone-${tone}`]}`} aria-hidden />;
}

export function EmptyState({
  title,
  body,
  actionLabel,
  onAction,
  href,
}: {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  href?: string;
}) {
  return (
    <div className={styles.emptyState}>
      <strong>{title}</strong>
      <p>{body}</p>
      {href ? <Link href={href}>{actionLabel}</Link> : actionLabel && onAction ? (
        <button type="button" onClick={onAction}>{actionLabel}</button>
      ) : null}
    </div>
  );
}

export function NavGlyph({ children }: { children: ReactNode }) {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" aria-hidden>
      {children}
    </svg>
  );
}
