// Sites provides one native R2 binding. Tervory and the owner research inbox
// share it through disjoint, code-owned object-key prefixes.
export const TERVORY_FILE_BINDING = "RESEARCH_EVIDENCE";
export const TERVORY_MAX_SOURCE_BYTES = 32 * 1024 * 1024;
export const TERVORY_MAX_TRANSPORT_BYTES = TERVORY_MAX_SOURCE_BYTES;
export const TERVORY_MAX_MULTIPART_BYTES =
  TERVORY_MAX_TRANSPORT_BYTES + 128 * 1024;
export const TERVORY_PROCESSING_BATCH_SIZE = 100;
export const TERVORY_MAX_SEARCH_VALUE_BYTES = 48;

export const TERVORY_DATASET_KINDS = [
  "ATF_FFL_COMPLETE",
  "ATF_FFL_STATE",
] as const;

export type TervoryDatasetKind = (typeof TERVORY_DATASET_KINDS)[number];

export const TERVORY_ENRICHMENT_STATES = ["AZ", "NV", "TX", "GA", "FL", "CA"] as const;

export const TERVORY_ENRICHMENT_FIELDS = [
  "WEBSITE",
  "BUSINESS_EMAIL",
  "TELEPHONE",
  "CONTACT_NAME",
] as const;

export type TervoryEnrichmentField = (typeof TERVORY_ENRICHMENT_FIELDS)[number];

const SOURCE_PERIOD_PATTERN = /^(?:19|20)[0-9]{2}-(?:0[1-9]|1[0-2])$/u;
const STATE_CODE_PATTERN = /^[A-Z]{2}$/u;

export function isTervoryDatasetKind(value: unknown): value is TervoryDatasetKind {
  return typeof value === "string"
    && (TERVORY_DATASET_KINDS as readonly string[]).includes(value);
}

export function isTervorySourcePeriod(value: unknown): value is string {
  return typeof value === "string" && SOURCE_PERIOD_PATTERN.test(value);
}

export function normalizeTervoryStateCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const stateCode = value.trim().toUpperCase();
  return STATE_CODE_PATTERN.test(stateCode) ? stateCode : null;
}

export function isTervoryEnrichmentState(stateCode: string): boolean {
  return TERVORY_ENRICHMENT_STATES.includes(
    stateCode as (typeof TERVORY_ENRICHMENT_STATES)[number],
  );
}

export function isTervoryEnrichmentField(value: unknown): value is TervoryEnrichmentField {
  return typeof value === "string"
    && (TERVORY_ENRICHMENT_FIELDS as readonly string[]).includes(value);
}

export function normalizeTervoryRegistrySearch(value: string): string {
  const normalized = value.trim().toUpperCase().replace(/\s+/gu, " ");
  const encoder = new TextEncoder();
  let bounded = "";
  for (const character of normalized) {
    if (encoder.encode(bounded + character).byteLength > TERVORY_MAX_SEARCH_VALUE_BYTES) break;
    bounded += character;
  }
  return bounded;
}

export function requireOfficialAtfUrl(value: unknown): string {
  if (typeof value !== "string" || value.length < 12 || value.length > 2_048) {
    throw new Error("An official ATF source URL is required.");
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("The ATF source URL is invalid.");
  }
  if (url.protocol !== "https:" || url.username || url.password
    || (url.hostname !== "atf.gov" && !url.hostname.endsWith(".atf.gov"))) {
    throw new Error("The source URL must be an HTTPS page on atf.gov.");
  }
  url.hash = "";
  return url.toString();
}

export function safeTervoryFilename(value: string): string {
  const leaf = value.split(/[\\/]/u).at(-1)?.trim() ?? "";
  const safe = leaf.replace(/[^a-zA-Z0-9._-]+/gu, "-").replace(/^-+|-+$/gu, "");
  return (safe || "atf-source.csv").slice(0, 160);
}
