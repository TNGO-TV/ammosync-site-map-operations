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
    title: "Scoop",
    body: "Scoop yours through AmmoSync. Scooped boxes go to your Stack.",
    href: "/app/buy",
    cta: "Scoop yours",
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
    title: "Float",
    body: "Put ammunition from your Stack forward for trade. No meetup.",
    href: "/app/trade",
    cta: "Send a Float",
    status: "ORIENTATION",
    liveNow: "Signed-in Float path and this public board.",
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
    title: "Stack",
    body: "Your Stack, held in your Vault. Exact SKU. Cost basis. Availability.",
    href: "/app/vault",
    cta: "View your Stack",
    status: "ORIENTATION",
    liveNow: "Signed-in Stack path and this public board.",
    comingNext: "Live Stack ledger writes stay fail-closed until the execution plane is certified.",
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
