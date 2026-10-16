import { resolveRuntimeModeOrBlocked } from "./integrations/readiness.ts";
export const PRIVATE_EXCHANGE_QA_SCENARIOS = [
  "PAUSE_BEFORE_AUTOMATED_VERIFICATION",
  "FORCE_VERIFICATION_EXCEPTION",
  "FORCE_VERIFICATION_EXCEPTION_WITH_QUARANTINE",
] as const;

export type PrivateExchangeQaScenario = typeof PRIVATE_EXCHANGE_QA_SCENARIOS[number];

export const PRIVATE_EXCHANGE_QA_ENVIRONMENT_KEYS = [
  "AMMOSYNC_INTERNAL_QA_HARNESS",
  "AMMOSYNC_INTERNAL_QA_ORIGIN",
  "AMMOSYNC_INTERNAL_QA_SCENARIO",
  "AMMOSYNC_INTERNAL_QA_DIRECTIVE_ID",
  "AMMOSYNC_INTERNAL_QA_BUYER_MEMBER_ID",
  "AMMOSYNC_INTERNAL_QA_LISTING_ID",
  "AMMOSYNC_INTERNAL_QA_TRADE_REQUEST_ID",
  "AMMOSYNC_INTERNAL_QA_QUANTITY",
  "AMMOSYNC_INTERNAL_QA_EXPIRES_AT",
] as const;

type PrivateExchangeQaEnvironmentKey = typeof PRIVATE_EXCHANGE_QA_ENVIRONMENT_KEYS[number];
type Environment = Record<string, unknown>;

export type PrivateExchangeQaConfiguration = {
  scenario: PrivateExchangeQaScenario;
  directiveId: string;
  origin: string;
  expiresAt: number;
  target: {
    buyerMemberId: string;
    listingId: string;
    tradeRequestId: string;
    quantity: number;
  };
};

export type PrivateExchangeQaTarget = {
  buyerMemberId: string;
  listingId: string;
  tradeRequestId: string;
  quantity: number;
};

export class PrivateExchangeQaConfigurationError extends Error {
  readonly status = 503;
  readonly code = "PRIVATE_EXCHANGE_QA_CONFIGURATION_INVALID";

  constructor() {
    super("The internal private-exchange QA harness is not safely configured.");
    this.name = "PrivateExchangeQaConfigurationError";
  }
}

const MAX_DIRECTIVE_LIFETIME_MS = 10 * 60 * 1_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isPrivateExchangeQaScenario(value: unknown): value is PrivateExchangeQaScenario {
  return typeof value === "string"
    && PRIVATE_EXCHANGE_QA_SCENARIOS.includes(value as PrivateExchangeQaScenario);
}

function invalidConfiguration(): never {
  throw new PrivateExchangeQaConfigurationError();
}

function hasQaConfigurationKey(environment: Environment): boolean {
  return PRIVATE_EXCHANGE_QA_ENVIRONMENT_KEYS.some((key) =>
    Object.prototype.hasOwnProperty.call(environment, key)
  );
}

function exactString(environment: Environment, key: string): string {
  const value = environment[key];
  if (typeof value !== "string" || value.length === 0 || value !== value.trim()) {
    return invalidConfiguration();
  }
  return value;
}

function uuid(environment: Environment, key: PrivateExchangeQaEnvironmentKey): string {
  const value = exactString(environment, key);
  if (!UUID_PATTERN.test(value)) return invalidConfiguration();
  return value;
}

function requestOrigin(requestUrl: string | URL): URL {
  try {
    const url = requestUrl instanceof URL ? requestUrl : new URL(requestUrl);
    if (url.protocol !== "https:" || url.username || url.password) {
      return invalidConfiguration();
    }
    return url;
  } catch {
    return invalidConfiguration();
  }
}

function privateConfiguredOrigin(environment: Environment, requestUrl: string | URL): string {
  const configuredOrigin = exactString(environment, "AMMOSYNC_INTERNAL_QA_ORIGIN");
  let configuredUrl: URL;
  try {
    configuredUrl = new URL(configuredOrigin);
  } catch {
    return invalidConfiguration();
  }

  const normalizedHostname = configuredUrl.hostname.toLowerCase().replace(/\.$/, "");
  if (
    configuredUrl.protocol !== "https:"
    || configuredUrl.username
    || configuredUrl.password
    || configuredOrigin !== configuredUrl.origin
    || normalizedHostname === "ammosync.co.za"
    || normalizedHostname === "www.ammosync.co.za"
  ) {
    return invalidConfiguration();
  }

  if (requestOrigin(requestUrl).origin !== configuredOrigin) {
    return invalidConfiguration();
  }
  return configuredOrigin;
}

function expiryEpoch(environment: Environment, nowMs: number): number {
  const rawExpiry = exactString(environment, "AMMOSYNC_INTERNAL_QA_EXPIRES_AT");
  if (!/^[1-9][0-9]*$/.test(rawExpiry)) return invalidConfiguration();

  const expiresAtEpoch = Number(rawExpiry);
  const expiresAtMs = expiresAtEpoch * 1_000;
  if (
    !Number.isSafeInteger(expiresAtEpoch)
    || expiresAtMs <= nowMs
    || expiresAtMs > nowMs + MAX_DIRECTIVE_LIFETIME_MS
  ) {
    return invalidConfiguration();
  }
  return expiresAtEpoch;
}

function qaQuantity(environment: Environment): number {
  const rawQuantity = exactString(environment, "AMMOSYNC_INTERNAL_QA_QUANTITY");
  if (!/^(?:[1-9]|1[0-9]|2[0-5])$/.test(rawQuantity)) return invalidConfiguration();
  return Number(rawQuantity);
}

/**
 * Resolves the narrowly armed, Demo-only private-exchange QA directive.
 *
 * No QA-specific keys means the normal application path remains untouched.
 * The presence of any QA key activates strict validation of every QA and
 * deployment guard; an incomplete or unsafe directive always fails closed.
 */
export function resolvePrivateExchangeQaConfiguration(
  environment: Environment,
  requestUrl: string | URL,
  now: number | Date = Date.now(),
): PrivateExchangeQaConfiguration | null {
  if (!hasQaConfigurationKey(environment)) return null;

  const nowMs = now instanceof Date ? now.getTime() : now;
  if (!Number.isFinite(nowMs)) return invalidConfiguration();

  if (
    environment.AMMOSYNC_INTERNAL_QA_HARNESS !== "ENABLED"
    || resolveRuntimeModeOrBlocked(environment, { host: safeHostname(requestUrl) }) !== "DEMO"
    || environment.AMMOSYNC_PRIVATE_TRANSACTION_SANDBOX !== "ENABLED"
    || environment.AMMOSYNC_ARIZONA_PILOT_ENABLED !== "false"
    || environment.AMMOSYNC_PUBLIC_PREVIEW_MODE !== undefined
  ) {
    return invalidConfiguration();
  }

  const rawScenario = exactString(environment, "AMMOSYNC_INTERNAL_QA_SCENARIO");
  if (!isPrivateExchangeQaScenario(rawScenario)) {
    return invalidConfiguration();
  }

  return {
    scenario: rawScenario,
    directiveId: uuid(environment, "AMMOSYNC_INTERNAL_QA_DIRECTIVE_ID"),
    origin: privateConfiguredOrigin(environment, requestUrl),
    expiresAt: expiryEpoch(environment, nowMs),
    target: {
      buyerMemberId: uuid(environment, "AMMOSYNC_INTERNAL_QA_BUYER_MEMBER_ID"),
      listingId: uuid(environment, "AMMOSYNC_INTERNAL_QA_LISTING_ID"),
      tradeRequestId: uuid(environment, "AMMOSYNC_INTERNAL_QA_TRADE_REQUEST_ID"),
      quantity: qaQuantity(environment),
    },
  };
}

export function matchesPrivateExchangeQaTarget(
  configuration: PrivateExchangeQaConfiguration,
  target: PrivateExchangeQaTarget,
): boolean {
  return target.buyerMemberId === configuration.target.buyerMemberId
    && target.listingId === configuration.target.listingId
    && target.tradeRequestId === configuration.target.tradeRequestId
    && Number.isInteger(target.quantity)
    && target.quantity === configuration.target.quantity;
}

export type PrivateExchangeQaAuditEvidence = {
  directiveId: string;
  scenario: PrivateExchangeQaScenario;
  targetSha256: string;
};

export class PrivateExchangeQaAuditEvidenceError extends Error {
  constructor() {
    super("The private transaction cannot safely resume from its internal evidence.");
    this.name = "PrivateExchangeQaAuditEvidenceError";
  }
}

const QA_AUDIT_DETAIL_KEYS = [
  "directiveId",
  "expiresAt",
  "externalProviderWrites",
  "realFundsMoved",
  "runtimeMode",
  "scenario",
  "targetSha256",
  "version",
] as const;

export function parsePrivateExchangeQaAuditEvidence(input: {
  detailJson: unknown;
  expectedTargetSha256?: string;
  markerCount: unknown;
  validMarkerCount: unknown;
}): PrivateExchangeQaAuditEvidence | null {
  const markerCount = Number(input.markerCount ?? 0);
  const validMarkerCount = Number(input.validMarkerCount ?? 0);
  if (markerCount === 0 && validMarkerCount === 0 && input.detailJson === null) return null;

  let detail: Record<string, unknown> | null = null;
  try {
    const parsed = JSON.parse(String(input.detailJson)) as unknown;
    if (parsed && !Array.isArray(parsed) && typeof parsed === "object") {
      detail = parsed as Record<string, unknown>;
    }
  } catch {
    detail = null;
  }

  const detailKeys = detail ? Object.keys(detail).sort() : [];
  const directiveId = typeof detail?.directiveId === "string" ? detail.directiveId : "";
  const scenario = detail?.scenario;
  const targetSha256 = typeof detail?.targetSha256 === "string" ? detail.targetSha256 : "";
  if (
    markerCount !== 1
    || validMarkerCount !== 1
    || !detail
    || JSON.stringify(detailKeys) !== JSON.stringify(QA_AUDIT_DETAIL_KEYS)
    || !UUID_PATTERN.test(directiveId)
    || !isPrivateExchangeQaScenario(scenario)
    || !/^[0-9a-f]{64}$/.test(targetSha256)
    || (input.expectedTargetSha256 !== undefined
      && targetSha256 !== input.expectedTargetSha256)
    || !Number.isSafeInteger(detail.expiresAt)
    || Number(detail.expiresAt) <= 0
    || detail.externalProviderWrites !== false
    || detail.realFundsMoved !== false
    || detail.runtimeMode !== "DEMO"
    || detail.version !== 1
  ) {
    throw new PrivateExchangeQaAuditEvidenceError();
  }

  return { directiveId, scenario, targetSha256 };
}

function safeHostname(requestUrl: string | URL): string | null {
  try {
    return new URL(String(requestUrl)).hostname;
  } catch {
    return null;
  }
}
