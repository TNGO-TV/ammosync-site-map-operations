/**
 * Map layer hooks for the central node.
 * Four Peaks hub codes (FP-*) are a display layer, separate from the consumer
 * experience and from the dealer map (dealer portal only).
 */

export const FOUR_PEAKS_HUB_CODE_PATTERN = /^FP-[A-Z]{2}-\d{2}$/;

export const FOUR_PEAKS_HUBS = [
  { code: "FP-AZ-01", name: "Four Peaks Arizona", stateCode: "AZ" },
  { code: "FP-WY-01", name: "Four Peaks Wyoming", stateCode: "WY" },
  { code: "FP-FL-01", name: "Four Peaks Florida", stateCode: "FL" },
  { code: "FP-GA-01", name: "Four Peaks Georgia", stateCode: "GA" },
  { code: "FP-CA-01", name: "Four Peaks California", stateCode: "CA" },
] as const;

export type FourPeaksHubCode = (typeof FOUR_PEAKS_HUBS)[number]["code"];

export type FourPeaksHubDisplay = {
  code: FourPeaksHubCode;
  name: string;
  stateCode: string;
  layer: "four-peaks-hubs";
};

export type HubDisplayLayer = {
  kind: "four-peaks-hubs";
  audience: "operations";
  consumerCatalogDisplay: true;
  interactiveConsumerMap: false;
  hubs: readonly FourPeaksHubDisplay[];
  note: string;
};

export type DealerMapLayer = {
  kind: "dealer-map";
  audience: "dealer";
  portalPath: "/dealer-map";
  customerVisible: false;
  customerPortalPath: null;
  note: string;
};

export function isFourPeaksHubCode(value: unknown): value is FourPeaksHubCode {
  return typeof value === "string"
    && FOUR_PEAKS_HUB_CODE_PATTERN.test(value)
    && FOUR_PEAKS_HUBS.some((hub) => hub.code === value);
}

export function listFourPeaksHubDisplay(): FourPeaksHubDisplay[] {
  return FOUR_PEAKS_HUBS.map((hub) => ({
    ...hub,
    layer: "four-peaks-hubs",
  }));
}

export function hubDisplayLayer(): HubDisplayLayer {
  return {
    kind: "four-peaks-hubs",
    audience: "operations",
    consumerCatalogDisplay: true,
    interactiveConsumerMap: false,
    hubs: listFourPeaksHubDisplay(),
    note: "FP-* is Four Peaks warehouse display. Place-order allocation still runs from FP-AZ-01. This layer is not the dealer map.",
  };
}

export function dealerMapLayer(): DealerMapLayer {
  return {
    kind: "dealer-map",
    audience: "dealer",
    portalPath: "/dealer-map",
    customerVisible: false,
    customerPortalPath: null,
    note: "Dealer map stays on the dealer portal. Customers never see dealer sell.",
  };
}

export function consumerMaySeeDealerMap(): false {
  return false;
}
