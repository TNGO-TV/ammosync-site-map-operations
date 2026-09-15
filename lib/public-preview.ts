import { isOwnerAllowlistedEmail } from "./owner-allowlist.ts";
import { isPortalHost } from "./portal-hosts.ts";
import { OWNER_SESSION_COOKIE, readCookieValue } from "./owner-google-session.ts";
export const PUBLIC_PREVIEW_MODE = "ISOLATED_DEMO";
export const PUBLIC_PREVIEW_OWNER_EMAIL = "zenas.capetown@gmail.com";

const AUTHENTICATED_EMAIL_HEADER = "oai-authenticated-user-email";
const OWNER_CAPTURE_BRIDGE_LEASE_PATH = "/api/operations/research-captures/bridge/lease";
const OWNER_CAPTURE_BRIDGE_ACK_PATH = "/api/operations/research-captures/bridge/ack";
const OWNER_CAPTURE_BRIDGE_CIPHERTEXT_PATH = /^\/api\/operations\/research-captures\/bridge\/submissions\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/ciphertext$/u;

export type PublicPreviewEnvironment = Record<string, unknown> & {
  AMMOSYNC_PUBLIC_PREVIEW_MODE?: unknown;
};

export type PublicPreviewRestriction = {
  code: "PUBLIC_PREVIEW_ISOLATED";
  message: string;
  status: 403;
};

export function isPublicPreviewEnabled(
  environment: PublicPreviewEnvironment,
  hostname?: string | null,
): boolean {
  // Portal hosts are dedicated audience shells — never marketing public-preview.
  // Even when AMMOSYNC_PUBLIC_PREVIEW_MODE is set on the Worker, clients/dealers/
  // operations hostnames must hit their gates (not MarketingLanding).
  if (isPortalHost(hostname)) return false;

  const configuredMode = String(environment.AMMOSYNC_PUBLIC_PREVIEW_MODE ?? "")
    .trim()
    .toUpperCase();
  if (configuredMode === PUBLIC_PREVIEW_MODE) return true;

  // Canonical marketing hostnames fail closed even if a deployment loses the
  // explicit environment binding. Staging workers.dev is included so anonymous
  // visitors get the public demo without Google login; allowlisted owners still
  // receive the private working model via isPublicPreviewVisitor.
  const normalizedHostname = hostname?.trim().toLowerCase().replace(/\.$/, "");
  return (
    normalizedHostname === "ammosync.co.za"
    || normalizedHostname === "www.ammosync.co.za"
    || normalizedHostname === "ammosync.com"
    || normalizedHostname === "www.ammosync.com"
    || normalizedHostname === "ammosync-site-staging.zenas-capetown.workers.dev"
  );
}

export function isPublicPreviewOwnerEmail(
  email: string | null | undefined,
  environment: PublicPreviewEnvironment = {},
): boolean {
  if (email?.trim().toLowerCase() === PUBLIC_PREVIEW_OWNER_EMAIL) return true;
  return isOwnerAllowlistedEmail(email, environment);
}

export function isPublicPreviewVisitor(
  environment: PublicPreviewEnvironment,
  email: string | null | undefined,
  hostname?: string | null,
): boolean {
  // A verified session email (Google cookie or owner allowlist) is a member,
  // not the anonymous marketing preview. Unsigned traffic stays isolated.
  if (email && email.trim().length > 0) return false;
  return isPublicPreviewEnabled(environment, hostname);
}

export function authenticatedEmailFromRequest(request: Request): string | null {
  const headerEmail = request.headers.get(AUTHENTICATED_EMAIL_HEADER);
  if (headerEmail && headerEmail.trim()) return headerEmail.trim();
  // Signed-in consumer desks use the Google session cookie, not OAI headers.
  // Presence of that cookie means this is not the anonymous marketing preview.
  // requireActiveMember still verifies the HMAC before any write lands.
  const sessionCookie = readCookieValue(request.headers.get("cookie"), OWNER_SESSION_COOKIE);
  return sessionCookie ? "google-session" : null;
}

export function isOwnerCaptureBridgeRequest(request: Request): boolean {
  const url = new URL(request.url);
  if (url.search) return false;
  if (request.method === "POST") {
    return url.pathname === OWNER_CAPTURE_BRIDGE_LEASE_PATH
      || url.pathname === OWNER_CAPTURE_BRIDGE_ACK_PATH;
  }
  return request.method === "GET" && OWNER_CAPTURE_BRIDGE_CIPHERTEXT_PATH.test(url.pathname);
}

export function publicPreviewRestrictionForRequest(
  request: Request,
  environment: PublicPreviewEnvironment,
  authenticatedEmail?: string | null,
): PublicPreviewRestriction | null {
  const url = new URL(request.url);
  const email = authenticatedEmail !== undefined
    ? authenticatedEmail
    : authenticatedEmailFromRequest(request);
  if (!isPublicPreviewVisitor(
    environment,
    email,
    url.hostname,
  )) {
    return null;
  }

  // Owner-approved public dealer directory. Exact method/path matches only;
  // the claim handler still enforces sign-in, same-origin JSON and validation.
  // Management and all existing transaction/research APIs remain isolated.
  if ((request.method === "GET" && url.pathname === "/api/dealer-map")
    || ((request.method === "POST" || request.method === "GET") && url.pathname === "/api/dealer-map/claim")) return null;

  const isApiPath = isReservedApiPath(url.pathname);
  const isSafePageMethod = request.method === "GET" || request.method === "HEAD";
  if (!isApiPath && isSafePageMethod) return null;

  return {
    code: "PUBLIC_PREVIEW_ISOLATED",
    message:
      "The public AmmoSync experience is an isolated browser-only demonstration. Server data and transactions are unavailable.",
    status: 403,
  };
}

function isReservedApiPath(pathname: string): boolean {
  let candidate = pathname;
  for (let pass = 0; pass < 8; pass += 1) {
    const normalized = candidate.replaceAll("\\", "/").toLowerCase();
    if (normalized === "/api" || normalized.startsWith("/api/")) return true;
    try {
      const decoded = decodeURIComponent(candidate);
      if (decoded === candidate) return false;
      candidate = decoded;
    } catch {
      return true;
    }
  }
  const normalized = candidate.replaceAll("\\", "/").toLowerCase();
  if (normalized === "/api" || normalized.startsWith("/api/")) return true;
  // Excessive recursive encoding is not a valid public page path. Treat it as
  // reserved so routing layers cannot decode it further into a private API.
  return true;
}

export function publicPreviewBlockedResponse(
  restriction: PublicPreviewRestriction,
): Response {
  return Response.json(
    restriction,
    {
      status: restriction.status,
      headers: {
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    },
  );
}
