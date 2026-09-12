import { getD1 } from "@/db";
import { requireTervoryOwner, tervoryError } from "@/lib/tervory/http";
import { mapBody } from "@/lib/dealer-map/mutations";
import { CLAIM_STATUSES, claimLocation, validateClaimReview, type ClaimRecord, type ClaimEvent } from "@/lib/dealer-map/claims";
import { addressKey, mapQuery } from "@/lib/dealer-map/contracts";
import { readMapRegistry } from "@/lib/dealer-map/registry";
const headers={"cache-control":"private, no-store"};
export async function GET(request:Request){
  try{
    await requireTervoryOwner();
    const params=new URL(request.url).searchParams,db=getD1(),id=params.get("id");
    if(id){
      if(id.length>180)return Response.json({message:"Invalid claim."},{status:400,headers});
      const claim=await db.prepare("SELECT * FROM dealer_map_claims WHERE id=?").bind(id).first<ClaimRecord>();
      if(!claim)return Response.json({message:"Claim not found."},{status:404,headers});
      const events=await db.prepare("SELECT status,recorded_at,note FROM dealer_claim_events WHERE claim_id=? ORDER BY version DESC LIMIT 30").bind(id).all<ClaimEvent>();
      return Response.json({claim,events:events.results},{headers});
    }
    const status=params.get("status") || "PENDING";
    if(!Object.hasOwn(CLAIM_STATUSES,status))return Response.json({message:"Choose an inbox status."},{status:400,headers});
    const cursorTime=params.get("before") || "",cursorId=params.get("beforeId") || "";
    if((cursorTime || cursorId) && (!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(cursorTime) || !/^[a-zA-Z0-9_-]{8,180}$/.test(cursorId)))return Response.json({message:"Invalid inbox cursor."},{status:400,headers});
    const bindings=cursorTime?[status,cursorTime,cursorTime,cursorId]:[status];
    const rows=await db.prepare(`SELECT * FROM dealer_map_claims WHERE status=? ${cursorTime?"AND (created_at < ? OR (created_at = ? AND id < ?))":""} ORDER BY created_at DESC,id DESC LIMIT 51`).bind(...bindings).all<ClaimRecord>();
    const counts=await db.prepare("SELECT status,count(*) AS total FROM dealer_map_claims GROUP BY status").all<{status:string;total:number}>();
    const claims=rows.results.slice(0,50),last=claims.at(-1);
    return Response.json({claims,counts:Object.fromEntries(counts.results.map(r=>[r.status,r.total])),next:rows.results.length>50&&last?{before:last.created_at,beforeId:last.id}:null},{headers});
  }catch(e){return tervoryError(e,crypto.randomUUID());}
}
export async function POST(request:Request){
  let owner;try{owner=await requireTervoryOwner();}catch(e){return tervoryError(e,crypto.randomUUID());}
  try{
    const v=validateClaimReview(await mapBody(request)),db=getD1();
    const claim=await db.prepare("SELECT * FROM dealer_map_claims WHERE id=?").bind(v.id).first<ClaimRecord>();
    if(!claim)return Response.json({message:"Claim not found."},{status:404,headers});
    if(claim.version!==v.version)return Response.json({message:"This claim changed. Reload it before saving your decision."},{status:409,headers});
    if(v.status==="VERIFIED"){
      const identity=claimLocation(claim),query=mapQuery(new URLSearchParams({state:identity.state,q:identity.query}));
      const registry=await readMapRegistry(query.state,query.query);
      const current=registry.records.find(r=>r.licenseId===claim.license_id);
      if(!current || addressKey(current)!==claim.address_key)return Response.json({message:"The registry identity has changed or is unavailable. Resolve the location before verifying this claim."},{status:409,headers});
    }
    const now=new Date().toISOString(),version=v.version+1;
    await db.batch([
      db.prepare("INSERT INTO dealer_claim_events (id,claim_id,version,status,actor_id,recorded_at,note) VALUES (?,?,?,?,?,?,?)").bind(crypto.randomUUID(),v.id,version,v.status,owner.id,now,v.note),
      db.prepare("UPDATE dealer_map_claims SET status=?,version=?,reviewed_at=? WHERE id=? AND version=?").bind(v.status,version,now,v.id,v.version),
    ]);
    // Verification establishes representative authority only. Never mutate map participation here.
    return Response.json({saved:true,status:v.status,version},{headers});
  }catch(e){return Response.json({message:e instanceof Error&&!/SQL|D1|constraint/i.test(e.message)?e.message:"The claim could not be saved. Reload and try again."},{status:400,headers});}
}
