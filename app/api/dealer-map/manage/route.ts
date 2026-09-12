import { getD1 } from "@/db";
import { requireTervoryOwner, tervoryError } from "@/lib/tervory/http";
import { addressKey, validateProfile, type MapProfile } from "@/lib/dealer-map/contracts";
import { mapBody, resolveMapLocation } from "@/lib/dealer-map/mutations";
import { pilotProfile } from "@/lib/dealer-map/pilot";
export async function GET(request: Request) {
  try {
    await requireTervoryOwner();
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!id || id.length > 180) return Response.json({ message: "Select a location." }, { status: 400 });
    const params = new URL(request.url).searchParams;
    const location = await resolveMapLocation({ licenseId: id, licenseNumber: params.get("license"), state: params.get("state") });
    const db = getD1();
    const [profile, events, claims] = await Promise.all([
      db.prepare("SELECT * FROM dealer_map_profiles WHERE license_id = ?").bind(id).first<MapProfile>(),
      db.prepare("SELECT recorded_at, note, profile_json FROM dealer_map_events WHERE license_id = ? ORDER BY version DESC LIMIT 20").bind(id).all(),
      db.prepare("SELECT contact_name, business_role, claimant_email, note, created_at FROM dealer_map_claims WHERE license_id = ? ORDER BY created_at DESC LIMIT 20").bind(id).all(),
    ]);
    const addressChanged = !!profile && profile.address_key !== addressKey(location);
    const reviewedProfile = addressChanged ? { ...profile, participation: "UNJOINED", latitude_e6: null, longitude_e6: null, precision: null, coordinate_source: null, coordinates_public: 0 } : pilotProfile(location, profile);
    return Response.json({ profile: reviewedProfile, premiseAddress: [location.premiseStreet, location.premiseCity, location.premiseState, location.premiseZip].join(", "), addressChanged, events: events.results, claims: claims.results }, { headers: { "cache-control": "private, no-store" } });
  } catch (e) { return tervoryError(e, crypto.randomUUID()); }
}
export async function POST(request: Request) {
  let owner;
  try { owner = await requireTervoryOwner(); } catch (e) { return tervoryError(e, crypto.randomUUID()); }
  try {
    const input = await mapBody(request), value = validateProfile(input), location = await resolveMapLocation(input), db = getD1();
    const current = await db.prepare("SELECT version FROM dealer_map_profiles WHERE license_id = ?").bind(location.licenseId).first<{ version: number }>();
    if ((current?.version ?? 0) !== value.version) return Response.json({ message: "Another review changed this profile. Reload before saving." }, { status: 409 });
    const version = value.version + 1, now = new Date().toISOString(), key = addressKey(location);
    await db.batch([
      db.prepare("INSERT INTO dealer_map_events (id, license_id, version, actor_id, recorded_at, note, profile_json) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), location.licenseId, version, owner.id, now, value.note, JSON.stringify({ ...value, addressKey: key })),
      db.prepare(`INSERT INTO dealer_map_profiles (license_id,address_key,participation,latitude_e6,longitude_e6,precision,coordinate_source,coordinates_public,updated_at,updated_by,version) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(license_id) DO UPDATE SET address_key=excluded.address_key, participation=excluded.participation, latitude_e6=excluded.latitude_e6, longitude_e6=excluded.longitude_e6, precision=excluded.precision, coordinate_source=excluded.coordinate_source, coordinates_public=excluded.coordinates_public, updated_at=excluded.updated_at, updated_by=excluded.updated_by, version=excluded.version`).bind(location.licenseId,key,value.participation,value.latitude,value.longitude,value.precision,value.source,value.public,now,owner.id,version),
    ]);
    return Response.json({ saved: true, version }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const message = e instanceof Error && !/SQL|D1|constraint|Registry/i.test(e.message) ? e.message : "The profile could not be saved. Reload and try again.";
    return Response.json({ message }, { status: 400 });
  }
}
