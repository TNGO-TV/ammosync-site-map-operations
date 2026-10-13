import {
  stripeProductionCaptureAllowed,
  type AdapterSeries,
  type ConnectionAdapter,
  type ConnectionHealth,
  type ConnectionId,
} from "./contracts.ts";
import { CONNECTION_CATALOG } from "./registry.ts";
import { dealersPlugSnapshot } from "./dealers.ts";
import { listFourPeaksHubDisplay } from "./map-hooks.ts";
import {
  bucketSandboxPoints,
  type SandboxEventStore,
} from "./sandbox-events.ts";
import {
  listTervorySlots,
  pullTervoryJobSnapshot,
  type TervoryEngineSlot,
} from "./tervory-slots.ts";

export type AdapterFactoryOptions = {
  now?: Date;
  stripeSandboxConfigured?: boolean;
  tervoryEngineOrigin?: string;
  tervoryFetcher?: typeof fetch;
  eventStore?: SandboxEventStore;
};

function emptySeries(input: {
  metric: string;
  unit: string;
  label: string;
  audience: AdapterSeries["audience"];
  honesty: AdapterSeries["honesty"];
  emptyReason: string;
}): AdapterSeries {
  return {
    metric: input.metric,
    unit: input.unit,
    label: input.label,
    audience: input.audience,
    honesty: input.honesty,
    points: [],
    emptyReason: input.emptyReason,
  };
}

function catalogHealth(id: ConnectionId, now: Date, ok: boolean, summary: string): ConnectionHealth {
  return {
    connectionId: id,
    checkedAt: now.toISOString(),
    ok,
    summary,
  };
}

export function createStripeAdapter(options: AdapterFactoryOptions = {}): ConnectionAdapter {
  const configured = options.stripeSandboxConfigured === true;
  return {
    id: "stripe",
    async health(now = options.now ?? new Date()) {
      const events = options.eventStore ? await options.eventStore.list("stripe") : [];
      const eventNote = events.length === 0
        ? "No sandbox Checkout events yet."
        : `${events.length} sandbox Checkout event${events.length === 1 ? "" : "s"}.`;
      return catalogHealth(
        "stripe",
        now,
        true,
        configured
          ? `Sandbox slot. Test key is present on the worker. ${eventNote} PRODUCTION capture is off.`
          : `Sandbox slot. No test key attached yet. ${eventNote} PRODUCTION capture is off.`,
      );
    },
    async series() {
      const productionCapture: false = stripeProductionCaptureAllowed();
      void productionCapture;
      const events = options.eventStore ? await options.eventStore.list("stripe") : [];
      const points = bucketSandboxPoints(events);
      return {
        metric: "checkout_events",
        unit: "count",
        label: "Sandbox Checkout events",
        audience: "client",
        honesty: "sandbox",
        points,
        emptyReason: points.length === 0
          ? "No sandbox Checkout events ingested. PRODUCTION capture is off. No money moved."
          : undefined,
      };
    },
  };
}

export function createDeliveryAdapter(options: AdapterFactoryOptions = {}): ConnectionAdapter {
  const hubs = listFourPeaksHubDisplay();
  return {
    id: "delivery",
    async health(now = options.now ?? new Date()) {
      const events = options.eventStore ? await options.eventStore.list("delivery") : [];
      const eventNote = events.length === 0
        ? "No hub/custody events yet."
        : `${events.length} hub/custody event${events.length === 1 ? "" : "s"}.`;
      return catalogHealth(
        "delivery",
        now,
        true,
        `Sandbox. ${hubs.length} Four Peaks hubs on the display layer. ${eventNote} Carrier dispatch is off.`,
      );
    },
    async series() {
      const events = options.eventStore ? await options.eventStore.list("delivery") : [];
      const points = bucketSandboxPoints(events);
      return {
        metric: "custody_to_deliver",
        unit: "shipments",
        label: "Hub custody to deliver",
        audience: "client",
        honesty: "sandbox",
        points,
        emptyReason: points.length === 0
          ? "No sandbox hub/custody events yet. Carrier dispatch is off. Four Peaks hubs stay on the FP-* display layer."
          : undefined,
      };
    },
  };
}

function createTervoryAdapter(
  slot: TervoryEngineSlot,
  options: AdapterFactoryOptions = {},
): ConnectionAdapter {
  const id = listTervorySlots().find((row) => row.slot === slot)?.connectionId;
  if (!id) throw new Error("Unknown Tervory slot.");
  return {
    id,
    async health(now = options.now ?? new Date()) {
      const snapshot = await pullTervoryJobSnapshot({
        slot,
        engineOrigin: options.tervoryEngineOrigin,
        fetcher: options.tervoryFetcher,
        now,
      });
      return catalogHealth(
        id,
        now,
        snapshot.status !== "UNATTACHED",
        snapshot.detail,
      );
    },
    async series() {
      return emptySeries({
        metric: `${slot}_feed`,
        unit: "points",
        label: `Tervory ${CONNECTION_CATALOG[id].label} feed`,
        audience: "operations",
        honesty: "empty",
        emptyReason: `${CONNECTION_CATALOG[id].label} is unattached. HTTPS job-snapshot slot is reserved. No national DB write.`,
      });
    },
  };
}

export function createDealersAdapter(options: AdapterFactoryOptions = {}): ConnectionAdapter {
  const plug = dealersPlugSnapshot();
  return {
    id: "dealers",
    async health(now = options.now ?? new Date()) {
      return catalogHealth(
        "dealers",
        now,
        true,
        "Dealer Portal only. Signals, Rescue, Bulk Batch, and Payouts do not appear on the Client Portal. Payment to you is not live.",
      );
    },
    async series() {
      const customerVisible: false = plug.customerVisible;
      void customerVisible;
      const events = options.eventStore ? await options.eventStore.list("dealers") : [];
      const points = bucketSandboxPoints(events);
      return {
        metric: "dealer_desk_events",
        unit: "count",
        label: "Dealer Portal events",
        audience: "dealer",
        honesty: "sandbox",
        points,
        emptyReason: points.length === 0
          ? "Dealer graph feed is empty. Dealer paths stay on /dealer. Customers never see dealer sell. Payment to you is not live."
          : undefined,
      };
    },
  };
}

export function createStubAdapters(options: AdapterFactoryOptions = {}): ConnectionAdapter[] {
  return [
    createStripeAdapter(options),
    createDeliveryAdapter(options),
    createTervoryAdapter("base", options),
    createTervoryAdapter("tiger", options),
    createTervoryAdapter("market-lab", options),
    createDealersAdapter(options),
  ];
}

export function adapterById(
  id: ConnectionId,
  options: AdapterFactoryOptions = {},
): ConnectionAdapter {
  const adapter = createStubAdapters(options).find((row) => row.id === id);
  if (!adapter) throw new Error(`No central-node adapter for ${id}.`);
  return adapter;
}
