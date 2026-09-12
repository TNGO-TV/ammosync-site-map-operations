import {
  isTervoryEnrichmentField,
  isTervoryEnrichmentState,
  normalizeTervoryRegistrySearch,
  type TervoryEnrichmentField,
} from "@/lib/tervory/contracts";
import { tervorySha256Hex } from "@/lib/tervory/hash";
import { TervoryHttpError, type TervoryOwner } from "@/lib/tervory/http";
import {
  reconcileTervoryStateRecords,
  tervoryAccountingBalances,
  type TervoryReconciliationRecord,
} from "@/lib/tervory/reconciliation";

type ReconciliationSource = {
  id: string;
  datasetKind: "ATF_FFL_COMPLETE" | "ATF_FFL_STATE";
  sourcePeriod: string;
  scopeCode: string;
  stateCode: string | null;
  sourceUrl: string;
  sha256: string;
  status: string;
  totalRecords: number;
  acceptedRecords: number;
  rejectedRecords: number;
  duplicateRecords: number;
};

type StoredReconciliation = {
  id: string;
  sourcePeriod: string;
  stateCode: string;
  status: "CLEAN" | "EXCEPTIONS";
  nationalRecordCount: number;
  stateRecordCount: number;
  matchedRecordCount: number;
  exceptionCount: number;
  typeMismatchCount: number;
  accountingImbalanceCount: number;
  evidenceSha256: string;
  completedAt: number;
  snapshotId: string | null;
};

type EnrichmentStatus = "CANDIDATE" | "VERIFIED" | "REJECTED" | "STALE";

const MAX_PERSISTED_RECONCILIATION_EXCEPTIONS = 500;

function epochSeconds(): number {
  return Math.floor(Date.now() / 1_000);
}

function assertIdentifier(value: string, label: string): void {
  if (!/^[a-zA-Z0-9:_-]{8,180}$/u.test(value)) {
    throw new TervoryHttpError(400, "TERVORY_INVALID_IDENTIFIER", `${label} is invalid.`);
  }
}

async function getReconciliationSource(db: D1Database, sourceFileId: string): Promise<ReconciliationSource> {
  const source = await db.prepare(`
    SELECT id, dataset_kind AS datasetKind, source_period AS sourcePeriod,
      scope_code AS scopeCode, state_code AS stateCode, source_url AS sourceUrl,
      sha256, status, total_records AS totalRecords,
      accepted_records AS acceptedRecords, rejected_records AS rejectedRecords,
      duplicate_records AS duplicateRecords
    FROM tervory_source_files WHERE id = ? LIMIT 1
  `).bind(sourceFileId).first<ReconciliationSource>();
  if (!source) {
    throw new TervoryHttpError(404, "TERVORY_SOURCE_NOT_FOUND", "The selected Tervory source file was not found.");
  }
  return source;
}

async function observationCount(db: D1Database, sourceFileId: string): Promise<number> {
  const row = await db.prepare(`
    SELECT COUNT(*) AS recordCount
    FROM tervory_license_observations WHERE source_file_id = ?
  `).bind(sourceFileId).first<{ recordCount: number }>();
  return Number(row?.recordCount ?? 0);
}

async function reconciliationRecords(
  db: D1Database,
  sourceFileId: string,
  stateCode: string | null,
): Promise<TervoryReconciliationRecord[]> {
  const stateClause = stateCode ? "AND observation.state_code = ?" : "";
  const result = await db.prepare(`
    SELECT observation.license_id AS licenseId, observation.license_number AS licenseNumber,
      observation.license_type AS licenseType, observation.canonical_sha256 AS canonicalSha256
    FROM tervory_license_observations observation
    JOIN tervory_licenses license ON license.id = observation.license_id
    WHERE observation.source_file_id = ? ${stateClause}
    ORDER BY observation.license_id ASC
  `).bind(...(stateCode ? [sourceFileId, stateCode] : [sourceFileId])).all<TervoryReconciliationRecord>();
  return result.results;
}

async function findStoredReconciliation(
  db: D1Database,
  nationalSourceFileId: string,
  stateSourceFileId: string,
): Promise<StoredReconciliation | null> {
  return await db.prepare(`
    SELECT reconciliation.id, reconciliation.source_period AS sourcePeriod,
      reconciliation.state_code AS stateCode, reconciliation.status,
      reconciliation.national_record_count AS nationalRecordCount,
      reconciliation.state_record_count AS stateRecordCount,
      reconciliation.matched_record_count AS matchedRecordCount,
      reconciliation.exception_count AS exceptionCount,
      reconciliation.type_mismatch_count AS typeMismatchCount,
      reconciliation.accounting_imbalance_count AS accountingImbalanceCount,
      reconciliation.evidence_sha256 AS evidenceSha256,
      reconciliation.completed_at AS completedAt,
      snapshot.id AS snapshotId
    FROM tervory_reconciliations reconciliation
    LEFT JOIN tervory_monthly_snapshots snapshot ON snapshot.reconciliation_id = reconciliation.id
    WHERE reconciliation.national_source_file_id = ? AND reconciliation.state_source_file_id = ?
    LIMIT 1
  `).bind(nationalSourceFileId, stateSourceFileId).first<StoredReconciliation>();
}

export async function reconcileAndPublishTervoryState(
  db: D1Database,
  owner: TervoryOwner,
  input: { nationalSourceFileId: string; stateSourceFileId: string },
) {
  assertIdentifier(input.nationalSourceFileId, "The national source identifier");
  assertIdentifier(input.stateSourceFileId, "The state source identifier");
  if (input.nationalSourceFileId === input.stateSourceFileId) {
    throw new TervoryHttpError(400, "TERVORY_SOURCES_MUST_DIFFER", "National and state controls must be separate source files.");
  }
  const existing = await findStoredReconciliation(db, input.nationalSourceFileId, input.stateSourceFileId);
  if (existing) return { reconciliation: existing, disposition: "EXISTING" as const };

  const [nationalSource, stateSource] = await Promise.all([
    getReconciliationSource(db, input.nationalSourceFileId),
    getReconciliationSource(db, input.stateSourceFileId),
  ]);
  if (nationalSource.datasetKind !== "ATF_FFL_COMPLETE" || nationalSource.scopeCode !== "US") {
    throw new TervoryHttpError(400, "TERVORY_NATIONAL_SOURCE_REQUIRED", "Select an ingested national ATF FFL source.");
  }
  if (stateSource.datasetKind !== "ATF_FFL_STATE" || !stateSource.stateCode
    || stateSource.scopeCode !== stateSource.stateCode || !isTervoryEnrichmentState(stateSource.stateCode)) {
    throw new TervoryHttpError(400, "TERVORY_STATE_SOURCE_REQUIRED", "Select an ingested state control for a Tervory target state.");
  }
  if (nationalSource.status !== "INGESTED" || stateSource.status !== "INGESTED") {
    throw new TervoryHttpError(409, "TERVORY_SOURCE_NOT_INGESTED", "Both source files must finish ingestion before reconciliation.");
  }
  if (nationalSource.sourcePeriod !== stateSource.sourcePeriod) {
    throw new TervoryHttpError(409, "TERVORY_PERIOD_MISMATCH", "National and state controls must cover the same month.");
  }

  const [nationalObservationCount, stateObservationCount, nationalRecords, stateRecords] = await Promise.all([
    observationCount(db, nationalSource.id),
    observationCount(db, stateSource.id),
    reconciliationRecords(db, nationalSource.id, stateSource.stateCode),
    reconciliationRecords(db, stateSource.id, null),
  ]);
  const nationalBalances = tervoryAccountingBalances({
    totalRecords: nationalSource.totalRecords,
    acceptedRecords: nationalSource.acceptedRecords,
    rejectedRecords: nationalSource.rejectedRecords,
    duplicateRecords: nationalSource.duplicateRecords,
    observationRecords: nationalObservationCount,
  });
  const stateBalances = tervoryAccountingBalances({
    totalRecords: stateSource.totalRecords,
    acceptedRecords: stateSource.acceptedRecords,
    rejectedRecords: stateSource.rejectedRecords,
    duplicateRecords: stateSource.duplicateRecords,
    observationRecords: stateObservationCount,
  });
  const accountingImbalanceCount = Number(!nationalBalances) + Number(!stateBalances);
  const result = reconcileTervoryStateRecords(nationalRecords, stateRecords);
  const typeMismatchCount = result.typeTotals.filter((total) => total.status === "MISMATCH").length;
  const status: "CLEAN" | "EXCEPTIONS" = result.status === "CLEAN" && accountingImbalanceCount === 0
    ? "CLEAN"
    : "EXCEPTIONS";
  const evidenceDocument = {
    version: 1,
    sourcePeriod: nationalSource.sourcePeriod,
    stateCode: stateSource.stateCode,
    national: {
      sourceFileId: nationalSource.id,
      sourceSha256: nationalSource.sha256,
      sourceTotalRecords: nationalSource.totalRecords,
      sourceObservationRecords: nationalObservationCount,
      stateRecords: result.nationalCount,
      balances: nationalBalances,
    },
    state: {
      sourceFileId: stateSource.id,
      sourceSha256: stateSource.sha256,
      sourceTotalRecords: stateSource.totalRecords,
      sourceObservationRecords: stateObservationCount,
      stateRecords: result.stateCount,
      balances: stateBalances,
    },
    matchedRecords: result.matchedCount,
    typeTotals: result.typeTotals,
    exceptions: result.exceptions,
    status,
  };
  const evidenceSha256 = await tervorySha256Hex(JSON.stringify(evidenceDocument));
  const reconciliationId = crypto.randomUUID();
  const snapshotId = status === "CLEAN" ? crypto.randomUUID() : null;
  const now = epochSeconds();
  const statements: D1PreparedStatement[] = [
    db.prepare(`
      INSERT INTO tervory_reconciliations (
        id, source_period, state_code, national_source_file_id,
        state_source_file_id, status, national_record_count,
        state_record_count, matched_record_count, exception_count,
        type_mismatch_count, accounting_imbalance_count, evidence_sha256,
        completed_by_user_id, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      reconciliationId,
      nationalSource.sourcePeriod,
      stateSource.stateCode,
      nationalSource.id,
      stateSource.id,
      status,
      result.nationalCount,
      result.stateCount,
      result.matchedCount,
      result.exceptionCount,
      typeMismatchCount,
      accountingImbalanceCount,
      evidenceSha256,
      owner.id,
      now,
    ),
  ];
  for (const total of result.typeTotals) {
    statements.push(db.prepare(`
      INSERT INTO tervory_reconciliation_type_totals (
        reconciliation_id, license_type, national_count, state_count, delta, status
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).bind(
      reconciliationId,
      total.licenseType,
      total.nationalCount,
      total.stateCount,
      total.delta,
      total.status,
    ));
  }
  for (const exception of result.exceptions.slice(0, MAX_PERSISTED_RECONCILIATION_EXCEPTIONS)) {
    statements.push(db.prepare(`
      INSERT INTO tervory_reconciliation_exceptions (
        id, reconciliation_id, license_id, license_number, license_type,
        exception_kind, national_sha256, state_sha256
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      reconciliationId,
      exception.licenseId,
      exception.licenseNumber,
      exception.licenseType,
      exception.status,
      exception.nationalSha256,
      exception.stateSha256,
    ));
  }
  for (const source of [nationalSource, stateSource]) {
    statements.push(db.prepare(`
      INSERT INTO tervory_source_evidence (
        id, source_file_id, evidence_kind, locator, sha256, detail_json,
        recorded_by_user_id, recorded_at
      ) VALUES (?, ?, 'RECONCILIATION', ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      source.id,
      `tervory:reconciliation:${reconciliationId}`,
      evidenceSha256,
      JSON.stringify({
        reconciliationId,
        counterpartSourceFileId: source.id === nationalSource.id ? stateSource.id : nationalSource.id,
        status,
        exceptionCount: result.exceptionCount,
        persistedExceptionCount: Math.min(result.exceptionCount, MAX_PERSISTED_RECONCILIATION_EXCEPTIONS),
      }),
      owner.id,
      now,
    ));
  }
  if (snapshotId) {
    statements.push(db.prepare(`
      INSERT INTO tervory_monthly_snapshots (
        id, source_period, state_code, national_source_file_id,
        state_source_file_id, reconciliation_id, record_count,
        evidence_sha256, published_by_user_id, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      snapshotId,
      nationalSource.sourcePeriod,
      stateSource.stateCode,
      nationalSource.id,
      stateSource.id,
      reconciliationId,
      result.stateCount,
      evidenceSha256,
      owner.id,
      now,
    ));
  }
  try {
    await db.batch(statements);
  } catch (error) {
    const raced = await findStoredReconciliation(db, input.nationalSourceFileId, input.stateSourceFileId);
    if (raced) return { reconciliation: raced, disposition: "EXISTING" as const };
    throw error;
  }
  return {
    disposition: "CREATED" as const,
    reconciliation: {
      id: reconciliationId,
      sourcePeriod: nationalSource.sourcePeriod,
      stateCode: stateSource.stateCode,
      status,
      nationalRecordCount: result.nationalCount,
      stateRecordCount: result.stateCount,
      matchedRecordCount: result.matchedCount,
      exceptionCount: result.exceptionCount,
      typeMismatchCount,
      accountingImbalanceCount,
      evidenceSha256,
      completedAt: now,
      snapshotId,
    },
  };
}

export async function getTervoryOverview(db: D1Database) {
  const [sources, reconciliations, snapshots, enrichmentQueue, verifiedFacts] = await Promise.all([
    db.prepare(`
      SELECT source.id, source.dataset_kind AS datasetKind,
        source.source_period AS sourcePeriod, source.scope_code AS scopeCode,
        source.state_code AS stateCode, source.original_filename AS originalFilename,
        source.sha256, source.byte_size AS byteSize, source.status,
        source.total_records AS totalRecords, source.accepted_records AS acceptedRecords,
        source.rejected_records AS rejectedRecords, source.duplicate_records AS duplicateRecords,
        source.warning_records AS warningRecords, source.received_at AS receivedAt,
        job.id AS jobId, job.status AS jobStatus, job.cursor_record AS cursorRecord,
        job.completed_at AS jobCompletedAt
      FROM tervory_source_files source
      JOIN tervory_processing_jobs job ON job.source_file_id = source.id
      ORDER BY source.received_at DESC, source.id DESC LIMIT 80
    `).all(),
    db.prepare(`
      SELECT reconciliation.id, reconciliation.source_period AS sourcePeriod,
        reconciliation.state_code AS stateCode, reconciliation.status,
        reconciliation.national_record_count AS nationalRecordCount,
        reconciliation.state_record_count AS stateRecordCount,
        reconciliation.matched_record_count AS matchedRecordCount,
        reconciliation.exception_count AS exceptionCount,
        reconciliation.type_mismatch_count AS typeMismatchCount,
        reconciliation.accounting_imbalance_count AS accountingImbalanceCount,
        reconciliation.evidence_sha256 AS evidenceSha256,
        reconciliation.completed_at AS completedAt,
        snapshot.id AS snapshotId
      FROM tervory_reconciliations reconciliation
      LEFT JOIN tervory_monthly_snapshots snapshot ON snapshot.reconciliation_id = reconciliation.id
      ORDER BY reconciliation.completed_at DESC, reconciliation.id DESC LIMIT 40
    `).all(),
    db.prepare(`
      SELECT snapshot.id, snapshot.source_period AS sourcePeriod,
        snapshot.state_code AS stateCode, snapshot.record_count AS recordCount,
        snapshot.evidence_sha256 AS evidenceSha256,
        snapshot.published_at AS publishedAt
      FROM tervory_monthly_snapshots snapshot
      ORDER BY snapshot.source_period DESC, snapshot.published_at DESC LIMIT 40
    `).all(),
    db.prepare(`
      SELECT fact.id, fact.license_id AS licenseId, license.license_number AS licenseNumber,
        fact.state_code AS stateCode, fact.field_name AS fieldName,
        fact.display_value AS displayValue, fact.evidence_url AS evidenceUrl,
        fact.confidence_bps AS confidenceBps, fact.status,
        fact.observed_at AS observedAt, fact.created_at AS createdAt
      FROM tervory_enrichment_facts fact
      JOIN tervory_licenses license ON license.id = fact.license_id
      WHERE fact.status = 'CANDIDATE'
      ORDER BY fact.created_at DESC, fact.id DESC LIMIT 30
    `).all(),
    db.prepare(`
      SELECT fact.id, fact.license_id AS licenseId, license.license_number AS licenseNumber,
        fact.state_code AS stateCode, fact.field_name AS fieldName,
        fact.display_value AS displayValue, fact.evidence_url AS evidenceUrl,
        fact.confidence_bps AS confidenceBps, fact.status,
        fact.observed_at AS observedAt, fact.created_at AS createdAt
      FROM tervory_enrichment_facts fact
      JOIN tervory_licenses license ON license.id = fact.license_id
      WHERE fact.status = 'VERIFIED'
      ORDER BY fact.reviewed_at DESC, fact.id DESC LIMIT 30
    `).all(),
  ]);
  return {
    targetStates: ["AZ", "NV", "TX", "GA", "FL", "CA"],
    sources: sources.results,
    reconciliations: reconciliations.results,
    snapshots: snapshots.results,
    enrichmentQueue: enrichmentQueue.results,
    verifiedFacts: verifiedFacts.results,
  };
}

export async function searchTervoryRegistry(
  db: D1Database,
  input: { stateCode: string; licenseType: string | null; query: string; limit: number },
) {
  if (!isTervoryEnrichmentState(input.stateCode)) {
    throw new TervoryHttpError(400, "TERVORY_STATE_OUT_OF_SCOPE", "Select one of the six Tervory enrichment states.");
  }
  const query = normalizeTervoryRegistrySearch(input.query);
  if (query.length > 0 && query.length < 2) {
    throw new TervoryHttpError(400, "TERVORY_SEARCH_TOO_SHORT", "Enter at least two characters to search.");
  }
  if (input.licenseType && !/^[0-9]{2}$/u.test(input.licenseType)) {
    throw new TervoryHttpError(400, "TERVORY_LICENSE_TYPE_INVALID", "The licence type must contain two digits.");
  }
  const snapshot = await db.prepare(`
    SELECT id, source_period AS sourcePeriod, state_code AS stateCode,
      national_source_file_id AS nationalSourceFileId, record_count AS recordCount,
      evidence_sha256 AS evidenceSha256, published_at AS publishedAt
    FROM tervory_monthly_snapshots
    WHERE state_code = ? ORDER BY source_period DESC, published_at DESC LIMIT 1
  `).bind(input.stateCode).first<{
    id: string;
    sourcePeriod: string;
    stateCode: string;
    nationalSourceFileId: string;
    recordCount: number;
    evidenceSha256: string;
    publishedAt: number;
  }>();
  if (!snapshot) return { snapshot: null, records: [] };

  const conditions = ["observation.source_file_id = ?", "observation.state_code = ?"];
  const bindings: unknown[] = [snapshot.nationalSourceFileId, input.stateCode];
  if (input.licenseType) {
    conditions.push("observation.license_type = ?");
    bindings.push(input.licenseType);
  }
  if (query) {
    conditions.push("(organization.normalized_name LIKE ? OR license.license_number LIKE ? OR location.premise_city LIKE ? OR location.premise_zip LIKE ?)");
    const pattern = `%${query}%`;
    bindings.push(pattern, pattern, pattern, pattern);
  }
  bindings.push(Math.min(100, Math.max(1, input.limit)));
  const records = await db.prepare(`
    SELECT license.id AS licenseId, observation.license_number AS licenseNumber,
      observation.license_type AS licenseType, organization.license_name AS licenseName,
      organization.business_name AS businessName, location.premise_street AS premiseStreet,
      location.premise_city AS premiseCity, location.premise_state AS premiseState,
      location.premise_zip AS premiseZip,
      json_extract(observation.identity_json, '$.voicePhone') AS atfPhone,
      (SELECT fact.display_value FROM tervory_enrichment_facts fact
        WHERE fact.license_id = license.id AND fact.field_name = 'WEBSITE' AND fact.status = 'VERIFIED'
        ORDER BY fact.reviewed_at DESC LIMIT 1) AS website,
      (SELECT fact.display_value FROM tervory_enrichment_facts fact
        WHERE fact.license_id = license.id AND fact.field_name = 'BUSINESS_EMAIL' AND fact.status = 'VERIFIED'
        ORDER BY fact.reviewed_at DESC LIMIT 1) AS businessEmail,
      (SELECT fact.display_value FROM tervory_enrichment_facts fact
        WHERE fact.license_id = license.id AND fact.field_name = 'TELEPHONE' AND fact.status = 'VERIFIED'
        ORDER BY fact.reviewed_at DESC LIMIT 1) AS verifiedTelephone,
      (SELECT fact.display_value FROM tervory_enrichment_facts fact
        WHERE fact.license_id = license.id AND fact.field_name = 'CONTACT_NAME' AND fact.status = 'VERIFIED'
        ORDER BY fact.reviewed_at DESC LIMIT 1) AS contactName,
      (SELECT COUNT(*) FROM tervory_enrichment_facts fact
        WHERE fact.license_id = license.id AND fact.status = 'CANDIDATE') AS candidateCount
    FROM tervory_license_observations observation
    JOIN tervory_licenses license ON license.id = observation.license_id
    JOIN tervory_organizations organization ON organization.id = observation.organization_id
    JOIN tervory_locations location ON location.id = observation.location_id
    WHERE ${conditions.join(" AND ")}
    ORDER BY organization.normalized_name ASC, license.license_number ASC
    LIMIT ?
  `).bind(...bindings).all();
  return { snapshot, records: records.results };
}

function normalizeEnrichmentValue(fieldName: TervoryEnrichmentField, value: unknown): { normalized: string; display: string } {
  if (typeof value !== "string") {
    throw new TervoryHttpError(400, "TERVORY_ENRICHMENT_VALUE_REQUIRED", "An enrichment value is required.");
  }
  const display = value.trim().replace(/\s+/gu, " ");
  if (fieldName === "WEBSITE") {
    let url: URL;
    try {
      url = new URL(display);
    } catch {
      throw new TervoryHttpError(400, "TERVORY_WEBSITE_INVALID", "Enter a complete website URL.");
    }
    if (!new Set(["http:", "https:"]).has(url.protocol) || url.username || url.password || display.length > 2_048) {
      throw new TervoryHttpError(400, "TERVORY_WEBSITE_INVALID", "Enter a public HTTP or HTTPS website URL.");
    }
    url.hash = "";
    return { normalized: url.toString().toLowerCase(), display: url.toString() };
  }
  if (fieldName === "BUSINESS_EMAIL") {
    const normalized = display.toLowerCase();
    if (!/^[^\s@]{1,64}@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(normalized) || normalized.length > 254) {
      throw new TervoryHttpError(400, "TERVORY_EMAIL_INVALID", "Enter a valid business email address.");
    }
    return { normalized, display };
  }
  if (fieldName === "TELEPHONE") {
    const normalized = display.replace(/[^0-9+]/gu, "");
    if (!/^\+?[0-9]{7,15}$/u.test(normalized)) {
      throw new TervoryHttpError(400, "TERVORY_TELEPHONE_INVALID", "Enter a valid telephone number.");
    }
    return { normalized, display };
  }
  if (display.length < 3 || display.length > 180) {
    throw new TervoryHttpError(400, "TERVORY_CONTACT_INVALID", "The contact name must be 3–180 characters.");
  }
  return { normalized: display.toUpperCase(), display };
}

function requireEvidenceUrl(value: unknown): string {
  if (typeof value !== "string" || value.length > 2_048) {
    throw new TervoryHttpError(400, "TERVORY_EVIDENCE_URL_REQUIRED", "A public evidence URL is required.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new TervoryHttpError(400, "TERVORY_EVIDENCE_URL_INVALID", "The evidence URL is invalid.");
  }
  if (!new Set(["http:", "https:"]).has(url.protocol) || url.username || url.password) {
    throw new TervoryHttpError(400, "TERVORY_EVIDENCE_URL_INVALID", "The evidence URL must use HTTP or HTTPS.");
  }
  url.hash = "";
  return url.toString();
}

export async function createTervoryEnrichmentCandidate(
  db: D1Database,
  owner: TervoryOwner,
  input: {
    licenseId: string;
    fieldName: unknown;
    value: unknown;
    evidenceUrl: unknown;
    confidenceBps: unknown;
  },
) {
  assertIdentifier(input.licenseId, "The licence identifier");
  if (!isTervoryEnrichmentField(input.fieldName)) {
    throw new TervoryHttpError(400, "TERVORY_ENRICHMENT_FIELD_INVALID", "Select a supported enrichment field.");
  }
  const confidenceBps = Number(input.confidenceBps);
  if (!Number.isInteger(confidenceBps) || confidenceBps < 0 || confidenceBps > 10_000) {
    throw new TervoryHttpError(400, "TERVORY_CONFIDENCE_INVALID", "Confidence must be an integer from 0 to 10,000 basis points.");
  }
  const value = normalizeEnrichmentValue(input.fieldName, input.value);
  const evidenceUrl = requireEvidenceUrl(input.evidenceUrl);
  const registry = await db.prepare(`
    SELECT snapshot.id AS snapshotId, snapshot.state_code AS stateCode,
      snapshot.source_period AS sourcePeriod
    FROM tervory_monthly_snapshots snapshot
    JOIN tervory_license_observations observation
      ON observation.source_file_id = snapshot.national_source_file_id
      AND observation.state_code = snapshot.state_code
    WHERE observation.license_id = ?
      AND snapshot.state_code IN ('AZ', 'NV', 'TX', 'GA', 'FL', 'CA')
      AND snapshot.id = (
        SELECT latest.id FROM tervory_monthly_snapshots latest
        WHERE latest.state_code = snapshot.state_code
        ORDER BY latest.source_period DESC, latest.published_at DESC LIMIT 1
      )
    LIMIT 1
  `).bind(input.licenseId).first<{ snapshotId: string; stateCode: string; sourcePeriod: string }>();
  if (!registry) {
    throw new TervoryHttpError(409, "TERVORY_LICENSE_NOT_PUBLISHED", "Enrichment requires a licence in the latest clean target-state snapshot.");
  }
  const existing = await db.prepare(`
    SELECT id, license_id AS licenseId, snapshot_id AS snapshotId,
      state_code AS stateCode, field_name AS fieldName,
      display_value AS displayValue, evidence_url AS evidenceUrl,
      confidence_bps AS confidenceBps, status, created_at AS createdAt
    FROM tervory_enrichment_facts
    WHERE snapshot_id = ? AND license_id = ? AND field_name = ? AND normalized_value = ? LIMIT 1
  `).bind(registry.snapshotId, input.licenseId, input.fieldName, value.normalized).first();
  if (existing) return { enrichment: existing, disposition: "EXISTING" as const };

  const now = epochSeconds();
  const factId = crypto.randomUUID();
  const evidenceSha256 = await tervorySha256Hex(JSON.stringify({
    version: 1,
    licenseId: input.licenseId,
    snapshotId: registry.snapshotId,
    sourcePeriod: registry.sourcePeriod,
    stateCode: registry.stateCode,
    fieldName: input.fieldName,
    normalizedValue: value.normalized,
    evidenceUrl,
    observedAt: now,
  }));
  await db.batch([
    db.prepare(`
      INSERT INTO tervory_enrichment_facts (
        id, license_id, snapshot_id, state_code, field_name,
        normalized_value, display_value, evidence_url, evidence_sha256,
        status, confidence_bps, observed_at, submitted_by_user_id,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CANDIDATE', ?, ?, ?, ?, ?)
    `).bind(
      factId,
      input.licenseId,
      registry.snapshotId,
      registry.stateCode,
      input.fieldName,
      value.normalized,
      value.display,
      evidenceUrl,
      evidenceSha256,
      confidenceBps,
      now,
      owner.id,
      now,
      now,
    ),
    db.prepare(`
      INSERT INTO tervory_enrichment_events (
        id, fact_id, event_type, from_status, to_status, reason,
        evidence_sha256, actor_user_id, occurred_at
      ) VALUES (?, ?, 'CANDIDATE_RECORDED', NULL, 'CANDIDATE', NULL, ?, ?, ?)
    `).bind(crypto.randomUUID(), factId, evidenceSha256, owner.id, now),
  ]);
  return {
    disposition: "CREATED" as const,
    enrichment: {
      id: factId,
      licenseId: input.licenseId,
      snapshotId: registry.snapshotId,
      stateCode: registry.stateCode,
      fieldName: input.fieldName,
      displayValue: value.display,
      evidenceUrl,
      confidenceBps,
      status: "CANDIDATE" as const,
      createdAt: now,
    },
  };
}

export async function reviewTervoryEnrichmentFact(
  db: D1Database,
  owner: TervoryOwner,
  input: { factId: string; toStatus: unknown; reason: unknown },
) {
  assertIdentifier(input.factId, "The enrichment identifier");
  const toStatus = input.toStatus;
  if (!new Set<EnrichmentStatus>(["VERIFIED", "REJECTED", "STALE"]).has(toStatus as EnrichmentStatus)) {
    throw new TervoryHttpError(400, "TERVORY_ENRICHMENT_STATUS_INVALID", "Select verified, rejected, or stale.");
  }
  const reason = typeof input.reason === "string" ? input.reason.trim().replace(/\s+/gu, " ") : "";
  if (reason.length < 3 || reason.length > 500) {
    throw new TervoryHttpError(400, "TERVORY_ENRICHMENT_REASON_REQUIRED", "Record a 3–500 character review reason.");
  }
  const fact = await db.prepare(`
    SELECT id, status, evidence_sha256 AS evidenceSha256
    FROM tervory_enrichment_facts WHERE id = ? LIMIT 1
  `).bind(input.factId).first<{ id: string; status: EnrichmentStatus; evidenceSha256: string }>();
  if (!fact) throw new TervoryHttpError(404, "TERVORY_ENRICHMENT_NOT_FOUND", "The enrichment fact was not found.");
  if (fact.status === toStatus) return { fact: { id: fact.id, status: fact.status }, disposition: "EXISTING" as const };
  const permitted = (fact.status === "CANDIDATE" && (toStatus === "VERIFIED" || toStatus === "REJECTED"))
    || (fact.status === "VERIFIED" && toStatus === "STALE");
  if (!permitted) {
    throw new TervoryHttpError(409, "TERVORY_ENRICHMENT_TRANSITION_BLOCKED", `The ${fact.status.toLowerCase()} fact cannot move to ${String(toStatus).toLowerCase()}.`);
  }
  const eventType = toStatus === "VERIFIED" ? "VERIFIED" : toStatus === "REJECTED" ? "REJECTED" : "MARKED_STALE";
  const now = epochSeconds();
  const transitionEvidenceSha256 = await tervorySha256Hex(JSON.stringify({
    factId: fact.id,
    factEvidenceSha256: fact.evidenceSha256,
    fromStatus: fact.status,
    toStatus,
    reason,
  }));
  const results = await db.batch([
    db.prepare(`
      INSERT INTO tervory_enrichment_events (
        id, fact_id, event_type, from_status, to_status, reason,
        evidence_sha256, actor_user_id, occurred_at
      ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE EXISTS (SELECT 1 FROM tervory_enrichment_facts WHERE id = ? AND status = ?)
    `).bind(
      crypto.randomUUID(),
      fact.id,
      eventType,
      fact.status,
      toStatus,
      reason,
      transitionEvidenceSha256,
      owner.id,
      now,
      fact.id,
      fact.status,
    ),
    db.prepare(`
      UPDATE tervory_enrichment_facts
      SET status = ?, reviewed_by_user_id = ?, reviewed_at = ?, updated_at = ?
      WHERE id = ? AND status = ?
    `).bind(toStatus, owner.id, now, now, fact.id, fact.status),
  ]);
  if (!results[0]?.meta.changes || !results[1]?.meta.changes) {
    throw new TervoryHttpError(409, "TERVORY_ENRICHMENT_CONCURRENT_REVIEW", "This fact was reviewed by another request.");
  }
  return { fact: { id: fact.id, status: toStatus }, disposition: "UPDATED" as const };
}
