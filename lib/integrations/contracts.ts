import type { PaymentGateway } from "./payment-gateway";

export type ProviderCommandContext = {
  requestId: string;
  idempotencyKey: string;
  occurredAt: string;
};

export type SignedWebhook = {
  headers: Headers;
  rawBody: Uint8Array;
};

export type VerifiedProviderEvent<TPayload = Record<string, unknown>> = {
  externalEventId: string;
  eventType: string;
  occurredAt: string;
  payloadSha256: string;
  payload: TPayload;
};

export interface WebhookVerifier {
  verifyWebhook(input: SignedWebhook): Promise<VerifiedProviderEvent>;
}

export interface IdentityGateway extends WebhookVerifier {
  createVerificationSession(input: ProviderCommandContext & {
    memberReference: string;
    returnUrl: string;
    stateCode: "AZ";
    minimumAgeYears: number;
    policyVersion: string;
  }): Promise<{ providerReference: string; redirectUrl: string; expiresAt: string }>;
  getVerificationResult(providerReference: string): Promise<{
    status: "PENDING" | "VERIFIED" | "REJECTED" | "REVIEW_REQUIRED";
    ageRequirementMet: boolean;
    stateCode: string | null;
    completedAt: string | null;
  }>;
}

export type WarehouseLotAllocation = {
  platformLotId: string;
  manufacturerLotCode: string;
  exactSku: string;
  sealedBoxes: number;
  roundsPerBox: number;
  verificationEvidenceSha256: string;
};

export interface WarehouseGateway extends WebhookVerifier {
  createInventoryHold(input: ProviderCommandContext & {
    warehouseCode: string;
    exactSku: string;
    sealedBoxes: number;
    orderReference: string;
    expectedLotAllocations: WarehouseLotAllocation[];
  }): Promise<{
    providerReference: string;
    status: "HELD" | "REJECTED" | "PENDING";
    expiresAt: string | null;
    lotAllocations: WarehouseLotAllocation[];
  }>;
  releaseInventoryHold(input: ProviderCommandContext & { providerReference: string }): Promise<{ status: "RELEASED" | "PENDING" }>;
  confirmCustodyMovement(input: ProviderCommandContext & {
    warehouseCode: string;
    exactSku: string;
    sealedBoxes: number;
    movement: "RECEIPT" | "RELEASE" | "TRANSFER";
    platformReference: string;
    lotAllocations: WarehouseLotAllocation[];
  }): Promise<{
    providerReference: string;
    status: "CONFIRMED" | "PENDING" | "REJECTED";
    confirmedLotAllocations: WarehouseLotAllocation[];
  }>;
  getCommandResult(input: {
    idempotencyKey: string;
    providerReference?: string;
    operation: "HOLD" | "RELEASE" | "MOVEMENT";
  }): Promise<{
    providerReference: string | null;
    status: "PENDING" | "CONFIRMED" | "REJECTED" | "NOT_FOUND";
    lotAllocations: WarehouseLotAllocation[];
  }>;
}

export interface CarrierGateway extends WebhookVerifier {
  checkEligibility(input: ProviderCommandContext & {
    originPostalCode: string;
    destinationPostalCode: string;
    stateCode: string;
    packageClass: string;
  }): Promise<{ eligible: boolean; reasonCode: string | null; serviceCodes: string[] }>;
  createDeliveryInstruction(input: ProviderCommandContext & {
    serviceCode: string;
    warehouseReference: string;
    recipientReference: string;
    packageReference: string;
  }): Promise<{ providerReference: string; status: "CREATED" | "REJECTED" | "PENDING" }>;
}

export interface NotificationGateway extends WebhookVerifier {
  sendTransactionalMessage(input: ProviderCommandContext & {
    recipientReference: string;
    templateKey: string;
    locale: string;
    variables: Record<string, string | number | boolean>;
  }): Promise<{ providerReference: string; status: "ACCEPTED" | "REJECTED" }>;
}

export interface MarketDataGateway {
  pullObservations(input: ProviderCommandContext & {
    exactSkus: string[];
    observedAfter: string;
  }): Promise<Array<{
    externalObservationId: string;
    exactSku: string;
    observedAt: string;
    listedPriceCents: number;
    shippingPriceCents: number | null;
    availability: "IN_STOCK" | "OUT_OF_STOCK" | "UNKNOWN";
    sourceUrl: string;
    rightsBasis: "LICENSED_API" | "AFFILIATE_FEED" | "DIRECT_MERCHANT" | "PARTNER_EXPORT";
  }>>;
}

export interface PayoutGateway extends WebhookVerifier {
  createPayout(input: ProviderCommandContext & {
    payoutReference: string;
    destinationReference: string;
    amountCents: number;
    currency: "USD";
  }): Promise<{
    providerReference: string;
    status: "ACCEPTED" | "PENDING" | "REJECTED";
  }>;
  getPayoutStatus(input: {
    idempotencyKey: string;
    providerReference?: string;
  }): Promise<{
    providerReference: string | null;
    status: "PENDING" | "PAID" | "REJECTED" | "RETURNED" | "NOT_FOUND";
  }>;
}

export type IntegrationGateways = {
  identity: IdentityGateway;
  payments: PaymentGateway;
  payouts: PayoutGateway;
  warehouse: WarehouseGateway;
  carrier: CarrierGateway;
  notifications: NotificationGateway;
  marketData: MarketDataGateway;
};

// Production implementations are intentionally absent until each provider's
// approved API and signature specification is available. No permissive stub is
// allowed to satisfy these contracts in PILOT or PRODUCTION.
