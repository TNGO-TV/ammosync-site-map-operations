import { getD1 } from "@/db";
import { stripeSandboxConfigured } from "@/lib/stripe-sandbox";
import { createD1HealthStore } from "./health-store.ts";
import { createD1SandboxEventStore } from "./sandbox-events.ts";
import { assembleCentralNodeSnapshot, type CentralNodeSnapshot } from "./snapshot.ts";

export function loadSandboxEventStore() {
  return createD1SandboxEventStore(getD1());
}

/** Worker/page entry. D1 and Stripe env stay out of the pure snapshot assembler. */
export async function loadCentralNodeSnapshot(): Promise<CentralNodeSnapshot> {
  let healthStore: ReturnType<typeof createD1HealthStore> | undefined;
  let eventStore: ReturnType<typeof createD1SandboxEventStore> | undefined;
  try {
    const db = getD1();
    healthStore = createD1HealthStore(db);
    eventStore = createD1SandboxEventStore(db);
  } catch {
    healthStore = undefined;
    eventStore = undefined;
  }

  let stripeConfigured = false;
  try {
    stripeConfigured = stripeSandboxConfigured();
  } catch {
    stripeConfigured = false;
  }

  return assembleCentralNodeSnapshot({
    healthStore,
    eventStore,
    stripeSandboxConfigured: stripeConfigured,
  });
}
