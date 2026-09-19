import { getD1 } from "@/db";
import { stripeSandboxConfigured } from "@/lib/stripe-sandbox";
import { createD1HealthStore } from "./health-store.ts";
import { assembleCentralNodeSnapshot, type CentralNodeSnapshot } from "./snapshot.ts";

/** Worker/page entry. D1 and Stripe env stay out of the pure snapshot assembler. */
export async function loadCentralNodeSnapshot(): Promise<CentralNodeSnapshot> {
  let healthStore: ReturnType<typeof createD1HealthStore> | undefined;
  try {
    healthStore = createD1HealthStore(getD1());
  } catch {
    healthStore = undefined;
  }

  let stripeConfigured = false;
  try {
    stripeConfigured = stripeSandboxConfigured();
  } catch {
    stripeConfigured = false;
  }

  return assembleCentralNodeSnapshot({
    healthStore,
    stripeSandboxConfigured: stripeConfigured,
  });
}
