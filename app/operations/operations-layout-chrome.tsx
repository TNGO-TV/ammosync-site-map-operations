"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { OPERATIONS_DASHBOARD_NAV } from "@/app/operations-dashboard";
import {
  IconDashboard,
  IconFeeds,
  IconNode,
  IconProviderTests,
  IconResearch,
  PortalDashboardShell,
} from "@/app/portal-dashboard-shell";

const NAV_ICONS = {
  dashboard: <IconDashboard />,
  feeds: <IconFeeds />,
  providerTests: <IconProviderTests />,
  researchCapture: <IconResearch />,
  centralNode: <IconNode />,
} as const;

function navIdFromPath(pathname: string) {
  if (pathname.startsWith("/operations/feeds")) return "feeds";
  if (pathname.startsWith("/operations/provider-tests")) return "providerTests";
  if (pathname.startsWith("/operations/research-capture")) return "researchCapture";
  if (pathname.startsWith("/operations/central-node")) return "centralNode";
  return "dashboard";
}

export function OperationsLayoutChrome({
  nav,
  ariaLabel,
  children,
}: {
  nav: ReadonlyArray<{ href: string; label: string }>;
  ariaLabel: string;
  children: ReactNode;
}) {
  const pathname = usePathname() || "/operations";
  if (pathname === "/operations") return children;

  const current = navIdFromPath(pathname);
  const deskItems = OPERATIONS_DASHBOARD_NAV.map((item) => ({
    ...item,
    icon: NAV_ICONS[item.id],
  }));
  const extra = nav
    .filter((item) => !OPERATIONS_DASHBOARD_NAV.some((known) => known.href === item.href)
      && item.href !== "/auth/sign-out"
      && item.href !== "/operations")
    .map((item) => ({
      id: item.href,
      label: item.label,
      href: item.href,
      icon: <IconResearch />,
    }));

  return (
    <PortalDashboardShell
      portalLabel="Control room"
      navAria={ariaLabel}
      navItems={deskItems}
      secondaryItems={extra}
      nav={current}
      onNav={() => undefined}
      notice={null}
      onDismissNotice={() => undefined}
      signOutHref="/auth/sign-out?return_to=%2Foperations"
      environmentMode="DEMO"
      bookLabel="Control room"
      accountName="Owner"
      accountSub="Control room"
      shellKind="operations"
      badgeLabel="TEST · capture off"
      banner="TEST · Stripe and Delivery health live on the central-node board · PRODUCTION capture off · Tervory slots stay planned"
    >
      {children}
    </PortalDashboardShell>
  );
}
