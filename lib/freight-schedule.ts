import { homeDeliveryBlocked } from "./network-law";

const PER_BOX_CENTS: Record<string, number> = {
  AZ: 600,
  CA: 900,
  FL: 800,
  GA: 750,
  WY: 700,
};

export function quoteFreight(input: {
  destinationState?: string | null;
  boxes: number;
  fulfillment: "STORAGE" | "PICKUP" | "DELIVER";
}): { cents: number; label: string; estimate: true } {
  if (input.fulfillment === "STORAGE" || input.fulfillment === "PICKUP") {
    return { cents: 0, label: "No freight. Vault hold or hub pickup.", estimate: true };
  }
  if (homeDeliveryBlocked(input.destinationState)) {
    return { cents: 0, label: "Home delivery is not offered in this state. Use hub or FFL pickup.", estimate: true };
  }
  const boxes = Math.max(1, Number(input.boxes) || 1);
  const per = PER_BOX_CENTS[String(input.destinationState ?? "").toUpperCase()] ?? 850;
  return {
    cents: per * boxes,
    label: `AmmoSync freight schedule · estimate · not a carrier quote`,
    estimate: true,
  };
}
