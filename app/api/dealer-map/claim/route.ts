import { requireDealerClaimActor } from "@/lib/audience-access";
import { getD1 } from "@/db";
import { addressKey } from "@/lib/dealer-map/contracts";
import { getDeskDealerClaim, insertDeskDealerClaim } from "@/lib/demo-dealer-writes";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { mapBody, resolveMapLocation } from "@/lib/dealer-map/mutations";
import { ReviewHttpError } from "@/lib/review-error";
export async function POST(request: Request) {
  let actor;
  try {
    actor = await requireDealerClaimActor();
  } catch (e) {
    if (e instanceof ReviewHttpError) {
      return Response.json({ message: e.message }, { status: e.status });
    }
    throw e;
  }
  const user = actor.identity;
  if (!user.email) return Response.json({ message: "Sign in before claiming a profile." }, { status: 401 });
  try {
    const input = await mapBody(request);
    if (input.authorized !== true) throw new Error("Confirm that you are authorized to represent this location.");
    for (const key of ["contactName", "businessRole", "note"]) {
      if (typeof input[key] !== "string" || input[key].trim().length < 2 || input[key].length > (key === "note" ? 1000 : 120)) throw new Error("Complete your name, business role and verification details.");
    }
    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      const saved = await insertDeskDealerClaim({
        claimantId: user.userId,
        claimantEmail: user.email,
        licenseId: String(input.licenseId),
        licenseNumber: String(input.licenseNumber),
        contactName: String(input.contactName).trim(),
        businessRole: String(input.businessRole).trim(),
        note: String(input.note).trim(),
      });
      return Response.json({ reference: saved.id, status: saved.status }, { headers: { "cache-control": "no-store" } });
    }
    const location = await resolveMapLocation(input), db = getD1();
    // One request per identity/location; retries do not duplicate claims. An atomic account cap
    // prevents a signed-in client creating unlimited requests. No participation state changes here.
    await db.prepare(`INSERT INTO dealer_map_claims (id,license_id,address_key,claimant_id,claimant_email,contact_name,business_role,note,created_at,license_number,state_code,business_name) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM dealer_map_claims WHERE claimant_id=?) < 10 ON CONFLICT(license_id,claimant_id) DO NOTHING`).bind(crypto.randomUUID(),location.licenseId,addressKey(location),user.userId,user.email,String(input.contactName).trim(),String(input.businessRole).trim(),String(input.note).trim(),new Date().toISOString(),location.licenseNumber,location.premiseState,location.businessName || location.licenseName,user.userId).run();
    const saved = await db.prepare("SELECT id,status FROM dealer_map_claims WHERE license_id=? AND claimant_id=?").bind(location.licenseId,user.userId).first<{ id: string; status: string }>();
    if (!saved) return Response.json({ message: "You have reached the limit of ten profile claims." }, { status: 429 });
    return Response.json({ reference: saved.id, status: saved.status }, { headers: { "cache-control": "no-store" } });
  } catch (e) { return Response.json({ message: e instanceof Error && !/SQL|D1|constraint|Registry/i.test(e.message) ? e.message : "Your claim could not be saved. Please try again." }, { status: 400 }); }
}

export async function GET(request: Request) {
  let actor;
  try {
    actor = await requireDealerClaimActor();
  } catch (e) {
    if (e instanceof ReviewHttpError) {
      return Response.json({ message: e.message }, { status: e.status });
    }
    throw e;
  }
  const user = actor.identity;
  const licenseId = new URL(request.url).searchParams.get("id") || "";
  if (!licenseId || licenseId.length > 180) return Response.json({message:"Select a location."},{status:400});
  try {
    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      const claim = await getDeskDealerClaim({ claimantId: user.userId, licenseId });
      return Response.json({claim},{headers:{"cache-control":"private, no-store"}});
    }
    const claim = await getD1().prepare("SELECT id,status,created_at,reviewed_at FROM dealer_map_claims WHERE license_id=? AND claimant_id=?").bind(licenseId,user.userId).first();
    return Response.json({claim},{headers:{"cache-control":"private, no-store"}});
  } catch {return Response.json({message:"Claim status is temporarily unavailable."},{status:503});}
}
