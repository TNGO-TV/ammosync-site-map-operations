"use client";

import "./globals.css";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import styles from "./customer-dashboard.module.css";

/**
 * Shared AmmoSync portal chrome (light navy). Used by dealer and operations
 * shells. Quick actions stay fail-closed in the role dashboards — this file
 * only paints layout primitives.
 *
 * NEXT MILESTONE — live/sandbox function wiring (not this pack):
 *   - Payment-provider sandbox for dealer payout / consign funds.
 *   - Provider / feed / research-capture sandboxes for operations.
 *   PRODUCTION real-money capture must remain impossible from these shells.
 */

export const PORTAL_SHELL_NOTICE =
  "Shell only. No money moved. Next milestone wires sandbox functions. PRODUCTION capture stays off.";

export type PortalDeskLink = {
  href?: string;
  onClick?: () => void;
};

export type PortalNavItem<Id extends string = string> = {
  id: Id;
  label: string;
  icon: ReactNode;
  href?: string;
};

export type PortalVerificationTone = "verified" | "pending" | "blocked" | "preview";

export function failClosedMessage(action: string, extra?: string) {
  return extra
    ? `${action} is a UI stub. ${PORTAL_SHELL_NOTICE} ${extra}`
    : `${action} is a UI stub. ${PORTAL_SHELL_NOTICE}`;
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

export function DeskControl({
  link,
  children,
  className,
}: {
  link?: PortalDeskLink;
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

export function StatusDot({ tone }: { tone: PortalVerificationTone | "empty" | "open" }) {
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

export function PortalDashboardShell<Id extends string>({
  portalLabel,
  navAria,
  navItems,
  nav,
  onNav,
  notice,
  onDismissNotice,
  signOutHref,
  environmentMode = "DEMO",
  bookLabel,
  accountName,
  accountEmail,
  accountSub,
  onAccount,
  shellKind,
  children,
}: {
  portalLabel: string;
  navAria: string;
  navItems: ReadonlyArray<PortalNavItem<Id>>;
  nav: Id;
  onNav: (id: Id) => void;
  notice: string | null;
  onDismissNotice: () => void;
  signOutHref?: string;
  environmentMode?: "DEMO" | "PILOT" | "PRODUCTION";
  bookLabel: string;
  accountName: string;
  accountEmail?: string;
  accountSub: string;
  onAccount?: () => void;
  shellKind: "dealer" | "operations";
  children: ReactNode;
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const navLabel = navItems.find((item) => item.id === nav)?.label ?? "Dashboard";
  const mobileColsClass = navItems.length === 4
    ? styles.mobileNavCols4
    : navItems.length === 6
      ? styles.mobileNavCols6
      : undefined;

  function openNav(id: Id) {
    onNav(id);
    setMobileNavOpen(false);
  }

  return (
    <div
      className={styles.shell}
      data-dashboard-shell={shellKind}
      data-environment={environmentMode}
    >
      <aside className={`${styles.sidebar} ${mobileNavOpen ? styles.sidebarOpen : ""}`}>
        <div className={styles.brandBlock}>
          <span className={styles.brandMark} aria-hidden />
          <div>
            <strong>AmmoSync</strong>
            <small>{portalLabel}</small>
          </div>
        </div>
        <p className={styles.navKicker}>Main menu</p>
        <nav className={styles.sideNav} aria-label={navAria}>
          {navItems.map((item) => (
            item.href ? (
              <Link
                key={item.id}
                href={item.href}
                className={nav === item.id ? styles.navActive : undefined}
                aria-current={nav === item.id ? "page" : undefined}
              >
                {item.icon}
                {item.label}
              </Link>
            ) : (
              <button
                key={item.id}
                type="button"
                className={nav === item.id ? styles.navActive : undefined}
                aria-current={nav === item.id ? "page" : undefined}
                onClick={() => openNav(item.id)}
              >
                {item.icon}
                {item.label}
              </button>
            )
          ))}
        </nav>
        <div className={styles.sideFooter}>
          <p className={styles.shellBadge}><StatusDot tone="pending" /> Shell only · capture off</p>
          {signOutHref ? <Link className={styles.signOut} href={signOutHref}>Log out</Link> : null}
        </div>
      </aside>

      {mobileNavOpen ? (
        <button
          type="button"
          className={styles.navScrim}
          aria-label="Close menu"
          onClick={() => setMobileNavOpen(false)}
        />
      ) : null}

      <div className={styles.mainColumn}>
        <header className={styles.topbar}>
          <div className={styles.topbarLead}>
            <button
              type="button"
              className={styles.menuButton}
              aria-label="Open menu"
              onClick={() => setMobileNavOpen(true)}
            >
              <span />
              <span />
              <span />
            </button>
            <p className={styles.breadcrumb}>Overview / {navLabel}</p>
          </div>
          <div className={styles.topbarMeta}>
            <span className={styles.modePill}>{environmentMode} · {bookLabel}</span>
            <button type="button" className={styles.accountChip} onClick={onAccount}>
              <b>{initials(accountName)}</b>
              <span>
                <strong>{accountName}</strong>
                <small>{accountEmail || accountSub}</small>
              </span>
            </button>
          </div>
        </header>

        {notice ? (
          <div className={styles.notice} role="status">
            <span>{notice}</span>
            <button type="button" onClick={onDismissNotice}>Dismiss</button>
          </div>
        ) : null}

        <div className={styles.content}>{children}</div>
      </div>

      <nav className={`${styles.mobileNav} ${mobileColsClass ?? ""}`} aria-label={`${navAria} mobile`}>
        {navItems.map((item) => (
          item.href ? (
            <Link
              key={item.id}
              href={item.href}
              className={nav === item.id ? styles.navActive : undefined}
              aria-current={nav === item.id ? "page" : undefined}
            >
              {item.icon}
              {item.label}
            </Link>
          ) : (
            <button
              key={item.id}
              type="button"
              className={nav === item.id ? styles.navActive : undefined}
              onClick={() => openNav(item.id)}
            >
              {item.icon}
              {item.label}
            </button>
          )
        ))}
      </nav>
    </div>
  );
}

const iconProps = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true as const };

export function IconDashboard() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="3" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
      <rect x="13" y="3" width="8" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
      <rect x="13" y="10" width="8" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
      <rect x="3" y="13" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

export function IconSignals() {
  return (
    <svg {...iconProps}>
      <path d="M5 12a7 7 0 0 1 14 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M8 12a4 4 0 0 1 8 0" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="12" cy="16.5" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function IconBuy() {
  return (
    <svg {...iconProps}>
      <path d="M4 7h16l-1.4 10.2A2 2 0 0 1 16.6 19H7.4a2 2 0 0 1-2-1.8L4 7Z" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 7V6a4 4 0 0 1 8 0v1" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

export function IconBatch() {
  return (
    <svg {...iconProps}>
      <circle cx="9" cy="9" r="3" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="16" cy="10" r="2.4" stroke="currentColor" strokeWidth="1.7" />
      <path d="M4.5 18c.6-2.6 2.6-4 4.5-4s3.9 1.4 4.5 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M13.5 18c.4-1.6 1.6-2.6 3-2.6 1.5 0 2.6 1 3 2.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function IconPayouts() {
  return (
    <svg {...iconProps}>
      <rect x="3" y="6" width="18" height="12" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="2.4" stroke="currentColor" strokeWidth="1.7" />
      <path d="M7 10h1.5M15.5 14H17" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function IconTiers() {
  return (
    <svg {...iconProps}>
      <path d="M12 4 20 8.5 12 13 4 8.5 12 4Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M4 12.5 12 17l8-4.5" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  );
}

export function IconFeeds() {
  return (
    <svg {...iconProps}>
      <path d="M5 18a1.5 1.5 0 1 0 0.01 0" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M5 12a7 7 0 0 1 7 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M5 6a13 13 0 0 1 13 13" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function IconProviderTests() {
  return (
    <svg {...iconProps}>
      <path d="M9 3h6M10 3v5.2L5.8 18.2A2.4 2.4 0 0 0 8 21.5h8a2.4 2.4 0 0 0 2.2-3.3L14 8.2V3" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M8.5 14h7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

export function IconResearch() {
  return (
    <svg {...iconProps}>
      <rect x="5" y="3.5" width="12" height="17" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M9 8h6M9 12h6M9 16h3.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
