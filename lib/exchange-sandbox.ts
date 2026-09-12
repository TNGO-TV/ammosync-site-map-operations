import { sha256Hex } from "@/lib/workflow-commands";

export const PRIVATE_EXCHANGE_SANDBOX_MODE = "PRIVATE_MULTI_USER" as const;
export const PRIVATE_EXCHANGE_SANDBOX_ENV = "AMMOSYNC_PRIVATE_TRANSACTION_SANDBOX" as const;

export type ExchangeSandboxState =
  | "FUNDS_HELD_VERIFICATION_PENDING"
  | "SETTLED"
  | "FAILED_RELEASED"
  | "CANCELLED";

export type ExchangeInspectionOutcome = "PASS" | "FAIL";

export function isPrivateExchangeSandboxMode(value: unknown): value is typeof PRIVATE_EXCHANGE_SANDBOX_MODE {
  return value === PRIVATE_EXCHANGE_SANDBOX_MODE;
}

export function isPrivateExchangeSandboxEnabled(environment: Record<string, unknown>): boolean {
  return environment[PRIVATE_EXCHANGE_SANDBOX_ENV] === "ENABLED";
}

export function exchangeSandboxReference(
  kind: "hold" | "capture" | "release",
  tradeId: string,
): string {
  return `sandbox_${kind}_${tradeId.replaceAll("-", "").slice(0, 24)}`;
}

export function exchangeReceiptCode(
  audience: "BUYER" | "SELLER",
  type: "HOLD" | "SETTLEMENT" | "RELEASE",
): string {
  return `AS-${audience[0]}-${type[0]}-${crypto.randomUUID().replaceAll("-", "").slice(0, 20).toUpperCase()}`;
}

export async function exchangeSandboxActionFingerprint(input: {
  tradeId: string;
  actionType: "AUTOMATED_VERIFY" | "OPERATIONS_REJECT" | "BUYER_CANCEL";
  note?: string | null;
}): Promise<string> {
  return await sha256Hex(JSON.stringify({
    actionType: input.actionType,
    note: input.note ?? null,
    tradeId: input.tradeId,
    version: 1,
  }));
}

export async function exchangeSandboxEligibilityEvidence(input: {
  buyerMemberId: string;
  productId: string;
  requestId: string;
  stateCode: string;
  tradeId: string;
}): Promise<string> {
  return await sha256Hex(JSON.stringify({
    buyerMemberId: input.buyerMemberId,
    capability: "EXCHANGE_BUY",
    mode: PRIVATE_EXCHANGE_SANDBOX_MODE,
    productId: input.productId,
    requestId: input.requestId,
    stateCode: input.stateCode,
    tradeId: input.tradeId,
    version: 1,
  }));
}

export async function exchangeSandboxExceptionEvidence(input: {
  failureCode: string;
  requestId: string;
  tradeId: string;
}): Promise<string> {
  return await sha256Hex(JSON.stringify({
    failureCode: input.failureCode,
    requestId: input.requestId,
    tradeId: input.tradeId,
    verifier: "SERVER_AUTOMATED_V1",
    version: 1,
  }));
}

export function normalizeExceptionNote(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return null;
  const note = value.trim();
  return note.length >= 3 && note.length <= 500 ? note : null;
}

export function sandboxStageLabel(state: ExchangeSandboxState | null, hasOpenException = false): string | null {
  if (state === "FUNDS_HELD_VERIFICATION_PENDING" && hasOpenException) return "Automated exception · custody safely held";
  if (state === "FUNDS_HELD_VERIFICATION_PENDING") return "Funds held · automated custody verification pending";
  if (state === "SETTLED") return "Verified · custody transferred · settled";
  if (state === "FAILED_RELEASED") return "Verification exception · hold and inventory released";
  if (state === "CANCELLED") return "Cancelled · hold and inventory released";
  return null;
}
