import type { OutboxClaim } from "../transactional-outbox.ts";

export type CertifiedOutboxPublisher = {
  implementationVersion: string;
  certifiedContractSha256: string;
  publish(event: Omit<OutboxClaim, "leaseToken">): Promise<void>;
};

/**
 * A publisher must accept every transactional-outbox event and honor the
 * stable dedupeKey before it can be registered. V18 intentionally keeps this
 * empty, so maintenance cannot falsely mark facts as published.
 */
export const REGISTERED_OUTBOX_PUBLISHER: CertifiedOutboxPublisher | null = null;

export const OUTBOX_PUBLISHER_REGISTERED = REGISTERED_OUTBOX_PUBLISHER !== null;
