import { NETWORK_WAREHOUSES } from "./warehouse-network";

export const HOME_DELIVERY_BLOCKED_STATES = ["CA"] as const;

export type HubRole = "VAULT" | "DISTRIBUTION" | "PICKUP";

export function hubRoles(): HubRole[] {
  return ["VAULT", "DISTRIBUTION", "PICKUP"];
}

export function hubByCode(code: string) {
  return NETWORK_WAREHOUSES.find((site) => site.code === code) ?? null;
}

export function homeDeliveryBlocked(stateCode: string | null | undefined): boolean {
  if (!stateCode) return false;
  return HOME_DELIVERY_BLOCKED_STATES.includes(stateCode.toUpperCase() as typeof HOME_DELIVERY_BLOCKED_STATES[number]);
}

export function allowedFulfillment(input: {
  destinationState?: string | null;
  requested: "STORAGE" | "PICKUP" | "DELIVER";
}): "STORAGE" | "PICKUP" {
  if (input.requested === "PICKUP") return "PICKUP";
  if (homeDeliveryBlocked(input.destinationState)) return "PICKUP";
  if (input.requested === "DELIVER") return "PICKUP";
  return "STORAGE";
}

export function preferHub(destinationState?: string | null) {
  if (!destinationState) return NETWORK_WAREHOUSES[0];
  return NETWORK_WAREHOUSES.find((site) => site.stateCode === destinationState.toUpperCase()) ?? NETWORK_WAREHOUSES[0];
}

export function canSellFromNetwork(input: {
  boxesNeeded: number;
  custodyBoxes: number;
}): boolean {
  return Number(input.boxesNeeded) > 0 && Number(input.custodyBoxes) >= Number(input.boxesNeeded);
}

export function allocateHub(input: {
  destinationState?: string | null;
  preferredHasStock: boolean;
  networkHasStock: boolean;
}): { hubCode: string; crossHub: boolean; reason: string } {
  const preferred = preferHub(input.destinationState);
  if (input.preferredHasStock) {
    return {
      hubCode: preferred.code,
      crossHub: false,
      reason: `Filled from ${preferred.name}.`,
    };
  }
  if (input.networkHasStock) {
    return {
      hubCode: "FP-AZ-01",
      crossHub: true,
      reason: `Destination hub is short. Sale stands because AmmoSync already holds the lot in another vault.`,
    };
  }
  return {
    hubCode: preferred.code,
    crossHub: false,
    reason: "No network custody for this SKU.",
  };
}
