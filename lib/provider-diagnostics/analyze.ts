import type { DiagnosticCheck, DiagnosticReport, DiagnosticSnapshot, Feed, Quota } from "./contracts.ts";

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
const integer = (value: unknown): number | null => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
const token = (value: unknown): string | null => typeof value === "string" && /^[a-zA-Z0-9_-]{1,40}$/.test(value) ? value : null;
export function diagnosticTimestamp(value: unknown): { raw: string | null; zoneKnown: boolean } {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})?$/.test(value)) return { raw: null, zoneKnown: false };
  const [year, month, day, hour, minute, second] = value.slice(0,19).split(/[- T:]/).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (year < 2000 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) return { raw: null, zoneKnown: false };
  const zoneKnown = /(?:Z|[+-]\d{2}:\d{2})$/.test(value);
  if (zoneKnown && !Number.isFinite(Date.parse(value.replace(" ", "T")))) return { raw: null, zoneKnown: false };
  return { raw: value, zoneKnown };
}
export function analyzeSnapshot(snapshot: DiagnosticSnapshot, validatedAt: string): DiagnosticReport {
  const payload = object(snapshot.payload);
  const rawFeeds = Array.isArray(payload?.distributors) ? payload.distributors : [];
  const rawQuotas = object(payload?.quotas);
  let malformed = !payload || payload.api_version !== "v1" || !Array.isArray(payload.distributors) || rawFeeds.length > 100 || !rawQuotas;
  const codes = new Set<string>();
  const feeds: Feed[] = [];
  for (const row of rawFeeds.slice(0, 100)) {
    const item = object(row); const code = token(item?.distributor_code);
    if (!code || codes.has(code)) { malformed = true; continue; }
    codes.add(code);
    const stamp = diagnosticTimestamp(item?.last_synced);
    feeds.push({ code, reportedAt: stamp.raw, timeZoneKnown: stamp.zoneKnown, source: token(item?.source) });
  }
  const quotaKeys = ["status", "item", "updates", "products", "dump", "images"];
  const quotas: Quota[] = quotaKeys.map(key => {
    const row = object(rawQuotas?.[key]); const limit = integer(row?.limit); const used = integer(row?.used); const remaining = integer(row?.remaining);
    return { key, limit, used, remaining, consistent: limit !== null && used !== null && remaining !== null && used <= limit && remaining <= limit && used + remaining === limit };
  });
  const badDates = feeds.filter(feed => !feed.reportedAt).length;
  const unknownZones = feeds.filter(feed => feed.reportedAt && !feed.timeZoneKnown).length;
  const futureDates = feeds.filter(feed => feed.reportedAt && feed.timeZoneKnown && Date.parse(feed.reportedAt.replace(" ","T")) > Date.parse(snapshot.acquiredAt) + 300_000).length;
  const zeroQuota = quotas.filter(quota => quota.remaining === 0).length;
  const unauthorized = snapshot.runs.find(run => run.id === "missing-auth");
  const checks: DiagnosticCheck[] = [
    { id: "connection", label: "Authenticated connection", state: snapshot.httpStatus === 200 ? "PASS" : "FAIL", detail: `Saved authenticated request returned HTTP ${snapshot.httpStatus}.` },
    { id: "schema", label: "Status response structure", state: malformed ? "FAIL" : "PASS", detail: malformed ? "The saved response has missing, duplicate or unsupported fields." : `${feeds.length} distributor records and six quota categories are readable.` },
    { id: "quota", label: "Quota consistency", state: quotas.every(q => q.consistent) ? "PASS" : "FAIL", detail: quotas.every(q => q.consistent) ? "Reported usage plus remaining allowance matches each limit." : "At least one allowance is missing, invalid or inconsistent." },
    { id: "capacity", label: "Remaining allowance", state: zeroQuota ? "WARNING" : quotas.some(q => q.remaining === null) ? "WARNING" : "PASS", detail: zeroQuota ? `${zeroQuota} endpoint allowance(s) are exhausted in this snapshot.` : quotas.some(q => q.remaining === null) ? "Some remaining allowances are unknown." : "All reported endpoints had allowance remaining when captured." },
    { id: "clock", label: "Feed timestamp clarity", state: badDates || futureDates ? "FAIL" : unknownZones ? "WARNING" : "PASS", detail: badDates ? `${badDates} feed timestamp(s) are missing or invalid.` : futureDates ? `${futureDates} feed timestamp(s) are later than acquisition.` : unknownZones ? `${unknownZones} timestamps omit a timezone. Exact feed age is unknown.` : "Feed timestamps include timezone information." },
    { id: "auth-boundary", label: "Missing credentials rejected", state: !unauthorized ? "WARNING" : unauthorized.httpStatus === 401 ? "PASS" : "FAIL", detail: !unauthorized ? "No negative authentication receipt is available." : unauthorized.httpStatus === 401 ? "The independent unauthenticated request returned HTTP 401 as expected." : `The unauthenticated request returned HTTP ${unauthorized.httpStatus}.` },
  ];
  return { provider: snapshot.provider, endpoint: snapshot.endpoint, acquiredAt: snapshot.acquiredAt, validatedAt, httpStatus: snapshot.httpStatus, responseHash: snapshot.responseHash, checks, feeds, quotas, runs: [...snapshot.runs].sort((a,b) => b.acquiredAt.localeCompare(a.acquiredAt)), providerRequestsDuringValidation: 0 };
}
