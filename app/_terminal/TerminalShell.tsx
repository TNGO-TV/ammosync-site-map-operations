"use client";

import Link from "next/link";
import { useState } from "react";

export type TerminalRoute = "/" | "/client" | "/dealer" | "/ops" | "/lab";

interface NavItem {
  href: TerminalRoute;
  label: string;
}

const PRIMARY_NAV: readonly NavItem[] = [
  { href: "/client", label: "Client Portal" },
  { href: "/dealer", label: "Dealer Portal (FFL)" },
  { href: "/ops", label: "Operations" },
  { href: "/lab", label: "Market Lab" },
];

export function TerminalShell({
  activeRoute,
  isolatedDealer = false,
  statusBadge,
  children,
}: {
  activeRoute: TerminalRoute;
  isolatedDealer?: boolean;
  statusBadge?: string;
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="term-shell">
      <a className="term-skip-link" href="#terminal-main">
        Skip to main content
      </a>

      <header className="term-header">
        <div className="term-header-inner">
          <Link href={isolatedDealer ? "/dealer" : "/"} className="term-brand">
            <span className="term-brand-mark" aria-hidden="true" />
            <span>AMMOSYNC</span>
            <span className="term-brand-domain">ammosync.co.za</span>
          </Link>

          {isolatedDealer ? (
            <nav className="term-nav" aria-label="Dealer navigation">
              <span className="term-badge term-badge-accent">VERIFIED FFL ONLY</span>
              <span className="term-badge">WHOLESALE · ACH SETTLEMENT</span>
            </nav>
          ) : (
            <nav className="term-nav" aria-label="Primary">
              <button
                type="button"
                className="term-menu-toggle"
                aria-expanded={menuOpen}
                aria-controls="terminal-primary-nav"
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                {menuOpen ? "Close" : "Menu"}
              </button>
              <ul
                id="terminal-primary-nav"
                className="term-nav-list"
                data-open={menuOpen ? "true" : "false"}
              >
                {PRIMARY_NAV.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="term-nav-link"
                      aria-current={activeRoute === item.href ? "page" : undefined}
                      onClick={() => setMenuOpen(false)}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          <div className="term-header-meta">
            {statusBadge ? <span className="term-badge">{statusBadge}</span> : null}
            <span>6 HUBS: AZ·NV·CA·FL·TX·GA</span>
          </div>
        </div>
      </header>

      <main id="terminal-main" className="term-main">
        {children}
      </main>

      <footer className="term-footer">
        <div className="term-footer-inner">
          <span>AMMOSYNC EXCHANGE &amp; CUSTODY · ammosync.co.za</span>
          <span>
            {isolatedDealer ? (
              <span>DEALER FFL WHOLESALE DESK · ACH / BANK TRANSFER ONLY</span>
            ) : (
              <>
                <Link href="/client">Client</Link>
                {" · "}
                <Link href="/dealer">Dealer (FFL)</Link>
                {" · "}
                <Link href="/ops">Operations</Link>
                {" · "}
                <Link href="/lab">Market Lab</Link>
              </>
            )}
          </span>
        </div>
      </footer>
    </div>
  );
}
