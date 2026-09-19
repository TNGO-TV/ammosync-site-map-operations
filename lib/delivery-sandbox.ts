/**
 * Delivery sandbox: Four Peaks hub custody → deliver stubs.
 * Carrier dispatch stays off. Hub codes are the FP-* display layer.
 */

import { ReviewHttpError } from "./review-error.ts";
import {
  FOUR_PEAKS_HUBS,
  isFourPeaksHubCode,
  listFourPeaksHubDisplay,
  type FourPeaksHubCode,
} from "./central-node/map-hooks.ts";
import type { SandboxEvent, SandboxEventStore } from "./central-node/sandbox-events.ts";

export const DELIVERY_SANDBOX_ACTIONS = ["REQUEST_DELIVERY", "REQUEST_RELEASE"] as const;
export type DeliverySandboxAction = (typeof DELIVERY_SANDBOX_ACTIONS)[number];

export const DELIVERY_DEFAULT_HUB: FourPeaksHubCode = "FP-AZ-01";
export const DELIVERY_CARRIER_DISPATCH_LIVE: false = false;

export type DeliverySandboxResult = {
  honesty: "sandbox";
  carrierDispatch: false;
  productionShipment: false;
  hubCode: FourPeaksHubCode;
  action: DeliverySandboxAction;
  event: SandboxEvent;
  message: string;
};

export function isDeliverySandboxAction(value: unknown): value is DeliverySandboxAction {
  return typeof value === "string"
    && (DELIVERY_SANDBOX_ACTIONS as readonly string[]).includes(value);
}

export function resolveDeliveryHub(value: unknown): FourPeaksHubCode {
  if (value == null || value === "") return DELIVERY_DEFAULT_HUB;
  if (!isFourPeaksHubCode(value)) {
    throw new ReviewHttpError(
      400,
      "UNKNOWN_HUB",
      "Choose a Four Peaks hub (FP-*). Carrier dispatch is off.",
    );
  }
  return value;
}

export function deliverySandboxBanner(): string {
  const hubs = listFourPeaksHubDisplay().map((hub) => hub.code).join(" · ");
  return `Sandbox delivery. Hubs ${hubs}. Carrier dispatch is off. No lot left live custody.`;
}

export async function recordDeliverySandboxEvent(input: {
  store: SandboxEventStore;
  action: DeliverySandboxAction;
  memberId: string;
  hubCode?: unknown;
  productId?: string;
  mpn?: string;
  now?: Date;
}): Promise<DeliverySandboxResult> {
  const hubCode = resolveDeliveryHub(input.hubCode);
  const now = input.now ?? new Date();
  const kind = input.action === "REQUEST_RELEASE" ? "release_requested" : "deliver_staged";
  const event = await input.store.append({
    connectionId: "delivery",
    t: now.toISOString(),
    v: 1,
    unit: "shipments",
    kind,
    detail: {
      action: input.action,
      hubCode,
      memberId: input.memberId,
      productId: input.productId ?? null,
      mpn: input.mpn ?? null,
      carrierDispatch: false,
      productionShipment: false,
    },
  });
  const hubName = FOUR_PEAKS_HUBS.find((hub) => hub.code === hubCode)?.name ?? hubCode;
  const sku = input.mpn ? ` · ${input.mpn}` : "";
  const message = input.action === "REQUEST_RELEASE"
    ? `Sandbox release recorded at ${hubName} (${hubCode})${sku}. Carrier dispatch is off. No lot left live custody.`
    : `Sandbox delivery staged at ${hubName} (${hubCode})${sku}. Carrier dispatch is off. Open Deliver for vault/pickup. No lot left live custody.`;
  return {
    honesty: "sandbox",
    carrierDispatch: DELIVERY_CARRIER_DISPATCH_LIVE,
    productionShipment: false,
    hubCode,
    action: input.action,
    event,
    message,
  };
}
