import { waitUntil } from "cloudflare:workers";

import { getD1 } from "@/db";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { REGISTERED_WEBHOOK_ADAPTERS } from "@/lib/integrations/webhook-registry";
import { jsonResponse, ReviewHttpError, errorResponse } from "@/lib/review";
import {
  drainVerifiedWebhookDeliveries,
  receiveVerifiedWebhook,
  WEBHOOK_PROVIDERS,
  WebhookInboxError,
  type WebhookProvider,
} from "@/lib/webhook-inbox";

const MAX_WEBHOOK_BODY_BYTES = 2 * 1024 * 1024;

async function readBoundedWebhookBody(request: Request): Promise<ArrayBuffer> {
  const advertised = request.headers.get("content-length");
  let advertisedSize: number | null = null;
  if (advertised !== null) {
    if (!/^(0|[1-9][0-9]{0,8})$/u.test(advertised)) {
      throw new ReviewHttpError(400, "WEBHOOK_CONTENT_LENGTH_INVALID", "The webhook request length is invalid.");
    }
    advertisedSize = Number(advertised);
    if (!Number.isSafeInteger(advertisedSize) || advertisedSize > MAX_WEBHOOK_BODY_BYTES) {
      throw new ReviewHttpError(413, "WEBHOOK_BODY_TOO_LARGE", "The webhook request is too large.");
    }
  }

  const reader = request.body?.getReader();
  if (!reader) {
    if (advertisedSize !== null && advertisedSize !== 0) {
      throw new ReviewHttpError(400, "WEBHOOK_CONTENT_LENGTH_MISMATCH", "The webhook request length does not match its body.");
    }
    return new ArrayBuffer(0);
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > MAX_WEBHOOK_BODY_BYTES) {
        throw new ReviewHttpError(413, "WEBHOOK_BODY_TOO_LARGE", "The webhook request is too large.");
      }
      chunks.push(value);
    }
    if (advertisedSize !== null && advertisedSize !== total) {
      throw new ReviewHttpError(400, "WEBHOOK_CONTENT_LENGTH_MISMATCH", "The webhook request length does not match its body.");
    }

    const body = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return body.buffer;
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // Preserve the original bounded-body error if cancellation also fails.
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ providerKey: string }> },
) {
  const requestId = crypto.randomUUID();
  try {
    const { providerKey: requestedProvider } = await context.params;
    const providerKey = requestedProvider.trim().toUpperCase() as WebhookProvider;
    if (!WEBHOOK_PROVIDERS.includes(providerKey)) {
      throw new ReviewHttpError(404, "UNKNOWN_WEBHOOK_PROVIDER", "Webhook provider is not registered.");
    }
    const adapter = REGISTERED_WEBHOOK_ADAPTERS[providerKey];
    if (!adapter) {
      throw new ReviewHttpError(
        503,
        "WEBHOOK_PROVIDER_NOT_CONFIGURED",
        "This provider webhook contract is not enabled.",
      );
    }
    const signatureHeader = request.headers.get(adapter.signatureHeaderName);
    if (!signatureHeader) {
      throw new ReviewHttpError(401, "WEBHOOK_SIGNATURE_REQUIRED", "The provider signature is required.");
    }
    const body = await readBoundedWebhookBody(request);
    const db = getD1();
    const received = await receiveVerifiedWebhook({
      db,
      providerKey,
      body,
      signatureHeader,
      verify: adapter.createVerifier(getServerEnvironment()),
      extract: adapter.extract,
    });
    waitUntil(
      drainVerifiedWebhookDeliveries({ db, batchSize: 10 })
        .then((drain) => {
          console.info("verified webhook drain completed", {
            requestId,
            providerKey,
            ...drain,
          });
        })
        .catch((error: unknown) => {
          console.error("verified webhook drain failed", {
            requestId,
            providerKey,
            errorName: error instanceof Error ? error.name : "UnknownError",
          });
        }),
    );
    return jsonResponse({
      accepted: true,
      externalEventId: received.receipt.externalEventId,
      resolution: received.resolution,
    }, {
      status: received.resolution === "READY" ? 202 : 200,
      headers: { "cache-control": "private, no-store", "x-request-id": requestId },
    });
  } catch (error) {
    if (error instanceof WebhookInboxError) {
      const status = error.code === "WEBHOOK_SIGNATURE_INVALID" ? 401
        : error.code.startsWith("MALFORMED_") || error.code.endsWith("_INVALID") ? 400
          : 409;
      return errorResponse(new ReviewHttpError(status, error.code, error.message), requestId);
    }
    return errorResponse(error, requestId);
  }
}
