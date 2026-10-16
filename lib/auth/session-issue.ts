import {
  buildOwnerSessionSetCookie,
  signOwnerSessionToken,
} from "../owner-google-session.ts";
import { sha256Hex } from "./crypto.ts";

export type LocalAuthMethod = "password" | "magic_link" | "password_reset";

export async function issueLocalAuthSession(input: {
  environment: Record<string, unknown>;
  email: string;
  displayName?: string;
  method: LocalAuthMethod;
}): Promise<{ setCookie: string } | null> {
  const email = input.email.trim().toLowerCase();
  const digest = (await sha256Hex(email)).slice(0, 32);
  const token = await signOwnerSessionToken(
    {
      sub: `local:${input.method}:${digest}`,
      email,
      name: (input.displayName || email.split("@")[0] || "Member").slice(0, 120),
    },
    input.environment,
  );
  if (!token) return null;
  return { setCookie: buildOwnerSessionSetCookie(token) };
}
