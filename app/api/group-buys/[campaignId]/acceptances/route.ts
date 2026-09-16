import { requirePurchasingAccount } from "@/lib/commerce-audience";
import { consumerGroupFulfillment, dealerBatchFulfillment, stampDealerBatchFulfillment } from "@/lib/bulk-batch-fulfillment";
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

function assertRosterAudience(campaignId: string, accountType: string) {
  if (campaignId === DEALER_POOL_CAMPAIGN_ID && accountType !== "DEALER") {
    throw new ReviewHttpError(403, "BULK_BATCH_REQUIRES_DEALER", "Bulk Batch is for verified dealers only.");
  }
  if (campaignId !== DEALER_POOL_CAMPAIGN_ID && accountType !== "CONSUMER") {
    throw new ReviewHttpError(403, "GROUP_BUY_REQUIRES_CONSUMER", "Group Buy is the consumer roster.");
  }
}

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
        throw new ReviewHttpError(400, "INVALID_ACCEPTED_QUANTITY", "Confirm the exact whole-box quantity.");
      }
      const allowed = campaignId === DEALER_POOL_CAMPAIGN_ID
        ? payload.fulfillment === "STORAGE" || payload.fulfillment === "PICKUP"
        : payload.fulfillment === "STORAGE" || payload.fulfillment === "DELIVER";
      if (!allowed) {
        throw new ReviewHttpError(
          400,
          "FULFILLMENT_REQUIRED",
          campaignId === DEALER_POOL_CAMPAIGN_ID
            ? "Choose vault or pickup for Bulk Batch."
            : "Choose vault or deliver for Group Buy.",
        );
      }
      if (payload.paymentMethod !== "PAYMENTCO") {
        throw new ReviewHttpError(409, "GROUP_BUY_PAYMENT_RAIL_REQUIRED", "Confirmed orders use the PaymentCo authorization rail.");
      }
      if (payload.paymentInputRef !== undefined && typeof payload.paymentInputRef !== "string") {
        throw new ReviewHttpError(400, "PAYMENT_INPUT_REQUIRED", "paymentInputRef must be an opaque payment-vault reference.");
      }
    }
    const account = await requirePurchasingAccount(member, payload.accountId);
    assertRosterAudience(campaignId, account.accountType);
    const runtimeMode = resolveRuntimeMode(getServerEnvironment());
    if (runtimeMode === "DEMO") {
      if (campaignId === DEALER_POOL_CAMPAIGN_ID) {
        const fulfillment = dealerBatchFulfillment(payload.fulfillment);
        const result = await confirmDeskDealerPool({
          accountId: account.accountId ?? "",
          campaignId,
        });
        const order = await placeDeskDealerPoolOrder({
          member,
          accountId: account.accountId ?? "",
          campaignId,
        }) as { id?: string; quoteId?: string; status?: string };
        await stampDealerBatchFulfillment({
          campaignId,
          accountId: account.accountId ?? "",
          quoteId: order.quoteId ?? null,
          orderId: order.id ?? null,
          fulfillment,
        });
        return jsonResponse({
          campaign: result.campaign,
          order,
          fulfillment,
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
      const fulfillment = consumerGroupFulfillment(payload.fulfillment);
      const result = await confirmDeskGroupBuy({
        accountId: account.accountId ?? "",
        campaignId,
      });
      const order = await placeDeskGroupBuyOrder({
        member,
        accountId: account.accountId ?? "",
        campaignId,
      }) as { id?: string; quoteId?: string; status?: string };
      await stampDealerBatchFulfillment({
        campaignId,
        accountId: account.accountId ?? "",
        quoteId: order.quoteId ?? null,
        orderId: order.id ?? null,
        fulfillment,
      });
      return jsonResponse({
        campaign: result.campaign,
        order,
        fulfillment,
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
      fulfillment: payload.fulfillment === "DELIVER" ? "STORAGE" : payload.fulfillment as "STORAGE" | "PICKUP" | undefined,
      paymentMethod: payload.paymentMethod as "PAYMENTCO" | undefined,
      paymentInputRef: typeof payload.paymentInputRef === "string" ? payload.paymentInputRef : undefined,
    });
    return jsonResponse({
      campaign: result.campaign,
      simulation: false,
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
