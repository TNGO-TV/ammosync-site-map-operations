import { normalizeHostname } from "./portal-hosts.ts";

/** Hosts that serve real people. DEMO is never allowed here, and a missing or invalid mode fails closed. */
export const PRODUCTION_RUNTIME_HOSTS: ReadonlySet<string> = new Set([
  "ammosync.com",
  "www.ammosync.com",
  "clients.ammosync.com",
  "dealers.ammosync.com",
  "operations.ammosync.com",
  "ammosync.co.za",
  "www.ammosync.co.za",
]);

/** Worker script names that are production regardless of the host a request used. */
export const PRODUCTION_WORKER_NAMES: ReadonlySet<string> = new Set(["ammosync-site"]);

export function isProductionRuntimeHost(hostname?: string | null): boolean {
  const normalized = normalizeHostname(hostname);
  return normalized != null && PRODUCTION_RUNTIME_HOSTS.has(normalized);
}

export function isProductionWorker(environment: Record<string, unknown>): boolean {
  const name = environment.WORKER_NAME;
  return typeof name === "string" && PRODUCTION_WORKER_NAMES.has(name.trim());
}
