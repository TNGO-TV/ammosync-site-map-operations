// Dealer map search: server-only read of the AmmoSync registry API.
// Read-only. No D1, no writes. Street and ZIP never leave the server: street + city + state are geocoded
// here (see geocode.ts) and records are projected to name + city + state + website + lat/lon before they reach the browser.
// Dealers that can't be geocoded yet fall back to their city point (or the state centre).
// Street stays searchable because the registry matches `q` against premise street server-side.
import cityCentroidsJson from "./data/us-city-centroids.json" with { type: "json" };
import { addressKey, geocodeAddresses, type GeocodeInput, type Point } from "./geocode.ts";
import { fixtureDealerSearch } from "./fixtures.ts";
import stateCentroidsJson from "./data/us-state-centroids.json" with { type: "json" };

const cityCentroids = cityCentroidsJson as unknown as Record<string, Record<string, [number, number]>>;
const stateCentroids = stateCentroidsJson as unknown as Record<string, [number, number]>;

export const REGISTRY_ENDPOINT = "https://registry.ammosync.com/v1/registry";
export const DEALER_SEARCH_LIMIT = 100;
export const DEALER_SEARCH_CACHE_SECONDS = 300;
export const REGISTRY_REQUESTS_PER_MINUTE = 60;
export const DEALER_SEARCH_DEFAULT_STATE = "AZ";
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
  placement: "address" | "city" | "state";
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
const KEEP_UPPER = new Set(["USA", "US", "LLC", "LLP", "LP", "FFL", "POF", "II", "III", "IV", "DBA", "ATF", "NRA", "PC"]);
const titleCase = (v: string) => v.toLowerCase().replace(/(^|[\s\-(/&#.])([a-z])/g, (_m, pre: string, c: string) => pre + c.toUpperCase());
// Names stay as given. Only names that are entirely uppercase are title-cased, and short all-caps tokens
// (USA, LLC, POF, FFL, ...) stay uppercase, so "POF USA" stays "POF USA".
export function displayName(v: string): string {
  if (!/[A-Z]/.test(v) || /[a-z]/.test(v)) return v;
  return titleCase(v).replace(/[A-Za-z]+/g, (w) => (KEEP_UPPER.has(w.toUpperCase()) ? w.toUpperCase() : w));
}
const displayCity = (v: string) => (/[a-z]/.test(v) ? v : titleCase(v));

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
export function geocodeInput(record: unknown, state: string): GeocodeInput | null {
  if (!record || typeof record !== "object") return null;
  const r = record as Record<string, unknown>;
  const street = text(r.premiseStreet), city = text(r.premiseCity);
  if (!street || !city || text(r.premiseState).toUpperCase() !== state) return null;
  return { key: addressKey(street, city, state), street, city, state, name: text(r.businessName) || text(r.licenseName) };
}

export function projectDealer(record: unknown, state: string, points?: ReadonlyMap<string, Point>): MapDealer | null {
  if (!record || typeof record !== "object") return null;
  const r = record as Record<string, unknown>;
  const id = text(r.licenseId);
  const recordState = text(r.premiseState).toUpperCase();
  const city = text(r.premiseCity);
  const name = text(r.businessName) || text(r.licenseName);
  if (!id || !name || !city || recordState !== state) return null;
  const input = geocodeInput(record, state);
  const real = input ? points?.get(input.key) : undefined;
  const point = real ? { lat: real.lat, lon: real.lon, placement: "address" as const } : centroidFor(city, state);
  if (!point) return null;
  return { id, name: displayName(name), city: displayCity(city), state, website: safeWebsite(r.website), status: "UNJOINED", ...point };
}

function registryRecords(body: unknown): unknown[] {
  if (!body || typeof body !== "object" || !Array.isArray((body as { records?: unknown }).records)) {
    throw new DealerSearchError(502, "Registry response invalid");
  }
  return (body as { records: unknown[] }).records.slice(0, DEALER_SEARCH_LIMIT);
}

export function projectRegistryResponse(body: unknown, state: string, points?: ReadonlyMap<string, Point>): DealerSearchResult {
  if (!body || typeof body !== "object" || !Array.isArray((body as { records?: unknown }).records)) {
    throw new DealerSearchError(502, "Registry response invalid");
  }
  const { records, snapshot } = body as { records: unknown[]; snapshot?: { sourcePeriod?: unknown; recordCount?: unknown } | null };
  const dealers = records.slice(0, DEALER_SEARCH_LIMIT).map((r) => projectDealer(r, state, points)).filter((d): d is MapDealer => d !== null);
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
  registryCalls.length = 0;
}

// Registry allows 60 requests a minute; stay under it per isolate (the response cache absorbs repeats).
const registryCalls: number[] = [];
function takeRegistrySlot(now: number): boolean {
  while (registryCalls.length && now - registryCalls[0] >= 60_000) registryCalls.shift();
  if (registryCalls.length >= REGISTRY_REQUESTS_PER_MINUTE) return false;
  registryCalls.push(now);
  return true;
}

export async function searchDealers(
  query: DealerSearchQuery,
  token: string | undefined,
  fetcher: typeof fetch = fetch,
  now: () => number = Date.now,
  geocode: (items: GeocodeInput[]) => Promise<ReadonlyMap<string, Point>> = (items) => geocodeAddresses(items, { fetcher, now }),
): Promise<DealerSearchResult> {
  // Fixtures until REGISTRY_API_TOKEN is on ammosync-site. No invented Coolify/distributor key wait.
  if (typeof token !== "string" || token.length === 0) return fixtureDealerSearch(query);

  const key = dealerSearchCacheKey(query);
  const cached = memory.get(key);
  if (cached && now() - cached.at < DEALER_SEARCH_CACHE_SECONDS * 1000) return cached.value;

  if (!takeRegistrySlot(now())) throw new DealerSearchError(429, "Registry rate limit");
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
    return fixtureDealerSearch(query);
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 429) throw new DealerSearchError(429, "Registry rate limit");
    return fixtureDealerSearch(query);
  }
  const raw = await response.text();
  if (raw.length > 1024 * 1024) throw new DealerSearchError(502, "Registry response too large");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fixtureDealerSearch(query);
  }
  const records = registryRecords(body);
  const inputs = records.map((r) => geocodeInput(r, query.state)).filter((g): g is GeocodeInput => g !== null);
  let points: ReadonlyMap<string, Point> = new Map();
  try {
    points = await geocode(inputs);
  } catch {
    // geocoding is best effort: dealers fall back to their city point
  }
  const value = projectRegistryResponse(body, query.state, points);
  if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value as string);
  memory.set(key, { at: now(), value });
  return value;
}
