"use client";

import { useMemo, useState } from "react";
import styles from "./customer-dashboard.module.css";
import {
  DeskControl,
  EmptyState,
  IconDashboard,
  IconFeeds,
  IconNode,
  IconProviderTests,
  IconResearch,
  PORTAL_SHELL_NOTICE,
  PortalDashboardShell,
  StatusDot,
  failClosedMessage,
  firstName,
  type PortalDeskLink,
  type PortalNavItem,
  type PortalVerificationTone,
} from "./portal-dashboard-shell";
import { OperationsMissionControlPanels } from "./operations-mission-control-panels";

/**
 * Operations dashboard SHELL (operations.ammosync.com → /operations).
 *
 * PRODUCTION real-money capture must remain impossible from this shell.
 */

export type OpsNavId = "dashboard" | "feeds" | "providerTests" | "researchCapture" | "centralNode";

export type OpsFeedRow = {
  id: string;
  status: string;
  slug: string;
  title: string;
  source: string;
  publishedAt?: string;
};

export type OpsCheckRow = {
  id: string;
  label: string;
  state: string;
  detail: string;
};

export type OpsCaptureRow = {
  submissionId: string;
  receivedAt: string;
  status: string;
};

export type OpsNotice = {
  id: string;
  title: string;
  detail: string;
  tone?: PortalVerificationTone;
};

export type OpsConnectionHealth = {
  id: string;
  label: string;
  status: string;
  ok: boolean;
  summary: string;
  seriesCount: number;
  honesty?: string;
};

export type OpsMissionControlRow = {
  id: string;
  label: string;
  status: string;
  tone?: PortalVerificationTone;
  detail: string;
};

export type OperationsDashboardProps = {
  operatorName: string;
  accountEmail?: string;
  signOutHref?: string;
  environmentMode?: "DEMO" | "PILOT" | "PRODUCTION";
  dataLabel?: string;
  feeds?: OpsFeedRow[];
  providerChecks?: OpsCheckRow[];
  providerLabel?: string;
  captureQueued?: number;
  captures?: OpsCaptureRow[];
  portalHealthLabel?: string;
  portalHealthDetail?: string;
  notices?: OpsNotice[];
  centralNode?: OpsConnectionHealth[];
  missionControl?: ReadonlyArray<OpsMissionControlRow>;
  variant?: "portal" | "embedded";
  allowSandboxWrites?: boolean;
  deskLinks?: {
    feeds?: PortalDeskLink;
    providerTests?: PortalDeskLink;
    researchCapture?: PortalDeskLink;
    centralNode?: PortalDeskLink;
  };
};

export const OPERATIONS_DASHBOARD_NAV: ReadonlyArray<{ id: OpsNavId; label: string; href: string }> = [
  { id: "dashboard", label: "Dashboard", href: "/operations" },
  { id: "feeds", label: "Feeds", href: "/operations/feeds" },
  { id: "providerTests", label: "Provider tests", href: "/operations/provider-tests" },
  { id: "researchCapture", label: "Research capture", href: "/operations/research-capture" },
  { id: "centralNode", label: "Central node", href: "/operations/central-node" },
];

export const OPERATIONS_DESK_HREFS = {
  feeds: "/operations/feeds",
  providerTests: "/operations/provider-tests",
  researchCapture: "/operations/research-capture",
  centralNode: "/operations/central-node",
} as const;
