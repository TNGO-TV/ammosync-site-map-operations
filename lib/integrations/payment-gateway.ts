import type { ProviderCommandContext, WebhookVerifier } from "./contracts";

export type Money = { amountCents: number; currency: "USD" };

export type PaymentAuthorizationCommand = ProviderCommandContext & {
  merchantAccountId: string;
  customerReference: string;
  orderReference: string;
  money: Money;
  paymentMethodToken: string;
};

export type PaymentAuthorization = {
  provider: string;
  providerReference: string;
  status: "AUTHORIZED" | "DECLINED" | "PENDING";
  expiresAt: string | null;
  reasonCode: string | null;
};

export type PaymentCaptureCommand = ProviderCommandContext & {
  authorizationReference: string;
  orderReference: string;
  money: Money;
};

export type PaymentRefundCommand = ProviderCommandContext & {
  captureReference: string;
  orderReference: string;
  money: Money;
};

export type PaymentOperation = "AUTHORIZE" | "CAPTURE" | "VOID" | "REFUND";

export interface PaymentGateway extends WebhookVerifier {
  authorize(command: PaymentAuthorizationCommand): Promise<PaymentAuthorization>;
  capture(command: PaymentCaptureCommand): Promise<{
    providerReference: string;
    status: "CAPTURED" | "DECLINED" | "PENDING";
    reasonCode: string | null;
  }>;
  voidAuthorization(command: ProviderCommandContext & { authorizationReference: string }): Promise<{
    providerReference: string;
    status: "VOIDED" | "REJECTED" | "PENDING";
    reasonCode: string | null;
  }>;
  refund(command: PaymentRefundCommand): Promise<{
    providerReference: string;
    status: "REFUNDED" | "REJECTED" | "PENDING";
    reasonCode: string | null;
  }>;
  getOperationStatus(input: {
    idempotencyKey: string;
    providerReference?: string;
    operation: PaymentOperation;
  }): Promise<{
    providerReference: string | null;
    status: "PENDING" | "SUCCEEDED" | "REJECTED" | "NOT_FOUND";
    reasonCode: string | null;
  }>;
}

// Provider-specific HTTP, signatures, response mapping and retry policy belong
// behind this interface. No production fallback may return a simulated success.
