import { readBoundedBody } from "@/lib/tervory/site-bridge-http";
import { mapQuery } from "./contracts";
import { readMapRegistry } from "./registry";
export async function mapBody(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get("origin") !== new URL(request.url).origin || !request.headers.get("content-type")?.startsWith("application/json")) throw new Error("Use the form on this website.");
  const bytes = await readBoundedBody(request, 8192);
  const value = JSON.parse(new TextDecoder().decode(bytes));
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid form.");
  return value;
}
export async function resolveMapLocation(input: Record<string, unknown>) {
  if (typeof input.licenseId !== "string" || input.licenseId.length > 180 || typeof input.licenseNumber !== "string") throw new Error("Select a dealer location.");
  const { state, query } = mapQuery(new URLSearchParams({ state: String(input.state), q: input.licenseNumber }));
  if (!query) throw new Error("Select a dealer location.");
  const result = await readMapRegistry(state, query);
  const location = result.records.find(r => r.licenseId === input.licenseId && r.licenseNumber === query);
  if (!location) throw new Error("This location is no longer in the current registry. Refresh the directory.");
  return location;
}
