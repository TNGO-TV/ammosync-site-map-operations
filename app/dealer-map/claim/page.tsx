import { requireAudienceAccess } from "@/lib/audience-access";
import { ClaimForm } from "./claim-form";
export const dynamic = "force-dynamic";
export default async function ClaimPage({ searchParams }: { searchParams: Promise<Record<string,string | string[] | undefined>> }) {
  const params = await searchParams;
  const id = typeof params.id === "string" ? params.id : "", state = typeof params.state === "string" ? params.state : "NV", license = typeof params.license === "string" ? params.license : "";
  return <SignedInClaim id={id} state={state} license={license} />;
}
async function SignedInClaim({ id, state, license }: { id:string; state:string; license:string }) {
  const returnTo = `/dealer-map/claim?${new URLSearchParams({id,state,license})}`;
  const access = await requireAudienceAccess("DEALER", returnTo);
  return <ClaimForm id={id} state={state} license={license} email={access.identity.email || ""} name={access.identity.displayName} />;
}
