import {
  buildOwnerSessionSetCookie,
  signOwnerSessionToken,
  type AuthSessionMethod,
} from "../owner-google-session.ts";
import { sha256Hex } from "./crypto.ts";

export type LocalAuthMethod = "password" | "magic_link" | "password_reset";

export async function issueLocalAuthSession(input: {
  environment: Record<string, unknown>;
  email: string;
  displayName?: string;
  method: LocalAuthMethod;
  /** Current auth_local_session_epochs value for this email (0 if none). */
  sessionEpoch?: number;
}): Promise<{ setCookie: string } | null> {
  const email = input.email.trim().toLowerCase();
  const digest = (await sha256Hex(email)).slice(0, 32);
  const sv =
    typeof input.sessionEpoch === "number" && Number.isSafeInteger(input.sessionEpoch)
      ? input.sessionEpoch
      : 0;
  const method: AuthSessionMethod = input.method;
  const token = await signOwnerSessionToken(
    {
      sub: `local:${input.method}:${digest}`,
      email,
      name: (input.displayName || email.split("@")[0] || "Member").slice(0, 120),
      method,
      sv,
    },
    input.environment,
  );
  if (!token) return null;
  return { setCookie: buildOwnerSessionSetCookie(token) };
}
