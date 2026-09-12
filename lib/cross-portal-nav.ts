/**
 * Cross-portal navigation helpers (Ops Web M33).
 *
 * On clients|dealers|operations.ammosync.com, relative `/` is NOT marketing —
 * the Worker redirects `/` to that portal's gated entry. Prefer absolute
 * marketing links when leaving a portal host. Portal-host mappings stay in
 * `lib/portal-hosts.ts` (do not change them here).
 */

import {
  isPortalHost,
  portalMappingForHost,
  type PortalKind,
} from "./portal-hosts.ts";

/** Apex marketing home (public story + Working Model for allowlisted owners). */
export const MARKETING_HOME_ORIGIN = "https://ammosync.com";

export const CLIENT_PORTAL_ORIGIN = "https://clients.ammosync.com";
export const DEALER_PORTAL_ORIGIN = "https://dealers.ammosync.com";
export const OPERATIONS_PORTAL_ORIGIN = "https://operations.ammosync.com";

const PORTAL_ORIGINS: Readonly<Record<PortalKind, string>> = {
  client: CLIENT_PORTAL_ORIGIN,
  dealer: DEALER_PORTAL_ORIGIN,
  operations: OPERATIONS_PORTAL_ORIGIN,
};

const PORTAL_ENTRY_PATHS: Readonly<Record<PortalKind, string>> = {
  client: "/app",
  dealer: "/dealer",
  operations: "/operations",
};

/** Marketing home href: absolute on portal hosts, relative `/` elsewhere. */
export function marketingHomeHref(hostname?: string | null): string {
  if (isPortalHost(hostname)) {
    return MARKETING_HOME_ORIGIN;
  }
  return "/";
}

/** Absolute origin for a portal kind (always `.ammosync.com` portal host). */
export function portalOrigin(kind: PortalKind): string {
  return PORTAL_ORIGINS[kind];
}

/**
 * Href into a portal entry.
 * - Same portal host → relative entry path (stay on host).
 * - Otherwise → absolute portal origin (cross-host / from marketing).
 */
export function portalEntryHref(
  kind: PortalKind,
  hostname?: string | null,
): string {
  const mapping = portalMappingForHost(hostname);
  if (mapping?.kind === kind) {
    return PORTAL_ENTRY_PATHS[kind];
  }
  return PORTAL_ORIGINS[kind];
}

/**
 * Owner operations entry. Prefer absolute ops portal when not already there;
 * relative `/operations` on the ops portal host or marketing/workers hosts.
 * Callers must still gate with requireOwnerUser — do not imply public access.
 */
export function operationsEntryHref(hostname?: string | null): string {
  return portalEntryHref("operations", hostname);
}

/** True when Host is a dedicated portal hostname. */
export function requestIsPortalHost(hostname?: string | null): boolean {
  return isPortalHost(hostname);
}
