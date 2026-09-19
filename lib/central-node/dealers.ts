/**
 * Dealers plug. Signals / Rescue / Bulk Batch stay dealer-portal-only.
 * Customers never see dealer sell. Desk words follow the clerk vocabulary lock.
 */

export const DEALER_ONLY_DESKS = [
  {
    id: "signals",
    path: "/dealer/signals",
    label: "Signals",
    lanes: ["Customer Flare", "Listed for shops", "Shop Flare", "Sold from our vault"],
  },
  {
    id: "signal-claim",
    path: "/dealer/signals",
    label: "Rescue",
    deskWords: ["Rescue", "Rescue a Flare"],
    meaning: {
      looking: "Flare",
      takeSupply: "Rescue",
    },
  },
  {
    id: "bulk-batch",
    path: "/dealer/bulk-batch",
    label: "Bulk Batch",
  },
] as const;

export const DEALER_PORTAL_PATH = "/dealer";
export const DEALER_SELL_CUSTOMER_VISIBLE = false;

export type DealersPlugSnapshot = {
  audience: "dealer";
  customerVisible: false;
  customerPays: "AmmoSync";
  shopCheckout: false;
  desks: typeof DEALER_ONLY_DESKS;
  nearestShopRoutingLive: false;
};

export function dealersPlugSnapshot(): DealersPlugSnapshot {
  return {
    audience: "dealer",
    customerVisible: DEALER_SELL_CUSTOMER_VISIBLE,
    customerPays: "AmmoSync",
    shopCheckout: false,
    desks: DEALER_ONLY_DESKS,
    nearestShopRoutingLive: false,
  };
}

export function customerMaySeeDealerSell(): false {
  return DEALER_SELL_CUSTOMER_VISIBLE;
}
