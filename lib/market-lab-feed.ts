import type { MarketLabTag } from "./market-lab";

export type MarketLabBrief = {
  slug: string;
  tag: MarketLabTag;
  title: string;
  dek: string;
  published: string;
  source: "AMMOSYNC";
  body: string[];
};

export const MARKET_LAB_FEED: MarketLabBrief[] = [
  {
    slug: "cotton-to-powder",
    tag: "POWDER_WATCH",
    title: "Your powder starts in a cotton field",
    dek: "Most shooters never hear this: the energy in a 9mm case is downstream of a cotton harvest.",
    published: "2026-09-17",
    source: "AMMOSYNC",
    body: [
      "Almost nobody who buys a box of Federal 9mm can tell you where the powder began. They can name the caliber. They cannot name the plant.",
      "Smokeless powder is nitrocellulose. Nitrocellulose is made by nitrating cellulose. The cleanest cellulose for that work — alpha cellulose — has long come from cotton linters, the short fibre left after the harvest and the gin. That is a by-product. It is not the shirt. It is the leftover that becomes guncotton.",
      "Wood pulp is in the mix now. Cotton is still the story most gun owners have never been told. A tight cotton year, a linter shortage, or a plant that nitrates cellulose going down does not show up on a search page the next morning. It shows up months later as a thinner shelf and a harder Print.",
      "That is why Market Lab watches powder inputs, not just finished SKUs. If alpha cellulose tightens, every rifle and pistol lot downstream can move. We would rather say that in plain language than wait for a retailer blog to notice the box price.",
      "World wire and plant-level ingest stay in Tervory. This brief is AmmoSync analysis. It is not a scrape of someone else's headline.",
    ],
  },
  {
    slug: "why-the-chain-matters",
    tag: "CHAIN_NOTE",
    title: "The shelf is the last room in the building",
    dek: "Primers, powder, brass, freight, and policy all move before a box is late. Market Lab reads that order.",
    published: "2026-09-17",
    source: "AMMOSYNC",
    body: [
      "A search page starts at the finished box. Market Lab starts further back. Plants, primers, powder inputs, brass, freight lanes, and the rules that decide whether a state can take a doorstep delivery.",
      "When Texas runs thin on an exact SKU, the honest move is not a banner that pretends we printed a live shortage count. The honest move is Hub Short, then Hub Move — if we already hold that lot in another vault, the sale stands and the boxes travel.",
      "That is the talk-about centre. Not gossip. Cause, then effect, then what AmmoSync can actually do because the lot is already in custody.",
      "Tervory will feed world industry news into this desk. Until that ingest is wired, every brief here is signed AmmoSync. We will not invent a wire.",
    ],
  },
];

export function listMarketLabFeed() {
  return MARKET_LAB_FEED;
}

export function getMarketLabBrief(slug: string) {
  return MARKET_LAB_FEED.find((row) => row.slug === slug) ?? null;
}
