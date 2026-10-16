// Server-only geocoding for dealer dots. Street + city + state go to the free US Census geocoder
// (batch endpoint, no key); misses fall back to OSM Nominatim within its usage policy
// (identifying User-Agent, at most 1 request per second, small per-request cap, results cached).
// Only lat/lon ever leaves this module. Street and ZIP are never returned or logged. No D1.
export const CENSUS_BATCH_ENDPOINT = "https://geocoding.geo.census.gov/geocoder/locations/addressbatch";
export const NOMINATIM_ENDPOINT = "https://nominatim.openstreetmap.org/search";
export const GEOCODE_USER_AGENT = "AmmoSync-dealer-map/1.0 (+https://ammosync.com; support@ammosync.com)";
export const GEOCODE_HIT_TTL_SECONDS = 30 * 24 * 3600;
export const GEOCODE_MISS_TTL_SECONDS = 6 * 3600;
export const NOMINATIM_MIN_GAP_MS = 1100;
export const NOMINATIM_MAX_PER_REQUEST = 4;
const CACHE_ORIGIN = "https://dealer-map-geocode.internal/v1";

export type GeocodeInput = { key: string; street: string; city: string; state: string; name: string };
export type Point = { lat: number; lon: number };
type Entry = { at: number; point: Point | null };

const memory = new Map<string, Entry>();
const MEMORY_MAX = 5000;
let nominatimNext = 0;

export function clearGeocodeCache() {
  memory.clear();
  nominatimNext = 0;
}

export const addressKey = (street: string, city: string, state: string) =>
  [street, city, state].map((s) => s.trim().toUpperCase().replace(/\s+/g, " ")).join("|");

const inState = (p: Point) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && p.lat > 17 && p.lat < 72 && p.lon > -180 && p.lon < -64;

type Deps = { fetcher: typeof fetch; now: () => number; sleep: (ms: number) => Promise<void>; edgeCache: Cache | null };

function defaultEdgeCache(): Cache | null {
  const c = (globalThis as { caches?: { default?: Cache } }).caches;
  return c?.default ?? null;
}

async function readCached(key: string, deps: Deps): Promise<Entry | undefined> {
  const hit = memory.get(key);
  if (hit && deps.now() - hit.at < (hit.point ? GEOCODE_HIT_TTL_SECONDS : GEOCODE_MISS_TTL_SECONDS) * 1000) return hit;
  if (!deps.edgeCache) return undefined;
  try {
    const res = await deps.edgeCache.match(`${CACHE_ORIGIN}/${encodeURIComponent(key)}`);
    if (!res) return undefined;
    const body = (await res.json()) as { point: Point | null };
    const entry = { at: deps.now(), point: body.point && inState(body.point) ? body.point : null };
    remember(key, entry);
    return entry;
  } catch {
    return undefined;
  }
}

function remember(key: string, entry: Entry) {
  if (memory.size >= MEMORY_MAX) memory.delete(memory.keys().next().value as string);
  memory.set(key, entry);
}

async function store(key: string, point: Point | null, deps: Deps) {
  remember(key, { at: deps.now(), point });
  if (!deps.edgeCache) return;
  const ttl = point ? GEOCODE_HIT_TTL_SECONDS : GEOCODE_MISS_TTL_SECONDS;
  try {
    await deps.edgeCache.put(`${CACHE_ORIGIN}/${encodeURIComponent(key)}`,
      new Response(JSON.stringify({ point }), { headers: { "content-type": "application/json", "cache-control": `max-age=${ttl}` } }));
  } catch {
    // cache is best effort
  }
}

const csvCell = (v: string) => `"${v.replace(/"/g, "'").replace(/[\r\n]+/g, " ")}"`;

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

// One Census batch request for every uncached address (the endpoint takes up to 10,000 rows).
export async function censusBatch(items: readonly GeocodeInput[], fetcher: typeof fetch): Promise<Map<string, Point>> {
  const found = new Map<string, Point>();
  if (items.length === 0) return found;
  const csv = items.map((it, i) => [String(i), it.street, it.city, it.state, ""].map(csvCell).join(",")).join("\n") + "\n";
  const form = new FormData();
  form.append("benchmark", "Public_AR_Current");
  form.append("addressFile", new Blob([csv], { type: "text/csv" }), "addresses.csv");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetcher(CENSUS_BATCH_ENDPOINT, { method: "POST", body: form, headers: { "user-agent": GEOCODE_USER_AGENT }, signal: controller.signal });
    if (!res.ok) { await res.body?.cancel(); return found; }
    const text = await res.text();
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const cols = parseCsvLine(line);
      const item = items[Number(cols[0])];
      if (!item || cols[2] !== "Match" || !cols[5]) continue;
      const [lon, lat] = cols[5].split(",").map(Number);
      const point = { lat, lon };
      if (inState(point)) found.set(item.key, point);
    }
  } catch {
    // Census unavailable: callers fall back
  } finally {
    clearTimeout(timer);
  }
  return found;
}

const storeName = (name: string) => name.replace(/\s*#\s*\d+\s*$/, "").replace(/\b(INC|LLC|CORP|CO|LTD)\b\.?/gi, "").replace(/[,\s]+$/, "").trim();

async function nominatim(params: Record<string, string>, houseNumber: string | null, deps: Deps): Promise<Point | null> {
  const wait = nominatimNext - deps.now();
  if (wait > 0) await deps.sleep(wait);
  nominatimNext = deps.now() + NOMINATIM_MIN_GAP_MS;
  const url = new URL(NOMINATIM_ENDPOINT);
  url.search = new URLSearchParams({ ...params, countrycodes: "us", format: "jsonv2", limit: "1" }).toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await deps.fetcher(url.toString(), { headers: { "user-agent": GEOCODE_USER_AGENT, accept: "application/json" }, signal: controller.signal });
    if (!res.ok) { await res.body?.cancel(); return null; }
    const rows = (await res.json()) as Array<{ lat?: string; lon?: string; display_name?: string }>;
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (!row) return null;
    // A name search must land on the same street number, or it may be another branch.
    if (houseNumber && !new RegExp(`(^|[ ,])${houseNumber}([ ,]|$)`).test(row.display_name ?? "")) return null;
    const point = { lat: Number(row.lat), lon: Number(row.lon) };
    return inState(point) ? point : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function nominatimLookup(item: GeocodeInput, deps: Deps, budget: { left: number }): Promise<Point | null> {
  if (budget.left <= 0) return null;
  budget.left--;
  const byAddress = await nominatim({ street: item.street, city: item.city, state: item.state }, null, deps);
  if (byAddress || budget.left <= 0 || !item.name) return byAddress;
  budget.left--;
  const houseNumber = item.street.match(/^\d+/)?.[0] ?? null;
  return nominatim({ amenity: storeName(item.name), city: item.city, state: item.state }, houseNumber, deps);
}

export async function geocodeAddresses(
  items: readonly GeocodeInput[],
  options: Partial<Deps> = {},
): Promise<Map<string, Point>> {
  const deps: Deps = {
    fetcher: options.fetcher ?? fetch,
    now: options.now ?? Date.now,
    sleep: options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
    edgeCache: options.edgeCache === undefined ? defaultEdgeCache() : options.edgeCache,
  };
  const out = new Map<string, Point>();
  const unique = [...new Map(items.filter((it) => it.street && it.city && it.state).map((it) => [it.key, it])).values()];
  const todo: GeocodeInput[] = [];
  for (const it of unique) {
    const cached = await readCached(it.key, deps);
    if (cached) { if (cached.point) out.set(it.key, cached.point); }
    else todo.push(it);
  }
  if (todo.length === 0) return out;
  const census = await censusBatch(todo, deps.fetcher);
  const budget = { left: NOMINATIM_MAX_PER_REQUEST };
  for (const it of todo) {
    let point = census.get(it.key) ?? null;
    if (!point) {
      if (budget.left <= 0) continue; // not tried yet: leave uncached so a later request tries it
      point = await nominatimLookup(it, deps, budget);
    }
    await store(it.key, point, deps);
    if (point) out.set(it.key, point);
  }
  return out;
}
