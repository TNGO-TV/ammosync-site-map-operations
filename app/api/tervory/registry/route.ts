import { maybeProxyTervoryRequest } from "@/lib/tervory/site-runtime";
import { getD1 } from "@/db";
import { normalizeTervoryStateCode } from "@/lib/tervory/contracts";
import { requireTervoryOwner, tervoryError, TervoryHttpError, tervoryJson } from "@/lib/tervory/http";
import { searchTervoryRegistry } from "@/lib/tervory/registry-service";

export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    const proxied = await maybeProxyTervoryRequest(request);
    if (proxied) return proxied;
    await requireTervoryOwner();
    const search = new URL(request.url).searchParams;
    const stateCode = normalizeTervoryStateCode(search.get("state"));
    if (!stateCode) throw new TervoryHttpError(400, "TERVORY_STATE_REQUIRED", "Select a state registry.");
    const licenseTypeValue = search.get("type")?.trim() ?? "";
    const limitValue = Number(search.get("limit") ?? 50);
    const result = await searchTervoryRegistry(getD1(), {
      stateCode,
      licenseType: licenseTypeValue || null,
      query: search.get("q") ?? "",
      limit: Number.isFinite(limitValue) ? limitValue : 50,
    });
    return tervoryJson(result, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return tervoryError(error, requestId);
  }
}
