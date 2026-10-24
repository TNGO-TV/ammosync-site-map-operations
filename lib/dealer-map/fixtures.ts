// Fixture dealers for /dealer-map when REGISTRY_API_TOKEN is not set yet.
// Server-only. No street, ZIP or license numbers. No demo chrome.
// Live registry path takes over once the token is on ammosync-site.
import cityCentroidsJson from "./data/us-city-centroids.json" with { type: "json" };
import stateCentroidsJson from "./data/us-state-centroids.json" with { type: "json" };
import type { DealerSearchQuery, DealerSearchResult, MapDealer } from "./street-search.ts";

const cityCentroids = cityCentroidsJson as unknown as Record<string, Record<string, [number, number]>>;
const stateCentroids = stateCentroidsJson as unknown as Record<string, [number, number]>;

type FixtureSeed = { id: string; name: string; city: string; state: string };

const SEEDS: FixtureSeed[] = [
  { id: "fixture_az_pof_usa", name: "POF USA", city: "Phoenix", state: "AZ" },
  { id: "fixture_az_sportsmans_239", name: "Sportsman's Warehouse #239", city: "Flagstaff", state: "AZ" },
  { id: "fixture_az_diamondback", name: "Diamondback Shooting Sports", city: "Tucson", state: "AZ" },
  { id: "fixture_az_cabelas", name: "Cabela's", city: "Glendale", state: "AZ" },
  { id: "fixture_az_bass_pro", name: "Bass Pro Shops", city: "Mesa", state: "AZ" },
];

function pointFor(city: string, state: string): { lat: number; lon: number; placement: "city" | "state" } | null {
  const key = city.trim().toUpperCase().replace(/\s+/g, " ");
  const hit = cityCentroids[state]?.[key];
  if (hit) return { lat: hit[0], lon: hit[1], placement: "city" };
  const st = stateCentroids[state];
  return st ? { lat: st[0], lon: st[1], placement: "state" } : null;
}

function toDealer(seed: FixtureSeed): MapDealer | null {
  const point = pointFor(seed.city, seed.state);
  if (!point) return null;
  return {
    id: seed.id,
    name: seed.name,
    city: seed.city,
    state: seed.state,
    website: null,
    status: "UNJOINED",
    lat: point.lat,
    lon: point.lon,
    placement: point.placement,
  };
}

let cached: MapDealer[] | null = null;
function allDealers(): MapDealer[] {
  if (!cached) cached = SEEDS.map(toDealer).filter((d): d is MapDealer => d !== null);
  return cached;
}

export const DEALER_MAP_FIXTURE_SOURCE_PERIOD = "fixture";

export function fixtureDealerSearch(query: DealerSearchQuery): DealerSearchResult {
  const q = query.q.trim().toLowerCase();
  const inState = allDealers().filter((d) => d.state === query.state);
  const dealers = (q
    ? inState.filter((d) => `${d.name} ${d.city} ${d.state}`.toLowerCase().includes(q))
    : inState
  ).slice(0, query.limit);
  return {
    dealers,
    stateRecordCount: inState.length,
    sourcePeriod: DEALER_MAP_FIXTURE_SOURCE_PERIOD,
  };
}
