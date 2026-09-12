import {
  fetchAndIngestMarketEvidence,
  type MarketFetchAuthorization,
  type MarketIngestionResult,
  type MarketOfferInput,
} from "./market-ingestion.ts";

export const MARKET_DISTRIBUTOR_CONNECTOR_EXECUTION_ENABLED = false as const;

export type MarketDistributorConnector = {
  connectorKey: string;
  connectorVersion: string;
  sourceId: string;
  accessMethod: "LICENSED_API" | "DIRECT_MERCHANT" | "PARTNER_EXPORT";
  buildRequest(input: { checkpoint: string | null; now: number }): {
    requestUrl: string;
    checkpointAfter: string | null;
  };
  fetchApproved(authorization: MarketFetchAuthorization): Promise<{
    body: ArrayBuffer | Uint8Array | string;
    mediaType: string;
    status: number;
    finalUrl: string;
  }>;
  parse(body: ArrayBuffer | Uint8Array | string): Promise<MarketOfferInput> | MarketOfferInput;
};

// Connectors are code-owned and deliberately empty until a distributor has
// granted the required rights, supplied sandbox credentials and passed a
// parser/normalisation certification. Credentials never belong in this list.
export const REGISTERED_MARKET_DISTRIBUTOR_CONNECTORS = Object.freeze(
  [] as readonly MarketDistributorConnector[],
);

export class MarketConnectorError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "MarketConnectorError";
    this.code = code;
  }
}

export function marketConnectorRegistryStatus() {
  return {
    certifiedConnectorCount: REGISTERED_MARKET_DISTRIBUTOR_CONNECTORS.length,
    executionEnabled: MARKET_DISTRIBUTOR_CONNECTOR_EXECUTION_ENABLED,
    credentialsStoredInCode: false,
    ingestionBoundary: "RAW_EVIDENCE_BEFORE_PARSE",
  } as const;
}

export async function runMarketDistributorConnector(input: {
  db: D1Database;
  connector: MarketDistributorConnector;
  requestId: string;
  checkpoint: string | null;
  now: number;
}): Promise<MarketIngestionResult> {
  if (!MARKET_DISTRIBUTOR_CONNECTOR_EXECUTION_ENABLED) {
    throw new MarketConnectorError(
      "MARKET_CONNECTOR_EXECUTION_DISABLED",
      "Distributor connector execution remains disabled until a certified connector is registered.",
    );
  }
  const registered = REGISTERED_MARKET_DISTRIBUTOR_CONNECTORS.find((connector) =>
    connector.connectorKey === input.connector.connectorKey
    && connector.connectorVersion === input.connector.connectorVersion
    && connector.sourceId === input.connector.sourceId);
  if (!registered) {
    throw new MarketConnectorError("MARKET_CONNECTOR_NOT_REGISTERED", "This distributor connector is not code-registered.");
  }
  const request = registered.buildRequest({ checkpoint: input.checkpoint, now: input.now });
  return await fetchAndIngestMarketEvidence({
    db: input.db,
    sourceId: registered.sourceId,
    requestId: input.requestId,
    requestUrl: request.requestUrl,
    checkpointAfter: request.checkpointAfter,
    now: input.now,
    fetchApproved: registered.fetchApproved,
    parse: registered.parse,
  });
}
