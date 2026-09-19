import { createStubAdapters, type AdapterFactoryOptions } from "./adapters.ts";
import type { ConnectionRecord, GraphSeries } from "./contracts.ts";
import { dealersPlugSnapshot, type DealersPlugSnapshot } from "./dealers.ts";
import { normalizeAdapterSeries } from "./graph-pipeline.ts";
import { healthByConnectionId, listConnections } from "./registry.ts";
import {
  dealerMapLayer,
  hubDisplayLayer,
  type DealerMapLayer,
  type HubDisplayLayer,
} from "./map-hooks.ts";
import {
  listTervorySlots,
  pullTervoryJobSnapshot,
  type TervoryHandoffSnapshot,
} from "./tervory-slots.ts";
import type { HealthStore } from "./health-store.ts";

export type CentralNodeSnapshot = {
  generatedAt: string;
  connections: ConnectionRecord[];
  series: GraphSeries[];
  hubs: HubDisplayLayer;
  dealerMap: DealerMapLayer;
  tervory: TervoryHandoffSnapshot[];
  dealers: DealersPlugSnapshot;
  rules: {
    clientAndDealerPortalsMix: false;
    customerPays: "AmmoSync";
    stripeProductionCapture: false;
    nationalDbWrites: "forbidden";
  };
};

export async function assembleCentralNodeSnapshot(
  options: AdapterFactoryOptions & { healthStore?: HealthStore } = {},
): Promise<CentralNodeSnapshot> {
  const now = options.now ?? new Date();
  const adapters = createStubAdapters({ ...options, now });
  const healthRows = [];
  const series: GraphSeries[] = [];

  for (const adapter of adapters) {
    const health = await adapter.health(now);
    healthRows.push(health);
    if (options.healthStore) await options.healthStore.write(health);
    series.push(normalizeAdapterSeries(adapter.id, await adapter.series(now)));
  }

  const stored = options.healthStore ? await options.healthStore.readAll() : healthRows;
  const tervory = await Promise.all(
    listTervorySlots().map((slot) => pullTervoryJobSnapshot({
      slot: slot.slot,
      engineOrigin: options.tervoryEngineOrigin,
      fetcher: options.tervoryFetcher,
      now,
    })),
  );

  return {
    generatedAt: now.toISOString(),
    connections: listConnections(healthByConnectionId(stored)),
    series,
    hubs: hubDisplayLayer(),
    dealerMap: dealerMapLayer(),
    tervory,
    dealers: dealersPlugSnapshot(),
    rules: {
      clientAndDealerPortalsMix: false,
      customerPays: "AmmoSync",
      stripeProductionCapture: false,
      nationalDbWrites: "forbidden",
    },
  };
}
