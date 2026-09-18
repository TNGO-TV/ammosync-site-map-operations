// Shared, permissive shapes for the JSON that the desk clients read from the
// commerce/model APIs. Fields are intentionally loose: the server owns the
// authoritative types, and these exist so the client desks avoid `any` while
// rendering. `id`/`productId` are the values used as React keys and map indexes,
// so they are typed as required strings.

export type DeskRow = {
  id: string;
  productId: string;
  manufacturer?: string;
  mpn?: string;
  productName?: string;
  caliber?: string;
  specification?: string;
  status?: string;
  settlementStatus?: string;
  settlementMethod?: string;
  quantity?: number;
  boxes?: number;
  sealedBoxes?: number;
  availableForBuybackBoxes?: number;
  buybackReservedBoxes?: number;
  exchangeReservedBoxes?: number;
  cashDelayDays?: number;
  indicativeTotalCents?: number;
  amountCents?: number;
  askUnitPriceCents?: number;
  offerPriceCents?: number;
  inventoryBoxes?: number;
  quantityAvailable?: number;
  quantityListed?: number;
  sellerMemberId?: string | null;
  sellerLabel?: string;
  handoff?: string;
  rangeDate?: string;
  offer?: { id?: string };
  title?: string;
  experienceLabel?: string;
  offerPricePerBoxCents?: number;
  boxPricePerBoxCents?: number;
  openingThresholdBoxes?: number;
  committedBoxes?: number;
  participantCount?: number;
  thresholdReached?: boolean;
  minimumCommitmentBoxes?: number;
  maximumCommitmentBoxes?: number;
  commitmentIncrementBoxes?: number;
  conversion?: { pendingParticipantCount?: number } | null;
  myCommitment?: { quantityBoxes?: number; status?: string } | null;
  myAcceptance?: { status?: string } | null;
  product?: { manufacturer?: string; productName?: string; mpn?: string; specification?: string };
};

export type DeskModel = {
  purchasingAccount?: { accountId?: string } | null;
  account?: { id?: string } | null;
  balances?: { [key: string]: number | undefined } | null;
  positions?: DeskRow[];
  recentOrders?: DeskRow[];
  buybacks?: DeskRow[];
  products?: DeskRow[];
  campaigns?: DeskRow[];
  payouts?: DeskRow[];
  catalog?: DeskRow[];
  days?: DeskRow[];
  signals?: DeskRow[];
  warehouses?: Array<{ code?: string; name?: string; stateCode?: string }>;
  exchange?: {
    listings?: DeskRow[];
    trades?: DeskRow[];
    consignments?: DeskRow[];
    dealerConsignments?: DeskRow[];
  } | null;
};
