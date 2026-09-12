import { getD1 } from "@/db";
import {
  signedCaptureBridgeError,
  signedCaptureBridgeResponse,
  verifyCaptureBridgeRequest,
} from "@/lib/owner-research-capture-bridge-auth";
import { readLeasedOwnerCaptureCiphertext } from "@/lib/owner-research-capture-bridge-store";
import { resolveOwnerCaptureConfiguration } from "@/lib/owner-research-capture-config";
import { resolveOwnerCaptureEvidenceStore } from "@/lib/owner-research-capture-evidence-store";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { errorResponse } from "@/lib/review";

export async function GET(
  request: Request,
  context: { params: Promise<{ submissionId: string }> },
) {
  const requestId = crypto.randomUUID();
  let ciphertext: Uint8Array | null = null;
  try {
    const { submissionId } = await context.params;
    const pathname = `/api/operations/research-captures/bridge/submissions/${submissionId}/ciphertext`;
    const db = getD1();
    const configuration = await resolveOwnerCaptureConfiguration(getServerEnvironment());
    const verified = await verifyCaptureBridgeRequest({
      request,
      expectedMethod: "GET",
      expectedPathname: pathname,
      db,
      configuration,
    });
    verified.body.fill(0);
    try {
      const evidenceStore = resolveOwnerCaptureEvidenceStore(getServerEnvironment());
      ciphertext = await readLeasedOwnerCaptureCiphertext(
        db,
        evidenceStore,
        submissionId,
        configuration,
      );
      return await signedCaptureBridgeResponse({
        requestNonce: verified.requestNonce,
        status: 200,
        body: ciphertext,
        contentType: "application/octet-stream",
        configuration,
        additionalHeaders: { "content-disposition": "attachment; filename=owner-capture.bin" },
      });
    } catch (error) {
      return await signedCaptureBridgeError({
        requestNonce: verified.requestNonce,
        requestId,
        error,
        configuration,
      });
    }
  } catch (error) {
    return errorResponse(error, requestId);
  } finally {
    ciphertext?.fill(0);
  }
}
