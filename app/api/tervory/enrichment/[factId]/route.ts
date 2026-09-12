import { maybeProxyTervoryRequest } from "@/lib/tervory/site-runtime";
import { getD1 } from "@/db";
import {
  assertTervoryKeys,
  readTervoryJson,
  requireTervoryJson,
  requireTervoryOwner,
  tervoryError,
  tervoryJson,
} from "@/lib/tervory/http";
import { reviewTervoryEnrichmentFact } from "@/lib/tervory/registry-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ factId: string }> },
) {
  const requestId = crypto.randomUUID();
  try {
    const proxied = await maybeProxyTervoryRequest(request);
    if (proxied) return proxied;
    requireTervoryJson(request);
    const owner = await requireTervoryOwner();
    const payload = await readTervoryJson(request);
    assertTervoryKeys(payload, ["toStatus", "reason"]);
    const { factId } = await context.params;
    const result = await reviewTervoryEnrichmentFact(getD1(), owner, {
      factId,
      toStatus: payload.toStatus,
      reason: payload.reason,
    });
    return tervoryJson(result, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return tervoryError(error, requestId);
  }
}
