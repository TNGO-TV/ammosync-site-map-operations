"use client";

/* BROKEN STUB — Site thread will replace with full shell before merge.
 * PRODUCTION real-money capture must remain impossible from this shell.
 */
export const OPERATIONS_DASHBOARD_NAV = [
  { id: "dashboard", label: "Dashboard", href: "/operations" },
  { id: "feeds", label: "Feeds", href: "/operations/feeds" },
  { id: "providerTests", label: "Provider tests", href: "/operations/provider-tests" },
  { id: "researchCapture", label: "Research capture", href: "/operations/research-capture" },
  { id: "centralNode", label: "Central node", href: "/operations/central-node" },
] as const;

export const OPERATIONS_DESK_HREFS = {
  feeds: "/operations/feeds",
  providerTests: "/operations/provider-tests",
  researchCapture: "/operations/research-capture",
  centralNode: "/operations/central-node",
} as const;

export function OperationsDashboard() {
  return null;
}
