export {
  CONNECTION_IDS,
  CONNECTION_STATUSES,
  GRAPH_AUDIENCES,
  GRAPH_HONESTY,
  assertNeverLiveHonestyFromStub,
  isConnectionId,
  isConnectionStatus,
  isGraphAudience,
  stripeProductionCaptureAllowed,
  type AdapterSeries,
  type ConnectionAdapter,
  type ConnectionHealth,
  type ConnectionId,
  type ConnectionPlug,
  type ConnectionRecord,
  type ConnectionStatus,
  type GraphAudience,
  type GraphHonesty,
  type GraphPoint,
  type GraphSeries,
} from "./contracts.ts";

export {
  CONNECTION_CATALOG,
  connectionById,
  getCatalogEntry,
  healthByConnectionId,
  listConnectionIds,
  listConnections,
  mergeHealth,
  resolvePublishedStatus,
} from "./registry.ts";

export {
  adapterById,
  createDealersAdapter,
  createDeliveryAdapter,
  createStripeAdapter,
  createStubAdapters,
} from "./adapters.ts";

export {
  buildGraphFeed,
  isIsoTimestamp,
  kpiPoints,
  normalizeAdapterSeries,
  normalizePoint,
  seriesForAudience,
  seriesVisibleTo,
} from "./graph-pipeline.ts";

export {
  FOUR_PEAKS_HUBS,
  FOUR_PEAKS_HUB_CODE_PATTERN,
  consumerMaySeeDealerMap,
  dealerMapLayer,
  hubDisplayLayer,
  isFourPeaksHubCode,
  listFourPeaksHubDisplay,
} from "./map-hooks.ts";

export {
  TERVORY_ENGINE_SLOTS,
  TERVORY_HANDOFF_PATHS,
  TERVORY_SLOT_CONNECTIONS,
  listTervorySlots,
  pullTervoryJobSnapshot,
  requireTervoryHttpsOrigin,
  tervoryConnectionId,
} from "./tervory-slots.ts";

export {
  DEALER_ONLY_DESKS,
  DEALER_PORTAL_PATH,
  DEALER_SELL_CUSTOMER_VISIBLE,
  customerMaySeeDealerSell,
  dealersPlugSnapshot,
} from "./dealers.ts";

export { assembleCentralNodeSnapshot } from "./snapshot.ts";
export type { CentralNodeSnapshot } from "./snapshot.ts";
export { createD1HealthStore, createMemoryHealthStore } from "./health-store.ts";
export type { HealthStore } from "./health-store.ts";
export {
  bucketSandboxPoints,
  createD1SandboxEventStore,
  createMemorySandboxEventStore,
  isSandboxEventConnectionId,
} from "./sandbox-events.ts";
export type { SandboxEvent, SandboxEventStore } from "./sandbox-events.ts";
export { requireSandboxReturnOrigin } from "./sandbox-origin.ts";
