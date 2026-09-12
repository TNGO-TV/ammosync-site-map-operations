import {
  parseTervoryAtfFflRecord,
  parseTervoryDelimitedBatch,
  tervoryAtfLicenseIdentityKey,
  TervoryParseError,
  validateTervoryAtfFflHeaders,
  type TervoryAtfFflRecord,
} from "./atf-parser.ts";
import {
  TERVORY_PROCESSING_BATCH_SIZE,
  safeTervoryFilename,
  type TervoryDatasetKind,
} from "./contracts.ts";
import type { TervoryObjectStore } from "./ports.ts";
import { tervorySha256Hex, tervoryStableId } from "./hash.ts";
import { TervoryHttpError } from "./error.ts";
import { checkedNow, commitWithLease, isLeaseLost, isRetryableProcessingError, processingPolicy, retryDelay, type ProcessingOptions } from "./job-control.ts";
import type { TervoryOwner, D1Database, D1PreparedStatement } from "./ports.ts";

type SourceMetadata = {
  datasetKind: TervoryDatasetKind;
  sourcePeriod: string;
  stateCode: string | null;
  sourceUrl: string;
  originalFilename: string;
  mediaType: string;
};

type SourceRow = {
  id: string;
  datasetKind: TervoryDatasetKind;
  sourcePeriod: string;
  scopeCode: string;
  stateCode: string | null;
  sourceUrl: string;
  originalFilename: string;
  mediaType: string;
  objectKey: string;
  sha256: string;
  byteSize: number;
  status: string;
};

type JobRow = {
  id: string;
  sourceFileId: string;
  status: string;
  cursorRecord: number;
  totalRecords: number;
  acceptedRecords: number;
  rejectedRecords: number;
  duplicateRecords: number;
  warningRecords: number;
  batchAttempts: number;
  totalAttempts: number;
  nextAttemptAt: number;
};

type PreparedRecord = {
  recordNumber: number;
  rawSha256: string;
  canonicalSha256: string | null;
  normalizedJson: string | null;
  license: TervoryAtfFflRecord | null;
  licenseId: string | null;
  organizationId: string | null;
  organizationSha256: string | null;
  locationId: string | null;
  locationSha256: string | null;
  disposition: "ACCEPTED" | "REJECTED" | "DUPLICATE";
  rejectionCode: string | null;
};

const SUPPORTED_MEDIA_TYPES = new Set([
  "text/csv",
  "text/plain",
  "application/csv",
  "application/vnd.ms-excel",
]);

function epochSeconds(): number {
  return Math.floor(Date.now() / 1_000);
}

function licenseIdFor(license: TervoryAtfFflRecord): string {
  return `tervory_lic_${tervoryAtfLicenseIdentityKey(license).replaceAll("-", "")}`;
}

function normalizeIdentityPart(value: string | null): string {
  return (value ?? "").trim().toUpperCase().replace(/\s+/gu, " ");
}

async function prepareAcceptedRecord(
  recordNumber: number,
  raw: string,
  values: Record<string, string>,
  expectedState: string | null,
): Promise<PreparedRecord> {
  const rawSha256Promise = tervorySha256Hex(raw);
  try {
    const license = parseTervoryAtfFflRecord(values);
    if (expectedState && license.premiseState !== expectedState) {
      throw new TervoryParseError(
        "STATE_SCOPE_MISMATCH",
        `Record ${recordNumber} is ${license.premiseState}, not ${expectedState}.`,
      );
    }
    const normalizedJson = JSON.stringify(license);
    const organizationIdentity = [license.licenseName, license.businessName]
      .map(normalizeIdentityPart)
      .join("|");
    const locationIdentity = [
      license.premiseStreet,
      license.premiseCity,
      license.premiseState,
      license.premiseZip,
    ].map(normalizeIdentityPart).join("|");
    const [rawSha256, canonicalSha256, organizationSha256, locationSha256] = await Promise.all([
      rawSha256Promise,
      tervorySha256Hex(normalizedJson),
      tervorySha256Hex(organizationIdentity),
      tervorySha256Hex(locationIdentity),
    ]);
    return {
      recordNumber,
      rawSha256,
      canonicalSha256,
      normalizedJson,
      license,
      licenseId: licenseIdFor(license),
      organizationId: await tervoryStableId("tervory_org", organizationIdentity),
      organizationSha256,
      locationId: await tervoryStableId("tervory_loc", locationIdentity),
      locationSha256,
      disposition: "ACCEPTED",
      rejectionCode: null,
    };
  } catch (error) {
    return {
      recordNumber,
      rawSha256: await rawSha256Promise,
      canonicalSha256: null,
      normalizedJson: null,
      license: null,
      licenseId: null,
      organizationId: null,
      organizationSha256: null,
      locationId: null,
      locationSha256: null,
      disposition: "REJECTED",
      rejectionCode: error instanceof TervoryParseError ? error.code : "UNEXPECTED_RECORD_ERROR",
    };
  }
}

export async function createTervorySourceFile(
  db: D1Database,
  objectStore: TervoryObjectStore,
  owner: TervoryOwner,
  metadata: SourceMetadata,
  bytes: Uint8Array,
) {
  const sha256 = await tervorySha256Hex(bytes);
  const scopeCode = metadata.datasetKind === "ATF_FFL_COMPLETE" ? "US" : metadata.stateCode;
  if (!scopeCode) {
    throw new TervoryHttpError(400, "TERVORY_STATE_REQUIRED", "A state source requires its two-letter state code.");
  }
  const mediaType = metadata.mediaType.toLowerCase().split(";", 1)[0].trim();
  if (!SUPPORTED_MEDIA_TYPES.has(mediaType)) {
    throw new TervoryHttpError(415, "TERVORY_SOURCE_TYPE_UNSUPPORTED", "Use the original ATF CSV or text file.");
  }
  const filename = safeTervoryFilename(metadata.originalFilename);
  const existing = await db.prepare(`
    SELECT sf.id, sf.status, sf.sha256, sf.source_period AS sourcePeriod,
      sf.scope_code AS scopeCode, sf.object_key AS objectKey,
      sf.byte_size AS byteSize, j.id AS jobId, j.status AS jobStatus
    FROM tervory_source_files sf
    JOIN tervory_processing_jobs j ON j.source_file_id = sf.id
    WHERE sf.dataset_kind = ? AND sf.source_period = ? AND sf.scope_code = ? AND sf.sha256 = ?
    LIMIT 1
  `).bind(metadata.datasetKind, metadata.sourcePeriod, scopeCode, sha256).first<{
    id: string;
    status: string;
    sha256: string;
    sourcePeriod: string;
    scopeCode: string;
    objectKey: string;
    byteSize: number;
    jobId: string;
    jobStatus: string;
  }>();
  if (existing) {
    if (existing.byteSize !== bytes.byteLength) {
      throw new TervoryHttpError(409, "TERVORY_SOURCE_LEDGER_CONFLICT", "The uploaded bytes do not match the existing source ledger.");
    }
    const preserved = await objectStore.head(existing.objectKey);
    if (preserved && preserved.size !== existing.byteSize) {
      throw new TervoryHttpError(409, "TERVORY_OBJECT_CONFLICT", "The immutable source key contains bytes that do not match its source ledger.");
    }
    if (!preserved) {
      await objectStore.put(existing.objectKey, bytes, {
        httpMetadata: { contentType: mediaType },
        customMetadata: {
          authority: "ATF",
          datasetKind: metadata.datasetKind,
          sourcePeriod: metadata.sourcePeriod,
          scopeCode,
          sha256,
        },
      });
      const repaired = await objectStore.head(existing.objectKey);
      if (!repaired || repaired.size !== existing.byteSize) {
        throw new TervoryHttpError(503, "TERVORY_OBJECT_NOT_DURABLE", "The original source file could not be restored from the exact uploaded bytes.");
      }
    }
    return { sourceFile: existing, disposition: "EXISTING" as const };
  }

  const objectKey = `tervory/atf/${metadata.sourcePeriod}/${scopeCode.toLowerCase()}/${sha256}/${filename}`;
  const stored = await objectStore.head(objectKey);
  if (stored && stored.size !== bytes.byteLength) {
    throw new TervoryHttpError(409, "TERVORY_OBJECT_CONFLICT", "The immutable source key already contains different bytes.");
  }
  if (!stored) {
    await objectStore.put(objectKey, bytes, {
      httpMetadata: { contentType: mediaType },
      customMetadata: {
        authority: "ATF",
        datasetKind: metadata.datasetKind,
        sourcePeriod: metadata.sourcePeriod,
        scopeCode,
        sha256,
      },
    });
  }
  const durable = await objectStore.head(objectKey);
  if (!durable || durable.size !== bytes.byteLength) {
    throw new TervoryHttpError(503, "TERVORY_OBJECT_NOT_DURABLE", "The original source file could not be verified after storage.");
  }

  const sourceFileId = crypto.randomUUID();
  const evidenceId = crypto.randomUUID();
  const jobId = crypto.randomUUID();
  const jobEventId = crypto.randomUUID();
  const now = epochSeconds();
  const eventEvidenceSha256 = await tervorySha256Hex(JSON.stringify({
    jobId,
    sourceFileId,
    eventType: "CREATED",
    cursorRecord: 0,
    sourceSha256: sha256,
  }));
  try {
    await db.batch([
      db.prepare(`
      INSERT INTO tervory_source_files (
        id, authority, dataset_kind, source_period, scope_code, state_code,
        source_url, original_filename, media_type, object_key, sha256,
        byte_size, status, received_by_user_id, received_at
      ) VALUES (?, 'ATF', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RECEIVED', ?, ?)
    `).bind(
      sourceFileId,
      metadata.datasetKind,
      metadata.sourcePeriod,
      scopeCode,
      metadata.datasetKind === "ATF_FFL_STATE" ? metadata.stateCode : null,
      metadata.sourceUrl,
      filename,
      mediaType,
      objectKey,
      sha256,
      bytes.byteLength,
      owner.id,
      now,
    ),
      db.prepare(`
      INSERT INTO tervory_source_evidence (
        id, source_file_id, evidence_kind, locator, sha256, detail_json,
        recorded_by_user_id, recorded_at
      ) VALUES (?, ?, 'SOURCE_FILE', ?, ?, ?, ?, ?)
    `).bind(
      evidenceId,
      sourceFileId,
      metadata.sourceUrl,
      sha256,
      JSON.stringify({ objectKey, filename, byteSize: bytes.byteLength, mediaType }),
      owner.id,
      now,
    ),
      db.prepare(`
      INSERT INTO tervory_processing_jobs (
        id, source_file_id, job_type, status, created_by_user_id,
        created_at, updated_at
      ) VALUES (?, ?, 'ATF_INGEST', 'PENDING', ?, ?, ?)
    `).bind(jobId, sourceFileId, owner.id, now, now),
      db.prepare(`
      INSERT INTO tervory_job_events (
        id, job_id, event_type, cursor_record, accepted_records,
        rejected_records, duplicate_records, evidence_sha256,
        detail_json, actor_user_id, occurred_at
      ) VALUES (?, ?, 'CREATED', 0, 0, 0, 0, ?, ?, ?, ?)
    `).bind(
      jobEventId,
      jobId,
      eventEvidenceSha256,
      JSON.stringify({ sourceFileId, sourceSha256: sha256 }),
      owner.id,
      now,
      ),
    ]);
  } catch (error) {
    const raced = await db.prepare(`
      SELECT sf.id, sf.status, sf.sha256, sf.source_period AS sourcePeriod,
        sf.scope_code AS scopeCode, sf.object_key AS objectKey,
        sf.byte_size AS byteSize, j.id AS jobId, j.status AS jobStatus
      FROM tervory_source_files sf
      JOIN tervory_processing_jobs j ON j.source_file_id = sf.id
      WHERE sf.dataset_kind = ? AND sf.source_period = ? AND sf.scope_code = ? AND sf.sha256 = ?
      LIMIT 1
    `).bind(metadata.datasetKind, metadata.sourcePeriod, scopeCode, sha256).first();
    if (raced) return { sourceFile: raced, disposition: "EXISTING" as const };
    throw error;
  }
  return {
    disposition: "CREATED" as const,
    sourceFile: {
      id: sourceFileId,
      status: "RECEIVED",
      sha256,
      sourcePeriod: metadata.sourcePeriod,
      scopeCode,
      jobId,
      jobStatus: "PENDING",
    },
  };
}

async function markFailed(
  db: D1Database,
  job: JobRow,
  source: SourceRow,
  owner: TervoryOwner,
  code: string,
  leaseToken: string,
  now: number,
): Promise<void> {
  const evidenceSha256 = await tervorySha256Hex(JSON.stringify({ jobId: job.id, sourceFileId: source.id, code, cursorRecord: job.cursorRecord }));
  await commitWithLease(db, job, leaseToken, now, [
    db.prepare(`
      UPDATE tervory_processing_jobs
      SET status = 'FAILED', lease_token = NULL, lease_expires_at = NULL,
        last_error_code = ?, updated_at = ?, completed_at = ?, next_attempt_at = 0
      WHERE id = ? AND lease_token = ?
    `).bind(code, now, now, job.id, leaseToken),
    db.prepare(`
      UPDATE tervory_source_files
      SET status = 'REJECTED', error_code = ?, finalized_at = ?
      WHERE id = ?
    `).bind(code, now, source.id),
    db.prepare(`
      INSERT INTO tervory_job_events (
        id, job_id, event_type, cursor_record, accepted_records,
        rejected_records, duplicate_records, evidence_sha256,
        detail_json, actor_user_id, occurred_at
      ) VALUES (?, ?, 'FAILED', ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      job.id,
      job.cursorRecord,
      job.acceptedRecords,
      job.rejectedRecords,
      job.duplicateRecords,
      evidenceSha256,
      JSON.stringify({ code }),
      owner.id,
      now,
    ),
  ]);
}

export async function processTervorySourceJob(
  db: D1Database,
  objectStore: TervoryObjectStore,
  owner: TervoryOwner,
  jobId: string,
  options: ProcessingOptions = {},
) {
  const policy = processingPolicy(options);
  const initial = await db.prepare(`
    SELECT j.id, j.source_file_id AS sourceFileId, j.status,
      j.cursor_record AS cursorRecord, j.total_records AS totalRecords,
      j.accepted_records AS acceptedRecords, j.rejected_records AS rejectedRecords,
      j.duplicate_records AS duplicateRecords, j.warning_records AS warningRecords,
      j.batch_attempts AS batchAttempts, j.total_attempts AS totalAttempts, j.next_attempt_at AS nextAttemptAt,
      sf.id AS sourceId, sf.dataset_kind AS datasetKind,
      sf.source_period AS sourcePeriod, sf.scope_code AS scopeCode,
      sf.state_code AS stateCode, sf.source_url AS sourceUrl,
      sf.original_filename AS originalFilename, sf.media_type AS mediaType,
      sf.object_key AS objectKey, sf.sha256, sf.byte_size AS byteSize,
      sf.status AS sourceStatus
    FROM tervory_processing_jobs j
    JOIN tervory_source_files sf ON sf.id = j.source_file_id
    WHERE j.id = ? AND j.job_type = 'ATF_INGEST'
    LIMIT 1
  `).bind(jobId).first<JobRow & {
    sourceId: string;
    datasetKind: TervoryDatasetKind;
    sourcePeriod: string;
    scopeCode: string;
    stateCode: string | null;
    sourceUrl: string;
    originalFilename: string;
    mediaType: string;
    objectKey: string;
    sha256: string;
    byteSize: number;
    sourceStatus: string;
  }>();
  if (!initial) throw new TervoryHttpError(404, "TERVORY_JOB_NOT_FOUND", "The Tervory processing job was not found.");
  if (["SUCCEEDED", "REVIEW_REQUIRED", "FAILED"].includes(initial.status)) {
    return { job: initial, disposition: "TERMINAL" as const };
  }

  const source: SourceRow = {
    id: initial.sourceId,
    datasetKind: initial.datasetKind,
    sourcePeriod: initial.sourcePeriod,
    scopeCode: initial.scopeCode,
    stateCode: initial.stateCode,
    sourceUrl: initial.sourceUrl,
    originalFilename: initial.originalFilename,
    mediaType: initial.mediaType,
    objectKey: initial.objectKey,
    sha256: initial.sha256,
    byteSize: initial.byteSize,
    status: initial.sourceStatus,
  };
  const leaseToken = crypto.randomUUID();
  const now = checkedNow(policy.now);
  if (initial.nextAttemptAt > now) return {job: initial, disposition: "DEFERRED" as const};
  const exhausted = initial.batchAttempts >= policy.maxAttempts;
  const claim = await db.prepare(`
    UPDATE tervory_processing_jobs
    SET status = 'RUNNING', lease_token = ?, lease_expires_at = ?, updated_at = ?,
      batch_attempts = batch_attempts + ?, total_attempts = total_attempts + ?
    WHERE id = ? AND status in ('PENDING', 'RUNNING')
      AND (lease_expires_at is null or lease_expires_at <= ?)
      AND next_attempt_at <= ? AND cursor_record = ? AND batch_attempts = ?
  `).bind(leaseToken, now + policy.leaseSeconds, now, exhausted ? 0 : 1, exhausted ? 0 : 1,
    jobId, now, now, initial.cursorRecord, initial.batchAttempts).run();
  if (!claim.meta.changes) {
    throw new TervoryHttpError(409, "TERVORY_JOB_BUSY", "This source file is already being processed.");
  }
  const job: JobRow = { ...initial, status: "RUNNING",
    batchAttempts: initial.batchAttempts + (exhausted ? 0 : 1),
    totalAttempts: initial.totalAttempts + (exhausted ? 0 : 1),
  };
  if (exhausted) {
    await markFailed(db,job,source,owner,"TERVORY_RETRY_EXHAUSTED",leaseToken,checkedNow(policy.now));
    return {disposition:"TERMINAL" as const,job:{...job,status:"FAILED",lastErrorCode:"TERVORY_RETRY_EXHAUSTED"}};
  }

  try {
    const stored = await objectStore.get(source.objectKey);
    if (!stored || stored.size !== source.byteSize) {
      throw new TervoryHttpError(503, "TERVORY_SOURCE_OBJECT_MISSING", "The preserved original source file is unavailable.");
    }
    const bytes = new Uint8Array(await stored.arrayBuffer());
    if (await tervorySha256Hex(bytes) !== source.sha256) {
      throw new TervoryHttpError(409, "TERVORY_SOURCE_HASH_MISMATCH", "The preserved source file no longer matches its recorded evidence hash.");
    }
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new TervoryHttpError(400, "TERVORY_SOURCE_ENCODING", "The ATF source must be valid UTF-8 text.");
    } finally {
      bytes.fill(0);
    }
    const document = parseTervoryDelimitedBatch(text, job.cursorRecord, TERVORY_PROCESSING_BATCH_SIZE);
    validateTervoryAtfFflHeaders(document.headers);
    const totalRecords = document.totalRecords;
    if (job.cursorRecord > totalRecords) {
      throw new TervoryHttpError(409, "TERVORY_CURSOR_INVALID", "The processing cursor is beyond the source record count.");
    }
    const end = Math.min(job.cursorRecord + document.records.length, totalRecords);
    const selected = document.records;
    const prepared = await Promise.all(selected.map((record) => prepareAcceptedRecord(
      record.recordNumber,
      record.raw,
      record.values,
      source.datasetKind === "ATF_FFL_STATE" ? source.stateCode : null,
    )));
    const candidateLicenseIds = [...new Set(prepared.flatMap((record) => record.licenseId ? [record.licenseId] : []))];
    const alreadyObserved = new Set<string>();
    if (candidateLicenseIds.length > 0) {
      const result = await db.prepare(`
        SELECT license_id AS licenseId
        FROM tervory_license_observations
        WHERE source_file_id = ?
          AND license_id IN (SELECT CAST(value AS TEXT) FROM json_each(?))
      `).bind(source.id, JSON.stringify(candidateLicenseIds)).all<{ licenseId: string }>();
      for (const row of result.results) alreadyObserved.add(row.licenseId);
    }
    const seenThisBatch = new Set<string>();
    for (const record of prepared) {
      if (record.disposition !== "ACCEPTED" || !record.licenseId) continue;
      if (alreadyObserved.has(record.licenseId) || seenThisBatch.has(record.licenseId)) {
        record.disposition = "DUPLICATE";
        record.rejectionCode = "DUPLICATE_LICENSE_IN_SOURCE";
      } else {
        seenThisBatch.add(record.licenseId);
      }
    }

    const statements: D1PreparedStatement[] = [];
    const batchNow = checkedNow(policy.now);
    for (const record of prepared) {
      const sourceRecordId = `${source.id}:${record.recordNumber}`;
      if (record.disposition === "REJECTED" || !record.license || !record.licenseId
        || !record.organizationId || !record.organizationSha256 || !record.locationId
        || !record.locationSha256 || !record.canonicalSha256 || !record.normalizedJson) {
        statements.push(db.prepare(`
          INSERT OR IGNORE INTO tervory_source_records (
            id, source_file_id, record_number, raw_sha256, disposition,
            rejection_code, warning_json, recorded_at
          ) VALUES (?, ?, ?, ?, 'REJECTED', ?, '[]', ?)
        `).bind(sourceRecordId, source.id, record.recordNumber, record.rawSha256, record.rejectionCode ?? "INVALID_RECORD", batchNow));
        continue;
      }
      const license = record.license;
      if (record.disposition === "DUPLICATE") {
        statements.push(db.prepare(`
          INSERT OR IGNORE INTO tervory_source_records (
            id, source_file_id, record_number, license_id, raw_sha256,
            canonical_sha256, disposition, rejection_code, warning_json,
            normalized_json, recorded_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'DUPLICATE', 'DUPLICATE_LICENSE_IN_SOURCE', ?, ?, ?)
        `).bind(
          sourceRecordId,
          source.id,
          record.recordNumber,
          record.licenseId,
          record.rawSha256,
          record.canonicalSha256,
          JSON.stringify(license.warnings),
          record.normalizedJson,
          batchNow,
        ));
        continue;
      }
      const normalizedName = [license.licenseName, license.businessName].filter(Boolean).join("|").toUpperCase();
      statements.push(
        db.prepare(`
          INSERT INTO tervory_organizations (
            id, source_identity_sha256, license_name, business_name,
            normalized_name, first_seen_period, last_seen_period, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            last_seen_period = CASE WHEN excluded.last_seen_period > tervory_organizations.last_seen_period THEN excluded.last_seen_period ELSE tervory_organizations.last_seen_period END,
            updated_at = CASE WHEN excluded.last_seen_period > tervory_organizations.last_seen_period THEN excluded.updated_at ELSE tervory_organizations.updated_at END
        `).bind(
          record.organizationId,
          record.organizationSha256,
          license.licenseName,
          license.businessName,
          normalizedName,
          source.sourcePeriod,
          source.sourcePeriod,
          batchNow,
          batchNow,
        ),
        db.prepare(`
          INSERT INTO tervory_locations (
            id, address_sha256, premise_street, premise_city, premise_state,
            premise_zip, mailing_street, mailing_city, mailing_state, mailing_zip,
            first_seen_period, last_seen_period, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            last_seen_period = CASE WHEN excluded.last_seen_period > tervory_locations.last_seen_period THEN excluded.last_seen_period ELSE tervory_locations.last_seen_period END,
            updated_at = CASE WHEN excluded.last_seen_period > tervory_locations.last_seen_period THEN excluded.updated_at ELSE tervory_locations.updated_at END
        `).bind(
          record.locationId,
          record.locationSha256,
          license.premiseStreet,
          license.premiseCity,
          license.premiseState,
          license.premiseZip,
          license.mailingStreet,
          license.mailingCity,
          license.mailingState,
          license.mailingZip,
          source.sourcePeriod,
          source.sourcePeriod,
          batchNow,
          batchNow,
        ),
        db.prepare(`
          INSERT INTO tervory_licenses (
            id, license_number, region, district, county_code, license_type,
            expiration_code, sequence_number, organization_id, location_id,
            status, first_seen_period, last_seen_period, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            license_number = CASE WHEN excluded.last_seen_period >= tervory_licenses.last_seen_period THEN excluded.license_number ELSE tervory_licenses.license_number END,
            organization_id = CASE WHEN excluded.last_seen_period >= tervory_licenses.last_seen_period THEN excluded.organization_id ELSE tervory_licenses.organization_id END,
            location_id = CASE WHEN excluded.last_seen_period >= tervory_licenses.last_seen_period THEN excluded.location_id ELSE tervory_licenses.location_id END,
            license_type = CASE WHEN excluded.last_seen_period >= tervory_licenses.last_seen_period THEN excluded.license_type ELSE tervory_licenses.license_type END,
            expiration_code = CASE WHEN excluded.last_seen_period >= tervory_licenses.last_seen_period THEN excluded.expiration_code ELSE tervory_licenses.expiration_code END,
            status = CASE WHEN excluded.last_seen_period >= tervory_licenses.last_seen_period THEN 'ACTIVE' ELSE tervory_licenses.status END,
            last_seen_period = CASE WHEN excluded.last_seen_period > tervory_licenses.last_seen_period THEN excluded.last_seen_period ELSE tervory_licenses.last_seen_period END,
            updated_at = CASE WHEN excluded.last_seen_period >= tervory_licenses.last_seen_period THEN excluded.updated_at ELSE tervory_licenses.updated_at END
        `).bind(
          record.licenseId,
          license.licenseNumber,
          license.region,
          license.district,
          license.countyCode,
          license.licenseType,
          license.expirationCode,
          license.sequenceNumber,
          record.organizationId,
          record.locationId,
          source.sourcePeriod,
          source.sourcePeriod,
          batchNow,
          batchNow,
        ),
        db.prepare(`
          INSERT INTO tervory_source_records (
            id, source_file_id, record_number, license_id, raw_sha256,
            canonical_sha256, disposition, rejection_code, warning_json,
            normalized_json, recorded_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'ACCEPTED', NULL, ?, ?, ?)
        `).bind(
          sourceRecordId,
          source.id,
          record.recordNumber,
          record.licenseId,
          record.rawSha256,
          record.canonicalSha256,
          JSON.stringify(license.warnings),
          record.normalizedJson,
          batchNow,
        ),
        db.prepare(`
          INSERT INTO tervory_license_observations (
            id, source_record_id, source_file_id, license_id, license_number, organization_id,
            location_id, source_period, scope_code, state_code, license_type,
            canonical_sha256, identity_json, observed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          crypto.randomUUID(),
          sourceRecordId,
          source.id,
          record.licenseId,
          license.licenseNumber,
          record.organizationId,
          record.locationId,
          source.sourcePeriod,
          source.scopeCode,
          license.premiseState,
          license.licenseType,
          record.canonicalSha256,
          record.normalizedJson,
          batchNow,
        ),
      );
    }

    const batchAccepted = prepared.filter((record) => record.disposition === "ACCEPTED").length;
    const batchRejected = prepared.filter((record) => record.disposition === "REJECTED").length;
    const batchDuplicate = prepared.filter((record) => record.disposition === "DUPLICATE").length;
    const batchWarnings = prepared.filter((record) => (record.license?.warnings.length ?? 0) > 0).length;
    const acceptedRecords = job.acceptedRecords + batchAccepted;
    const rejectedRecords = job.rejectedRecords + batchRejected;
    const duplicateRecords = job.duplicateRecords + batchDuplicate;
    const warningRecords = job.warningRecords + batchWarnings;
    const complete = end === totalRecords;
    const terminalStatus = complete
      ? rejectedRecords + duplicateRecords === 0 ? "SUCCEEDED" : "REVIEW_REQUIRED"
      : "RUNNING";
    const sourceStatus = complete
      ? terminalStatus === "SUCCEEDED" ? "INGESTED" : "REJECTED"
      : "PROCESSING";
    const summary = {
      sourceFileId: source.id,
      jobId: job.id,
      cursorRecord: end,
      totalRecords,
      acceptedRecords,
      rejectedRecords,
      duplicateRecords,
      warningRecords,
      status: terminalStatus,
    };
    const eventEvidenceSha256 = await tervorySha256Hex(JSON.stringify(summary));
    statements.push(
      db.prepare(`
        UPDATE tervory_processing_jobs
        SET status = ?, cursor_record = ?, total_records = ?, accepted_records = ?,
          rejected_records = ?, duplicate_records = ?, warning_records = ?,
          lease_token = NULL, lease_expires_at = NULL, last_error_code = NULL,
          batch_attempts = 0, next_attempt_at = 0,
          updated_at = ?, completed_at = ?
        WHERE id = ? AND lease_token = ?
      `).bind(
        terminalStatus,
        end,
        totalRecords,
        acceptedRecords,
        rejectedRecords,
        duplicateRecords,
        warningRecords,
        batchNow,
        complete ? batchNow : null,
        job.id,
        leaseToken,
      ),
      db.prepare(`
        UPDATE tervory_source_files
        SET status = ?, total_records = ?, accepted_records = ?, rejected_records = ?,
          duplicate_records = ?, warning_records = ?, header_json = ?, error_code = ?,
          finalized_at = ?
        WHERE id = ?
      `).bind(
        sourceStatus,
        totalRecords,
        acceptedRecords,
        rejectedRecords,
        duplicateRecords,
        warningRecords,
        JSON.stringify(document.headers),
        terminalStatus === "REVIEW_REQUIRED" ? "SOURCE_RECORD_EXCEPTIONS" : null,
        complete ? batchNow : null,
        source.id,
      ),
      db.prepare(`
        INSERT INTO tervory_job_events (
          id, job_id, event_type, cursor_record, accepted_records,
          rejected_records, duplicate_records, evidence_sha256,
          detail_json, actor_user_id, occurred_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        crypto.randomUUID(),
        job.id,
        complete ? terminalStatus : "BATCH_COMMITTED",
        end,
        acceptedRecords,
        rejectedRecords,
        duplicateRecords,
        eventEvidenceSha256,
        JSON.stringify({ totalRecords, warningRecords }),
        owner.id,
        batchNow,
      ),
    );
    if (job.cursorRecord === 0) {
      statements.push(db.prepare(`
        INSERT OR IGNORE INTO tervory_source_evidence (
          id, source_file_id, evidence_kind, locator, sha256, detail_json,
          recorded_by_user_id, recorded_at
        ) VALUES (?, ?, 'HEADER', ?, ?, ?, ?, ?)
      `).bind(
        crypto.randomUUID(),
        source.id,
        `${source.sourceUrl}#header`,
        await tervorySha256Hex(JSON.stringify(document.headers)),
        JSON.stringify({ headers: document.headers, delimiter: document.delimiter }),
        owner.id,
        batchNow,
      ));
    }
    if (complete) {
      statements.push(db.prepare(`
        INSERT OR IGNORE INTO tervory_source_evidence (
          id, source_file_id, evidence_kind, locator, sha256, detail_json,
          recorded_by_user_id, recorded_at
        ) VALUES (?, ?, 'INGESTION_SUMMARY', ?, ?, ?, ?, ?)
      `).bind(
        crypto.randomUUID(),
        source.id,
        `${source.sourceUrl}#ingestion-summary`,
        eventEvidenceSha256,
        JSON.stringify(summary),
        owner.id,
        batchNow,
      ));
    }
    await commitWithLease(db, job, leaseToken, checkedNow(policy.now), statements);
    return { disposition: complete ? "COMPLETED" as const : "BATCH_COMMITTED" as const, job: summary };
  } catch (error) {
    if (isLeaseLost(error)) throw error;
    const code = error instanceof TervoryHttpError
      ? error.code
      : error instanceof TervoryParseError
        ? error.code
        : "TERVORY_PROCESSING_FAILED";
    const failedAt = checkedNow(policy.now);
    if (isRetryableProcessingError(error) && job.batchAttempts < policy.maxAttempts) {
      const nextAttemptAt = failedAt + retryDelay(job.batchAttempts,policy.retryBaseSeconds,policy.retryMaxSeconds);
      await commitWithLease(db,job,leaseToken,failedAt,[
        db.prepare(`
          UPDATE tervory_processing_jobs SET lease_token=NULL, lease_expires_at=NULL,
            next_attempt_at=?, last_error_code=?, updated_at=? WHERE id=? AND lease_token=?
        `).bind(nextAttemptAt,code,failedAt,job.id,leaseToken),
        db.prepare(`
          INSERT INTO tervory_worker_events(id,job_id,event_type,attempt_number,cursor_record,error_code,next_attempt_at,occurred_at)
          VALUES(?,?,'RETRY_SCHEDULED',?,?,?,?,?)
        `).bind(crypto.randomUUID(),job.id,job.totalAttempts,job.cursorRecord,code,nextAttemptAt,failedAt),
      ]);
      return {disposition:"RETRY_SCHEDULED" as const,job:{...job,nextAttemptAt,lastErrorCode:code}};
    }
    const failureCode = isRetryableProcessingError(error) ? "TERVORY_RETRY_EXHAUSTED" : code;
    await markFailed(db, job, source, owner, failureCode, leaseToken, failedAt);
    if (error instanceof TervoryHttpError) throw error;
    if (error instanceof TervoryParseError) {
      throw new TervoryHttpError(400, error.code, error.message);
    }
    throw error;
  }
}

export async function readTervorySourceObject(
  db: D1Database,
  objectStore: TervoryObjectStore,
  sourceFileId: string,
) {
  const source = await db.prepare(`
    SELECT original_filename AS originalFilename, media_type AS mediaType,
      object_key AS objectKey, sha256, byte_size AS byteSize
    FROM tervory_source_files WHERE id = ? LIMIT 1
  `).bind(sourceFileId).first<{
    originalFilename: string;
    mediaType: string;
    objectKey: string;
    sha256: string;
    byteSize: number;
  }>();
  if (!source) throw new TervoryHttpError(404, "TERVORY_SOURCE_NOT_FOUND", "The Tervory source file was not found.");
  const object = await objectStore.get(source.objectKey);
  if (!object || object.size !== source.byteSize) {
    throw new TervoryHttpError(503, "TERVORY_SOURCE_OBJECT_MISSING", "The preserved original source file is unavailable.");
  }
  const buffer = await object.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (await tervorySha256Hex(bytes) !== source.sha256) {
    bytes.fill(0);
    throw new TervoryHttpError(409, "TERVORY_SOURCE_HASH_MISMATCH", "The preserved original no longer matches its evidence hash.");
  }
  return { source, buffer };
}
