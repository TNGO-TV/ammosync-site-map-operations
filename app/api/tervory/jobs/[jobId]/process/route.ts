import { maybeProxyTervoryRequest } from "@/lib/tervory/site-runtime";
import {
  assertTervoryKeys,
  readTervoryJson,
  requireTervoryJson,
  requireTervoryOwner,
  tervoryError,
  TervoryHttpError,
  tervoryJson,
} from "@/lib/tervory/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ jobId: string }> },
) {
  const requestId = crypto.randomUUID();
  try {
    const proxied = await maybeProxyTervoryRequest(request);
    if (proxied) return proxied;
    requireTervoryJson(request);
    await requireTervoryOwner();
    assertTervoryKeys(await readTervoryJson(request), []);
    const { jobId } = await context.params;
    if (!/^[a-zA-Z0-9:_-]{8,180}$/u.test(jobId)) {
      throw new TervoryHttpError(400, "TERVORY_JOB_ID_INVALID", "The processing-job identifier is invalid.");
    }
    return tervoryJson({ code: "TERVORY_CLOUD_PROCESSING_ONLY", message: "Ingestion now runs in the cloud. Refresh Tervory to view its progress." }, { status: 409, headers: { "x-request-id": requestId } });
  } catch (error) {
    return tervoryError(error, requestId);
  }
}
