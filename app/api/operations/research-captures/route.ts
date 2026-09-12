import { getD1 } from "@/db";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import {
  OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES,
  OWNER_CAPTURE_MAX_REQUEST_BYTES,
} from "@/lib/owner-research-capture-contract";
import { resolveOwnerCaptureConfiguration } from "@/lib/owner-research-capture-config";
import { resolveOwnerCaptureEvidenceStore } from "@/lib/owner-research-capture-evidence-store";
import {
  listOwnerCaptureQueue,
  parseOwnerCaptureManifest,
  storeOwnerCapture,
} from "@/lib/owner-research-capture-store";
import {
  errorResponse,
  jsonResponse,
  requireOwnerResearchMember,
  requireSameOriginMultipart,
  ReviewHttpError,
} from "@/lib/review";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    const owner = await requireOwnerResearchMember();
    const queue = await listOwnerCaptureQueue(getD1(), owner.id);
    return jsonResponse(queue, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    // Authenticate the exact owner and validate configuration before any body
    // parsing or storage access.
    const owner = await requireOwnerResearchMember();
    requireSameOriginMultipart(request, OWNER_CAPTURE_MAX_REQUEST_BYTES);
    const environment = getServerEnvironment();
    const configuration = await resolveOwnerCaptureConfiguration(environment);
    const evidenceStore = resolveOwnerCaptureEvidenceStore(environment);
    const form = await request.formData();
    const keys = Array.from(form.keys());
    if (keys.length !== 2 || keys.filter((key) => key === "manifest").length !== 1
      || keys.filter((key) => key === "ciphertext").length !== 1) {
      throw new ReviewHttpError(400, "INVALID_CAPTURE_MULTIPART", "Send exactly one encrypted manifest and one ciphertext object.");
    }
    const manifestValue = form.get("manifest");
    const ciphertextValue = form.get("ciphertext");
    if (typeof manifestValue !== "string" || !ciphertextValue || typeof ciphertextValue === "string") {
      throw new ReviewHttpError(400, "INVALID_CAPTURE_MULTIPART", "The encrypted capture body is invalid.");
    }
    if (ciphertextValue.type !== "application/octet-stream"
      || ciphertextValue.size < 17 || ciphertextValue.size > OWNER_CAPTURE_MAX_CIPHERTEXT_BYTES) {
      throw new ReviewHttpError(400, "INVALID_CAPTURE_CIPHERTEXT", "The encrypted capture object is invalid.");
    }
    const manifest = parseOwnerCaptureManifest(manifestValue);
    if (ciphertextValue.size !== manifest.ciphertextByteSize) {
      throw new ReviewHttpError(400, "CAPTURE_CIPHERTEXT_MISMATCH", "The encrypted capture size does not match its manifest.");
    }
    const ciphertext = new Uint8Array(await ciphertextValue.arrayBuffer());
    try {
      const receipt = await storeOwnerCapture(
        getD1(),
        evidenceStore,
        owner.id,
        manifest,
        ciphertext,
        configuration,
      );
      return jsonResponse(receipt, {
        status: receipt.disposition === "QUEUED" ? 201 : 200,
        headers: { "x-request-id": requestId },
      });
    } finally {
      ciphertext.fill(0);
    }
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
