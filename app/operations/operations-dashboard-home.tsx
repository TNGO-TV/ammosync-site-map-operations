"use client";

import { useEffect, useMemo, useState } from "react";
import {
  OperationsDashboard,
  OPERATIONS_DESK_HREFS,
  type OpsCaptureRow,
  type OpsCheckRow,
  type OpsFeedRow,
  type OpsNotice,
} from "@/app/operations-dashboard";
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
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      readJson("/api/feeds?channel=NEWS&all=1"),
      readJson("/api/operations/provider-tests"),
      readJson("/api/operations/research-captures"),
      readJson("/api/operations/launch-readiness"),
    ]).then((results) => {
      if (cancelled) return;
      const [feedsResult, providerResult, captureResult, readinessResult] = results;
      const errors: string[] = [];
      if (feedsResult.status === "fulfilled") setFeeds(feedsResult.value as FeedsPayload);
      else errors.push("Feeds unread.");
      if (providerResult.status === "fulfilled") setProvider(providerResult.value as ProviderPayload);
      else errors.push("Provider tests unread.");
      if (captureResult.status === "fulfilled") setCaptures(captureResult.value as CapturePayload);
      else errors.push("Research queue unread.");
      if (readinessResult.status === "fulfilled") setReadiness(readinessResult.value as ReadinessPayload);
      else errors.push("Launch readiness unread.");
      setLoadError(errors.length === 4 ? "The ops book could not be loaded." : "");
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
        detail: "Readiness book reports readyForPilot. This shell still does not capture or publish.",
        tone: "verified",
      });
    }
    return rows;
  }, [readiness]);

  const portalHealthLabel = loadError
    ? "Unread"
    : readiness
      ? (readiness.readyForPilot ? "READY" : (blockedGates.length > 0 ? "BLOCKED" : "Pending"))
      : "Pending";
  const portalHealthDetail = loadError
    ? loadError
    : readiness
      ? (readiness.readyForPilot
        ? "Launch-readiness book reports ready. Capture stays off in this shell."
        : `${blockedGates.length} blocked gate${blockedGates.length === 1 ? "" : "s"} on the ops book.`)
      : "Launch-readiness unread. Empty shell until the book returns.";

  return (
    <OperationsDashboard
      operatorName={operatorName}
      accountEmail={email}
      signOutHref={signOutHref}
      environmentMode="DEMO"
      dataLabel={loadError ? "Book unavailable — empty shell" : undefined}
      feeds={feedRows}
      providerChecks={checks}
      providerLabel={provider?.provider || "Provider"}
      captureQueued={Number(captures?.counts?.queued ?? 0)}
      captures={captureRows}
      portalHealthLabel={portalHealthLabel}
      portalHealthDetail={portalHealthDetail}
      notices={notices}
      deskLinks={{
        feeds: { href: OPERATIONS_DESK_HREFS.feeds },
        providerTests: { href: OPERATIONS_DESK_HREFS.providerTests },
        researchCapture: { href: OPERATIONS_DESK_HREFS.researchCapture },
      }}
    />
  );
}
