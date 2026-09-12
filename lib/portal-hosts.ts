/**
 * Hostname → portal entry path for dedicated audience hosts.
 * Marketing stays on apex/www (.com / .co.za) and staging workers.dev.
 * DNS attach is ops/CF — this module only maps hosts when they hit the Worker.
 */

export type PortalKind = "client" | "dealer" | "operations";

export type PortalHostMapping = {
  kind: PortalKind;
  /** Existing gated shell path (sign-in → join when anonymous). */
  entryPath: string;
};

const PORTAL_HOSTS: Readonly<Record<string, PortalHostMapping>> = {
  "clients.ammosync.com": { kind: "client", entryPath: "/app" },
  "dealers.ammosync.com": { kind: "dealer", entryPath: "/dealer" },
  "operations.ammosync.com": { kind: "operations", entryPath: "/operations" },
};

/** Strip port, trailing dot, lowercase. Returns null for empty input. */
export function normalizeHostname(hostname?: string | null): string | null {
  if (hostname == null) return null;
  const normalized = String(hostname)
    .trim()
    .toLowerCase()
    .split(",", 1)[0]
    .trim()
    .split(":", 1)[0]
    .replace(/\.$/, "");
  return normalized.length > 0 ? normalized : null;
}

export function portalMappingForHost(
  hostname?: string | null,
): PortalHostMapping | null {
  const normalized = normalizeHostname(hostname);
  if (!normalized) return null;
  return PORTAL_HOSTS[normalized] ?? null;
}

export function portalEntryPathForHost(hostname?: string | null): string | null {
  return portalMappingForHost(hostname)?.entryPath ?? null;
}

export function isPortalHost(hostname?: string | null): boolean {
  return portalMappingForHost(hostname) != null;
}

export function listPortalHosts(): readonly string[] {
  return Object.keys(PORTAL_HOSTS);
}
