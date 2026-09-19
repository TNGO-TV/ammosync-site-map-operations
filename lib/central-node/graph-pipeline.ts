import {
  assertNeverLiveHonestyFromStub,
  type AdapterSeries,
  type ConnectionId,
  type GraphAudience,
  type GraphPoint,
  type GraphSeries,
} from "./contracts.ts";

const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

export function isIsoTimestamp(value: string): boolean {
  return ISO_PATTERN.test(value) && !Number.isNaN(Date.parse(value));
}

export function normalizePoint(point: GraphPoint): GraphPoint | null {
  if (!isIsoTimestamp(point.t)) return null;
  if (typeof point.v !== "number" || !Number.isFinite(point.v)) return null;
  if (typeof point.unit !== "string" || point.unit.trim().length === 0) return null;
  return {
    t: point.t,
    v: point.v,
    unit: point.unit.trim(),
  };
}

export function normalizeAdapterSeries(
  connectionId: ConnectionId,
  raw: AdapterSeries,
): GraphSeries {
  assertNeverLiveHonestyFromStub(raw.honesty);
  const points = raw.points
    .map(normalizePoint)
    .filter((point): point is GraphPoint => point !== null)
    .sort((left, right) => left.t.localeCompare(right.t));

  const empty = points.length === 0;
  return {
    id: `${connectionId}:${raw.metric}`,
    connectionId,
    metric: raw.metric,
    label: raw.label,
    audience: raw.audience,
    honesty: empty ? (raw.honesty === "sandbox" ? "sandbox" : "empty") : raw.honesty,
    points,
    emptyReason: empty
      ? (raw.emptyReason ?? "No points yet. The feed is reserved for a real adapter.")
      : undefined,
  };
}

export function seriesVisibleTo(series: GraphSeries, viewer: GraphAudience): boolean {
  if (viewer === "operations") return true;
  return series.audience === viewer;
}

export function seriesForAudience(
  series: readonly GraphSeries[],
  viewer: GraphAudience,
): GraphSeries[] {
  return series.filter((row) => seriesVisibleTo(row, viewer));
}

export function buildGraphFeed(
  rows: ReadonlyArray<{ connectionId: ConnectionId; series: AdapterSeries }>,
  viewer: GraphAudience = "operations",
): GraphSeries[] {
  return seriesForAudience(
    rows.map((row) => normalizeAdapterSeries(row.connectionId, row.series)),
    viewer,
  );
}

export function kpiPoints(series: GraphSeries): { latest: number | null; count: number; honesty: GraphSeries["honesty"] } {
  const latest = series.points.at(-1)?.v ?? null;
  return {
    latest,
    count: series.points.length,
    honesty: series.honesty,
  };
}
