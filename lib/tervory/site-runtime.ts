// Server-only integration: shared credentials never enter a client component.
import { env } from "cloudflare:workers";
import { requireTervoryOwner } from "@/lib/tervory/http";
import { dispatchTervorySiteRequest } from "./site-write-authority";

function setting(name: string): string | undefined {
  const value = (env as unknown as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}

export function maybeProxyTervoryRequest(request: Request): Promise<Response | null> {
  return dispatchTervorySiteRequest(request, {
    writeAuthority: (env as unknown as Record<string, unknown>).TERVORY_WRITE_AUTHORITY,
    engineOrigin: setting("TERVORY_ENGINE_ORIGIN"),
    siteOrigin: setting("TERVORY_SITE_ORIGIN") ?? "https://ammosync.co.za",
    apiToken: setting("TERVORY_ENGINE_API_TOKEN"),
    expectedOwnerId: setting("TERVORY_ENGINE_OWNER_ID"),
    requireOwner: () => requireTervoryOwner(),
  });
}
