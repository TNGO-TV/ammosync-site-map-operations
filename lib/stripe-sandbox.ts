import { ReviewHttpError } from "@/lib/review";
import { getServerEnvironment } from "@/lib/integrations/server-environment";

type StripeSession = {
  id: string;
  url: string | null;
  payment_status: string;
  status: string;
  metadata: Record<string, string> | null;
};

export function stripeTestSecret(): string | null {
  const environment = getServerEnvironment();
  const value = environment.STRIPE_SECRET_KEY;
  if (typeof value !== "string") return null;
  const key = value.trim();
  if (!key) return null;
  if (key.startsWith("sk_live_")) {
    throw new ReviewHttpError(503, "STRIPE_LIVE_KEY_BLOCKED", "Live Stripe keys stay off. Use a sk_test_ key.");
  }
  if (!key.startsWith("sk_test_")) return null;
  return key;
}

export function stripeSandboxConfigured(): boolean {
  try {
    return Boolean(stripeTestSecret());
  } catch {
    return false;
  }
}

export async function createStripeCheckoutSession(input: {
  origin: string;
  accountId: string;
  quoteIds: string[];
  clientRequestIds: string[];
  amountCents: number;
  label: string;
}): Promise<{ id: string; url: string }> {
  const secret = stripeTestSecret();
  if (!secret) {
    throw new ReviewHttpError(503, "STRIPE_SANDBOX_NOT_CONFIGURED", "Add a Stripe test key (sk_test_) on the Cloudflare worker.");
  }
  if (input.amountCents < 50) {
    throw new ReviewHttpError(400, "INVALID_AMOUNT", "Stripe Checkout needs at least $0.50.");
  }
  const successUrl = `${input.origin.replace(/\/$/, "")}/app/buy?stripe_session={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${input.origin.replace(/\/$/, "")}/app/buy?stripe=cancel`;
  const body = new URLSearchParams();
  body.set("mode", "payment");
  body.set("success_url", successUrl);
  body.set("cancel_url", cancelUrl);
  body.set("client_reference_id", input.quoteIds[0] ?? "");
  body.set("line_items[0][quantity]", "1");
  body.set("line_items[0][price_data][currency]", "usd");
  body.set("line_items[0][price_data][unit_amount]", String(input.amountCents));
  body.set("line_items[0][price_data][product_data][name]", input.label.slice(0, 120));
  body.set("metadata[accountId]", input.accountId);
  body.set("metadata[quoteIds]", input.quoteIds.join(","));
  body.set("metadata[clientRequestIds]", input.clientRequestIds.join(","));
  const session = await stripeRequest<StripeSession>("/v1/checkout/sessions", secret, body);
  if (!session.url) {
    throw new ReviewHttpError(502, "STRIPE_CHECKOUT_FAILED", "Stripe Checkout did not return a payment URL.");
  }
  return { id: session.id, url: session.url };
}

export async function retrieveStripeCheckoutSession(sessionId: string): Promise<StripeSession> {
  const secret = stripeTestSecret();
  if (!secret) {
    throw new ReviewHttpError(503, "STRIPE_SANDBOX_NOT_CONFIGURED", "Add a Stripe test key (sk_test_) on the Cloudflare worker.");
  }
  if (!/^cs_test_[a-zA-Z0-9]+$/.test(sessionId)) {
    throw new ReviewHttpError(400, "INVALID_STRIPE_SESSION", "That is not a Stripe test Checkout session.");
  }
  return stripeRequest<StripeSession>(`/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, secret);
}

async function stripeRequest<T>(path: string, secret: string, body?: URLSearchParams): Promise<T> {
  const response = await fetch(`https://api.stripe.com${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: `Bearer ${secret}`,
      ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}),
    },
    body: body ?? null,
  });
  const payload = await response.json() as T & { error?: { message?: string } };
  if (!response.ok) {
    throw new ReviewHttpError(
      502,
      "STRIPE_REQUEST_FAILED",
      typeof payload.error?.message === "string" ? payload.error.message : "Stripe sandbox request failed.",
    );
  }
  return payload;
}
