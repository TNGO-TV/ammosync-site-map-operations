/**
 * Client-portal Stripe sandbox deposit. Uses the existing test-key helper.
 * PRODUCTION capture stays off. Never claims live money.
 */

import { ReviewHttpError } from "@/lib/review";
import { stripeProductionCaptureAllowed } from "./contracts.ts";
import type { SandboxEvent, SandboxEventStore } from "./sandbox-events.ts";
import { requireSandboxReturnOrigin } from "./sandbox-origin.ts";
import { stripeTestSecret } from "@/lib/stripe-sandbox";

export const SANDBOX_DEPOSIT_AMOUNT_CENTS = 500;

type StripeSession = {
  id: string;
  url: string | null;
};

export type StripeDepositResult = {
  honesty: "sandbox";
  productionCapture: false;
  configured: true;
  checkout: { id: string; url: string };
  amountCents: number;
  event: SandboxEvent;
  message: string;
};

function checkoutMode(id: string): "test" | "blocked" | "unknown" {
  const parts = id.split("_");
  if (parts[0] === "cs" && parts[1] === "live") return "blocked";
  if (parts[0] === "cs" && parts[1] === "test") return "test";
  return "unknown";
}

export async function startStripeSandboxDeposit(input: {
  store: SandboxEventStore;
  origin: string;
  requestUrl: string;
  accountId: string;
  memberId: string;
  now?: Date;
}): Promise<StripeDepositResult> {
  const productionCapture: false = stripeProductionCaptureAllowed();
  void productionCapture;
  const origin = requireSandboxReturnOrigin(input.origin, input.requestUrl).replace(/\/$/, "");
  const secret = stripeTestSecret();
  if (!secret) {
    throw new ReviewHttpError(
      503,
      "STRIPE_SANDBOX_NOT_CONFIGURED",
      "Add a Stripe test key on the Cloudflare worker. PRODUCTION capture stays off. No money moved.",
    );
  }

  const body = new URLSearchParams();
  body.set("mode", "payment");
  body.set("success_url", `${origin}/app?stripe_deposit={CHECKOUT_SESSION_ID}`);
  body.set("cancel_url", `${origin}/app?stripe_deposit=cancel`);
  body.set("client_reference_id", `deposit:${input.accountId}`);
  body.set("line_items[0][quantity]", "1");
  body.set("line_items[0][price_data][currency]", "usd");
  body.set("line_items[0][price_data][unit_amount]", String(SANDBOX_DEPOSIT_AMOUNT_CENTS));
  body.set("line_items[0][price_data][product_data][name]", "AmmoSync sandbox deposit (not live money)");
  body.set("metadata[accountId]", input.accountId);
  body.set("metadata[memberId]", input.memberId);
  body.set("metadata[kind]", "sandbox_deposit");
  body.set("metadata[productionCapture]", "false");
  body.set("metadata[honesty]", "sandbox");

  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${secret}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  });
  const payload = await response.json() as StripeSession & { error?: { message?: string } };
  if (!response.ok) {
    throw new ReviewHttpError(
      502,
      "STRIPE_REQUEST_FAILED",
      typeof payload.error?.message === "string" ? payload.error.message : "Stripe sandbox request failed.",
    );
  }
  if (!payload.url || !payload.id) {
    throw new ReviewHttpError(502, "STRIPE_CHECKOUT_FAILED", "Stripe Checkout did not return a payment URL.");
  }
  if (checkoutMode(payload.id) === "blocked") {
    throw new ReviewHttpError(503, "STRIPE_LIVE_SESSION_BLOCKED", "Live Stripe Checkout sessions stay off.");
  }

  const now = input.now ?? new Date();
  const event = await input.store.append({
    connectionId: "stripe",
    t: now.toISOString(),
    v: 1,
    unit: "count",
    kind: "checkout_created",
    detail: {
      sessionKind: "sandbox_deposit",
      checkoutMode: checkoutMode(payload.id),
      amountCents: SANDBOX_DEPOSIT_AMOUNT_CENTS,
      productionCapture: false,
    },
  });

  return {
    honesty: "sandbox",
    productionCapture: false,
    configured: true,
    checkout: { id: payload.id, url: payload.url },
    amountCents: SANDBOX_DEPOSIT_AMOUNT_CENTS,
    event,
    message: "Opening Stripe test Checkout. Sandbox only. PRODUCTION capture is off. This is not live money.",
  };
}
