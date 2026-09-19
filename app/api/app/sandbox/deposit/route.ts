import { requireConsumerPortalActor } from "@/lib/audience-access";
import { loadSandboxEventStore } from "@/lib/central-node/server";
import { startStripeSandboxDeposit } from "@/lib/central-node/stripe-deposit";
import { stripeProductionCaptureAllowed } from "@/lib/central-node/contracts";
import { stripeSandboxConfigured } from "@/lib/stripe-sandbox";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export const dynamic = "force-dynamic";

export async function GET() {
  const requestId = crypto.randomUUID();
  try {
    await requireConsumerPortalActor();
    const productionCapture: false = stripeProductionCaptureAllowed();
    return jsonResponse({
      audience: "client",
      honesty: "sandbox",
      productionCapture,
      configured: stripeSandboxConfigured(),
      message: stripeSandboxConfigured()
        ? "Stripe sandbox is attached. PRODUCTION capture is off. Deposit Ammo opens test Checkout."
        : "Stripe sandbox slot is ready. Add a test key on the worker to open Checkout. PRODUCTION capture is off.",
    }, { headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const actor = await requireConsumerPortalActor();
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "origin"]);
    if (typeof payload.accountId !== "string" || payload.accountId.trim().length < 8) {
      throw new ReviewHttpError(
        400,
        "PURCHASING_ACCOUNT_NOT_FOUND",
        "Deposit needs the client purchasing account. Refresh once, then try again.",
      );
    }
    if (typeof payload.origin !== "string") {
      throw new ReviewHttpError(400, "INVALID_ORIGIN", "Checkout return URL is missing.");
    }
    const result = await startStripeSandboxDeposit({
      store: loadSandboxEventStore(),
      origin: payload.origin,
      requestUrl: request.url,
      accountId: payload.accountId,
      memberId: actor.member.id,
    });
    return jsonResponse({
      honesty: result.honesty,
      productionCapture: result.productionCapture,
      configured: result.configured,
      checkout: { url: result.checkout.url },
      amountCents: result.amountCents,
      message: result.message,
    }, { status: 201, headers: { "x-request-id": requestId } });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
