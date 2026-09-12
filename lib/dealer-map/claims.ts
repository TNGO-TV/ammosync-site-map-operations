export const CLAIM_STATUSES = { PENDING: "Pending", NEEDS_INFO: "Needs information", VERIFIED: "Verified representative", REJECTED: "Rejected" } as const;
export type ClaimStatus = keyof typeof CLAIM_STATUSES;
export type ClaimRecord = { id: string; license_id: string; license_number: string | null; state_code: string | null; business_name: string | null; address_key: string; contact_name: string; business_role: string; claimant_email: string; note: string; status: ClaimStatus; version: number; created_at: string; reviewed_at: string | null };
export type ClaimEvent = { status: ClaimStatus; recorded_at: string; note: string };
export function validateClaimReview(input: Record<string,unknown>) {
  if(typeof input.id !== "string" || !/^[a-zA-Z0-9_-]{8,180}$/.test(input.id)) throw new Error("Select a claim.");
  if(typeof input.status !== "string" || !Object.hasOwn(CLAIM_STATUSES,input.status)) throw new Error("Choose a claim decision.");
  const note=typeof input.note === "string"?input.note.trim():"";
  if(note.length<8 || note.length>1000) throw new Error("Record your verification evidence or review reason (8–1,000 characters).");
  if(input.status === "VERIFIED" && input.confirmRepresentative !== true) throw new Error("Confirm that you independently verified this person's authority for this location.");
  if(!Number.isSafeInteger(input.version) || Number(input.version)<0) throw new Error("Reload the claim before reviewing it.");
  return {id:input.id,status:input.status as ClaimStatus,note,version:Number(input.version)};
}
export function claimLocation(claim: ClaimRecord) {
  let parts: unknown=[];try{parts=JSON.parse(claim.address_key);}catch{/* Legacy invalid identity stays unresolved. */}
  const address=Array.isArray(parts)?parts:[];
  const name=claim.business_name || (typeof address[0] === "string" ? address[0] : "Unresolved dealer");
  const state=claim.state_code || (typeof address[3] === "string" ? address[3] : "");
  return {name,state,query:claim.license_number || (typeof address[0] === "string"?address[0]:""),licenseId:claim.license_id};
}
