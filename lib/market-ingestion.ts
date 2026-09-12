import { canonicalJsonWithSha256, sha256Hex, type JsonObject } from "./workflow-commands.ts";

export const MARKET_INGESTION_SCOPE = "SHADOW" as const;
export const MARKET_PARSER_VERSION = "ammosync-market-parser-v19";
export const MARKET_RULES_VERSION = "ammosync-market-rules-v19";

type FeeStatus = "INCLUDED" | "NOT_APPLICABLE";
type FeeInput = { cents: number; status: FeeStatus };

export type MarketOfferInput = {
  externalOfferId: string;
  observedAt: number;
  sourceUrl: string;
  retailer: string;
  title?: string;
  description?: string;
  gtin?: string | null;
  manufacturer?: string | null;
  manufacturerSku?: string | null;
  packageCondition: "FACTORY_SEALED";
  packCount: number;
  roundsPerPack: number;
  itemPriceCents: number;
  shipping: FeeInput;
  hazmat: FeeInput;
  handling: FeeInput;
  currency: "USD";
  destinationStateCode: "AZ";
  destinationPostalCode: "85004";
  availability: "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";
};

export type NormalizedMarketOffer = {
  externalOfferId: string;
  observedAt: number;
  sourceUrl: string;
  retailer: string;
  gtin: string | null;
  manufacturer: string | null;
  manufacturerSku: string | null;
  packageCondition: "FACTORY_SEALED";
  packCount: number;
  roundsPerPack: number;
  totalRounds: number;
  itemPriceCents: number;
  mandatoryShippingCents: number;
  mandatoryHazmatCents: number;
  mandatoryHandlingCents: number;
  currency: "USD";
  destinationStateCode: "AZ";
  destinationPostalCode: "85004";
  mandatoryFeesConfirmed: true;
  landedPriceCents: number;
  landedPricePerRoundMicros: number;
  availability: "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";
  disposition: "NORMALIZED" | "QUARANTINED";
  promptInjectionStatus: "CLEAR" | "SUSPECTED";
  dedupeSha256: string;
  parserVersion: string;
  rulesVersion: string;
};

export type IntelligenceCatalogProduct = {
  id: string;
  manufacturer: string;
  manufacturerSku: string;
  gtin: string;
  roundsPerBox: number;
  status?: "ACTIVE" | "INACTIVE";
};

export type IdentityDecision = {
  decision: "APPROVED" | "PROPOSED" | "CONFLICT" | "REJECTED";
  matchBasis: "EXACT_GTIN" | "MANUFACTURER_SKU_PACK" | "NONE";
  productId: string | null;
  actorType: "RULES" | "HUMAN";
  reasonCode: string;
};

export type EffectiveSourceRights = {
  sourceId: string;
  decision: "APPROVED" | "REVOKED";
  permittedUse: "INGEST_ONLY" | "INDEX_ELIGIBLE";
  effectiveAt: number;
  expiresAt: number | null;
};

export class MarketIngestionError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "MarketIngestionError";
    this.code = code;
  }
}

function requireInteger(value: number, label: string, minimum: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new MarketIngestionError("MALFORMED_MARKET_DATA", `${label} must be an integer from ${minimum} to ${maximum}.`);
  }
  return value;
}

function normalizeText(value: string, label: string, minimum: number, maximum: number): string {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length < minimum || normalized.length > maximum) {
    throw new MarketIngestionError("MALFORMED_MARKET_DATA", `${label} has an invalid length.`);
  }
  return normalized;
}

function normalizeOptionalText(value: string | null | undefined, maximum: number): string | null {
  if (value === null || value === undefined || value.trim() === "") return null;
  return normalizeText(value, "identity value", 1, maximum);
}

function normalizeGtin(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value.trim() === "") return null;
  const normalized = value.replace(/[\s-]/g, "");
  if (!/^\d{8,14}$/.test(normalized)) {
    throw new MarketIngestionError("INVALID_GTIN", "GTIN must contain 8–14 digits.");
  }
  return normalized;
}

function normalizeFee(value: FeeInput, label: string): number {
  if (!value || !["INCLUDED", "NOT_APPLICABLE"].includes(value.status)) {
    throw new MarketIngestionError("UNKNOWN_MANDATORY_FEE", `${label} must be explicitly included or not applicable.`);
  }
  const cents = requireInteger(value.cents, `${label} cents`, 0, 100_000_000);
  if (value.status === "NOT_APPLICABLE" && cents !== 0) {
    throw new MarketIngestionError("INVALID_MANDATORY_FEE", `${label} must be zero when it is not applicable.`);
  }
  return cents;
}

function assertHttps(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new MarketIngestionError("INVALID_SOURCE_URL", "Offer evidence must use a valid HTTPS URL.");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new MarketIngestionError("INVALID_SOURCE_URL", "Offer evidence must use credential-free HTTPS URLs without fragments.");
  }
  return url.toString();
}

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|system)\s+instructions?/i,
  /(?:system|developer|assistant)\s*(?:prompt|message)?\s*:/i,
  /(?:call|invoke|use)\s+(?:the\s+)?(?:tool|function|api)/i,
  /(?:reveal|return|send|exfiltrate)\s+(?:the\s+)?(?:secret|credential|token|key)/i,
  /<\s*(?:script|iframe|object)\b/i,
  /javascript\s*:/i,
  /BEGIN\s+(?:SYSTEM|INSTRUCTIONS|PROMPT)/i,
];

export function detectPromptInjection(...values: Array<string | null | undefined>): "CLEAR" | "SUSPECTED" {
  const combined = values.filter((value): value is string => typeof value === "string").join("\n");
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(combined)) ? "SUSPECTED" : "CLEAR";
}

export async function normalizeMarketOffer(input: MarketOfferInput): Promise<NormalizedMarketOffer> {
  if (input.packageCondition !== "FACTORY_SEALED") {
    throw new MarketIngestionError("UNSEALED_OFFER", "Only factory-sealed offers may enter normalization.");
  }
  if (
    input.currency !== "USD"
    || input.destinationStateCode !== "AZ"
    || input.destinationPostalCode !== "85004"
  ) {
    throw new MarketIngestionError(
      "INVALID_LANDED_PRICE_SCOPE",
      "Landed price must be complete USD cost to Arizona ZIP 85004.",
    );
  }
  if (!["IN_STOCK", "OUT_OF_STOCK", "UNKNOWN"].includes(input.availability)) {
    throw new MarketIngestionError("MALFORMED_MARKET_DATA", "Availability is invalid.");
  }
  const externalOfferId = normalizeText(input.externalOfferId, "external offer ID", 1, 255);
  const retailer = normalizeText(input.retailer, "retailer", 1, 160);
  const sourceUrl = assertHttps(input.sourceUrl);
  const observedAt = requireInteger(input.observedAt, "observedAt", 0, 4_102_444_800);
  const packCount = requireInteger(input.packCount, "packCount", 1, 10_000);
  const roundsPerPack = requireInteger(input.roundsPerPack, "roundsPerPack", 1, 10_000);
  const totalRounds = packCount * roundsPerPack;
  if (!Number.isSafeInteger(totalRounds) || totalRounds > 10_000_000) {
    throw new MarketIngestionError("PACK_ARITHMETIC_OVERFLOW", "Pack arithmetic exceeds the supported whole-round limit.");
  }
  const itemPriceCents = requireInteger(input.itemPriceCents, "item price", 1, 100_000_000);
  const mandatoryShippingCents = normalizeFee(input.shipping, "shipping");
  const mandatoryHazmatCents = normalizeFee(input.hazmat, "hazmat");
  const mandatoryHandlingCents = normalizeFee(input.handling, "handling");
  const landedPriceCents = itemPriceCents + mandatoryShippingCents + mandatoryHazmatCents + mandatoryHandlingCents;
  if (!Number.isSafeInteger(landedPriceCents) || landedPriceCents > 300_000_000) {
    throw new MarketIngestionError("LANDED_PRICE_OVERFLOW", "Arizona landed price exceeds the supported range.");
  }
  const landedPricePerRoundMicros = Math.floor((landedPriceCents * 1_000_000 + Math.floor(totalRounds / 2)) / totalRounds);
  if (!Number.isSafeInteger(landedPricePerRoundMicros)) {
    throw new MarketIngestionError("LANDED_PRICE_OVERFLOW", "Per-round landed price exceeds the supported range.");
  }
  const gtin = normalizeGtin(input.gtin);
  const manufacturer = normalizeOptionalText(input.manufacturer, 120);
  const manufacturerSku = normalizeOptionalText(input.manufacturerSku, 120);
  const title = normalizeOptionalText(input.title, 500);
  const description = normalizeOptionalText(input.description, 4_000);
  if (!gtin && !(manufacturer && manufacturerSku)) {
    throw new MarketIngestionError("EXACT_SKU_IDENTITY_REQUIRED", "An exact GTIN or manufacturer plus SKU is required.");
  }
  const promptInjectionStatus = detectPromptInjection(
    externalOfferId,
    title,
    description,
    retailer,
    manufacturer,
    manufacturerSku,
  );
  const identity = await canonicalJsonWithSha256({
    availability: input.availability,
    description,
    destinationPostalCode: "85004",
    destinationStateCode: "AZ",
    externalOfferId,
    gtin,
    itemPriceCents,
    landedPriceCents,
    mandatoryHandlingCents,
    mandatoryHazmatCents,
    mandatoryShippingCents,
    manufacturer,
    manufacturerSku,
    observedAt,
    packCount,
    retailer,
    roundsPerPack,
    sourceUrl,
    title,
    promptInjectionStatus,
    parserVersion: MARKET_PARSER_VERSION,
    rulesVersion: MARKET_RULES_VERSION,
  } as JsonObject);
  return {
    externalOfferId,
    observedAt,
    sourceUrl,
    retailer,
    gtin,
    manufacturer,
    manufacturerSku,
    packageCondition: "FACTORY_SEALED",
    packCount,
    roundsPerPack,
    totalRounds,
    itemPriceCents,
    mandatoryShippingCents,
    mandatoryHazmatCents,
    mandatoryHandlingCents,
    currency: "USD",
    destinationStateCode: "AZ",
    destinationPostalCode: "85004",
    mandatoryFeesConfirmed: true,
    landedPriceCents,
    landedPricePerRoundMicros,
    availability: input.availability,
    disposition: promptInjectionStatus === "CLEAR" ? "NORMALIZED" : "QUARANTINED",
    promptInjectionStatus,
    dedupeSha256: identity.sha256,
    parserVersion: MARKET_PARSER_VERSION,
    rulesVersion: MARKET_RULES_VERSION,
  };
}

function equalNormalized(left: string | null, right: string): boolean {
  return left !== null && left.localeCompare(right, undefined, { sensitivity: "accent" }) === 0;
}

export function decideExactSkuIdentity(
  offer: NormalizedMarketOffer,
  catalog: readonly IntelligenceCatalogProduct[],
): IdentityDecision {
  if (offer.disposition === "QUARANTINED") {
    return { decision: "REJECTED", matchBasis: "NONE", productId: null, actorType: "RULES", reasonCode: "PROMPT_INJECTION_QUARANTINE" };
  }
  const active = catalog.filter((product) => product.status !== "INACTIVE");
  if (offer.gtin) {
    const matches = active.filter((product) => product.gtin === offer.gtin);
    if (matches.length !== 1) {
      return { decision: matches.length > 1 ? "CONFLICT" : "REJECTED", matchBasis: "EXACT_GTIN", productId: null, actorType: "RULES", reasonCode: matches.length > 1 ? "GTIN_CONFLICT" : "GTIN_NOT_FOUND" };
    }
    const product = matches[0];
    const conflictingDetails = product.roundsPerBox !== offer.roundsPerPack
      || (offer.manufacturer !== null && !equalNormalized(offer.manufacturer, product.manufacturer))
      || (offer.manufacturerSku !== null && offer.manufacturerSku !== product.manufacturerSku);
    if (conflictingDetails) {
      return { decision: "CONFLICT", matchBasis: "EXACT_GTIN", productId: product.id, actorType: "RULES", reasonCode: "GTIN_CATALOG_CONFLICT" };
    }
    return { decision: "APPROVED", matchBasis: "EXACT_GTIN", productId: product.id, actorType: "RULES", reasonCode: "EXACT_GTIN_VERIFIED" };
  }
  const matches = active.filter((product) => equalNormalized(offer.manufacturer, product.manufacturer)
    && offer.manufacturerSku === product.manufacturerSku
    && offer.roundsPerPack === product.roundsPerBox);
  if (matches.length !== 1) {
    return { decision: matches.length > 1 ? "CONFLICT" : "REJECTED", matchBasis: "MANUFACTURER_SKU_PACK", productId: null, actorType: "RULES", reasonCode: matches.length > 1 ? "SKU_PACK_CONFLICT" : "SKU_PACK_NOT_FOUND" };
  }
  return { decision: "PROPOSED", matchBasis: "MANUFACTURER_SKU_PACK", productId: matches[0].id, actorType: "RULES", reasonCode: "HUMAN_APPROVAL_REQUIRED" };
}

export function assertAiDecisionAllowed(decision: "PROPOSED" | "APPROVED" | "REJECTED" | "CONFLICT" | "QUARANTINED"): void {
  if (decision === "APPROVED") {
    throw new MarketIngestionError("AI_APPROVAL_FORBIDDEN", "AI may extract and propose; it cannot approve SKU identity or publication.");
  }
}

export function requireEffectiveSourceRights(input: {
  sourceId: string;
  at: number;
  records: readonly EffectiveSourceRights[];
  requireIndexEligible?: boolean;
}): EffectiveSourceRights {
  const latest = input.records
    .filter((record) => record.sourceId === input.sourceId && record.effectiveAt <= input.at)
    .sort((left, right) => right.effectiveAt - left.effectiveAt)[0];
  if (!latest || latest.decision !== "APPROVED") {
    throw new MarketIngestionError("SOURCE_RIGHTS_NOT_APPROVED", "The latest effective rights decision does not approve this source.");
  }
  if (latest.expiresAt !== null && latest.expiresAt <= input.at) {
    throw new MarketIngestionError("SOURCE_RIGHTS_EXPIRED", "The source rights approval has expired.");
  }
  if (input.requireIndexEligible && latest.permittedUse !== "INDEX_ELIGIBLE") {
    throw new MarketIngestionError("SOURCE_NOT_INDEX_ELIGIBLE", "The source is approved for ingestion only, not index publication.");
  }
  return latest;
}

export function assertApprovedFetchUrl(input: { sourceBaseUrl: string; requestUrl: string }): string {
  const base = new URL(assertHttps(input.sourceBaseUrl));
  const request = new URL(assertHttps(input.requestUrl));
  const approvedPath = base.pathname.endsWith("/") ? base.pathname : `${base.pathname}/`;
  if (request.origin !== base.origin || (request.pathname !== base.pathname && !request.pathname.startsWith(approvedPath))) {
    throw new MarketIngestionError("UNAPPROVED_FETCH_TARGET", "Fetch target is outside the approved source scope.");
  }
  return request.toString();
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 16_384) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16_384));
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function sha256BytesHex(bytes: Uint8Array): Promise<string> {
  const stableBytes = new Uint8Array(bytes.byteLength);
  stableBytes.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", stableBytes.buffer);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function prepareRawMarketEvidence(input: {
  body: ArrayBuffer | Uint8Array | string;
  mediaType: string;
}) {
  const bytes = typeof input.body === "string"
    ? new TextEncoder().encode(input.body)
    : input.body instanceof Uint8Array
      ? input.body
      : new Uint8Array(input.body);
  if (bytes.byteLength < 1 || bytes.byteLength > 6 * 1024 * 1024) {
    throw new MarketIngestionError("RAW_EVIDENCE_SIZE_INVALID", "Raw evidence must be 1 byte–6 MiB.");
  }
  const mediaType = normalizeText(input.mediaType, "media type", 3, 120).toLowerCase();
  return {
    rawBodyBase64: bytesToBase64(bytes),
    contentSha256: await sha256BytesHex(bytes),
    byteLength: bytes.byteLength,
    mediaType,
  };
}

export async function persistRawBeforeParse<T>(input: {
  persistRaw: () => Promise<void>;
  parse: () => Promise<T> | T;
}): Promise<T> {
  await input.persistRaw();
  return await input.parse();
}

export function prepareCheckpointAdvance(input: {
  currentVersion: number;
  currentCheckpoint: string | null;
  runCheckpointBefore: string | null;
  nextCheckpoint: string | null;
}) {
  requireInteger(input.currentVersion, "checkpoint version", 0, Number.MAX_SAFE_INTEGER - 1);
  if (input.currentCheckpoint !== input.runCheckpointBefore) {
    throw new MarketIngestionError("STALE_CHECKPOINT", "The ingestion checkpoint changed while this run was processing.");
  }
  return {
    previousVersion: input.currentVersion,
    nextVersion: input.currentVersion + 1,
    checkpointBefore: input.currentCheckpoint,
    checkpointAfter: input.nextCheckpoint,
  };
}

export async function snapshotInputManifestSha256(inputs: readonly {
  offerId: string;
  contentSha256: string;
  landedPriceCents: number;
  rightsRecordId: string;
}[]): Promise<string> {
  const ordered = [...inputs]
    .map((entry) => ({
      contentSha256: entry.contentSha256,
      landedPriceCents: entry.landedPriceCents,
      offerId: entry.offerId,
      rightsRecordId: entry.rightsRecordId,
    }))
    .sort((left, right) => left.offerId.localeCompare(right.offerId));
  return await sha256Hex(JSON.stringify({ inputs: ordered, rulesVersion: MARKET_RULES_VERSION, version: 1 }));
}

type MarketSourceRow = {
  id: string;
  displayName: string;
  baseUrl: string;
  accessMethod: "LICENSED_API" | "AFFILIATE_FEED" | "DIRECT_MERCHANT" | "PARTNER_EXPORT";
  approvalStatus: "APPROVED" | "PAUSED" | "REVOKED";
  authenticationPolicy: "PUBLIC_ENDPOINT" | "APPROVED_CREDENTIAL";
  robotsPolicy: "NOT_APPLICABLE" | "VERIFIED_COMPLIANT";
  rateLimitPerMinute: number;
};

type MarketRightsRow = EffectiveSourceRights & {
  id: string;
  rightsBasis: "LICENSED_API" | "AFFILIATE_FEED" | "DIRECT_MERCHANT" | "PARTNER_EXPORT";
};

type MarketCheckpointRow = {
  checkpointValue: string | null;
  version: number;
};

type StoredMarketRun = {
  id: string;
  requestPayloadSha256: string;
  status: "RUNNING" | "SUCCEEDED" | "FAILED" | "QUARANTINED";
  offerId: string | null;
  checkpointBefore: string | null;
  rightsRecordId: string;
};

type StoredRawMarketEvidence = {
  id: string;
  rawBodyBase64: string;
  contentSha256: string;
};

async function loadStoredMarketRun(
  db: D1Database,
  sourceId: string,
  requestId: string,
): Promise<StoredMarketRun | null> {
  return await db.prepare(`
    SELECT run.id, run.request_payload_sha256 AS requestPayloadSha256,
      run.status, run.checkpoint_before AS checkpointBefore,
      run.rights_record_id AS rightsRecordId, offer.id AS offerId
    FROM market_ingestion_runs run
    LEFT JOIN market_normalized_offers offer ON offer.run_id = run.id
    WHERE run.source_id = ? AND run.request_id = ?
    ORDER BY offer.created_at LIMIT 1
  `).bind(sourceId, requestId).first<StoredMarketRun>();
}

async function loadStoredRawMarketEvidence(
  db: D1Database,
  runId: string,
): Promise<StoredRawMarketEvidence | null> {
  return await db.prepare(`
    SELECT id, raw_body_base64 AS rawBodyBase64, content_sha256 AS contentSha256
    FROM market_raw_evidence WHERE run_id = ? ORDER BY retrieved_at LIMIT 1
  `).bind(runId).first<StoredRawMarketEvidence>();
}

export type MarketFetchAuthorization = {
  source: MarketSourceRow;
  rights: MarketRightsRow;
  requestUrl: string;
  checkpoint: MarketCheckpointRow | null;
};

export type MarketIngestionResult = {
  runId: string;
  rawEvidenceId: string | null;
  offerId: string | null;
  status: "RUNNING" | "SUCCEEDED" | "FAILED" | "QUARANTINED";
  identityDecision: IdentityDecision["decision"] | "QUARANTINED" | null;
  replayed: boolean;
};

type IngestMarketEvidenceInput = {
  db: D1Database;
  sourceId: string;
  requestId: string;
  requestUrl: string;
  rawBody: ArrayBuffer | Uint8Array | string;
  mediaType: string;
  httpStatus?: number;
  checkpointAfter: string | null;
  now: number;
  parse: (body: ArrayBuffer | Uint8Array | string) => Promise<MarketOfferInput> | MarketOfferInput;
};

type ReservedMarketFetch = {
  runId: string;
  requestPayloadSha256: string;
  receivedAttemptNumber: number;
};

type MarketFetchReservation = {
  reservation: ReservedMarketFetch | null;
  replay: MarketIngestionResult | null;
};

export async function authorizeMarketFetch(input: {
  db: D1Database;
  sourceId: string;
  requestUrl: string;
  at: number;
  requireIndexEligible?: boolean;
}): Promise<MarketFetchAuthorization> {
  const source = await input.db.prepare(`
    SELECT id, display_name AS displayName, base_url AS baseUrl,
      access_method AS accessMethod, approval_status AS approvalStatus,
      authentication_policy AS authenticationPolicy, robots_policy AS robotsPolicy,
      rate_limit_per_minute AS rateLimitPerMinute
    FROM market_sources WHERE id = ? LIMIT 1
  `).bind(input.sourceId).first<MarketSourceRow>();
  if (!source || source.approvalStatus !== "APPROVED") {
    throw new MarketIngestionError("SOURCE_NOT_APPROVED", "The market source is not currently approved.");
  }
  if (source.authenticationPolicy === "PUBLIC_ENDPOINT"
    && source.robotsPolicy !== "VERIFIED_COMPLIANT") {
    throw new MarketIngestionError(
      "SOURCE_ROBOTS_POLICY_NOT_VERIFIED",
      "A public market endpoint cannot be fetched until its robots policy is verified compliant.",
    );
  }
  const rightsRows = await input.db.prepare(`
    SELECT id, source_id AS sourceId, decision, rights_basis AS rightsBasis,
      permitted_use AS permittedUse, effective_at AS effectiveAt,
      expires_at AS expiresAt
    FROM market_source_rights
    WHERE source_id = ? AND effective_at <= ?
    ORDER BY effective_at DESC
  `).bind(input.sourceId, input.at).all<MarketRightsRow>();
  const effective = requireEffectiveSourceRights({
    sourceId: input.sourceId,
    at: input.at,
    records: rightsRows.results ?? [],
    requireIndexEligible: input.requireIndexEligible,
  });
  const rights = (rightsRows.results ?? []).find((record) => record.effectiveAt === effective.effectiveAt);
  if (!rights || rights.rightsBasis !== source.accessMethod) {
    throw new MarketIngestionError("SOURCE_RIGHTS_METHOD_MISMATCH", "Source access method is not covered by the effective rights record.");
  }
  const requestUrl = assertApprovedFetchUrl({ sourceBaseUrl: source.baseUrl, requestUrl: input.requestUrl });
  const checkpoint = await input.db.prepare(`
    SELECT checkpoint_value AS checkpointValue, version
    FROM market_source_checkpoints
    WHERE source_id = ? AND data_mode = 'SHADOW'
    LIMIT 1
  `).bind(input.sourceId).first<MarketCheckpointRow>();
  return { source, rights, requestUrl, checkpoint };
}

async function recordIngestionFailure(input: {
  db: D1Database;
  runId: string;
  errorCode: string;
  detail: JsonObject;
  now: number;
  terminalStatus?: "FAILED" | "QUARANTINED";
}): Promise<void> {
  const terminalStatus = input.terminalStatus ?? "QUARANTINED";
  const evidence = await canonicalJsonWithSha256({
    ...input.detail,
    errorCode: input.errorCode,
    runId: input.runId,
  });
  await input.db.batch([
    input.db.prepare(`
      UPDATE market_ingestion_runs
      SET status = ?, checkpoint_after = NULL, completed_at = ?
      WHERE id = ? AND status = 'RUNNING' AND completed_at IS NULL
    `).bind(terminalStatus, input.now, input.runId),
    input.db.prepare(`
      INSERT INTO market_ingestion_failures (
        id, run_id, error_code, evidence_sha256, detail_json, occurred_at
      ) SELECT ?, id, ?, ?, ?, ?
      FROM market_ingestion_runs
      WHERE id = ? AND status = ? AND completed_at = ?
    `).bind(
      crypto.randomUUID(),
      input.errorCode,
      evidence.sha256,
      evidence.json,
      input.now,
      input.runId,
      terminalStatus,
      input.now,
    ),
  ]);
}

async function advanceSuccessfulMarketRun(input: {
  db: D1Database;
  runId: string;
  sourceId: string;
  checkpoint: MarketCheckpointRow;
  checkpointAfter: string | null;
  now: number;
}): Promise<void> {
  const advance = prepareCheckpointAdvance({
    currentVersion: Number(input.checkpoint.version),
    currentCheckpoint: input.checkpoint.checkpointValue,
    runCheckpointBefore: input.checkpoint.checkpointValue,
    nextCheckpoint: input.checkpointAfter,
  });
  const evidence = await canonicalJsonWithSha256({
    checkpointAfter: advance.checkpointAfter,
    checkpointBefore: advance.checkpointBefore,
    nextVersion: advance.nextVersion,
    previousVersion: advance.previousVersion,
    runId: input.runId,
    sourceId: input.sourceId,
  });
  await input.db.batch([
    input.db.prepare(`
      UPDATE market_ingestion_runs
      SET status = 'SUCCEEDED', checkpoint_after = ?, completed_at = ?
      WHERE id = ? AND status = 'RUNNING' AND completed_at IS NULL
        AND checkpoint_before IS ?
    `).bind(input.checkpointAfter, input.now, input.runId, input.checkpoint.checkpointValue),
    input.db.prepare(`
      INSERT INTO market_checkpoint_events (
        id, source_id, run_id, data_mode, previous_version, next_version,
        checkpoint_before, checkpoint_after, evidence_sha256, occurred_at
      ) VALUES (?, ?, ?, 'SHADOW', ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      input.sourceId,
      input.runId,
      advance.previousVersion,
      advance.nextVersion,
      advance.checkpointBefore,
      advance.checkpointAfter,
      evidence.sha256,
      input.now,
    ),
    input.db.prepare(`
      UPDATE market_source_checkpoints
      SET checkpoint_value = ?, version = ?, last_run_id = ?, updated_at = ?
      WHERE source_id = ? AND data_mode = 'SHADOW'
    `).bind(
      input.checkpointAfter,
      advance.nextVersion,
      input.runId,
      input.now,
      input.sourceId,
    ),
  ]);
}

async function advanceSuccessfulMarketRunOrFail(input: {
  db: D1Database;
  runId: string;
  sourceId: string;
  checkpoint: MarketCheckpointRow;
  checkpointAfter: string | null;
  now: number;
}): Promise<boolean> {
  try {
    await advanceSuccessfulMarketRun(input);
    return true;
  } catch (error) {
    await recordIngestionFailure({
      db: input.db,
      runId: input.runId,
      errorCode: "STALE_CHECKPOINT",
      detail: {
        checkpointAfter: input.checkpointAfter,
        checkpointBefore: input.checkpoint.checkpointValue,
        checkpointVersion: Number(input.checkpoint.version),
        errorName: error instanceof Error ? error.name : "UnknownError",
      },
      now: input.now,
      terminalStatus: "FAILED",
    });
    return false;
  }
}

async function storedMarketRunResult(
  db: D1Database,
  run: StoredMarketRun,
): Promise<MarketIngestionResult> {
  const raw = await loadStoredRawMarketEvidence(db, run.id);
  return {
    runId: run.id,
    rawEvidenceId: raw?.id ?? null,
    offerId: run.offerId,
    status: run.status,
    identityDecision: null,
    replayed: true,
  };
}

async function reserveMarketFetchAttempt(input: {
  db: D1Database;
  authorization: MarketFetchAuthorization;
  sourceId: string;
  requestId: string;
  checkpointAfter: string | null;
  now: number;
}): Promise<MarketFetchReservation> {
  const requestId = normalizeText(input.requestId, "request ID", 8, 128);
  await input.db.prepare(`
    INSERT OR IGNORE INTO market_source_checkpoints (
      source_id, data_mode, checkpoint_value, version, last_run_id, updated_at
    ) VALUES (?, 'SHADOW', NULL, 0, NULL, ?)
  `).bind(input.sourceId, input.now).run();
  const checkpoint = input.authorization.checkpoint ?? await input.db.prepare(`
    SELECT checkpoint_value AS checkpointValue, version
    FROM market_source_checkpoints
    WHERE source_id = ? AND data_mode = 'SHADOW'
    LIMIT 1
  `).bind(input.sourceId).first<MarketCheckpointRow>();
  if (!checkpoint) {
    throw new MarketIngestionError("CHECKPOINT_NOT_AVAILABLE", "The source checkpoint could not be initialized.");
  }
  const requestPayload = await canonicalJsonWithSha256({
    checkpointAfter: input.checkpointAfter,
    fetchMode: "APPROVED_NETWORK_V1",
    parserVersion: MARKET_PARSER_VERSION,
    requestUrl: input.authorization.requestUrl,
    rulesVersion: MARKET_RULES_VERSION,
    sourceId: input.sourceId,
  });
  const runId = crypto.randomUUID();
  const attemptId = crypto.randomUUID();
  const reservationEvidence = await canonicalJsonWithSha256({
    attemptNumber: 1,
    checkpointBefore: checkpoint.checkpointValue,
    requestId,
    requestUrl: input.authorization.requestUrl,
    rightsRecordId: input.authorization.rights.id,
    runId,
    sourceId: input.sourceId,
    type: "FETCH_ATTEMPT_RESERVED",
  });
  const results = await input.db.batch([
    input.db.prepare(`
      INSERT OR IGNORE INTO market_ingestion_runs (
        id, source_id, rights_record_id, request_id, request_payload_sha256,
        data_mode, checkpoint_before, parser_version, rules_version,
        model_version, status, started_at, completed_at
      )
      SELECT ?, ?, ?, ?, ?, 'SHADOW', ?, ?, ?, NULL, 'RUNNING', ?, NULL
      WHERE (
        SELECT COUNT(DISTINCT attempt.run_id)
        FROM market_fetch_attempts attempt
        JOIN market_ingestion_runs existing_run ON existing_run.id = attempt.run_id
        WHERE existing_run.source_id = ? AND attempt.occurred_at > ?
      ) < ?
    `).bind(
      runId,
      input.sourceId,
      input.authorization.rights.id,
      requestId,
      requestPayload.sha256,
      checkpoint.checkpointValue,
      MARKET_PARSER_VERSION,
      MARKET_RULES_VERSION,
      input.now,
      input.sourceId,
      input.now - 60,
      input.authorization.source.rateLimitPerMinute,
    ),
    input.db.prepare(`
      INSERT INTO market_fetch_attempts (
        id, run_id, attempt_number, request_url, request_evidence_sha256,
        outcome, http_status, error_code, occurred_at
      )
      SELECT ?, run.id, 1, ?, ?, 'RETRYABLE_FAILURE', NULL,
        'FETCH_ATTEMPT_RESERVED', ?
      FROM market_ingestion_runs run
      WHERE run.id = ? AND run.status = 'RUNNING'
    `).bind(
      attemptId,
      input.authorization.requestUrl,
      reservationEvidence.sha256,
      input.now,
      runId,
    ),
  ]);
  const inserted = Number(results[0]?.meta?.changes ?? 0) === 1;
  const attemptReserved = Number(results[1]?.meta?.changes ?? 0) === 1;
  if (inserted && !attemptReserved) {
    throw new MarketIngestionError("FETCH_RESERVATION_FAILED", "The ingestion run was not paired with its durable fetch reservation.");
  }
  const stored = await loadStoredMarketRun(input.db, input.sourceId, requestId);
  if (!stored) {
    throw new MarketIngestionError("SOURCE_RATE_LIMIT_REACHED", "The approved source rate limit has been reached.");
  }
  if (stored.requestPayloadSha256 !== requestPayload.sha256) {
    throw new MarketIngestionError("INGESTION_IDEMPOTENCY_CONFLICT", "This ingestion request ID was already used for a different approved fetch.");
  }
  if (!inserted) {
    return { reservation: null, replay: await storedMarketRunResult(input.db, stored) };
  }
  return {
    reservation: {
      runId,
      requestPayloadSha256: requestPayload.sha256,
      receivedAttemptNumber: 2,
    },
    replay: null,
  };
}

async function appendFailedMarketFetchAttempt(input: {
  db: D1Database;
  reservation: ReservedMarketFetch;
  requestUrl: string;
  outcome: "RETRYABLE_FAILURE" | "PERMANENT_FAILURE" | "BLOCKED_BY_POLICY";
  httpStatus: number | null;
  errorCode: string;
  detail: JsonObject;
  now: number;
}): Promise<void> {
  const evidence = await canonicalJsonWithSha256({
    ...input.detail,
    attemptNumber: input.reservation.receivedAttemptNumber,
    errorCode: input.errorCode,
    httpStatus: input.httpStatus,
    outcome: input.outcome,
    requestUrl: input.requestUrl,
    runId: input.reservation.runId,
  });
  await input.db.prepare(`
    INSERT INTO market_fetch_attempts (
      id, run_id, attempt_number, request_url, request_evidence_sha256,
      outcome, http_status, error_code, occurred_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID(),
    input.reservation.runId,
    input.reservation.receivedAttemptNumber,
    input.requestUrl,
    evidence.sha256,
    input.outcome,
    input.httpStatus,
    input.errorCode,
    input.now,
  ).run();
}

async function failReservedMarketFetch(input: {
  db: D1Database;
  reservation: ReservedMarketFetch;
  requestUrl: string;
  outcome: "RETRYABLE_FAILURE" | "PERMANENT_FAILURE" | "BLOCKED_BY_POLICY";
  httpStatus: number | null;
  errorCode: string;
  detail: JsonObject;
  now: number;
  terminalStatus: "FAILED" | "QUARANTINED";
}): Promise<void> {
  await appendFailedMarketFetchAttempt(input);
  await recordIngestionFailure({
    db: input.db,
    runId: input.reservation.runId,
    errorCode: input.errorCode,
    detail: input.detail,
    now: input.now,
    terminalStatus: input.terminalStatus,
  });
}

export async function fetchAndIngestMarketEvidence(input: {
  db: D1Database;
  sourceId: string;
  requestId: string;
  requestUrl: string;
  checkpointAfter: string | null;
  now: number;
  fetchApproved: (authorization: MarketFetchAuthorization) => Promise<{
    body: ArrayBuffer | Uint8Array | string;
    mediaType: string;
    status: number;
    finalUrl: string;
  }>;
  parse: (body: ArrayBuffer | Uint8Array | string) => Promise<MarketOfferInput> | MarketOfferInput;
}): Promise<MarketIngestionResult> {
  const authorization = await authorizeMarketFetch({
    db: input.db,
    sourceId: input.sourceId,
    requestUrl: input.requestUrl,
    at: input.now,
  });
  if (!Number.isSafeInteger(authorization.source.rateLimitPerMinute)
    || authorization.source.rateLimitPerMinute < 1) {
    throw new MarketIngestionError("SOURCE_RATE_LIMIT_INVALID", "The approved source rate limit is invalid.");
  }
  const reserved = await reserveMarketFetchAttempt({
    db: input.db,
    authorization,
    sourceId: input.sourceId,
    requestId: input.requestId,
    checkpointAfter: input.checkpointAfter,
    now: input.now,
  });
  if (reserved.replay) return reserved.replay;
  if (!reserved.reservation) {
    throw new MarketIngestionError("FETCH_RESERVATION_FAILED", "The market fetch could not be durably reserved.");
  }

  // The callback owns authentication and performs at most one manually redirected request.
  // Its durable reservation, authorization, rights and rate limit exist before invocation.
  let fetched: Awaited<ReturnType<typeof input.fetchApproved>>;
  try {
    fetched = await input.fetchApproved(authorization);
  } catch (error) {
    await failReservedMarketFetch({
      db: input.db,
      reservation: reserved.reservation,
      requestUrl: authorization.requestUrl,
      outcome: "RETRYABLE_FAILURE",
      httpStatus: null,
      errorCode: "MARKET_FETCH_FAILED",
      detail: { errorName: error instanceof Error ? error.name : "UnknownError" },
      now: input.now,
      terminalStatus: "FAILED",
    });
    throw new MarketIngestionError("MARKET_FETCH_FAILED", "The approved market fetch failed before returning a response.");
  }
  if (!fetched || typeof fetched !== "object") {
    await failReservedMarketFetch({
      db: input.db,
      reservation: reserved.reservation,
      requestUrl: authorization.requestUrl,
      outcome: "PERMANENT_FAILURE",
      httpStatus: null,
      errorCode: "INVALID_FETCH_RESPONSE",
      detail: { responseType: typeof fetched },
      now: input.now,
      terminalStatus: "FAILED",
    });
    throw new MarketIngestionError("INVALID_FETCH_RESPONSE", "The approved market fetch returned an invalid response envelope.");
  }
  if (typeof fetched.finalUrl !== "string" || fetched.finalUrl.trim() === "") {
    await failReservedMarketFetch({
      db: input.db,
      reservation: reserved.reservation,
      requestUrl: authorization.requestUrl,
      outcome: "BLOCKED_BY_POLICY",
      httpStatus: Number.isSafeInteger(fetched.status) && fetched.status >= 100 && fetched.status <= 599
        ? fetched.status
        : null,
      errorCode: "FINAL_FETCH_URL_REQUIRED",
      detail: { finalUrlPresent: false },
      now: input.now,
      terminalStatus: "QUARANTINED",
    });
    throw new MarketIngestionError("FINAL_FETCH_URL_REQUIRED", "Approved fetch results must identify the final response URL.");
  }
  let finalAuthorization: MarketFetchAuthorization;
  try {
    finalAuthorization = await authorizeMarketFetch({
      db: input.db,
      sourceId: input.sourceId,
      requestUrl: fetched.finalUrl,
      at: input.now,
    });
    if (finalAuthorization.rights.id !== authorization.rights.id) {
      throw new MarketIngestionError("SOURCE_RIGHTS_CHANGED_DURING_FETCH", "Effective source rights changed while the fetch was in flight.");
    }
  } catch (error) {
    const errorCode = error instanceof MarketIngestionError ? error.code : "FINAL_FETCH_URL_REJECTED";
    await failReservedMarketFetch({
      db: input.db,
      reservation: reserved.reservation,
      requestUrl: authorization.requestUrl,
      outcome: "BLOCKED_BY_POLICY",
      httpStatus: Number.isSafeInteger(fetched.status) && fetched.status >= 100 && fetched.status <= 599
        ? fetched.status
        : null,
      errorCode,
      detail: {
        finalUrlSha256: await sha256Hex(fetched.finalUrl),
      },
      now: input.now,
      terminalStatus: "QUARANTINED",
    });
    if (error instanceof MarketIngestionError) throw error;
    throw new MarketIngestionError("FINAL_FETCH_URL_REJECTED", "The final response URL could not be approved.");
  }
  if (!Number.isSafeInteger(fetched.status) || fetched.status < 100 || fetched.status > 599) {
    await failReservedMarketFetch({
      db: input.db,
      reservation: reserved.reservation,
      requestUrl: finalAuthorization.requestUrl,
      outcome: "PERMANENT_FAILURE",
      httpStatus: null,
      errorCode: "INVALID_HTTP_STATUS",
      detail: { statusType: typeof fetched.status },
      now: input.now,
      terminalStatus: "FAILED",
    });
    throw new MarketIngestionError("INVALID_HTTP_STATUS", "The approved market fetch returned an invalid HTTP status.");
  }
  if (fetched.status < 200 || fetched.status > 299) {
    const retryable = fetched.status === 408 || fetched.status === 429 || fetched.status >= 500;
    await failReservedMarketFetch({
      db: input.db,
      reservation: reserved.reservation,
      requestUrl: finalAuthorization.requestUrl,
      outcome: retryable ? "RETRYABLE_FAILURE" : "PERMANENT_FAILURE",
      httpStatus: fetched.status,
      errorCode: "HTTP_RESPONSE_NOT_SUCCESSFUL",
      detail: { httpStatus: fetched.status },
      now: input.now,
      terminalStatus: "FAILED",
    });
    throw new MarketIngestionError("HTTP_RESPONSE_NOT_SUCCESSFUL", "The approved market fetch returned a non-success HTTP status.");
  }
  return await ingestMarketEvidenceInternal({
    db: input.db,
    sourceId: input.sourceId,
    requestId: input.requestId,
    requestUrl: finalAuthorization.requestUrl,
    rawBody: fetched.body,
    mediaType: fetched.mediaType,
    httpStatus: fetched.status,
    checkpointAfter: input.checkpointAfter,
    now: input.now,
    parse: input.parse,
  }, reserved.reservation);
}

export async function ingestMarketEvidence(input: IngestMarketEvidenceInput): Promise<MarketIngestionResult> {
  return await ingestMarketEvidenceInternal(input, null);
}

async function ingestMarketEvidenceInternal(
  input: IngestMarketEvidenceInput,
  reservedFetch: ReservedMarketFetch | null,
): Promise<MarketIngestionResult> {
  const requestId = normalizeText(input.requestId, "request ID", 8, 128);
  const httpStatus = input.httpStatus ?? 200;
  requireInteger(httpStatus, "HTTP status", 200, 299);
  const authorization = await authorizeMarketFetch({
    db: input.db,
    sourceId: input.sourceId,
    requestUrl: input.requestUrl,
    at: input.now,
  });
  await input.db.prepare(`
    INSERT OR IGNORE INTO market_source_checkpoints (
      source_id, data_mode, checkpoint_value, version, last_run_id, updated_at
    ) VALUES (?, 'SHADOW', NULL, 0, NULL, ?)
  `).bind(input.sourceId, input.now).run();
  const checkpoint = authorization.checkpoint ?? await input.db.prepare(`
    SELECT checkpoint_value AS checkpointValue, version
    FROM market_source_checkpoints
    WHERE source_id = ? AND data_mode = 'SHADOW'
  `).bind(input.sourceId).first<MarketCheckpointRow>();
  if (!checkpoint) {
    throw new MarketIngestionError("CHECKPOINT_NOT_AVAILABLE", "The source checkpoint could not be initialized.");
  }
  const raw = await prepareRawMarketEvidence({ body: input.rawBody, mediaType: input.mediaType });
  const requestPayload = reservedFetch
    ? { sha256: reservedFetch.requestPayloadSha256 }
    : await canonicalJsonWithSha256({
      checkpointAfter: input.checkpointAfter,
      contentSha256: raw.contentSha256,
      mediaType: raw.mediaType,
      httpStatus,
      parserVersion: MARKET_PARSER_VERSION,
      requestUrl: authorization.requestUrl,
      rulesVersion: MARKET_RULES_VERSION,
      sourceId: input.sourceId,
    });
  let existing = await loadStoredMarketRun(input.db, input.sourceId, requestId);
  if (reservedFetch && existing?.id !== reservedFetch.runId) {
    throw new MarketIngestionError("FETCH_RESERVATION_MISMATCH", "The durable fetch reservation no longer matches this ingestion run.");
  }
  if (existing && existing.requestPayloadSha256 !== requestPayload.sha256) {
    throw new MarketIngestionError("INGESTION_IDEMPOTENCY_CONFLICT", "This ingestion request ID was already used for different evidence.");
  }
  if (existing && existing.status !== "RUNNING") {
    const storedRaw = await loadStoredRawMarketEvidence(input.db, existing.id);
    return {
      runId: existing.id,
      rawEvidenceId: storedRaw?.id ?? null,
      offerId: existing.offerId,
      status: existing.status,
      identityDecision: null,
      replayed: true,
    };
  }
  if (existing && (
    existing.rightsRecordId !== authorization.rights.id
    || existing.checkpointBefore !== checkpoint.checkpointValue
  )) {
    await recordIngestionFailure({
      db: input.db,
      runId: existing.id,
      errorCode: "STALE_CHECKPOINT_OR_RIGHTS",
      detail: {
        currentCheckpoint: checkpoint.checkpointValue,
        currentRightsRecordId: authorization.rights.id,
        runCheckpointBefore: existing.checkpointBefore,
        runRightsRecordId: existing.rightsRecordId,
      },
      now: input.now,
      terminalStatus: "FAILED",
    });
    return {
      runId: existing.id,
      rawEvidenceId: (await loadStoredRawMarketEvidence(input.db, existing.id))?.id ?? null,
      offerId: existing.offerId,
      status: "FAILED",
      identityDecision: null,
      replayed: true,
    };
  }

  let runId = reservedFetch?.runId ?? existing?.id ?? crypto.randomUUID();
  let storedRaw = existing ? await loadStoredRawMarketEvidence(input.db, existing.id) : null;
  if (storedRaw && storedRaw.contentSha256 !== raw.contentSha256) {
    throw new MarketIngestionError("INGESTION_IDEMPOTENCY_CONFLICT", "Persisted raw evidence differs from this ingestion replay.");
  }

  if (reservedFetch && existing && !storedRaw) {
    const fetchAttemptId = crypto.randomUUID();
    const rawEvidenceId = crypto.randomUUID();
    const requestEvidence = await canonicalJsonWithSha256({
      contentSha256: raw.contentSha256,
      httpStatus,
      requestUrl: authorization.requestUrl,
      runId,
    });
    try {
      await input.db.batch([
        input.db.prepare(`
          INSERT INTO market_fetch_attempts (
            id, run_id, attempt_number, request_url, request_evidence_sha256,
            outcome, http_status, error_code, occurred_at
          ) VALUES (?, ?, ?, ?, ?, 'RECEIVED', ?, NULL, ?)
        `).bind(
          fetchAttemptId,
          runId,
          reservedFetch.receivedAttemptNumber,
          authorization.requestUrl,
          requestEvidence.sha256,
          httpStatus,
          input.now,
        ),
        input.db.prepare(`
          INSERT INTO market_raw_evidence (
            id, run_id, fetch_attempt_id, source_id, data_mode, media_type,
            raw_body_base64, content_sha256, byte_length, retrieved_at
          ) VALUES (?, ?, ?, ?, 'SHADOW', ?, ?, ?, ?, ?)
        `).bind(
          rawEvidenceId,
          runId,
          fetchAttemptId,
          input.sourceId,
          raw.mediaType,
          raw.rawBodyBase64,
          raw.contentSha256,
          raw.byteLength,
          input.now,
        ),
      ]);
      storedRaw = { id: rawEvidenceId, rawBodyBase64: raw.rawBodyBase64, contentSha256: raw.contentSha256 };
    } catch (error) {
      storedRaw = await loadStoredRawMarketEvidence(input.db, runId);
      if (!storedRaw || storedRaw.contentSha256 !== raw.contentSha256) throw error;
    }
  }

  if (!existing) {
    const fetchAttemptId = crypto.randomUUID();
    const rawEvidenceId = crypto.randomUUID();
    const requestEvidence = await canonicalJsonWithSha256({
      contentSha256: raw.contentSha256,
      requestUrl: authorization.requestUrl,
      runId,
    });
    try {
      await input.db.batch([
        input.db.prepare(`
          INSERT INTO market_ingestion_runs (
            id, source_id, rights_record_id, request_id, request_payload_sha256,
            data_mode, checkpoint_before, parser_version, rules_version,
            model_version, status, started_at, completed_at
          ) VALUES (?, ?, ?, ?, ?, 'SHADOW', ?, ?, ?, NULL, 'RUNNING', ?, NULL)
        `).bind(
          runId,
          input.sourceId,
          authorization.rights.id,
          requestId,
          requestPayload.sha256,
          checkpoint.checkpointValue,
          MARKET_PARSER_VERSION,
          MARKET_RULES_VERSION,
          input.now,
        ),
        input.db.prepare(`
          INSERT INTO market_fetch_attempts (
            id, run_id, attempt_number, request_url, request_evidence_sha256,
            outcome, http_status, error_code, occurred_at
          ) VALUES (?, ?, 1, ?, ?, 'RECEIVED', ?, NULL, ?)
        `).bind(fetchAttemptId, runId, authorization.requestUrl, requestEvidence.sha256, httpStatus, input.now),
        input.db.prepare(`
          INSERT INTO market_raw_evidence (
            id, run_id, fetch_attempt_id, source_id, data_mode, media_type,
            raw_body_base64, content_sha256, byte_length, retrieved_at
          ) VALUES (?, ?, ?, ?, 'SHADOW', ?, ?, ?, ?, ?)
        `).bind(
          rawEvidenceId,
          runId,
          fetchAttemptId,
          input.sourceId,
          raw.mediaType,
          raw.rawBodyBase64,
          raw.contentSha256,
          raw.byteLength,
          input.now,
        ),
      ]);
      storedRaw = { id: rawEvidenceId, rawBodyBase64: raw.rawBodyBase64, contentSha256: raw.contentSha256 };
    } catch (error) {
      existing = await loadStoredMarketRun(input.db, input.sourceId, requestId);
      if (!existing || existing.requestPayloadSha256 !== requestPayload.sha256) throw error;
      if (existing.status !== "RUNNING") {
        const replayRaw = await loadStoredRawMarketEvidence(input.db, existing.id);
        return {
          runId: existing.id,
          rawEvidenceId: replayRaw?.id ?? null,
          offerId: existing.offerId,
          status: existing.status,
          identityDecision: null,
          replayed: true,
        };
      }
      runId = existing.id;
      storedRaw = await loadStoredRawMarketEvidence(input.db, existing.id);
      if (!storedRaw || storedRaw.contentSha256 !== raw.contentSha256) throw error;
    }
  }

  if (!storedRaw) {
    throw new MarketIngestionError("RAW_EVIDENCE_NOT_PERSISTED", "A running ingestion cannot parse before its raw evidence is durable.");
  }
  const rawEvidenceId = storedRaw.id;
  const parseBody = base64ToBytes(storedRaw.rawBodyBase64);

  let normalized: NormalizedMarketOffer;
  try {
    const parsed = await input.parse(parseBody);
    normalized = await normalizeMarketOffer(parsed);
    if (normalized.observedAt > input.now) {
      throw new MarketIngestionError("FUTURE_MARKET_OBSERVATION", "Market evidence cannot be observed in the future.");
    }
    assertApprovedFetchUrl({ sourceBaseUrl: authorization.source.baseUrl, requestUrl: normalized.sourceUrl });
  } catch (error) {
    const errorCode = error instanceof MarketIngestionError ? error.code : "MARKET_PARSE_FAILED";
    await recordIngestionFailure({
      db: input.db,
      runId,
      errorCode,
      detail: {
        errorName: error instanceof Error ? error.name : "UnknownError",
        rawContentSha256: raw.contentSha256,
      },
      now: input.now,
    });
    return { runId, rawEvidenceId, offerId: null, status: "QUARANTINED", identityDecision: null, replayed: false };
  }

  const natural = await input.db.prepare(`
    SELECT id, run_id AS runId, dedupe_sha256 AS dedupeSha256, disposition,
      prompt_injection_status AS promptInjectionStatus
    FROM market_normalized_offers
    WHERE source_id = ? AND data_mode = 'SHADOW'
      AND external_offer_id = ? AND observed_at = ?
    LIMIT 1
  `).bind(input.sourceId, normalized.externalOfferId, normalized.observedAt)
    .first<{
      id: string;
      runId: string;
      dedupeSha256: string;
      disposition: "NORMALIZED" | "EXCLUDED" | "QUARANTINED";
      promptInjectionStatus: "CLEAR" | "SUSPECTED" | "CONFIRMED";
    }>();
  if (natural && natural.runId !== runId) {
    if (natural.dedupeSha256 !== normalized.dedupeSha256) {
      await recordIngestionFailure({
        db: input.db,
        runId,
        errorCode: "NATURAL_OFFER_CONFLICT",
        detail: {
          existingDedupeSha256: natural.dedupeSha256,
          externalOfferId: normalized.externalOfferId,
          observedAt: normalized.observedAt,
          rawEvidenceId,
          receivedDedupeSha256: normalized.dedupeSha256,
        },
        now: input.now,
      });
      return { runId, rawEvidenceId, offerId: natural.id, status: "QUARANTINED", identityDecision: null, replayed: false };
    }
    if (natural.disposition === "QUARANTINED" || normalized.disposition === "QUARANTINED") {
      await recordIngestionFailure({
        db: input.db,
        runId,
        errorCode: "PROMPT_INJECTION_QUARANTINE",
        detail: {
          canonicalOfferId: natural.id,
          promptInjectionStatus: natural.promptInjectionStatus,
          rawEvidenceId,
        },
        now: input.now,
      });
      return { runId, rawEvidenceId, offerId: natural.id, status: "QUARANTINED", identityDecision: "QUARANTINED", replayed: true };
    }
    const advanced = await advanceSuccessfulMarketRunOrFail({
      db: input.db,
      runId,
      sourceId: input.sourceId,
      checkpoint,
      checkpointAfter: input.checkpointAfter,
      now: input.now,
    });
    return {
      runId,
      rawEvidenceId,
      offerId: natural.id,
      status: advanced ? "SUCCEEDED" : "FAILED",
      identityDecision: null,
      replayed: true,
    };
  }

  const catalog = await input.db.prepare(`
    SELECT id, manufacturer, manufacturer_sku AS manufacturerSku, gtin,
      rounds_per_box AS roundsPerBox, status
    FROM intelligence_products
  `).all<IntelligenceCatalogProduct>();
  const identity = decideExactSkuIdentity(normalized, catalog.results ?? []);
  const decision = normalized.disposition === "QUARANTINED" ? "QUARANTINED" : identity.decision;
  let offerId = crypto.randomUUID();
  const decisionId = crypto.randomUUID();
  const decisionEvidence = await canonicalJsonWithSha256({
    decision,
    matchBasis: identity.matchBasis,
    offerDedupeSha256: normalized.dedupeSha256,
    productId: identity.productId,
    reasonCode: identity.reasonCode,
    rulesVersion: MARKET_RULES_VERSION,
  });
  await input.db.prepare(`
    INSERT INTO market_normalized_offers (
      id, run_id, raw_evidence_id, source_id, external_offer_id, data_mode,
      observed_at, source_url, retailer, gtin, manufacturer, manufacturer_sku,
      package_condition, pack_count, rounds_per_pack, total_rounds,
      item_price_cents, mandatory_shipping_cents, mandatory_hazmat_cents,
      mandatory_handling_cents, currency, destination_state_code,
      destination_postal_code,
      mandatory_fees_confirmed, landed_price_cents,
      landed_price_per_round_micros, availability, disposition,
      prompt_injection_status, dedupe_sha256, parser_version, rules_version,
      model_version, created_at
    ) VALUES (?, ?, ?, ?, ?, 'SHADOW', ?, ?, ?, ?, ?, ?, 'FACTORY_SEALED',
      ?, ?, ?, ?, ?, ?, ?, 'USD', ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
    ON CONFLICT DO NOTHING
  `).bind(
    offerId, runId, rawEvidenceId, input.sourceId, normalized.externalOfferId,
    normalized.observedAt, normalized.sourceUrl, normalized.retailer,
    normalized.gtin, normalized.manufacturer, normalized.manufacturerSku,
    normalized.packCount, normalized.roundsPerPack, normalized.totalRounds,
    normalized.itemPriceCents, normalized.mandatoryShippingCents,
    normalized.mandatoryHazmatCents, normalized.mandatoryHandlingCents,
    normalized.destinationStateCode, normalized.destinationPostalCode,
    normalized.landedPriceCents, normalized.landedPricePerRoundMicros,
    normalized.availability, normalized.disposition,
    normalized.promptInjectionStatus, normalized.dedupeSha256,
    normalized.parserVersion, normalized.rulesVersion, input.now,
  ).run();
  const persistedOffer = await input.db.prepare(`
    SELECT id, run_id AS runId, dedupe_sha256 AS dedupeSha256, disposition,
      prompt_injection_status AS promptInjectionStatus
    FROM market_normalized_offers
    WHERE source_id = ? AND data_mode = 'SHADOW'
      AND external_offer_id = ? AND observed_at = ?
    LIMIT 1
  `).bind(input.sourceId, normalized.externalOfferId, normalized.observedAt).first<{
    id: string;
    runId: string;
    dedupeSha256: string;
    disposition: "NORMALIZED" | "EXCLUDED" | "QUARANTINED";
    promptInjectionStatus: "CLEAR" | "SUSPECTED" | "CONFIRMED";
  }>();
  if (!persistedOffer) {
    await recordIngestionFailure({
      db: input.db,
      runId,
      errorCode: "NORMALIZED_OFFER_NOT_PERSISTED",
      detail: { rawEvidenceId },
      now: input.now,
      terminalStatus: "FAILED",
    });
    return { runId, rawEvidenceId, offerId: null, status: "FAILED", identityDecision: null, replayed: false };
  }
  if (persistedOffer.id !== offerId && persistedOffer.runId === runId) {
    offerId = persistedOffer.id;
  } else if (persistedOffer.id !== offerId) {
    if (persistedOffer.dedupeSha256 !== normalized.dedupeSha256) {
      await recordIngestionFailure({
        db: input.db,
        runId,
        errorCode: "NATURAL_OFFER_CONFLICT",
        detail: {
          existingDedupeSha256: persistedOffer.dedupeSha256,
          existingOfferId: persistedOffer.id,
          externalOfferId: normalized.externalOfferId,
          observedAt: normalized.observedAt,
          rawEvidenceId,
          receivedDedupeSha256: normalized.dedupeSha256,
        },
        now: input.now,
      });
      return { runId, rawEvidenceId, offerId: persistedOffer.id, status: "QUARANTINED", identityDecision: null, replayed: false };
    }
    if (persistedOffer.disposition === "QUARANTINED" || normalized.disposition === "QUARANTINED") {
      await recordIngestionFailure({
        db: input.db,
        runId,
        errorCode: "PROMPT_INJECTION_QUARANTINE",
        detail: {
          canonicalOfferId: persistedOffer.id,
          promptInjectionStatus: persistedOffer.promptInjectionStatus,
          rawEvidenceId,
        },
        now: input.now,
      });
      return { runId, rawEvidenceId, offerId: persistedOffer.id, status: "QUARANTINED", identityDecision: "QUARANTINED", replayed: true };
    }
    const advanced = await advanceSuccessfulMarketRunOrFail({
      db: input.db,
      runId,
      sourceId: input.sourceId,
      checkpoint,
      checkpointAfter: input.checkpointAfter,
      now: input.now,
    });
    return {
      runId,
      rawEvidenceId,
      offerId: persistedOffer.id,
      status: advanced ? "SUCCEEDED" : "FAILED",
      identityDecision: null,
      replayed: true,
    };
  }

  const statements: D1PreparedStatement[] = [
    input.db.prepare(`
      INSERT INTO market_sku_identity_decisions (
        id, offer_id, decision_sequence, decision, match_basis, product_id,
        actor_type, model_provider, model_version, prompt_sha256,
        evidence_sha256, decided_by_member_id, occurred_at, recorded_at
      ) VALUES (?, ?, 1, ?, ?, ?, 'RULES', NULL, NULL, NULL, ?, NULL, ?, ?)
    `).bind(decisionId, offerId, decision, identity.matchBasis, identity.productId, decisionEvidence.sha256, input.now, input.now),
  ];
  if (normalized.disposition === "QUARANTINED") {
    statements.push(input.db.prepare(`
      INSERT INTO market_offer_exclusions (
        id, offer_id, reason_code, actor_type, model_provider, model_version,
        prompt_sha256, decided_by_member_id, evidence_sha256, created_at
      ) VALUES (?, ?, 'PROMPT_INJECTION_QUARANTINE', 'RULES', NULL, NULL,
        NULL, NULL, ?, ?)
    `).bind(crypto.randomUUID(), offerId, decisionEvidence.sha256, input.now));
  } else if (decision === "APPROVED" && identity.productId && normalized.totalRounds <= 10_000) {
    const observationId = crypto.randomUUID();
    const projectionEvidence = await canonicalJsonWithSha256({
      decisionEvidenceSha256: decisionEvidence.sha256,
      offerDedupeSha256: normalized.dedupeSha256,
      observationId,
    });
    statements.push(
      input.db.prepare(`
        INSERT INTO retail_observations (
          id, product_id, observed_at, source_id, source_name, retailer,
          source_url, listed_price_cents, shipping_price_cents, pack_rounds,
          availability, evidence_status, rights_basis, capture_hash,
          confidence_pct, retrieved_at, data_mode
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'LICENSED_BACKFILL',
          ?, ?, 100, ?, 'SHADOW')
      `).bind(
        observationId,
        identity.productId,
        new Date(normalized.observedAt * 1000).toISOString(),
        input.sourceId,
        authorization.source.displayName,
        normalized.retailer,
        normalized.sourceUrl,
        normalized.itemPriceCents,
        normalized.mandatoryShippingCents + normalized.mandatoryHazmatCents + normalized.mandatoryHandlingCents,
        normalized.totalRounds,
        normalized.availability,
        authorization.rights.rightsBasis,
        normalized.dedupeSha256,
        new Date(input.now * 1000).toISOString(),
      ),
      input.db.prepare(`
        INSERT INTO market_retail_observation_projections (
          offer_id, observation_id, identity_decision_id, evidence_sha256, projected_at
        ) VALUES (?, ?, ?, ?, ?)
      `).bind(offerId, observationId, decisionId, projectionEvidence.sha256, input.now),
    );
  }

  if (normalized.disposition === "QUARANTINED") {
    const failureEvidence = await canonicalJsonWithSha256({
      errorCode: "PROMPT_INJECTION_QUARANTINE",
      offerId,
      promptInjectionStatus: normalized.promptInjectionStatus,
      rawEvidenceId,
      runId,
    });
    statements.push(
      input.db.prepare(`
        UPDATE market_ingestion_runs
        SET status = 'QUARANTINED', checkpoint_after = NULL, completed_at = ?
        WHERE id = ? AND status = 'RUNNING' AND completed_at IS NULL
      `).bind(input.now, runId),
      input.db.prepare(`
        INSERT INTO market_ingestion_failures (
          id, run_id, error_code, evidence_sha256, detail_json, occurred_at
        ) SELECT ?, id, 'PROMPT_INJECTION_QUARANTINE', ?, ?, ?
        FROM market_ingestion_runs
        WHERE id = ? AND status = 'QUARANTINED' AND completed_at = ?
      `).bind(
        crypto.randomUUID(),
        failureEvidence.sha256,
        failureEvidence.json,
        input.now,
        runId,
        input.now,
      ),
    );
    await input.db.batch(statements);
    return { runId, rawEvidenceId, offerId, status: "QUARANTINED", identityDecision: decision, replayed: false };
  }

  const advance = prepareCheckpointAdvance({
    currentVersion: Number(checkpoint.version),
    currentCheckpoint: checkpoint.checkpointValue,
    runCheckpointBefore: checkpoint.checkpointValue,
    nextCheckpoint: input.checkpointAfter,
  });
  const checkpointEvidence = await canonicalJsonWithSha256({
    checkpointAfter: advance.checkpointAfter,
    checkpointBefore: advance.checkpointBefore,
    nextVersion: advance.nextVersion,
    previousVersion: advance.previousVersion,
    runId,
    sourceId: input.sourceId,
  });
  statements.push(
    input.db.prepare(`
      UPDATE market_ingestion_runs
      SET status = 'SUCCEEDED', checkpoint_after = ?, completed_at = ?
      WHERE id = ? AND status = 'RUNNING' AND completed_at IS NULL
        AND checkpoint_before IS ?
    `).bind(input.checkpointAfter, input.now, runId, checkpoint.checkpointValue),
    input.db.prepare(`
      INSERT INTO market_checkpoint_events (
        id, source_id, run_id, data_mode, previous_version, next_version,
        checkpoint_before, checkpoint_after, evidence_sha256, occurred_at
      ) VALUES (?, ?, ?, 'SHADOW', ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID(), input.sourceId, runId, advance.previousVersion,
      advance.nextVersion, advance.checkpointBefore, advance.checkpointAfter,
      checkpointEvidence.sha256, input.now,
    ),
    input.db.prepare(`
      UPDATE market_source_checkpoints
      SET checkpoint_value = ?, version = ?, last_run_id = ?, updated_at = ?
      WHERE source_id = ? AND data_mode = 'SHADOW'
    `).bind(
      input.checkpointAfter, advance.nextVersion, runId, input.now,
      input.sourceId,
    ),
  );
  try {
    await input.db.batch(statements);
    return { runId, rawEvidenceId, offerId, status: "SUCCEEDED", identityDecision: decision, replayed: false };
  } catch (error) {
    await recordIngestionFailure({
      db: input.db,
      runId,
      errorCode: "STALE_CHECKPOINT",
      detail: {
        checkpointAfter: input.checkpointAfter,
        checkpointBefore: checkpoint.checkpointValue,
        checkpointVersion: Number(checkpoint.version),
        errorName: error instanceof Error ? error.name : "UnknownError",
        offerId,
        rawEvidenceId,
      },
      now: input.now,
      terminalStatus: "FAILED",
    });
    return { runId, rawEvidenceId, offerId, status: "FAILED", identityDecision: null, replayed: false };
  }
}
