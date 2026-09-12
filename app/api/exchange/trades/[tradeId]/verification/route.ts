import { getD1 } from "@/db";
import { isUuid } from "@/lib/commerce";
import {
  isPrivateExchangeSandboxEnabled,
  normalizeExceptionNote,
} from "@/lib/exchange-sandbox";
import { finalizePrivateExchangeSandbox } from "@/lib/exchange-sandbox-store";
import { resolveRuntimeMode } from "@/lib/integrations/readiness";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { requireAudienceAccount } from "@/lib/commerce-audience";
import {
  assertOnlyKeys,
  errorResponse,
  jsonResponse,
  readJsonObject,
  requireOperationsMember,
  requireSameOriginJson,
  ReviewHttpError,
} from "@/lib/review";

export async function POST(
  request: Request,
  context: { params: Promise<{ tradeId: string }> },
) {
  const requestId = crypto.randomUUID();
  try {
    requireSameOriginJson(request);
    const actor = await requireOperationsMember();
    const environment = getServerEnvironment();
    if (resolveRuntimeMode(environment) !== "DEMO"
      || !isPrivateExchangeSandboxEnabled(environment)) {
      throw new ReviewHttpError(503, "PRIVATE_SANDBOX_DISABLED", "Automated private-trade verification is disabled for this deployment.");
    }
    const { tradeId } = await context.params;
    if (!isUuid(tradeId)) {
      throw new ReviewHttpError(400, "INVALID_TRADE", "Select a valid private Exchange transaction.");
    }
    const payload = await readJsonObject(request);
    assertOnlyKeys(payload, ["accountId", "clientRequestId", "outcome", "note"]);
    await requireAudienceAccount(actor, payload.accountId, "CONSUMER");
    if (!isUuid(payload.clientRequestId)) {
      throw new ReviewHttpError(400, "INVALID_REQUEST_ID", "clientRequestId must be a UUID.");
    }
    const outcome = payload.outcome;
    if (outcome !== "RELEASE_EXCEPTION") {
      throw new ReviewHttpError(400, "INVALID_VERIFICATION_OUTCOME", "Operations may release only a system-recorded exception.");
    }
    const note = normalizeExceptionNote(payload.note);
    if (!note) {
      throw new ReviewHttpError(400, "EXCEPTION_NOTE_REQUIRED", "Record a concise internal resolution note for the system exception.");
    }

    const result = await finalizePrivateExchangeSandbox({
      actionType: "OPERATIONS_REJECT",
      actor,
      clientRequestId: String(payload.clientRequestId),
      db: getD1(),
      note,
      requestId,
      tradeId,
    });
    return jsonResponse(result, {
      headers: {
        ...(result.replayed ? { "idempotent-replayed": "true" } : {}),
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
