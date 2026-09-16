import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { confirmDeskDealerPool, DEALER_POOL_CAMPAIGN_ID, placeDeskDealerPoolOrder } from "@/lib/demo-dealer-writes";
import { confirmDeskGroupBuy, placeDeskGroupBuyOrder } from "@/lib/group-buy-seed";
import { respondToGroupBuy } from "@/lib/group-buy-store";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireActiveMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export async function POST(request: Request, context: { params: Promise<{ campaignId: string }> }) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const member = await requireActiveMember();
    const { campaignId } = await context.params;
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, [
      "accountId",
      "clientRequestId",
      "decision",
      "acceptedQuantityBoxes",
      "fulfillment",
      "paymentMethod",
      "paymentInputRef",
    ]);
    if (typeof payload.accountId !== "string") {
      throw new ReviewHttpError(404, "PURCHASING_ACCOUNT_NOT_FOUND", "The purchasing account was not found.");
    }
    if (typeof payload.clientRequestId !== "string") {
      throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    }
    if (payload.decision !== "ACCEPT" && payload.decision !== "DECLINE" && payload.decision !== "CANCEL") {
      throw new ReviewHttpError(400, "INVALID_GROUP_BUY_DECISION", "Choose accept, decline, or cancel.");
    }
    if (payload.decision === "ACCEPT") {
      if (typeof payload.acceptedQuantityBoxes !== "number" || !Number.isInteger(payload.acceptedQuantityBoxes)) {
        throw new ReviewHttpError(400, "INVALID_ACCEPTED_QUANTITY", "Confirm the exact whole-box quantity from the locked Group Buy terms.");
      }
      if (payload.fulfillment !== "STORAGE" && payload.fulfillment !== "PICKUP") {
        throw new ReviewHttpError(400, "FULFILLMENT_REQUIRED", "Choose storage or pickup for the confirmed quantity.");
      }
      if (payload.paymentMethod !== "PAYMENTCO") {
        throw new ReviewHttpError(409, "GROUP_BUY_PAYMENT_RAIL_REQUIRED", "Confirmed Group Buy orders use the PaymentCo authorization rail.");
      }
      if (payload.paymentInputRef !== undefined && typeof payload.paymentInputRef !== "string") {
        throw new ReviewHttpError(400, "PAYMENT_INPUT_REQUIRED", "paymentInputRef must be an opaque payment-vault reference.");
      }
    }
    const account = await requirePurchasingAccount(member, payload.accountId);
    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      if (campaignId === DEALER_POOL_CAMPAIGN_ID) {
        const result = await confirmDeskDealerPool({
          accountId: account.accountId ?? "",
          campaignId,
        });
        const order = await placeDeskDealerPoolOrder({
          member,
          accountId: account.accountId ?? "",
          campaignId,
        });
        return jsonResponse({
          campaign: result.campaign,
          order,
          simulation: true,
          conversionPending: false,
          replayed: result.replayed,
        }, {
          status: result.replayed ? 200 : 201,
          headers: {
            ...(result.replayed ? { "idempotent-replayed": "true" } : {}),
            "x-request-id": requestId,
          },
        });
      }
      const result = await confirmDeskGroupBuy({
        accountId: account.accountId ?? "",
        campaignId,
      });
      const order = await placeDeskGroupBuyOrder({
        member,
        accountId: account.accountId ?? "",
        campaignId,
      });
      return jsonResponse({
        campaign: result.campaign,
        order,
        simulation: true,
        conversionPending: false,
        replayed: result.replayed,
      }, {
        status: result.replayed ? 200 : 201,
        headers: {
          ...(result.replayed ? { "idempotent-replayed": "true" } : {}),
          "x-request-id": requestId,
        },
      });
    }
    const result = await respondToGroupBuy({
      memberId: member.id,
      account,
      runtimeMode,
      campaignId,
      clientRequestId: payload.clientRequestId,
      decision: payload.decision,
      acceptedQuantityBoxes: payload.acceptedQuantityBoxes as number | undefined,
      fulfillment: payload.fulfillment as "STORAGE" | "PICKUP" | undefined,
      paymentMethod: payload.paymentMethod as "PAYMENTCO" | undefined,
      paymentInputRef: typeof payload.paymentInputRef === "string" ? payload.paymentInputRef : undefined,
    });
    return jsonResponse({
      campaign: result.campaign,
      simulation: runtimeMode === "DEMO",
      conversionPending: result.conversionPending,
      replayed: result.replayed,
    }, {
      status: result.conversionPending ? 202 : result.replayed ? 200 : 201,
      headers: {
        ...(result.replayed ? { "idempotent-replayed": "true" } : {}),
        ...(result.conversionPending ? {
          location: `/api/group-buys/${encodeURIComponent(campaignId)}/acceptances`,
          "retry-after": "1",
        } : {}),
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
