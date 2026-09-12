import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { completeGoogleOwnerSignIn } from "@/lib/owner-google-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  return completeGoogleOwnerSignIn({
    request,
    environment: getServerEnvironment(),
  });
}
