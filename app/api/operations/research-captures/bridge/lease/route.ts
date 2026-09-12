import { getD1 } from "@/db";
import {
  signedCaptureBridgeError,
  signedCaptureBridgeJson,
  verifyCaptureBridgeRequest,
} from "@/lib/owner-research-capture-bridge-auth";
import { leaseOwnerCapture } from "@/lib/owner-research-capture-bridge-store";
import { resolveOwnerCaptureConfiguration } from "@/lib/owner-research-capture-config";
import { OwnerCaptureHttpError } from "@/lib/owner-research-capture-error";
import { getServerEnvironment } from "@/lib/integrations/server-environment";
import { errorResponse } from "@/lib/review";

const PATHNAME = "/api/operations/research-captures/bridge/lease";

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
        const value = JSON.parse(source) as unknown;
        const expected = {
          schema: "ammosync-owner-capture-bridge-lease-request-v1",
          maximumItems: 1,
        };
        if (!value || Array.isArray(value) || typeof value !== "object"
          || source !== JSON.stringify(expected)) {
          throw new OwnerCaptureHttpError(400, "BRIDGE_LEASE_REQUEST_INVALID", "The capture lease request is invalid.");
        }
        const lease = await leaseOwnerCapture(db, configuration);
        return await signedCaptureBridgeJson({
          requestNonce: verified.requestNonce,
          value: {
            schema: "ammosync-owner-capture-bridge-lease-response-v1",
            lease,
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
