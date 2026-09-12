import { maybeProxyTervoryRequest } from "@/lib/tervory/site-runtime";
import { getD1 } from "@/db";
import { requireTervoryOwner, tervoryError, tervoryJson } from "@/lib/tervory/http";
import { getTervoryOverview } from "@/lib/tervory/registry-service";
import { env } from "cloudflare:workers";
import { getTervoryCloudStatus } from "@/lib/tervory/cloud-worker";

export async function GET(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    const proxied = await maybeProxyTervoryRequest(request);
    if (proxied) return proxied;
    const owner = await requireTervoryOwner();
    const overview = await getTervoryOverview(getD1());
    const enabled = "TERVORY_CLOUD_WORKER_ENABLED" in env && env.TERVORY_CLOUD_WORKER_ENABLED === "ENABLED";
    const cloudWorker = await getTervoryCloudStatus(getD1(), enabled);
    return tervoryJson({ owner: { displayName: owner.displayName }, ...overview, cloudWorker }, {
      headers: { "x-request-id": requestId },
    });
  } catch (error) {
    return tervoryError(error, requestId);
  }
}
