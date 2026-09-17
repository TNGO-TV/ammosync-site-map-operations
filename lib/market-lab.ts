/**
 * Market Lab language. Tervory scrapes industry news and shortage prints.
 * Do not invent live headlines or hub counts on this Worker.
 */
export const MARKET_LAB = {
  CHAIN_NOTE: {
    tag: "CHAIN NOTE",
    meaning: "Industry news that can move supply — down to powder inputs.",
  },
  POWDER_WATCH: {
    tag: "POWDER WATCH",
    meaning: "Guncotton, alpha cellulose, or powder production that can tighten lots.",
  },
  HUB_SHORT: {
    tag: "HUB SHORT",
    meaning: "A market hub is running thin on an exact SKU.",
  },
  HUB_MOVE: {
    tag: "HUB MOVE",
    meaning: "We already hold the lot in another vault. Move it to the short hub.",
  },
} as const;

export type MarketLabTag = keyof typeof MARKET_LAB;
