export const OFFER_PATH_KEYS = [
  "BUY",
  "GROUP_BUY",
  "TRADE",
  "BUYBACK",
  "DELIVER",
  "STORE",
] as const;

export type OfferPathKey = (typeof OFFER_PATH_KEYS)[number];

export type OfferPath = {
  key: OfferPathKey;
  label: string;
  title: string;
  body: string;
  href: string;
  cta: string;
  status: "LIVE_PATH" | "ORIENTATION";
  liveNow: string;
  comingNext: string;
};

export const OFFER_PATHS: readonly OfferPath[] = [
  {
    key: "BUY",
    label: "BUY",
    title: "Buy",
    body: "Compare clear price signals across verified supply—not ad-weighted listings—so you know when an offer is actually strong.",
    href: "/app/buy",
    cta: "Open Buy",
    status: "ORIENTATION",
    liveNow: "Signed-in Buy path and this public board.",
    comingNext: "Live price signals, cart, and checkout stay on the VPS. No money movement from this page.",
  },
  {
    key: "GROUP_BUY",
    label: "GROUP BUY",
    title: "Group Buy",
    body: "Commit boxes together on community buys—volume commitments, not headcount quotas—when collective demand unlocks better supply.",
    href: "/app/group-buy",
    cta: "Open Group Buy",
    status: "ORIENTATION",
    liveNow: "Signed-in Group Buy path and this public board.",
    comingNext: "Live pooling and campaign engines stay on the VPS.",
  },
  {
    key: "TRADE",
    label: "TRADE",
    title: "Trade",
    body: "Move eligible sealed lots privately through AmmoSync-verified counterparties without meetups or exchanging personal details.",
    href: "/app/trade",
    cta: "Open Trade",
    status: "ORIENTATION",
    liveNow: "Signed-in Trade path and this public board.",
    comingNext: "Live Exchange matching stays gated and fail-closed until launch evidence passes.",
  },
  {
    key: "BUYBACK",
    label: "BUYBACK",
    title: "Buyback",
    body: "Request an illustrated exit price with inspection and settlement when you need a transparent path out of a position.",
    href: "/app/buyback",
    cta: "Open Buyback",
    status: "ORIENTATION",
    liveNow: "Signed-in Buyback path and this public board.",
    comingNext: "Inspection and payout stay blocked until provider gates pass. No cash is created here.",
  },
  {
    key: "DELIVER",
    label: "DELIVER",
    title: "Deliver",
    body: "Route purchases and exits through compliant custody and FFL handoff paths instead of fragile peer-to-peer shipping.",
    href: "/app/deliver",
    cta: "Open Deliver",
    status: "ORIENTATION",
    liveNow: "Signed-in Deliver path and this public board.",
    comingNext: "Live warehouse holds and FFL routing stay on the VPS.",
  },
  {
    key: "STORE",
    label: "STORE",
    title: "Store",
    body: "Keep sealed inventory in verified vault positions so your cost basis, lot identity, and availability stay intact.",
    href: "/app/store",
    cta: "Open Store",
    status: "ORIENTATION",
    liveNow: "Signed-in Store path and this public board.",
    comingNext: "Live lot ledger writes stay fail-closed until the execution plane is certified.",
  },
];

export function buildOffersCatalog(generatedAt = new Date().toISOString()) {
  return {
    generatedAt,
    surface: "/offers",
    moneyMovement: "blocked" as const,
    nationalWrite: false,
    paths: OFFER_PATHS,
    tests: {
      page: "/offers",
      catalog: "/api/offers",
      consumerHome: "/app",
      dealerMap: "/dealer-map",
    },
  };
}
