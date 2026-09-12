/**
 * Owner / operations email allowlist for app-owned Google auth.
 *
 * Defaults mirror:
 * - lib/review.ts PERMANENT_OPERATIONS_EMAILS
 * - lib/public-preview.ts PUBLIC_PREVIEW_OWNER_EMAIL
 *
 * Override / extend with comma-separated AMMOSYNC_OWNER_EMAILS.
 */

/** Keep in sync with PERMANENT_OPERATIONS_EMAILS and PUBLIC_PREVIEW_OWNER_EMAIL. */
export const DEFAULT_OWNER_AUTH_EMAILS = [
  "zenas.capetown@gmail.com",
] as const;

export function resolveOwnerEmailAllowlist(
  environment: Record<string, unknown> = {},
): Set<string> {
  const emails = new Set<string>();
  for (const email of DEFAULT_OWNER_AUTH_EMAILS) {
    emails.add(email.trim().toLowerCase());
  }

  const configured = environment.AMMOSYNC_OWNER_EMAILS;
  if (typeof configured === "string" && configured.trim()) {
    for (const part of configured.split(",")) {
      const email = part.trim().toLowerCase();
      if (email.includes("@") && email.length >= 3 && email.length <= 254) {
        emails.add(email);
      }
    }
  }

  return emails;
}

export function isOwnerAllowlistedEmail(
  email: string | null | undefined,
  environment: Record<string, unknown> = {},
): boolean {
  if (!email) return false;
  return resolveOwnerEmailAllowlist(environment).has(email.trim().toLowerCase());
}
