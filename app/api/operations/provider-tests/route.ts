import { errorResponse, jsonResponse, requireOwnerResearchMember, requireSameOriginJson } from "@/lib/review";
import { getProviderDiagnosticReport } from "@/lib/provider-diagnostics/server";

export const dynamic = "force-dynamic";
export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireOwnerResearchMember();
    return jsonResponse(getProviderDiagnosticReport(), { headers: { "x-request-id": requestId } });
  } catch (error) { return errorResponse(error, requestId); }
}
export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    await requireOwnerResearchMember();
    requireSameOriginJson(request);
    // Revalidation is deliberately local. It neither spends upstream quota nor changes acquisition time.
    return jsonResponse(getProviderDiagnosticReport(), { headers: { "x-request-id": requestId } });
  } catch (error) { return errorResponse(error, requestId); }
}
