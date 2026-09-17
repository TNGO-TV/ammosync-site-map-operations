/**
 * AmmoSync lot language. Tiger (Tervory crawler) will stamp these.
 * Do not print live competitor prices until Tiger is wired.
 * Do not use "hot deal", "steal", or coupon-site tags.
 */
export const LOT_MARKS = {
  PRINT: {
    tag: "THE PRINT",
    meaning: "Today's going rate for this exact SKU from Tiger.",
  },
  UNDER_PRINT: {
    tag: "UNDER PRINT",
    meaning: "Our lot beats the print. Replaces hot deal.",
  },
  ON_PRINT: {
    tag: "ON PRINT",
    meaning: "Fair. Inside the day's band.",
  },
  OVER_PRINT: {
    tag: "OVER PRINT",
    meaning: "Asking more than the print.",
  },
  SWAP_LOT: {
    tag: "SWAP LOT",
    meaning: "A different SKU is the better buy today.",
  },
} as const;

export type LotMark = keyof typeof LOT_MARKS;
