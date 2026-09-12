import { maybeProxyTervoryRequest } from "@/lib/tervory/site-runtime";
import { getD1 } from "@/db";
import {
  assertTervoryKeys,
  readTervoryJson,
  requireTervoryJson,
  requireTervoryOwner,
  tervoryError,
  TervoryHttpError,
  tervoryJson,
} from "@/lib/tervory/http";
import { reconcileAndPublishTervoryState } from "@/lib/tervory/registry-service";

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    const proxied = await maybeProxyTervoryRequest(request);
    if (proxied) return proxied;
    requireTervoryJson(request);
    const owner = await requireTervoryOwner();
    const payload = await readTervoryJson(request);
    assertTervoryKeys(payload, ["nationalSourceFileId", "stateSourceFileId"]);
    if (typeof payload.nationalSourceFileId !== "string" || typeof payload.stateSourceFileId !== "string") {
      throw new TervoryHttpError(400, "TERVORY_RECONCILIATION_SOURCES_REQUIRED", "Select both source files.");
    }
    const result = await reconcileAndPublishTervoryState(getD1(), owner, {
      nationalSourceFileId: payload.nationalSourceFileId,
      stateSourceFileId: payload.stateSourceFileId,
    });
    return tervoryJson(result, {
      status: result.disposition === "CREATED" ? 201 : 200,
      headers: { "x-request-id": requestId },
    });
  } catch (error) {
    return tervoryError(error, requestId);
  }
}
