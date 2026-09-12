export type TervoryReconciliationRecord = {
  licenseId: string;
  licenseNumber: string;
  licenseType: string;
  canonicalSha256: string;
};

export type TervoryTypeTotalComparison = {
  licenseType: string;
  nationalCount: number;
  stateCount: number;
  delta: number;
  status: "MATCH" | "MISMATCH";
};

export type TervoryRecordException = {
  licenseId: string;
  licenseNumber: string;
  licenseType: string;
  status: "MISSING_FROM_STATE" | "EXTRA_IN_STATE" | "FIELD_MISMATCH";
  nationalSha256: string | null;
  stateSha256: string | null;
};

export type TervoryReconciliationResult = {
  status: "CLEAN" | "EXCEPTIONS";
  nationalCount: number;
  stateCount: number;
  matchedCount: number;
  exceptionCount: number;
  typeTotals: TervoryTypeTotalComparison[];
  exceptions: TervoryRecordException[];
};

function uniqueByLicense(records: readonly TervoryReconciliationRecord[], label: string): Map<string, TervoryReconciliationRecord> {
  const result = new Map<string, TervoryReconciliationRecord>();
  for (const record of records) {
    if (result.has(record.licenseId)) {
      throw new Error(`${label} contains a duplicate licence identity: ${record.licenseNumber}.`);
    }
    result.set(record.licenseId, record);
  }
  return result;
}

function typeTotals(records: readonly TervoryReconciliationRecord[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const record of records) totals.set(record.licenseType, (totals.get(record.licenseType) ?? 0) + 1);
  return totals;
}

export function reconcileTervoryStateRecords(
  nationalRecords: readonly TervoryReconciliationRecord[],
  stateRecords: readonly TervoryReconciliationRecord[],
): TervoryReconciliationResult {
  const national = uniqueByLicense(nationalRecords, "The national source");
  const state = uniqueByLicense(stateRecords, "The state source");
  const exceptions: TervoryRecordException[] = [];
  let matchedCount = 0;

  const licenseIds = [...new Set([...national.keys(), ...state.keys()])].sort();
  for (const licenseId of licenseIds) {
    const nationalRecord = national.get(licenseId);
    const stateRecord = state.get(licenseId);
    if (!stateRecord && nationalRecord) {
      exceptions.push({
        licenseId,
        licenseNumber: nationalRecord.licenseNumber,
        licenseType: nationalRecord.licenseType,
        status: "MISSING_FROM_STATE",
        nationalSha256: nationalRecord.canonicalSha256,
        stateSha256: null,
      });
      continue;
    }
    if (!nationalRecord && stateRecord) {
      exceptions.push({
        licenseId,
        licenseNumber: stateRecord.licenseNumber,
        licenseType: stateRecord.licenseType,
        status: "EXTRA_IN_STATE",
        nationalSha256: null,
        stateSha256: stateRecord.canonicalSha256,
      });
      continue;
    }
    if (!nationalRecord || !stateRecord) continue;
    if (nationalRecord.canonicalSha256 !== stateRecord.canonicalSha256) {
      exceptions.push({
        licenseId,
        licenseNumber: nationalRecord.licenseNumber,
        licenseType: nationalRecord.licenseType,
        status: "FIELD_MISMATCH",
        nationalSha256: nationalRecord.canonicalSha256,
        stateSha256: stateRecord.canonicalSha256,
      });
      continue;
    }
    matchedCount += 1;
  }

  const nationalTotals = typeTotals(nationalRecords);
  const stateTotals = typeTotals(stateRecords);
  const licenseTypes = [...new Set([...nationalTotals.keys(), ...stateTotals.keys()])].sort();
  const comparisons = licenseTypes.map((licenseType) => {
    const nationalCount = nationalTotals.get(licenseType) ?? 0;
    const stateCount = stateTotals.get(licenseType) ?? 0;
    const delta = stateCount - nationalCount;
    return {
      licenseType,
      nationalCount,
      stateCount,
      delta,
      status: delta === 0 ? "MATCH" as const : "MISMATCH" as const,
    };
  });
  const clean = exceptions.length === 0
    && comparisons.every((comparison) => comparison.status === "MATCH")
    && nationalRecords.length === stateRecords.length
    && matchedCount === nationalRecords.length;

  return {
    status: clean ? "CLEAN" : "EXCEPTIONS",
    nationalCount: nationalRecords.length,
    stateCount: stateRecords.length,
    matchedCount,
    exceptionCount: exceptions.length,
    typeTotals: comparisons,
    exceptions,
  };
}

export function tervoryAccountingBalances(input: {
  totalRecords: number;
  acceptedRecords: number;
  rejectedRecords: number;
  duplicateRecords: number;
  observationRecords: number;
}): boolean {
  return input.totalRecords === input.acceptedRecords + input.rejectedRecords + input.duplicateRecords
    && input.observationRecords === input.acceptedRecords;
}
