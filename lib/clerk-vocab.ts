/**
 * AmmoSync clerk vocabulary — Jonathan 2026-09-19.
 * Display names only. Internal source/status columns stay CUSTOMER_SEARCH,
 * DEALER_OFFER, DEALER_NEED, CONSUMER_ORDER and OPEN / RESERVED / TAKEN.
 *
 * Flare = someone looking for product (demand sent out).
 * Rescue = someone takes it or supplies to fulfill.
 * Signals is the dealer board those rows live on. Customers never see it.
 */

export const SIGNAL_SOURCES = [
  "CUSTOMER_SEARCH",
  "DEALER_OFFER",
  "DEALER_NEED",
  "CONSUMER_ORDER",
] as const;

export type SignalSource = (typeof SIGNAL_SOURCES)[number];

export const SIGNAL_SOURCE_LABEL: Record<SignalSource, string> = {
  CUSTOMER_SEARCH: "Customer Flare",
  DEALER_OFFER: "Listed for shops",
  DEALER_NEED: "Shop Flare",
  CONSUMER_ORDER: "Sold from our vault",
};

export function signalSourceLabel(source: string): string {
  return SIGNAL_SOURCE_LABEL[source as SignalSource] ?? source;
}

export function flareStatusLabel(status: string): string {
  if (status === "RESERVED") return "Rescued at this shop";
  if (status === "TAKEN") return "Rescued";
  return "Open Flare";
}

/** One Rescue button. TAKE mapping stays CUSTOMER_SEARCH → RESERVED, else TAKEN. */
export function rescueActionLabel(_source?: string): string {
  return "Rescue";
}

export const FLARE_RESCUE_COPY = {
  flare: "Flare",
  rescue: "Rescue",
  releaseAFlare: "Release a Flare",
  sendAFlare: "Send a Flare",
  listedForShops: "Listed for shops",
  nearestShopNotLive: "Nearest-shop routing is not live.",
  payTheShopNotLive:
    "Rescue of a customer Flare accrues what we owe this shop. Not a bank transfer. Payment to you is not live.",
} as const;
