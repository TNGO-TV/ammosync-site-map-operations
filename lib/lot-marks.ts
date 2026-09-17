/**
 * AmmoSync lot language. Tiger stamps these against The Print.
 * Do not print live competitor prices until Tiger is wired.
 * Do not use "hot deal", "steal", "brick", or coupon-site tags.
 */
export const LOT_MARKS = {
  PRINT: {
    tag: "THE PRINT",
    meaning: "Today's going rate for this exact SKU from Tiger.",
  },
  DINGER: {
    tag: "DINGER",
    meaning: "Beats The Print. Great buy. You are winning.",
  },
  FLOAT: {
    tag: "FLOAT",
    meaning: "On The Print. Middle of the road. Buy or not — you are not losing and you are not winning.",
  },
  CHILLER: {
    tag: "CHILLER",
    meaning: "Over The Print. The ask goes cold. Noun of cooler — misfortune. Not a fridge.",
  },
  SWAP_LOT: {
    tag: "SWAP LOT",
    meaning: "A different SKU is the better buy today.",
  },
} as const;

export type LotMark = keyof typeof LOT_MARKS;
