import { TervoryHttpError } from "./error.ts";
import { apiError } from "./site-bridge-http.ts";
import { createTervorySiteBridge, type TervoryBridgeOwner } from "./site-bridge-core.ts";

export type TervoryWriteAuthority = "CLOUD" | "FROZEN" | "VPS";
export function tervoryWriteAuthority(value: unknown): TervoryWriteAuthority {
  if (value === undefined) return "CLOUD";
  if (value === "CLOUD" || value === "FROZEN" || value === "VPS") return value;
  throw new TervoryHttpError(503, "TERVORY_WRITE_AUTHORITY_INVALID", "Tervory's writer configuration requires attention.");
}

// null is returned ONLY for explicit/default CLOUD. Every other state either
// forwards to the fixed engine or returns an error; it never falls back to D1.
export async function dispatchTervorySiteRequest(request: Request, options: {
  writeAuthority?: unknown;
  engineOrigin?: string;
  siteOrigin?: string;
  apiToken?: string;
  expectedOwnerId?: string;
  requireOwner: (request: Request) => Promise<TervoryBridgeOwner | null>;
  fetcher?: typeof fetch;
  timeoutMilliseconds?: number;
  allowLoopbackForTests?: boolean;
}): Promise<Response | null> {
  try {
    const authority = tervoryWriteAuthority(options.writeAuthority);
    if (authority === "CLOUD") return null;
    if (authority === "FROZEN") {
      const owner = await options.requireOwner(request);
      if (!owner) throw new TervoryHttpError(401, "TERVORY_AUTHENTICATION_REQUIRED", "Authenticated owner access is required.");
      throw new TervoryHttpError(503, "TERVORY_MIGRATION_FROZEN", "Tervory is paused for its controlled writer handoff.");
    }
    if (!options.engineOrigin || !options.siteOrigin || !options.apiToken || !options.expectedOwnerId) {
      throw new TervoryHttpError(503, "TERVORY_VPS_CONFIGURATION_REQUIRED", "The VPS connection requires attention.");
    }
    return await createTervorySiteBridge({ ...options,
      engineOrigin: options.engineOrigin, siteOrigin: options.siteOrigin,
      apiToken: options.apiToken, expectedOwnerId: options.expectedOwnerId,
    })(request);
  } catch (error) { return apiError(error); }
}
