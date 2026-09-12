import { env } from "cloudflare:workers";
import { readBoundedBody } from "@/lib/tervory/site-bridge-http";
import { type MapState, type RegistryLocation } from "./contracts";

// Deliberately separate, fixed GET-only public projection input. Never forwards a visitor URL,
// visitor headers, a write method, or a raw engine response. Existing owner bridge is unchanged.
export async function readMapRegistry(state: MapState, query: string): Promise<{ records: RegistryLocation[]; snapshot: { sourcePeriod: string; recordCount: number } | null }> {
  const settings = env as unknown as Record<string, unknown>;
  if (settings.TERVORY_WRITE_AUTHORITY !== "VPS" || typeof settings.TERVORY_ENGINE_ORIGIN !== "string" || typeof settings.TERVORY_ENGINE_API_TOKEN !== "string") throw new Error("Registry connection unavailable");
  const origin = new URL(settings.TERVORY_ENGINE_ORIGIN);
  if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error("Registry origin invalid");
  const url = new URL("/v1/registry", origin);
  url.search = new URLSearchParams({ state, q: query, limit: "100" }).toString();
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { headers: { authorization: `Bearer ${settings.TERVORY_ENGINE_API_TOKEN}` }, redirect: "manual", signal: controller.signal });
    if (!response.ok) { await response.body?.cancel(); throw new Error("Registry unavailable"); }
    const bytes = await readBoundedBody({ headers: new Headers(), body: response.body, signal: controller.signal }, 1024 * 1024);
    const result = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(result.records) || result.records.length > 100) throw new Error("Registry response invalid");
    for (const r of result.records) {
      if (!["licenseId", "licenseNumber", "licenseName", "premiseStreet", "premiseCity", "premiseState", "premiseZip"].every(k => typeof r[k] === "string") || r.premiseState !== state) throw new Error("Registry record invalid");
    }
    return result;
  } finally { clearTimeout(timer); }
}
