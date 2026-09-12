import { ownerSignOutResponse } from "@/lib/owner-google-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const returnTo = new URL(request.url).searchParams.get("return_to") ?? "/";
  return ownerSignOutResponse(returnTo);
}

export async function POST(request: Request): Promise<Response> {
  const returnTo = new URL(request.url).searchParams.get("return_to") ?? "/";
  return ownerSignOutResponse(returnTo);
}
