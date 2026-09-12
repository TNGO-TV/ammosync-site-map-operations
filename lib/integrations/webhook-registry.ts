import type {
  WebhookEventExtractor,
  WebhookProvider,
  WebhookVerifier,
} from "../webhook-inbox.ts";

export type RegisteredWebhookAdapter = {
  providerKey: WebhookProvider;
  signatureHeaderName: string;
  certifiedContractSha256: string;
  createVerifier: (environment: Record<string, unknown>) => WebhookVerifier;
  extract: WebhookEventExtractor;
};

/**
 * Provider webhook contracts remain deliberately unregistered in V18.
 *
 * Adding an adapter requires a provider-specific signature implementation,
 * an approved secret binding, a certified event contract hash, and fixture
 * coverage. A generic HMAC fallback would silently weaken those guarantees.
 */
export const REGISTERED_WEBHOOK_ADAPTERS: Readonly<
  Partial<Record<WebhookProvider, RegisteredWebhookAdapter>>
> = Object.freeze({});
