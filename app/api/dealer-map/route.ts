import { getOwnerUser } from "@/lib/owner-user";
import { getD1 } from "@/db";
import { mapQuery, projectLocation, type MapProfile } from "@/lib/dealer-map/contracts";
import { listDeskDealerMap } from "@/lib/demo-dealer-writes";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { readMapRegistry } from "@/lib/dealer-map/registry";
import { NEVADA_PILOT, pilotProfile } from "@/lib/dealer-map/pilot";
import { ReviewHttpError } from "@/lib/review-error";

export async function GET(request: Request) {
  try {
    const owner = await getOwnerUser();
    if (!owner) {
      throw new ReviewHttpError(
        403,
        "OPERATIONS_REQUIRED",
        "Closest-dealer lookup is limited to AmmoSync operations.",
      );
    }
  } catch (e) {
    if (e instanceof ReviewHttpError) {
      return Response.json({ message: e.message }, { status: e.status });
    }
    throw e;
  }

  let query;
  try { query = mapQuery(new URL(request.url).searchParams); } catch (e) { return Response.json({ message: (e as Error).message }, { status: 400 }); }
  const runtimeMode = resolveRuntimeMode(getServerEnvironment());
  try {
    const scope = new URL(request.url).searchParams.get("scope");
    if (scope && scope !== "pilot") return Response.json({message:"Invalid map scope."},{status:400});
    if (scope === "pilot" && query.state !== "NV") return Response.json({message:"The pilot covers Nevada."},{status:400});
    const pilot = scope === "pilot" ? await Promise.all(NEVADA_PILOT.map(p=>readMapRegistry("NV",p.license))) : null;
    const data = pilot ? {snapshot:pilot[0].snapshot,records:pilot.flatMap((d,i)=>d.records.filter(r=>r.licenseId===NEVADA_PILOT[i].id)).filter(r=>!query.query || [r.businessName,r.licenseName,r.premiseCity,r.premiseZip,r.licenseNumber].join(" ").toLowerCase().includes(query.query.toLowerCase()))} : await readMapRegistry(query.state, query.query);
    const ids = data.records.map(r => r.licenseId);
    const profiles = ids.length ? (await getD1().prepare(`SELECT * FROM dealer_map_profiles WHERE license_id IN (${ids.map(() => "?").join(",")})`).bind(...ids).all<MapProfile>()).results : [];
    const byId = new Map(profiles.map(p => [p.license_id, p]));
    return Response.json({ locations: data.records.map(r => projectLocation(r, pilotProfile(r, byId.get(r.licenseId)))), sourcePeriod: data.snapshot?.sourcePeriod ?? null, stateRecordCount: data.snapshot?.recordCount ?? 0, limit: 100, fetchedAt: new Date().toISOString() }, { headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
  } catch {
    if (runtimeMode === "DEMO") {
      const locations = listDeskDealerMap({ state: query.state, query: query.query });
      return Response.json({
        locations,
        sourcePeriod: "DEMO Nevada pilot",
        stateRecordCount: locations.length,
        limit: 100,
        fetchedAt: new Date().toISOString(),
      }, { headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
    }
    return Response.json({ message: "The dealer directory is temporarily unavailable. Please try again." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
