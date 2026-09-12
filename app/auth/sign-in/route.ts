import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { beginGoogleOwnerSignIn } from "@/lib/owner-google-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const returnTo = url.searchParams.get("return_to") ?? "/";
  return beginGoogleOwnerSignIn({
    request,
    environment: getServerEnvironment(),
    returnTo,
  });
}
