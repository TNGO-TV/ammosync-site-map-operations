import { OUTBOX_PUBLISHER_REGISTERED } from "./outbox-registry.ts";

export const RUNTIME_MODES = ["DEMO", "PILOT", "PRODUCTION"] as const;
export type RuntimeMode = typeof RUNTIME_MODES[number];

export type ProviderKey =
  | "CUSTOMER_AUTH"
  | "IDENTITY"
  | "PAYMENTS"
  | "PAYOUTS"
  | "WAREHOUSE"
  | "CARRIER"
  | "NOTIFICATIONS"
  | "MARKET_DATA";

type Environment = Record<string, unknown>;

type ProviderSpec = {
  key: ProviderKey;
  label: string;
  requiredForArizonaPilot: boolean;
  requiredVariables: readonly string[];
};

type AdapterRegistration = {
  implementationVersion: string;
  webhookVerification: boolean;
};

// This registry is intentionally code-owned. Environment strings can supply
// credentials, but they can never claim that an adapter or its signature
// verifier exists. Each provider integration must register only after its
// contract and failure tests ship.
export const IMPLEMENTED_ADAPTERS: Readonly<Partial<Record<ProviderKey, AdapterRegistration>>> = {};

// V18 ships the provider-neutral claim/lease/fencing/timeout processor, but
// the bound Sites deployment does not yet provision and attest a scheduler.
// Keep this code-owned gate false until the deployed trigger and a durable,
// fresh success heartbeat are both verified. Environment values may never
// promote an unprovisioned execution plane to READY.
export const INTEGRATION_EXECUTION_PLANE_IMPLEMENTED = false;

export const PROVIDER_SPECS: readonly ProviderSpec[] = [
  { key: "CUSTOMER_AUTH", label: "Public customer authentication", requiredForArizonaPilot: true, requiredVariables: ["CUSTOMER_AUTH_PROVIDER", "CUSTOMER_AUTH_ISSUER", "CUSTOMER_AUTH_AUDIENCE", "CUSTOMER_AUTH_CERTIFICATION_SHA256"] },
  { key: "IDENTITY", label: "Identity and age verification", requiredForArizonaPilot: true, requiredVariables: ["IDENTITY_PROVIDER", "IDENTITY_API_BASE_URL", "IDENTITY_API_KEY", "IDENTITY_WEBHOOK_SECRET", "IDENTITY_CERTIFICATION_SHA256"] },
  { key: "PAYMENTS", label: "PaymentCo processing", requiredForArizonaPilot: true, requiredVariables: ["PAYMENT_PROVIDER", "PAYMENT_API_BASE_URL", "PAYMENT_API_KEY", "PAYMENT_WEBHOOK_SECRET", "PAYMENT_CERTIFICATION_SHA256"] },
  { key: "PAYOUTS", label: "Member and seller payouts", requiredForArizonaPilot: true, requiredVariables: ["PAYOUT_PROVIDER", "PAYOUT_API_BASE_URL", "PAYOUT_API_KEY", "PAYOUT_WEBHOOK_SECRET", "PAYOUT_CERTIFICATION_SHA256"] },
  { key: "WAREHOUSE", label: "Warehouse management", requiredForArizonaPilot: true, requiredVariables: ["WAREHOUSE_PROVIDER", "WAREHOUSE_API_BASE_URL", "WAREHOUSE_API_KEY", "WAREHOUSE_WEBHOOK_SECRET", "WAREHOUSE_CERTIFICATION_SHA256"] },
  { key: "CARRIER", label: "Carrier and delivery", requiredForArizonaPilot: true, requiredVariables: ["CARRIER_PROVIDER", "CARRIER_API_BASE_URL", "CARRIER_API_KEY", "CARRIER_WEBHOOK_SECRET", "CARRIER_CERTIFICATION_SHA256"] },
  { key: "NOTIFICATIONS", label: "Transactional notifications", requiredForArizonaPilot: true, requiredVariables: ["NOTIFICATIONS_PROVIDER", "NOTIFICATIONS_API_BASE_URL", "NOTIFICATIONS_API_KEY", "NOTIFICATIONS_WEBHOOK_SECRET", "NOTIFICATIONS_CERTIFICATION_SHA256"] },
  { key: "MARKET_DATA", label: "Licensed market data", requiredForArizonaPilot: false, requiredVariables: ["MARKET_DATA_PROVIDER", "MARKET_DATA_API_BASE_URL", "MARKET_DATA_API_KEY", "MARKET_DATA_CERTIFICATION_SHA256"] },
] as const;

export class IntegrationConfigurationError extends Error {
  readonly status = 503;
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "IntegrationConfigurationError";
    this.code = code;
  }
}

function configuredValue(environment: Environment, key: string): boolean {
  const value = environment[key];
  if (typeof value !== "string") return false;
  const normalized = value.trim();
  if (!normalized || /^(change-?me|placeholder|todo|example)$/i.test(normalized)) return false;
  if (key.endsWith("_API_BASE_URL") || key === "CUSTOMER_AUTH_ISSUER") {
    try {
      return new URL(normalized).protocol === "https:";
    } catch {
      return false;
    }
  }
  if (key.endsWith("_SHA256")) return /^[a-f0-9]{64}$/.test(normalized);
  if (key.endsWith("_API_KEY") || key.endsWith("_WEBHOOK_SECRET")) return normalized.length >= 12;
  return normalized.length >= 2;
}

export function resolveRuntimeMode(environment: Environment): RuntimeMode {
  const value = environment.AMMOSYNC_RUNTIME_MODE;
  return RUNTIME_MODES.includes(value as RuntimeMode) ? value as RuntimeMode : "DEMO";
}

export function evaluateIntegrationReadiness(
  environment: Environment,
  options: { launchApprovalActive?: boolean } = {},
) {
  const runtimeMode = resolveRuntimeMode(environment);
  const arizonaPilotEnabled = environment.AMMOSYNC_ARIZONA_PILOT_ENABLED === "true";
  const compliancePolicyConfigured = configuredValue(environment, "COMPLIANCE_POLICY_VERSION")
    && configuredValue(environment, "CUSTOMER_TERMS_SHA256");
  const providers = PROVIDER_SPECS.map((provider) => {
    const configuredVariables = provider.requiredVariables.filter((key) => configuredValue(environment, key));
    const configured = configuredVariables.length === provider.requiredVariables.length;
    const registration = IMPLEMENTED_ADAPTERS[provider.key];
    const implemented = Boolean(registration);
    const certified = provider.requiredVariables
      .filter((key) => key.endsWith("_CERTIFICATION_SHA256"))
      .every((key) => configuredValue(environment, key));
    const blocking = runtimeMode !== "DEMO" && provider.requiredForArizonaPilot && (!configured || !implemented || !certified);
    return {
      key: provider.key,
      label: provider.label,
      requiredForArizonaPilot: provider.requiredForArizonaPilot,
      configured,
      implemented,
      certified,
      implementationVersion: registration?.implementationVersion ?? null,
      webhookVerification: registration?.webhookVerification ?? false,
      blocking,
      configuredVariableCount: configuredVariables.length,
      requiredVariableCount: provider.requiredVariables.length,
      status: runtimeMode === "DEMO"
        ? "SIMULATION" as const
        : !configured
          ? "NOT_CONFIGURED" as const
          : !implemented
            ? "NOT_IMPLEMENTED" as const
            : !certified
              ? "NOT_CERTIFIED" as const
              : "READY" as const,
    };
  });
  const launchApprovalActive = options.launchApprovalActive === true;
  const blockers = [
    ...(runtimeMode === "DEMO" ? ["RUNTIME_MODE_DEMO"] : []),
    ...(!arizonaPilotEnabled ? ["ARIZONA_PILOT_DISABLED"] : []),
    ...(!compliancePolicyConfigured ? ["COMPLIANCE_POLICY_NOT_CONFIGURED"] : []),
    ...(!INTEGRATION_EXECUTION_PLANE_IMPLEMENTED && runtimeMode !== "DEMO" ? ["INTEGRATION_EXECUTION_PLANE_NOT_IMPLEMENTED"] : []),
    ...(!OUTBOX_PUBLISHER_REGISTERED && runtimeMode !== "DEMO" ? ["OUTBOX_PUBLISHER_NOT_IMPLEMENTED"] : []),
    ...(!launchApprovalActive && runtimeMode !== "DEMO" ? ["HUMAN_LAUNCH_APPROVAL_REQUIRED"] : []),
    ...providers.flatMap((provider) => {
      if (!provider.requiredForArizonaPilot || runtimeMode === "DEMO") return [];
      return [
        ...(!provider.configured ? [`${provider.key}_NOT_CONFIGURED`] : []),
        ...(!provider.implemented ? [`${provider.key}_ADAPTER_NOT_IMPLEMENTED`] : []),
        ...(!provider.certified ? [`${provider.key}_NOT_CERTIFIED`] : []),
      ];
    }),
  ];

  return {
    runtimeMode,
    arizonaPilotEnabled,
    compliancePolicyConfigured,
    launchApprovalActive,
    executionPlaneImplemented: INTEGRATION_EXECUTION_PLANE_IMPLEMENTED,
    outboxPublisherRegistered: OUTBOX_PUBLISHER_REGISTERED,
    providers,
    blockers,
    externalWritesEnabled: runtimeMode !== "DEMO" && blockers.length === 0,
  };
}

export function assertSimulatedMoneyMovementAllowed(environment: Environment): void {
  const runtimeMode = resolveRuntimeMode(environment);
  if (runtimeMode !== "DEMO") {
    throw new IntegrationConfigurationError(
      "PAYMENT_ADAPTER_REQUIRED",
      "Real-money mode is fail-closed until the approved PaymentCo adapter and webhook verification are connected.",
    );
  }
}
