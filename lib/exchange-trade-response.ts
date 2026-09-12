export function exchangeTradeForResponse<T extends {
  clientRequestId: string;
  internalQaDetailJson?: unknown;
  internalQaMarkerCount?: unknown;
  internalQaValidMarkerCount?: unknown;
  paymentInputRef: string | null;
  paymentReference?: string | null;
  sellerProceedsCents?: unknown;
}>(trade: T): Omit<T,
  | "clientRequestId"
  | "internalQaDetailJson"
  | "internalQaMarkerCount"
  | "internalQaValidMarkerCount"
  | "paymentInputRef"
  | "paymentReference"
  | "sellerProceedsCents"
> {
  const {
    clientRequestId,
    internalQaDetailJson,
    internalQaMarkerCount,
    internalQaValidMarkerCount,
    paymentInputRef,
    paymentReference,
    sellerProceedsCents,
    ...response
  } = trade;
  void clientRequestId;
  void internalQaDetailJson;
  void internalQaMarkerCount;
  void internalQaValidMarkerCount;
  void paymentInputRef;
  void paymentReference;
  void sellerProceedsCents;
  return response;
}

export function exchangeReceiptForParticipant<T extends {
  audience: "BUYER" | "SELLER";
  buyerTotalCents?: unknown;
  sellerProceedsCents?: unknown;
}>(receipt: T): T & {
  buyerTotalCents: unknown | null;
  sellerProceedsCents: unknown | null;
} {
  return {
    ...receipt,
    buyerTotalCents: receipt.audience === "BUYER" ? receipt.buyerTotalCents ?? null : null,
    sellerProceedsCents: receipt.audience === "SELLER" ? receipt.sellerProceedsCents ?? null : null,
  };
}

export function dealerConsignmentForParticipant<T extends object>(
  consignment: T,
): Omit<T, "operationsNote"> {
  const { operationsNote, ...response } = consignment as T & { operationsNote?: unknown };
  void operationsNote;
  return response as Omit<T, "operationsNote">;
}
