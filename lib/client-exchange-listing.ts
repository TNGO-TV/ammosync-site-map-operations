export type ClientExchangeListing = {
  id: string;
  productId: string;
  quantityListed: number;
  quantityAvailable: number;
  askUnitPriceCents: number;
  status: string;
  manufacturer: string;
  productName: string;
  caliber: string;
  mpn: string;
  ownedByMe: boolean;
};

type ListingSource = {
  id: string;
  productId: string;
  quantityListed: number;
  quantityAvailable: number;
  askUnitPriceCents: number;
  status: string;
  manufacturer: string;
  productName: string;
  caliber: string;
  mpn: string;
  sellerMemberId?: string | null;
};

export function toClientExchangeListing(row: ListingSource, memberId: string): ClientExchangeListing {
  return {
    id: row.id,
    productId: row.productId,
    quantityListed: Number(row.quantityListed),
    quantityAvailable: Number(row.quantityAvailable),
    askUnitPriceCents: Number(row.askUnitPriceCents),
    status: row.status,
    manufacturer: row.manufacturer,
    productName: row.productName,
    caliber: row.caliber,
    mpn: row.mpn,
    ownedByMe: row.sellerMemberId === memberId,
  };
}
