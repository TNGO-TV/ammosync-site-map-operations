"use client";

import { useEffect, useMemo, useState } from "react";
import {
  OperationsDashboard,
  OPERATIONS_DESK_HREFS,
  type OpsCaptureRow,
  type OpsCheckRow,
  type OpsFeedRow,
  type OpsNotice,
  type OpsConnectionHealth,
} from "@/app/operations-dashboard";
import { OPERATIONS_MISSION_CONTROL } from "@/lib/operations-mission-control";
import { readJson } from "../app/path-api";

type FeedsPayload = {
  items?: Array<{
    id: string;
    status?: string;
    slug?: string;
    title?: string;
    source?: string;
    publishedAt?: string;
  }>;
};

type ProviderPayload = {
  provider?: string;
  checks?: Array<{
    id: string;
    label: string;
    state: string;
    detail: string;
  }>;
};

type CapturePayload = {
  counts?: { queued?: number };
  recent?: Array<{
    submissionId: string;
    receivedAt: string;
    status: string;
  }>;
};

type CentralNodePayload = {
  connections?: Array<{
    id: string;
    label: string;
    status: string;
    lastHealth?: { ok?: boolean; summary?: string } | null;
  }>;
  series?: Array<{
    connectionId: string;
    points?: unknown[];
    honesty?: string;
  }>;
};

type ReadinessPayload = {
  readyForPilot?: boolean;
  operationalGates?: Array<{
    key: string;
    label: string;
    status: string;
    evidence: string;
  }>;
};

export function OperationsDashboardHome({
  operatorName,
  email,
  signOutHref,
}: {
  operatorName: string;
  email: string;
  signOutHref: string;
}) {
  const [feeds, setFeeds] = useState<FeedsPayload | null>(null);
  const [provider, setProvider] = useState<ProviderPayload | null>(null);
  const [captures, setCaptures] = useState<CapturePayload | null>(null);
  const [readiness, setReadiness] = useState<ReadinessPayload | null>(null);
  const [centralNode, setCentralNode] = useState<CentralNodePayload | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      readJson("/api/feeds?channel=NEWS&all=1"),
      readJson("/api/operations/provider-tests"),
      readJson("/api/operations/research-captures"),
      readJson("/api/operations/launch-readiness"),
      readJson("/api/operations/central-node"),
    ]).then((results) => {
      if (cancelled) return;
      const [feedsResult, providerResult, captureResult, readinessResult, centralResult] = results;
      const errors: string[] = [];
      if (feedsResult.status === "fulfilled") setFeeds(feedsResult.value as FeedsPayload);
      else errors.push("Feeds unread.");
      if (providerResult.status === "fulfilled") setProvider(providerResult.value as ProviderPayload);
      else errors.push("Provider tests unread.");
      if (captureResult.status === "fulfilled") setCaptures(captureResult.value as CapturePayload);
      else errors.push("Research queue unread.");
      if (readinessResult.status === "fulfilled") setReadiness(readinessResult.value as ReadinessPayload);
      else errors.push("Launch readiness unread.");
      if (centralResult.status === "fulfilled") setCentralNode(centralResult.value as CentralNodePayload);
      else errors.push("Central node unread.");
      setLoadError(errors.length === 5 ? "The Control room could not be loaded." : "");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const feedRows: OpsFeedRow[] = useMemo(() => (
    (feeds?.items ?? []).map((row) => ({
      id: row.id,
      status: row.status ?? "DRAFT",
      slug: row.slug ?? "",
      title: row.title ?? row.slug ?? "Untitled",
      source: row.source ?? "AMMOSYNC",
      publishedAt: row.publishedAt,
    }))
  ), [feeds]);

  const checks: OpsCheckRow[] = useMemo(() => (
    (provider?.checks ?? []).map((row) => ({
      id: row.id,
      label: row.label,
      state: row.state,
      detail: row.detail,
    }))
  ), [provider]);

  const captureRows: OpsCaptureRow[] = useMemo(() => (
    (captures?.recent ?? []).map((row) => ({
      submissionId: row.submissionId,
      receivedAt: row.receivedAt,
      status: row.status,
    }))
  ), [captures]);

  const blockedGates = (readiness?.operationalGates ?? []).filter((gate) => gate.status !== "READY");
  const notices: OpsNotice[] = useMemo(() => {
    const rows: OpsNotice[] = (readiness?.operationalGates ?? [])
      .filter((gate) => gate.status !== "READY")
      .slice(0, 5)
      .map((gate) => ({
        id: gate.key,
        title: gate.label,
        detail: gate.evidence,
        tone: "blocked" as const,
      }));
    if (rows.length === 0 && readiness?.readyForPilot) {
      rows.push({
        id: "ready",
        title: "Launch gates ready",
        detail: "Readiness reports readyForPilot. This shell still does not capture or publish.",
        tone: "verified",
      });
    }
    return rows;
  }, [readiness]);

  const connectionRows: OpsConnectionHealth[] = useMemo(() => {
    const series = centralNode?.series ?? [];
    return (centralNode?.connections ?? []).map((row) => {
      const feed = series.find((item) => item.connectionId === row.id);
      return {
        id: row.id,
        label: row.label,
        status: row.status,
        ok: row.lastHealth?.ok !== false,
        summary: row.lastHealth?.summary ?? "No health row yet.",
        seriesCount: Array.isArray(feed?.points) ? feed.points.length : 0,
        honesty: feed?.honesty,
      };
    });
  }, [centralNode]);

  const portalHealthLabel = loadError
    ? "Unread"
    : readiness
      ? (readiness.readyForPilot ? "READY" : (blockedGates.length > 0 ? "BLOCKED" : "Pending"))
      : "Pending";
  const portalHealthDetail = loadError
    ? loadError
    : readiness
      ? (readiness.readyForPilot
        ? "Launch readiness reports ready. Capture stays off in this shell."
        : `${blockedGates.length} blocked gate${blockedGates.length === 1 ? "" : "s"} in the Control room.`)
      : "Launch-readiness unread. Empty shell until the snapshot returns.";

  return (
    <OperationsDashboard
      operatorName={operatorName}
      accountEmail={email}
      signOutHref={signOutHref}
      environmentMode="DEMO"
      variant="portal"
      allowSandboxWrites
      dataLabel={loadError ? "Book unavailable — empty shell" : undefined}
      feeds={feedRows}
      providerChecks={checks}
      providerLabel={provider?.provider || "Provider"}
      captureQueued={Number(captures?.counts?.queued ?? 0)}
      captures={captureRows}
      portalHealthLabel={portalHealthLabel}
      portalHealthDetail={portalHealthDetail}
      notices={notices}
      centralNode={connectionRows}
      missionControl={OPERATIONS_MISSION_CONTROL.panels}
      deskLinks={{
        feeds: { href: OPERATIONS_DESK_HREFS.feeds },
        providerTests: { href: OPERATIONS_DESK_HREFS.providerTests },
        researchCapture: { href: OPERATIONS_DESK_HREFS.researchCapture },
        centralNode: { href: OPERATIONS_DESK_HREFS.centralNode },
      }}
    />
  );
}
