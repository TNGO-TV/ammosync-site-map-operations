/**
 * Outbound auth email. Only sends when AUTH_EMAIL_ENABLED=true and provider
 * credentials are present. Never fakes a send.
 */

export type AuthEmailConfig = {
  enabled: true;
  provider: "resend";
  apiKey: string;
  from: string;
};

export type AuthEmailUnavailable = {
  enabled: false;
  reason: string;
};

export function readAuthEmailConfig(
  environment: Record<string, unknown>,
): AuthEmailConfig | AuthEmailUnavailable {
  const flag = String(environment.AUTH_EMAIL_ENABLED ?? "").trim().toLowerCase();
  if (flag !== "true" && flag !== "1" && flag !== "enabled") {
    return {
      enabled: false,
      reason:
        "AUTH_EMAIL_ENABLED is not true. Set AUTH_EMAIL_ENABLED=true, AUTH_EMAIL_PROVIDER=resend, RESEND_API_KEY, and AUTH_EMAIL_FROM.",
    };
  }
  const provider = String(environment.AUTH_EMAIL_PROVIDER ?? "resend").trim().toLowerCase();
  if (provider !== "resend") {
    return { enabled: false, reason: `Unsupported AUTH_EMAIL_PROVIDER=${provider}. Use resend.` };
  }
  const apiKey = typeof environment.RESEND_API_KEY === "string" ? environment.RESEND_API_KEY.trim() : "";
  const from = typeof environment.AUTH_EMAIL_FROM === "string" ? environment.AUTH_EMAIL_FROM.trim() : "";
  if (apiKey.length < 8) {
    return { enabled: false, reason: "RESEND_API_KEY is missing or too short." };
  }
  if (!from.includes("@")) {
    return { enabled: false, reason: "AUTH_EMAIL_FROM must be a valid From address." };
  }
  return { enabled: true, provider: "resend", apiKey, from };
}

export async function sendAuthEmail(input: {
  environment: Record<string, unknown>;
  to: string;
  subject: string;
  text: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const config = readAuthEmailConfig(input.environment);
  if (!config.enabled) return { ok: false, reason: config.reason };

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: config.from,
      to: [input.to],
      subject: input.subject,
      text: input.text,
    }),
  });
  if (!response.ok) {
    return { ok: false, reason: `Resend HTTP ${response.status}` };
  }
  return { ok: true };
}
