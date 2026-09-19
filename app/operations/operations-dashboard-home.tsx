"use client";

import { useEffect, useState } from "react";
import {
  OPERATIONS_DESK_HREFS,
  OperationsDashboard,
  type OperationsCaptureRow,
  type OperationsFeedRow,
  type OperationsHealthGate,
  type OperationsProviderCheck,
} from "@/app/operations-dashboard";
import { readJson } from "../app/path-api";

type FeedsPayload = {
  items?: Array<{
    id: string;
    slug?: string;
    title?: string;
    status?: string;
    source?: string;
    publishedAt?: string;
  }>;
};

type ProviderPayload = {
  provider?: string;
  checks?: Array<{
    id: string;
    label?: string;
    state?: string;
    detail?: string;
  }>;
};

type CapturePayload = {
  counts?: {
    queued?: number;
    reading?: number;
    needsYou?: number;
    ready?: number;
    issue?: number;
  };
  recent?: Array<{
    submissionId: string;
    status?: string;
    receivedAt?: string;
    safeCode?: string | null;
  }>;
};

type HealthPayload = {
  readyForPilot?: boolean;
  operationalGates?: Array<{
    key: string;
    label?: string;
    status?: string;
    evidence?: string;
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
  const [feeds, setFeeds] = useState<OperationsFeedRow[]>([]);
  const [providerChecks, setProviderChecks] = useState<OperationsProviderCheck[]>([]);
  const [providerLabel, setProviderLabel] = useState<string | undefined>();
  const [captures, setCaptures] = useState<OperationsCaptureRow[]>([]);
  const [captureCounts, setCaptureCounts] = useState<CapturePayload["counts"]>();
  const [healthGates, setHealthGates] = useState<OperationsHealthGate[]>([]);
  const [readyForPilot, setReadyForPilot] = useState<boolean | null>(null);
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
      const [feedsResult, providerResult, captureResult, healthResult] = results;
      const failures = results.filter((result) => result.status === "rejected").length;
      setLoadError(failures === results.length
        ? "The operations book could not be loaded."
        : failures > 0
          ? "Some operations slices were unavailable — empty where missing."
          : "");

      if (feedsResult.status === "fulfilled") {
        const payload = feedsResult.value as FeedsPayload;
        setFeeds((payload.items ?? []).map((row) => ({
          id: row.id,
          slug: row.slug ?? "",
          title: row.title ?? "",
          status: row.status ?? "",
          source: row.source ?? "",
          publishedAt: row.publishedAt,
        })));
      }
      if (providerResult.status === "fulfilled") {
        const payload = providerResult.value as ProviderPayload;
        setProviderLabel(payload.provider);
        setProviderChecks((payload.checks ?? []).map((check) => ({
          id: check.id,
          label: check.label ?? check.id,
          state: check.state ?? "",
          detail: check.detail ?? "",
        })));
      }
      if (captureResult.status === "fulfilled") {
        const payload = captureResult.value as CapturePayload;
        setCaptureCounts(payload.counts);
        setCaptures((payload.recent ?? []).map((row) => ({
          submissionId: row.submissionId,
          status: row.status ?? "",
          receivedAt: row.receivedAt,
          safeCode: row.safeCode,
        })));
      }
      if (healthResult.status === "fulfilled") {
        const payload = healthResult.value as HealthPayload;
        setReadyForPilot(typeof payload.readyForPilot === "boolean" ? payload.readyForPilot : null);
        setHealthGates((payload.operationalGates ?? []).map((gate) => ({
          key: gate.key,
          label: gate.label ?? gate.key,
          status: gate.status ?? "",
          evidence: gate.evidence ?? "",
        })));
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <OperationsDashboard
      operatorName={operatorName}
      accountEmail={email}
      signOutHref={signOutHref}
      dataLabel={loadError || undefined}
      feeds={feeds}
      providerChecks={providerChecks}
      providerLabel={providerLabel}
      captures={captures}
      captureCounts={captureCounts ? {
        queued: Number(captureCounts.queued ?? 0),
        reading: Number(captureCounts.reading ?? 0),
        needsYou: Number(captureCounts.needsYou ?? 0),
        ready: Number(captureCounts.ready ?? 0),
        issue: Number(captureCounts.issue ?? 0),
      } : undefined}
      healthGates={healthGates}
      readyForPilot={readyForPilot}
      deskLinks={{
        feeds: { href: OPERATIONS_DESK_HREFS.feeds },
        providers: { href: OPERATIONS_DESK_HREFS.providers },
        research: { href: OPERATIONS_DESK_HREFS.research },
        claim: { href: OPERATIONS_DESK_HREFS.claim },
      }}
    />
  );
}
