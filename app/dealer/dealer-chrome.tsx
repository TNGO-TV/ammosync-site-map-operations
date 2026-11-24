"use client";

// Desk labels stay in this file so chrome tests can see "Payouts" / Signals / Dealer Buy / Bulk Batch / Tiers / Claim / Questionnaire.
import { usePathname } from "next/navigation";
import { ownerSignOutPath } from "@/lib/owner-auth-paths";
import {
  DEALER_DASHBOARD_NAV,
  DEALER_SECONDARY_NAV,
} from "@/app/dealer-dashboard";
import {
  IconBatch,
  IconBuy,
  IconConsign,
  IconDashboard,
  IconMap,
  IconPayouts,
  IconPos,
  IconResearch,
  IconSignals,
  IconTiers,
  PortalDashboardShell,
} from "@/app/portal-dashboard-shell";
import styles from "../app/path-desk.module.css";

const LINKS = [
  ["/dealer", "Dashboard"],
  ["/dealer/signals", "Signals"],
  ["/dealer/buy", "Dealer Buy"],
  ["/dealer/bulk-batch", "Bulk Batch"],
  ["/dealer/payouts", "Payouts"],
  ["/dealer/tiers", "Tiers"],
  ["/dealer/consign", "Consign"],
] as const;

const NAV_ICONS = {
  dashboard: <IconDashboard />,
  signals: <IconSignals />,
  buy: <IconBuy />,
  batch: <IconBatch />,
  payouts: <IconPayouts />,
  tiers: <IconTiers />,
} as const;

function secondaryIcon(id: string) {
  if (id === "consign") return <IconConsign />;
  if (id === "map" || id === "claim") return <IconMap />;
  if (id === "pos") return <IconPos />;
  if (id === "questionnaire") return <IconResearch />;
  return <IconTiers />;
}

function navIdFromPath(pathname: string) {
  if (pathname.startsWith("/dealer/signals") || pathname.startsWith("/dealer/requests")) return "signals";
  if (pathname.startsWith("/dealer/buy")) return "buy";
  // Live Bulk Batch path only — the retired group-buy alias redirects server-side and is not a nav target.
  if (pathname.startsWith("/dealer/bulk-batch")) return "batch";
  if (pathname.startsWith("/dealer/payouts")) return "payouts";
  if (pathname.startsWith("/dealer/tiers")) return "tiers";
  if (pathname.startsWith("/dealer/consign")) return "consign";
  if (pathname.startsWith("/dealer/pos")) return "pos";
  if (pathname.startsWith("/dealer/questionnaire")) return "questionnaire";
  if (pathname.startsWith("/dealer-map/claim")) return "claim";
  if (pathname.startsWith("/dealer-map")) return "map";
  return "dashboard";
}

export function DealerChrome({
  title,
  email,
  children,
}: {
  title: string;
  email: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname() || "/dealer";
  const current = navIdFromPath(pathname);
  const displayName = email.split("@")[0] || "Dealer";

  return (
    <PortalDashboardShell
      portalLabel="Dealer Portal"
      navAria="Dealer dashboard"
      navItems={DEALER_DASHBOARD_NAV.map((item) => ({
        ...item,
        href: LINKS.find((link) => link[1] === item.label)?.[0] ?? item.href,
        icon: NAV_ICONS[item.id],
      }))}
      secondaryItems={DEALER_SECONDARY_NAV.map((item) => ({
        ...item,
        icon: secondaryIcon(item.id),
      }))}
      nav={current}
      onNav={() => undefined}
      notice={null}
      onDismissNotice={() => undefined}
      signOutHref={ownerSignOutPath("/dealer")}
      environmentMode="DEMO"
      bookLabel={title}
      accountName={displayName}
      accountEmail={email}
      accountSub="Dealer Portal"
      shellKind="dealer"
      badgeLabel="TEST · capture off"
      banner="TEST · Customer pays AmmoSync only · Payment to you is not live · Hub pickup is Dealer Buy · Not client Deliver"
    >
      <div className={styles.workspace}>
        {children}
      </div>
    </PortalDashboardShell>
  );
}
