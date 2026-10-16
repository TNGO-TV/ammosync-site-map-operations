/**
 * Chatwoot (AmmoSync Boston, https://chat.ammosync.com) — Shop inbox 2.
 * Dealer Portal `/dealer` only. Client `/app` is Thread 1 and stays on Intercom
 * in this repo. Spec: Thread 5 WIDGET-INTEGRATION.md.
 *
 * HARD GATE: live embed stays OFF until Command GO + Figma approved.
 * Server env `CHATWOOT_WIDGET_ENABLED` must equal "true" to load the SDK;
 * anything else (unset, "false") keeps dealer Help inert — no script inject.
 *
 * Env names (values never in git):
 *   CHATWOOT_WIDGET_ENABLED          flag, default off
 *   CHATWOOT_WEBSITE_TOKEN_SHOP      public website token (Shop inbox)
 *   CHATWOOT_HMAC_SHOP               identity validation key — server/Worker only
 *
 * Pure helpers only (no cloudflare:workers import) so tests can load this file.
 */

export const CHATWOOT_BASE_URL = "https://chat.ammosync.com";
export const CHATWOOT_SDK_SRC = `${CHATWOOT_BASE_URL}/packs/js/sdk.js`;
export const CHATWOOT_SHOP_INBOX_ID = 2;
export const CHATWOOT_SHOP_ROLE = "DEALER" as const;
export const CHATWOOT_HELP_SELECTOR = "[data-chatwoot-help]";
export const CHATWOOT_SHOP_IDENTITY_PATH = "/api/dealer/chatwoot-identity";

export const CHATWOOT_ENV = {
  enabled: "CHATWOOT_WIDGET_ENABLED",
  websiteTokenShop: "CHATWOOT_WEBSITE_TOKEN_SHOP",
  hmacShop: "CHATWOOT_HMAC_SHOP",
} as const;

export type ChatwootShopIdentity =
  | { enabled: false }
  | {
      enabled: true;
      baseUrl: typeof CHATWOOT_BASE_URL;
      websiteToken: string;
      identifier: string;
      identifierHash: string;
      role: typeof CHATWOOT_SHOP_ROLE;
      displayName?: string;
    };

/** Flag is off unless explicitly the string "true". */
export function chatwootWidgetEnabled(env: Record<string, unknown>): boolean {
  return String(env[CHATWOOT_ENV.enabled] ?? "").trim().toLowerCase() === "true";
}

/** identifier_hash = hex(HMAC_SHA256(secret, identifier)). */
export async function chatwootIdentifierHash(secret: string, identifier: string): Promise<string> {
  if (!secret) throw new Error("CHATWOOT_HMAC_MISSING");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(identifier));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Build the Shop identity payload from server env + a session-bound identifier.
 * Returns { enabled:false } when the flag is off. Throws (fail closed) when the
 * flag is on but the token or HMAC key is missing. Never returns the HMAC key.
 */
export async function buildChatwootShopIdentity(
  env: Record<string, unknown>,
  session: { identifier: string; displayName?: string },
): Promise<ChatwootShopIdentity> {
  if (!chatwootWidgetEnabled(env)) return { enabled: false };
  const websiteToken = String(env[CHATWOOT_ENV.websiteTokenShop] ?? "").trim();
  const secret = String(env[CHATWOOT_ENV.hmacShop] ?? "");
  if (!websiteToken || !secret || !session.identifier) {
    throw new Error("CHATWOOT_MISCONFIGURED");
  }
  return {
    enabled: true,
    baseUrl: CHATWOOT_BASE_URL,
    websiteToken,
    identifier: session.identifier,
    identifierHash: await chatwootIdentifierHash(secret, session.identifier),
    role: CHATWOOT_SHOP_ROLE,
    displayName: session.displayName,
  };
}
