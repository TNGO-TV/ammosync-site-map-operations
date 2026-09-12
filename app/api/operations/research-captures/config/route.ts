import { getServerEnvironment } from "@/lib/integrations/server-environment";
import {
  publicOwnerCaptureConfiguration,
  resolveOwnerCaptureConfiguration,
} from "@/lib/owner-research-capture-config";
import { resolveOwnerCaptureEvidenceStore } from "@/lib/owner-research-capture-evidence-store";
import { errorResponse, jsonResponse, requireOwnerResearchMember } from "@/lib/review";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireOwnerResearchMember();
    const environment = getServerEnvironment();
    const configuration = await resolveOwnerCaptureConfiguration(environment);
    resolveOwnerCaptureEvidenceStore(environment);
    return jsonResponse(publicOwnerCaptureConfiguration(configuration), {
      headers: { "x-request-id": requestId },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
