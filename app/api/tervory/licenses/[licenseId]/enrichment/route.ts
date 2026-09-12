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
import { createTervoryEnrichmentCandidate } from "@/lib/tervory/registry-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ licenseId: string }> },
) {
  const requestId = crypto.randomUUID();
  try {
    const proxied = await maybeProxyTervoryRequest(request);
    if (proxied) return proxied;
    requireTervoryJson(request);
    const owner = await requireTervoryOwner();
    const payload = await readTervoryJson(request);
    assertTervoryKeys(payload, ["fieldName", "value", "evidenceUrl", "confidenceBps"]);
    const { licenseId } = await context.params;
    const result = await createTervoryEnrichmentCandidate(getD1(), owner, {
      licenseId,
      fieldName: payload.fieldName,
      value: payload.value,
      evidenceUrl: payload.evidenceUrl,
      confidenceBps: payload.confidenceBps,
    });
    return tervoryJson(result, {
      status: result.disposition === "CREATED" ? 201 : 200,
      headers: { "x-request-id": requestId },
    });
  } catch (error) {
    return tervoryError(error, requestId);
  }
}
