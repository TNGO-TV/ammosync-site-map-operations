"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { DESK_CAPTURE_BADGE, deskModeLabel } from "@/lib/desk-chrome-labels";
import { IntercomHelpButton, IntercomMessenger } from "./intercom-messenger";
import styles from "./customer-dashboard.module.css";

export type ClientPortalNavItem = {
  id: string;
  label: string;
  icon: ReactNode;
  href?: string;
  onClick?: () => void;
  current?: boolean;
};

export function ClientPortalChrome({
  navItems,
  secondaryItems = [],
  accountName,
  accountEmail,
  onAccount,
  accountHref,
  signOutHref,
  environmentMode = "DEMO",
  bookLabel,
  banner,
  notice,
  onDismissNotice,
  variant = "portal",
  children,
}: {
  navItems: ReadonlyArray<ClientPortalNavItem>;
  secondaryItems?: ReadonlyArray<ClientPortalNavItem>;
  accountName: string;
  accountEmail?: string;
  onAccount?: () => void;
  accountHref?: string;
  signOutHref?: string;
  environmentMode?: "DEMO" | "PILOT" | "PRODUCTION";
  bookLabel: string;
  banner?: string;
  notice?: string | null;
  onDismissNotice?: () => void;
  variant?: "portal" | "embedded";
  children: ReactNode;
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const current = navItems.find((item) => item.current) ?? secondaryItems.find((item) => item.current);
  const navLabel = current?.label ?? "Dashboard";

  function toggleCollapsed() {
    setCollapsed((currentValue) => !currentValue);
  }

  return (
    <div
      className={`${styles.shell} ${collapsed ? styles.shellCollapsed : ""}`}
      data-dashboard-shell="true"
      data-client-portal="true"
      data-sidebar-collapsed={collapsed ? "true" : "false"}
      data-environment={environmentMode}
    >
      <aside id="client-portal-sidebar" className={`${styles.sidebar} ${mobileNavOpen ? styles.sidebarOpen : ""}`}>
        <div className={styles.brandBlock}>
          <span className={styles.brandMark} aria-hidden />
          <div className={styles.brandCopy}>
            <strong>AmmoSync</strong>
            <small>Client Portal</small>
          </div>
        </div>
        <p className={styles.navKicker}>Main menu</p>
        <nav className={styles.sideNav} aria-label="Client dashboard">
          {navItems.map((item) => (
            <ChromeNavLink
              key={item.id}
              item={item}
              collapsed={collapsed}
              onNavigate={() => setMobileNavOpen(false)}
            />
          ))}
        </nav>
        {secondaryItems.length > 0 ? (
          <>
            <p className={styles.navKicker}>More</p>
            <nav className={styles.sideNav} aria-label="Client account">
              {secondaryItems.map((item) => (
                <ChromeNavLink
                  key={item.id}
                  item={item}
                  collapsed={collapsed}
                  onNavigate={() => setMobileNavOpen(false)}
                />
              ))}
            </nav>
          </>
        ) : null}
        <div className={styles.sideFooter}>
          <p className={styles.shellBadge}>
            <i className={`${styles.statusDot} ${styles["tone-pending"]}`} aria-hidden />
            {DESK_CAPTURE_BADGE}
          </p>
          <button
            type="button"
            className={styles.collapseButton}
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls="client-portal-sidebar"
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <CollapseIcon collapsed={collapsed} />
            <span className={styles.navLabel}>{collapsed ? "Expand" : "Collapse"}</span>
          </button>
          {signOutHref ? (
            <form method="post" action="/auth/sign-out" className={styles.signOutForm}>
              {signOutHref.includes("return_to=") ? (
                <input
                  type="hidden"
                  name="return_to"
                  value={decodeURIComponent((signOutHref.split("return_to=")[1] || "/").split("&")[0])}
                />
              ) : null}
              <button type="submit" className={styles.signOut}>Log out</button>
            </form>
          ) : null}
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
            <p className={styles.pageTitle}>{navLabel}</p>
          </div>
          <div className={styles.topbarMeta}>
            {accountEmail ? <IntercomHelpButton className={styles.intercomHelp} /> : null}
            <span className={styles.modePill}>{deskModeLabel(environmentMode)} · {bookLabel}</span>
            {accountHref ? (
              <Link className={styles.accountChip} href={accountHref}>
                <b>{initials(accountName)}</b>
                <span>
                  <strong>{accountName}</strong>
                  <small>{accountEmail || "Client Portal"}</small>
                </span>
              </Link>
            ) : (
              <button type="button" className={styles.accountChip} onClick={onAccount}>
                <b>{initials(accountName)}</b>
                <span>
                  <strong>{accountName}</strong>
                  <small>{accountEmail || "Client Portal"}</small>
                </span>
              </button>
            )}
          </div>
        </header>

        {banner ? <p className={styles.sandboxBanner} role="status">{banner}</p> : null}
        {notice ? (
          <div className={styles.notice} role="status">
            <span>{notice}</span>
            {onDismissNotice ? (
              <button type="button" onClick={onDismissNotice}>Dismiss</button>
            ) : null}
          </div>
        ) : null}

        <div className={styles.content}>{children}</div>
      </div>
      <IntercomMessenger audience="CONSUMER" email={accountEmail} name={accountName} />

      {variant === "portal" ? (
        <nav className={`${styles.mobileNav} ${styles.mobileNavCols6}`} aria-label="Client dashboard mobile">
          {navItems.map((item) => (
            <ChromeNavLink
              key={item.id}
              item={item}
              collapsed={false}
              compact
              onNavigate={() => setMobileNavOpen(false)}
            />
          ))}
        </nav>
      ) : null}
    </div>
  );
}

function ChromeNavLink({
  item,
  collapsed,
  compact,
  onNavigate,
}: {
  item: ClientPortalNavItem;
  collapsed: boolean;
  compact?: boolean;
  onNavigate: () => void;
}) {
  const className = item.current ? styles.navActive : undefined;
  const label = <span className={styles.navLabel}>{item.label}</span>;
  if (item.href) {
    return (
      <Link
        href={item.href}
        className={className}
        aria-current={item.current ? "page" : undefined}
        title={collapsed ? item.label : undefined}
        onClick={onNavigate}
      >
        {item.icon}
        {compact || !collapsed ? label : <span className={styles.srOnly}>{item.label}</span>}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={className}
      aria-current={item.current ? "page" : undefined}
      title={collapsed ? item.label : undefined}
      onClick={() => {
        item.onClick?.();
        onNavigate();
      }}
    >
      {item.icon}
      {compact || !collapsed ? label : <span className={styles.srOnly}>{item.label}</span>}
    </button>
  );
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "AS";
}

function CollapseIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      {collapsed ? (
        <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}
