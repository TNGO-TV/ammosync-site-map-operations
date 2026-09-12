export const MAP_STATES = { NV: "Nevada", AZ: "Arizona", CA: "California", TX: "Texas", GA: "Georgia", FL: "Florida" } as const;
export type MapState = keyof typeof MAP_STATES;
export type Participation = "JOINED" | "UNJOINED" | "PAUSED";
export const PARTICIPATION = {
  JOINED: { label: "Joined", color: "#19834b", symbol: "✓" },
  UNJOINED: { label: "Unjoined", color: "#707780", symbol: "○" },
  PAUSED: { label: "Paused", color: "#aa6819", symbol: "Ⅱ" },
} as const;
export type RegistryLocation = { licenseId: string; licenseNumber: string; licenseName: string; businessName: string | null; premiseStreet: string; premiseCity: string; premiseState: string; premiseZip: string; website: string | null };
export type MapProfile = { license_id: string; address_key: string; participation: Participation; latitude_e6: number | null; longitude_e6: number | null; precision: "ADDRESS" | "AREA" | null; coordinate_source: string | null; coordinates_public: number; updated_at: string; version: number };
export type DealerLocation = { id: string; licenseNumber: string; name: string; city: string; state: string; participation: Participation; website: string | null; coordinates: { latitude: number; longitude: number; precision: "ADDRESS" | "AREA" } | null; updatedAt: string | null; demo?: boolean };
export type MapResult = { locations: DealerLocation[]; sourcePeriod: string | null; stateRecordCount: number; limit: number; fetchedAt: string };
export function addressKey(r: RegistryLocation): string {
  return JSON.stringify([r.licenseName, r.premiseStreet, r.premiseCity, r.premiseState, r.premiseZip].map(s => s.trim().toUpperCase()));
}
export function publicWebsite(value: string | null): string | null {
  if (!value) return null;
  try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password ? u.href : null; } catch { return null; }
}
// Explicit public allowlist. Never spread registry records or owner profiles into public responses.
export function projectLocation(r: RegistryLocation, saved?: MapProfile): DealerLocation {
  const p = saved?.address_key === addressKey(r) ? saved : undefined;
  const valid = p && p.coordinates_public === 1 && p.coordinate_source && p.precision
    && typeof p.latitude_e6 === "number" && Math.abs(p.latitude_e6) <= 90e6
    && typeof p.longitude_e6 === "number" && Math.abs(p.longitude_e6) <= 180e6;
  return { id: r.licenseId, licenseNumber: r.licenseNumber, name: r.businessName || r.licenseName,
    city: r.premiseCity, state: r.premiseState,
    participation: p && Object.hasOwn(PARTICIPATION, p.participation) ? p.participation : "UNJOINED",
    website: publicWebsite(r.website),
    coordinates: valid ? { latitude: p.latitude_e6! / 1e6, longitude: p.longitude_e6! / 1e6, precision: p.precision! } : null,
    updatedAt: p?.updated_at ?? null };
}
export function mapQuery(input: URLSearchParams): { state: MapState; query: string } {
  const state = input.get("state") || "NV", query = (input.get("q") || "").trim();
  if (!Object.hasOwn(MAP_STATES, state)) throw new Error("Select one of the available states.");
  if (query.length > 100 || (query.length > 0 && query.length < 2)) throw new Error("Search using 2–100 characters.");
  return { state: state as MapState, query };
}
export function validateProfile(input: Record<string, unknown>) {
  if (typeof input.participation !== "string" || !Object.hasOwn(PARTICIPATION, input.participation)) throw new Error("Choose a participation status.");
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length < 8 || note.length > 1000) throw new Error("Record a review reason (8–1,000 characters).");
  if (input.participation === "JOINED" && input.confirmJoined !== true) throw new Error("Confirm that this location has completed onboarding.");
  const empty = input.latitude === "" && input.longitude === "";
  const lat = Number(input.latitude), lng = Number(input.longitude);
  if (!empty && (typeof input.latitude !== "string" || typeof input.longitude !== "string" || !input.latitude.trim() || !input.longitude.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)) throw new Error("Enter both valid coordinates, or leave both blank.");
  const source = typeof input.coordinateSource === "string" ? input.coordinateSource.trim() : "";
  if (!empty && (source.length < 8 || source.length > 500 || !["ADDRESS", "AREA"].includes(String(input.precision)))) throw new Error("Record the coordinate source and precision.");
  if (!Number.isSafeInteger(input.version) || Number(input.version) < 0) throw new Error("Reload this profile before saving.");
  return { participation: input.participation as Participation, note, latitude: empty ? null : Math.round(lat * 1e6), longitude: empty ? null : Math.round(lng * 1e6), precision: empty ? null : String(input.precision), source: empty ? null : source, public: !empty && input.coordinatesPublic === true ? 1 : 0, version: Number(input.version) };
}
