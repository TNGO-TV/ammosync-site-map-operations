import { isOwnerAllowlistedEmail } from "../owner-allowlist.ts";
import type { AuthSessionMethod } from "../owner-google-session.ts";

/**
 * Owner / ops privilege requires a Google-minted session on an allowlisted email.
 * Magic-link and password sessions never grant owner even when the email is listed.
 */
export function sessionGrantsOwnerPrivilege(
  input: { method: AuthSessionMethod; email: string },
  environment: Record<string, unknown> = {},
): boolean {
  if (input.method !== "google") return false;
  return isOwnerAllowlistedEmail(input.email, environment);
}
