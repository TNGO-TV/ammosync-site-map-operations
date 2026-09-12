import { getD1 } from "@/db";
import {
  signedCaptureBridgeError,
  signedCaptureBridgeJson,
  verifyCaptureBridgeRequest,
} from "@/lib/owner-research-capture-bridge-auth";
import {
  acknowledgeOwnerCapture,
  type OwnerCaptureAcknowledgement,
} from "@/lib/owner-research-capture-bridge-store";
import { resolveOwnerCaptureConfiguration } from "@/lib/owner-research-capture-config";
import { OwnerCaptureHttpError } from "@/lib/owner-research-capture-error";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { errorResponse } from "@/lib/review";

const PATHNAME = "/api/operations/research-captures/bridge/ack";
const OUTCOMES = new Set(["IMPORTED", "NEEDS_OWNER_REVIEW", "REJECTED", "DELIVERY_FAILED"]);
const SAFE_CODES = new Set([
  "SOURCE_REVIEW_REQUIRED",
  "RIGHTS_NOT_CURRENT",
  "LANE_REVIEW_REQUIRED",
  "UNSUPPORTED_CAPTURE",
  "CIPHERTEXT_INVALID",
  "PAYLOAD_INVALID",
  "LOCAL_IMPORT_FAILED",
  "REJECTED_BY_OWNER",
  "DELIVERY_TEMPORARY",
]);
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

function parseAcknowledgement(source: string): OwnerCaptureAcknowledgement {
  let value: unknown;
  try {
    value = JSON.parse(source) as unknown;
  } catch {
    throw new OwnerCaptureHttpError(400, "BRIDGE_ACK_INVALID", "The capture acknowledgement must be valid JSON.");
  }
  if (!value || Array.isArray(value) || typeof value !== "object") {
    throw new OwnerCaptureHttpError(400, "BRIDGE_ACK_INVALID", "The capture acknowledgement is invalid.");
  }
  const record = value as Record<string, unknown>;
  if (record.schema !== "ammosync-owner-capture-bridge-ack-v1"
    || typeof record.submissionId !== "string" || !UUID_V4.test(record.submissionId)
    || typeof record.leaseEventId !== "string" || !UUID_V4.test(record.leaseEventId)
    || !Number.isSafeInteger(record.leaseSequence) || Number(record.leaseSequence) < 2
    || typeof record.outcome !== "string" || !OUTCOMES.has(record.outcome)
    || !(record.safeCode === null || typeof record.safeCode === "string" && SAFE_CODES.has(record.safeCode))) {
    throw new OwnerCaptureHttpError(400, "BRIDGE_ACK_INVALID", "The capture acknowledgement failed validation.");
  }
  if ((record.outcome === "IMPORTED") !== (record.safeCode === null)) {
    throw new OwnerCaptureHttpError(400, "BRIDGE_ACK_CODE_INVALID", "The capture acknowledgement safe code is invalid for that outcome.");
  }
  const parsed: OwnerCaptureAcknowledgement = {
    submissionId: record.submissionId,
    leaseEventId: record.leaseEventId,
    leaseSequence: Number(record.leaseSequence),
    outcome: record.outcome as OwnerCaptureAcknowledgement["outcome"],
    safeCode: record.safeCode as string | null,
  };
  if (source !== JSON.stringify({ schema: "ammosync-owner-capture-bridge-ack-v1", ...parsed })) {
    throw new OwnerCaptureHttpError(400, "BRIDGE_ACK_NOT_CANONICAL", "The capture acknowledgement must use its canonical form.");
  }
  return parsed;
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  try {
    const db = getD1();
    const configuration = await resolveOwnerCaptureConfiguration(getServerEnvironment());
    const verified = await verifyCaptureBridgeRequest({
      request,
      expectedMethod: "POST",
      expectedPathname: PATHNAME,
      db,
      configuration,
    });
    try {
      try {
        const source = new TextDecoder("utf-8", { fatal: true }).decode(verified.body);
        const acknowledgement = await acknowledgeOwnerCapture(db, parseAcknowledgement(source), configuration);
        return await signedCaptureBridgeJson({
          requestNonce: verified.requestNonce,
          value: {
            schema: "ammosync-owner-capture-bridge-ack-response-v1",
            acknowledgement,
          },
          configuration,
        });
      } catch (error) {
        return await signedCaptureBridgeError({
          requestNonce: verified.requestNonce,
          requestId,
          error,
          configuration,
        });
      }
    } finally {
      verified.body.fill(0);
    }
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
