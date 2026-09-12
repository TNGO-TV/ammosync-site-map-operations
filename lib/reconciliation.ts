export type ReconciliationSnapshot = {
  businessDate: string;
  stockImbalanceCount: number;
  custodyImbalanceCount: number;
  moneyImbalanceCents: number;
  unresolvedCommandCount: number;
  workflowIntegrityExceptionCount: number;
  providerEvidenceMismatchCount: number;
  workflowEvidence?: Record<string, unknown>;
};

// Stored reconciliation labels are not launch evidence by themselves. Flip this
// code-owned gate only when immutable provider statement, warehouse on-hand and
// payout attestation import/finalization has shipped with its contract tests.
export const PROVIDER_CLOSE_ATTESTATION_IMPLEMENTED: boolean = false;

function isNonnegativeInteger(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 0;
}

export function isIsoBusinessDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function businessDateForTimeZone(now = new Date(), timeZone = "America/Phoenix"): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export function reconciliationStatus(snapshot: ReconciliationSnapshot): "CLEAN" | "EXCEPTION" {
  if (
    !isNonnegativeInteger(snapshot.stockImbalanceCount)
    || !isNonnegativeInteger(snapshot.custodyImbalanceCount)
    || !isNonnegativeInteger(snapshot.unresolvedCommandCount)
    || !isNonnegativeInteger(snapshot.workflowIntegrityExceptionCount)
    || !isNonnegativeInteger(snapshot.providerEvidenceMismatchCount)
    || !Number.isInteger(snapshot.moneyImbalanceCents)
  ) {
    return "EXCEPTION";
  }
  return snapshot.stockImbalanceCount === 0
    && snapshot.custodyImbalanceCount === 0
    && snapshot.moneyImbalanceCents === 0
    && snapshot.unresolvedCommandCount === 0
    && snapshot.workflowIntegrityExceptionCount === 0
    && snapshot.providerEvidenceMismatchCount === 0
    ? "CLEAN"
    : "EXCEPTION";
}

export function consecutiveCleanCloseCount(
  businessDates: string[],
  now = new Date(),
  timeZone = "America/Phoenix",
): number {
  const dates = new Set(businessDates.filter(isIsoBusinessDate));
  const currentBusinessDate = businessDateForTimeZone(now, timeZone);
  const cursor = new Date(`${currentBusinessDate}T00:00:00Z`);
  cursor.setUTCDate(cursor.getUTCDate() - 1);
  let count = 0;
  while (dates.has(cursor.toISOString().slice(0, 10))) {
    count += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return count;
}

export function providerAttestedConsecutiveCleanCloseCount(
  businessDates: string[],
  now = new Date(),
  timeZone = "America/Phoenix",
): number {
  if (!PROVIDER_CLOSE_ATTESTATION_IMPLEMENTED) return 0;
  return consecutiveCleanCloseCount(businessDates, now, timeZone);
}

export async function evidenceSha256(snapshot: ReconciliationSnapshot): Promise<string> {
  if (reconciliationStatus({ ...snapshot, stockImbalanceCount: 0, custodyImbalanceCount: 0, moneyImbalanceCents: 0 }) === "EXCEPTION") {
    throw new Error("Workflow reconciliation counters must be nonnegative integers.");
  }
  const canonical = JSON.stringify({
    businessDate: snapshot.businessDate,
    custodyImbalanceCount: snapshot.custodyImbalanceCount,
    moneyImbalanceCents: snapshot.moneyImbalanceCents,
    providerEvidenceMismatchCount: snapshot.providerEvidenceMismatchCount,
    stockImbalanceCount: snapshot.stockImbalanceCount,
    unresolvedCommandCount: snapshot.unresolvedCommandCount,
    workflowEvidence: snapshot.workflowEvidence ?? {},
    workflowIntegrityExceptionCount: snapshot.workflowIntegrityExceptionCount,
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}
