// Dealer map search: server-only read of the AmmoSync registry API.
// Read-only. No D1, no writes. Street and ZIP never leave the server: records are
// projected to name + city + state + website + a city/state centroid before they reach the browser.
// Street stays searchable because the registry matches `q` against premise street server-side.
import cityCentroidsJson from "./data/us-city-centroids.json" with { type: "json" };
import stateCentroidsJson from "./data/us-state-centroids.json" with { type: "json" };

const cityCentroids = cityCentroidsJson as unknown as Record<string, Record<string, [number, number]>>;
const stateCentroids = stateCentroidsJson as unknown as Record<string, [number, number]>;

export const REGISTRY_ENDPOINT = "https://registry.ammosync.com/v1/registry";
export const DEALER_SEARCH_LIMIT = 100;
export const DEALER_SEARCH_CACHE_SECONDS = 300;
export const DEALER_SEARCH_DEFAULT_STATE = "NV";
const STATE = /^[A-Z]{2}$/;

export const US_STATES = Object.keys(stateCentroids).sort();

export type DealerSearchQuery = { state: string; q: string; limit: number };

export type MapDealer = {
  id: string;
  name: string;
  city: string;
  state: string;
  website: string | null;
  status: "UNJOINED";
  lat: number;
  lon: number;
  placement: "city" | "state";
};

export type DealerSearchResult = {
  dealers: MapDealer[];
  stateRecordCount: number;
  sourcePeriod: string | null;
};

export class DealerSearchError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function parseDealerSearch(params: URLSearchParams): DealerSearchQuery {
  const state = (params.get("state") ?? DEALER_SEARCH_DEFAULT_STATE).trim().toUpperCase();
  if (!STATE.test(state) || !US_STATES.includes(state)) throw new DealerSearchError(400, "Choose a US state.");
  const q = (params.get("q") ?? "").trim().replace(/\s+/g, " ");
  if (q.length === 1 || q.length > 100) throw new DealerSearchError(400, "Search needs 2 to 100 characters.");
  return { state, q, limit: DEALER_SEARCH_LIMIT };
}

const normaliseCity = (city: string) => city.trim().toUpperCase().replace(/\s+/g, " ").replace(/^(ST|ST\.|SAINT) /, "SAINT ");

export function centroidFor(city: string, state: string): { lat: number; lon: number; placement: "city" | "state" } | null {
  const cities = cityCentroids[state];
  const key = city.trim().toUpperCase().replace(/\s+/g, " ");
  const hit = cities?.[key] ?? cities?.[normaliseCity(key)] ?? cities?.[key.replace(/^SAINT /, "ST. ")] ?? cities?.[key.replace(/^SAINT /, "SAINT ")];
  if (hit) return { lat: hit[0], lon: hit[1], placement: "city" };
  const st = stateCentroids[state];
  return st ? { lat: st[0], lon: st[1], placement: "state" } : null;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const titleCase = (v: string) => v.toLowerCase().replace(/(^|[\s\-(/&#.])([a-z])/g, (_m, pre: string, c: string) => pre + c.toUpperCase());

function safeWebsite(v: unknown): string | null {
  const raw = text(v);
  if (!raw) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url.origin + (url.pathname === "/" ? "" : url.pathname);
  } catch {
    return null;
  }
}

// Allow-list projection. Anything not named here (premiseStreet, premiseZip, licenseNumber, ...) is dropped.
export function projectDealer(record: unknown, state: string): MapDealer | null {
  if (!record || typeof record !== "object") return null;
  const r = record as Record<string, unknown>;
  const id = text(r.licenseId);
  const recordState = text(r.premiseState).toUpperCase();
  const city = text(r.premiseCity);
  const name = text(r.businessName) || text(r.licenseName);
  if (!id || !name || !city || recordState !== state) return null;
  const point = centroidFor(city, state);
  if (!point) return null;
  return { id, name: titleCase(name), city: titleCase(city), state, website: safeWebsite(r.website), status: "UNJOINED", ...point };
}

export function projectRegistryResponse(body: unknown, state: string): DealerSearchResult {
  if (!body || typeof body !== "object" || !Array.isArray((body as { records?: unknown }).records)) {
    throw new DealerSearchError(502, "Registry response invalid");
  }
  const { records, snapshot } = body as { records: unknown[]; snapshot?: { sourcePeriod?: unknown; recordCount?: unknown } | null };
  const dealers = records.slice(0, DEALER_SEARCH_LIMIT).map((r) => projectDealer(r, state)).filter((d): d is MapDealer => d !== null);
  return {
    dealers,
    stateRecordCount: typeof snapshot?.recordCount === "number" ? snapshot.recordCount : dealers.length,
    sourcePeriod: typeof snapshot?.sourcePeriod === "string" ? snapshot.sourcePeriod : null,
  };
}

type CacheEntry = { at: number; value: DealerSearchResult };
const memory = new Map<string, CacheEntry>();
const MEMORY_MAX = 200;

export const dealerSearchCacheKey = (query: DealerSearchQuery) => `${query.state}|${query.q.toLowerCase()}|${query.limit}`;

export function clearDealerSearchCache() {
  memory.clear();
}

export async function searchDealers(
  query: DealerSearchQuery,
  token: string | undefined,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
): Promise<DealerSearchResult> {
  if (typeof token !== "string" || token.length === 0) throw new DealerSearchError(503, "Registry not configured");
  const key = dealerSearchCacheKey(query);
  const cached = memory.get(key);
  if (cached && now() - cached.at < DEALER_SEARCH_CACHE_SECONDS * 1000) return cached.value;

  const url = new URL(REGISTRY_ENDPOINT);
  url.search = new URLSearchParams({ state: query.state, limit: String(query.limit), ...(query.q ? { q: query.q } : {}) }).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  let response: Response;
  try {
    response = await fetcher(url.toString(), {
      method: "GET",
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
      redirect: "manual",
      signal: controller.signal,
    });
  } catch {
    throw new DealerSearchError(502, "Registry unavailable");
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new DealerSearchError(response.status === 429 ? 429 : 502, "Registry unavailable");
  }
  const raw = await response.text();
  if (raw.length > 1024 * 1024) throw new DealerSearchError(502, "Registry response too large");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new DealerSearchError(502, "Registry response invalid");
  }
  const value = projectRegistryResponse(body, query.state);
  if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value as string);
  memory.set(key, { at: now(), value });
  return value;
}
