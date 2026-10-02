"use client";

import { usePathname } from "next/navigation";
import { ClientPortalChrome } from "@/app/client-portal-chrome";
import { ownerSignOutPath } from "@/lib/owner-auth-paths";
import styles from "./path-desk.module.css";
import chromeStyles from "../customer-dashboard.module.css";

const PRIMARY = [
  { id: "dashboard", label: "Dashboard", href: "/app" },
  { id: "vault", label: "Vault", href: "/app/vault" },
  { id: "buy", label: "Place order", href: "/app/buy" },
  { id: "groups", label: "Group Buy", href: "/app/group-buy" },
  { id: "trade", label: "Trade", href: "/app/trade" },
  { id: "deliver", label: "Deliver", href: "/app/deliver" },
] as const;

const SECONDARY = [
  { id: "range", label: "RangeSync", href: "/app/range" },
  { id: "buyback", label: "Buyback", href: "/app/buyback" },
  { id: "account", label: "Account", href: "/app/account" },
  { id: "help", label: "Help", href: "/app/help" },
] as const;

function navIdFromPath(pathname: string) {
  if (pathname.startsWith("/app/buyback")) return "buyback";
  if (pathname.startsWith("/app/buy")) return "buy";
  if (pathname.startsWith("/app/vault") || pathname.startsWith("/app/store")) return "vault";
  if (pathname.startsWith("/app/group-buy")) return "groups";
  if (pathname.startsWith("/app/trade")) return "trade";
  if (pathname.startsWith("/app/deliver")) return "deliver";
  if (pathname.startsWith("/app/range")) return "range";
  if (pathname.startsWith("/app/account")) return "account";
  if (pathname.startsWith("/app/help")) return "help";
  return "dashboard";
}

export function PathChrome({
  title,
  email,
  children,
}: {
  title: string;
  email: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/app";
  const current = navIdFromPath(pathname);
  const displayName = email.split("@")[0] || "Member";

  return (
    <ClientPortalChrome
      navItems={PRIMARY.map((item) => ({
        id: item.id,
        label: item.label,
        href: item.href,
        current: item.id === current,
        icon: <DeskNavIcon id={item.id} />,
      }))}
      secondaryItems={SECONDARY.map((item) => ({
        id: item.id,
        label: item.label,
        href: item.href,
        current: item.id === current,
        icon: <DeskSecondaryIcon id={item.id} />,
      }))}
      accountName={displayName}
      accountEmail={email}
      accountHref="/app/account"
      signOutHref={ownerSignOutPath("/app")}
      environmentMode="DEMO"
      bookLabel={`${title} desk`}
      banner="SANDBOX · Customer pays AmmoSync only · PRODUCTION capture off · Carrier dispatch off"
    >
      <div className={styles.workspace}>
        <p className={chromeStyles.deskEyebrow}>Signed in as <strong>{email}</strong>.</p>
        {children}
      </div>
    </ClientPortalChrome>
  );
}

const iconProps = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true as const };

function DeskNavIcon({ id }: { id: string }) {
  if (id === "dashboard") {
    return (
      <svg {...iconProps}>
        <rect x="3" y="3" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
        <rect x="13" y="3" width="8" height="5" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
        <rect x="13" y="10" width="8" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
        <rect x="3" y="13" width="8" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.7" />
      </svg>
    );
  }
  if (id === "buy") {
    return (
      <svg {...iconProps}>
        <path d="M4 7h16l-1.4 10.2A2 2 0 0 1 16.6 19H7.4a2 2 0 0 1-2-1.8L4 7Z" stroke="currentColor" strokeWidth="1.7" />
        <path d="M8 7V6a4 4 0 0 1 8 0v1" stroke="currentColor" strokeWidth="1.7" />
      </svg>
    );
  }
  if (id === "vault") {
    return (
      <svg {...iconProps}>
        <rect x="4" y="7" width="16" height="13" rx="2" stroke="currentColor" strokeWidth="1.7" />
        <path d="M8 7V5.5A4 4 0 0 1 16 5.5V7" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="12" cy="13.5" r="1.6" fill="currentColor" />
      </svg>
    );
  }
  if (id === "groups") {
    return (
      <svg {...iconProps}>
        <circle cx="9" cy="9" r="3" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="16" cy="10" r="2.4" stroke="currentColor" strokeWidth="1.7" />
        <path d="M4.5 18c.6-2.6 2.6-4 4.5-4s3.9 1.4 4.5 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M13.5 18c.4-1.6 1.6-2.6 3-2.6 1.5 0 2.6 1 3 2.6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (id === "trade") {
    return (
      <svg {...iconProps}>
        <path d="M7 7h10M17 7l-3-3M17 7l-3 3M17 17H7M7 17l3-3M7 17l3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg {...iconProps}>
      <path d="M4 8h16v10H4Z" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 8V6.5A2.5 2.5 0 0 1 10.5 4h3A2.5 2.5 0 0 1 16 6.5V8" stroke="currentColor" strokeWidth="1.7" />
      <path d="M4 13h16" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function DeskSecondaryIcon({ id }: { id: string }) {
  if (id === "range") {
    return (
      <svg {...iconProps}>
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.7" />
      </svg>
    );
  }
  if (id === "buyback") {
    return (
      <svg {...iconProps}>
        <path d="M7 7h10M17 7l-3-3M17 7l-3 3M17 17H7M7 17l3-3M7 17l3 3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (id === "help") {
    return (
      <svg {...iconProps}>
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.7" />
        <path d="M9.5 9.5a2.5 2.5 0 1 1 3.2 2.4c-.7.3-1.2.9-1.2 1.6V14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="12" cy="17" r="0.8" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg {...iconProps}>
      <circle cx="12" cy="9" r="3" stroke="currentColor" strokeWidth="1.7" />
      <path d="M5.5 19c.8-3 3.1-4.5 6.5-4.5s5.7 1.5 6.5 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
