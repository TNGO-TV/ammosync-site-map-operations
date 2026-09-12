import { isIsoBusinessDate } from "./reconciliation.ts";
import type { RuntimeMode } from "./integrations/readiness.ts";

export const WORKFLOW_TYPES = [
  "ORDER",
  "EXCHANGE_TRADE",
  "BUYBACK_SETTLEMENT",
  "MEMBER_PAYOUT",
] as const;
export type WorkflowType = typeof WORKFLOW_TYPES[number];

export const WORKFLOW_COMMAND_TYPES = [
  "PAYMENT_AUTHORIZE",
  "PAYMENT_CAPTURE",
  "PAYMENT_VOID",
  "PAYMENT_REFUND",
  "WAREHOUSE_HOLD_CREATE",
  "WAREHOUSE_HOLD_RELEASE",
  "WAREHOUSE_CUSTODY_CONFIRM",
  "BUYBACK_CASH_RELEASE",
  "PAYOUT_CREATE",
] as const;
export type WorkflowCommandType = typeof WORKFLOW_COMMAND_TYPES[number];

export const WORKFLOW_PROVIDER_KEYS = [
  "INTERNAL",
  "PAYMENTS",
  "WAREHOUSE",
  "PAYOUTS",
] as const;
export type WorkflowProviderKey = typeof WORKFLOW_PROVIDER_KEYS[number];

export const WORKFLOW_COMMAND_STATUSES = [
  "PENDING",
  "IN_FLIGHT",
  "WAITING_PROVIDER",
  "RETRY_WAIT",
  "RECONCILIATION_REQUIRED",
  "SUCCEEDED",
  "REJECTED",
  "DEAD_LETTER",
  "CANCELLED",
] as const;
export type WorkflowCommandStatus = typeof WORKFLOW_COMMAND_STATUSES[number];

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const FORBIDDEN_NORMALIZED_KEYS = new Set([
  "pan",
  "primaryaccountnumber",
  "cardnumber",
  "cvv",
  "cvc",
  "securitycode",
  "ssn",
  "socialsecuritynumber",
  "dob",
  "dateofbirth",
  "birthdate",
  "document",
  "documentnumber",
  "documentimage",
  "identitydocument",
  "biometric",
  "biometrics",
  "address",
  "streetaddress",
  "rawbody",
  "rawpayload",
  "rawwebhook",
  "apikey",
  "secret",
  "webhooksecret",
  "password",
  "token",
  "paymentmethodtoken",
  "bankaccount",
  "routingnumber",
]);

const COMMAND_PROVIDER: Readonly<Record<WorkflowCommandType, WorkflowProviderKey>> = {
  PAYMENT_AUTHORIZE: "PAYMENTS",
  PAYMENT_CAPTURE: "PAYMENTS",
  PAYMENT_VOID: "PAYMENTS",
  PAYMENT_REFUND: "PAYMENTS",
  WAREHOUSE_HOLD_CREATE: "WAREHOUSE",
  WAREHOUSE_HOLD_RELEASE: "WAREHOUSE",
  WAREHOUSE_CUSTODY_CONFIRM: "WAREHOUSE",
  BUYBACK_CASH_RELEASE: "INTERNAL",
  PAYOUT_CREATE: "PAYOUTS",
};

const WORKFLOW_COMMANDS: Readonly<Record<WorkflowType, ReadonlySet<WorkflowCommandType>>> = {
  ORDER: new Set([
    "PAYMENT_AUTHORIZE",
    "PAYMENT_CAPTURE",
    "PAYMENT_VOID",
    "PAYMENT_REFUND",
    "WAREHOUSE_HOLD_CREATE",
    "WAREHOUSE_HOLD_RELEASE",
    "WAREHOUSE_CUSTODY_CONFIRM",
  ]),
  EXCHANGE_TRADE: new Set([
    "PAYMENT_AUTHORIZE",
    "PAYMENT_CAPTURE",
    "PAYMENT_VOID",
    "PAYMENT_REFUND",
  ]),
  BUYBACK_SETTLEMENT: new Set(["BUYBACK_CASH_RELEASE"]),
  MEMBER_PAYOUT: new Set(["PAYOUT_CREATE"]),
};

const MONEY_COMMANDS = new Set<WorkflowCommandType>([
  "PAYMENT_AUTHORIZE",
  "PAYMENT_CAPTURE",
  "PAYMENT_REFUND",
  "BUYBACK_CASH_RELEASE",
  "PAYOUT_CREATE",
]);

const COMPENSATION_ORIGINAL: Readonly<Partial<Record<WorkflowCommandType, WorkflowCommandType>>> = {
  PAYMENT_VOID: "PAYMENT_AUTHORIZE",
  PAYMENT_REFUND: "PAYMENT_CAPTURE",
  WAREHOUSE_HOLD_RELEASE: "WAREHOUSE_HOLD_CREATE",
};

export class WorkflowCommandError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "WorkflowCommandError";
    this.code = code;
  }
}

export type WorkflowCommand = {
  id: string;
  workflowType: WorkflowType;
  aggregateId: string;
  actorMemberId: string | null;
  clientRequestId: string | null;
  requestId: string;
  runtimeMode: RuntimeMode;
  businessDate: string;
  dedupeKey: string;
  predecessorCommandId: string | null;
  compensatesCommandId: string | null;
  commandType: WorkflowCommandType;
  providerKey: WorkflowProviderKey;
  providerIdempotencyKey: string;
  payloadVersion: number;
  payloadJson: string;
  payloadSha256: string;
  sensitiveInputRef: string | null;
  expectedState: string;
  successState: string;
  rejectionState: string;
  amountCents: number | null;
  currency: "USD" | null;
  status: WorkflowCommandStatus;
  claimCount: number;
  attemptCount: number;
  maxAttempts: number;
  availableAt: number;
  leaseOwner: string | null;
  leaseToken: string | null;
  leaseTokenSha256: string | null;
  leaseExpiresAt: number | null;
  dispatchStartedAt: number | null;
  providerReference: string | null;
  lastAttemptEvidenceSha256: string | null;
  resultJson: string | null;
  resultSha256: string | null;
  lastErrorCode: string | null;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
};

export type PreparedWorkflowCommand = {
  command: WorkflowCommand;
  fromState: string;
  requestSource: "MEMBER" | "OPERATIONS" | "SYSTEM";
  requestActorMemberId: string | null;
  requestReasonCode: string;
  requestDetailJson: string;
  stateEventId: string;
  stateEventDedupeKey: string;
};

export type EnqueueWorkflowCommandInput = {
  workflowType: WorkflowType;
  aggregateId: string;
  actorMemberId?: string | null;
  clientRequestId?: string | null;
  requestId: string;
  runtimeMode: RuntimeMode;
  businessDate: string;
  dedupeKey: string;
  predecessorCommandId?: string | null;
  compensatesCommandId?: string | null;
  commandType: WorkflowCommandType;
  providerIdempotencyKey?: string;
  payload: JsonObject;
  payloadVersion?: number;
  sensitiveInputRef?: string | null;
  fromState: string;
  expectedState: string;
  successState: string;
  rejectionState: string;
  amountCents?: number | null;
  currency?: "USD" | null;
  maxAttempts?: number;
  availableAt?: number;
  now?: number;
  requestSource: "MEMBER" | "OPERATIONS" | "SYSTEM";
  requestActorMemberId?: string | null;
  requestReasonCode?: string;
  requestDetail?: JsonObject;
};

type StoredCommandRow = {
  id: string;
  workflow_type: WorkflowType;
  aggregate_id: string;
  actor_member_id: string | null;
  client_request_id: string | null;
  request_id: string;
  runtime_mode: RuntimeMode;
  business_date: string;
  dedupe_key: string;
  predecessor_command_id: string | null;
  compensates_command_id: string | null;
  command_type: WorkflowCommandType;
  provider_key: WorkflowProviderKey;
  provider_idempotency_key: string;
  payload_version: number;
  payload_json: string;
  payload_sha256: string;
  sensitive_input_ref: string | null;
  expected_state: string;
  success_state: string;
  rejection_state: string;
  amount_cents: number | null;
  currency: "USD" | null;
  status: WorkflowCommandStatus;
  claim_count: number;
  attempt_count: number;
  max_attempts: number;
  available_at: number;
  lease_owner: string | null;
  lease_token: string | null;
  lease_token_sha256: string | null;
  lease_expires_at: number | null;
  dispatch_started_at: number | null;
  provider_reference: string | null;
  last_attempt_evidence_sha256: string | null;
  result_json: string | null;
  result_sha256: string | null;
  last_error_code: string | null;
  created_at: number;
  updated_at: number;
  completed_at: number | null;
};

export type CommandLease = {
  command: WorkflowCommand;
  workerId: string;
  leaseToken: string;
  leaseTokenSha256: string;
  claimCount: number;
  attemptCount: number;
  leaseExpiresAt: number;
};

export type DispatchFence = CommandLease & {
  attemptCount: number;
  dispatchStartedAt: number;
};

export type VerifiedWebhookFence = DispatchFence & {
  webhookDeliveryId: string;
  providerOutcomeId: string;
};

export type StoredProviderOutcomeFence = DispatchFence & {
  providerOutcomeId: string;
};

export type WorkflowOutcome =
  | {
      kind: "SUCCEEDED";
      providerReference?: string | null;
      result: JsonObject;
      reasonCode: string;
    }
  | {
      kind: "REJECTED";
      providerReference?: string | null;
      result: JsonObject;
      errorCode: string;
      reasonCode: string;
    }
  | {
      kind: "PENDING";
      providerReference: string;
      result: JsonObject;
      nextCheckAt: number;
    }
  | {
      kind: "RETRYABLE_FAILURE";
      result: JsonObject;
      errorCode: string;
      retryAt: number;
    }
  | {
      kind: "UNKNOWN";
      providerReference?: string | null;
      result: JsonObject;
      errorCode: string;
      reconcileAt?: number;
      reasonCode?: string;
    };

export type WorkflowOutcomeSource = {
  sourceType: "SYSTEM" | "PROVIDER" | "WEBHOOK" | "OPERATIONS";
  actorMemberId?: string | null;
  webhookInboxId?: string | null;
  webhookDeliveryId?: string | null;
  providerOutcomeId?: string | null;
  detail?: JsonObject;
};

export type PreparedWorkflowOutcome = {
  statements: D1PreparedStatement[];
  status: Exclude<WorkflowCommandStatus, "PENDING" | "IN_FLIGHT">;
  transitionAt: number;
  evidenceSha256: string;
  stateEventType: "COMMAND_SUCCEEDED" | "COMMAND_REJECTED" | "MANUAL_REVIEW_REQUIRED" | null;
};

function normalizeSensitiveKey(key: string): string {
  return key.toLowerCase().replaceAll("_", "").replaceAll("-", "").replaceAll(" ", "");
}

function validateJsonValue(value: unknown, path: string): JsonValue {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new WorkflowCommandError("NON_FINITE_JSON_NUMBER", `Non-finite number at ${path}.`);
    }
    return Object.is(value, -0) ? 0 : value;
  }
  if (Array.isArray(value)) {
    return value.map((item, index) => validateJsonValue(item, `${path}[${index}]`));
  }
  if (typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new WorkflowCommandError("INVALID_JSON_VALUE", `Unsupported JSON value at ${path}.`);
  }
  const result: JsonObject = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    if (FORBIDDEN_NORMALIZED_KEYS.has(normalizeSensitiveKey(key))) {
      throw new WorkflowCommandError(
        "FORBIDDEN_SENSITIVE_FIELD",
        `Sensitive field names are not allowed in workflow evidence (${path}).`,
      );
    }
    result[key] = validateJsonValue((value as Record<string, unknown>)[key], `${path}.${key}`);
  }
  return result;
}

export function canonicalJson(value: JsonObject): string {
  const normalized = validateJsonValue(value, "$");
  if (Array.isArray(normalized) || normalized === null || typeof normalized !== "object") {
    throw new WorkflowCommandError("JSON_OBJECT_REQUIRED", "Workflow evidence must be a JSON object.");
  }
  return JSON.stringify(normalized);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function canonicalJsonWithSha256(value: JsonObject) {
  const json = canonicalJson(value);
  return { json, sha256: await sha256Hex(json) };
}

function assertIdentifier(value: string, label: string, minimum = 1, maximum = 180) {
  if (value.length < minimum || value.length > maximum) {
    throw new WorkflowCommandError("INVALID_COMMAND_IDENTITY", `${label} has an invalid length.`);
  }
}

function assertState(value: string, label: string) {
  if (!/^[A-Z][A-Z0-9_]{1,79}$/.test(value)) {
    throw new WorkflowCommandError("INVALID_WORKFLOW_STATE", `${label} must be a canonical workflow state.`);
  }
}

export function normalizeWorkflowErrorCode(value: string): string {
  const normalized = value.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  if (!/^[A-Z][A-Z0-9_]{2,79}$/.test(normalized)) {
    throw new WorkflowCommandError("INVALID_ERROR_CODE", "Workflow error codes must be 3–80 canonical characters.");
  }
  return normalized;
}

function nowSeconds(value?: number): number {
  const resolved = value ?? Math.floor(Date.now() / 1000);
  if (!Number.isInteger(resolved) || resolved < 0) {
    throw new WorkflowCommandError("INVALID_WORKFLOW_TIME", "Workflow timestamps must be non-negative epoch seconds.");
  }
  return resolved;
}

function mapCommand(row: StoredCommandRow): WorkflowCommand {
  return {
    id: row.id,
    workflowType: row.workflow_type,
    aggregateId: row.aggregate_id,
    actorMemberId: row.actor_member_id,
    clientRequestId: row.client_request_id,
    requestId: row.request_id,
    runtimeMode: row.runtime_mode,
    businessDate: row.business_date,
    dedupeKey: row.dedupe_key,
    predecessorCommandId: row.predecessor_command_id,
    compensatesCommandId: row.compensates_command_id,
    commandType: row.command_type,
    providerKey: row.provider_key,
    providerIdempotencyKey: row.provider_idempotency_key,
    payloadVersion: Number(row.payload_version),
    payloadJson: row.payload_json,
    payloadSha256: row.payload_sha256,
    sensitiveInputRef: row.sensitive_input_ref,
    expectedState: row.expected_state,
    successState: row.success_state,
    rejectionState: row.rejection_state,
    amountCents: row.amount_cents === null ? null : Number(row.amount_cents),
    currency: row.currency,
    status: row.status,
    claimCount: Number(row.claim_count),
    attemptCount: Number(row.attempt_count),
    maxAttempts: Number(row.max_attempts),
    availableAt: Number(row.available_at),
    leaseOwner: row.lease_owner,
    leaseToken: row.lease_token,
    leaseTokenSha256: row.lease_token_sha256,
    leaseExpiresAt: row.lease_expires_at === null ? null : Number(row.lease_expires_at),
    dispatchStartedAt: row.dispatch_started_at === null ? null : Number(row.dispatch_started_at),
    providerReference: row.provider_reference,
    lastAttemptEvidenceSha256: row.last_attempt_evidence_sha256,
    resultJson: row.result_json,
    resultSha256: row.result_sha256,
    lastErrorCode: row.last_error_code,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    completedAt: row.completed_at === null ? null : Number(row.completed_at),
  };
}

export async function prepareWorkflowCommand(
  input: EnqueueWorkflowCommandInput,
): Promise<PreparedWorkflowCommand> {
  if (!WORKFLOW_TYPES.includes(input.workflowType)) {
    throw new WorkflowCommandError("INVALID_WORKFLOW_TYPE", "Unknown workflow type.");
  }
  if (!WORKFLOW_COMMAND_TYPES.includes(input.commandType)) {
    throw new WorkflowCommandError("INVALID_COMMAND_TYPE", "Unknown workflow command type.");
  }
  if (!WORKFLOW_COMMANDS[input.workflowType].has(input.commandType)) {
    throw new WorkflowCommandError(
      "INVALID_WORKFLOW_COMMAND_PAIR",
      `${input.commandType} is not valid for ${input.workflowType}.`,
    );
  }
  assertIdentifier(input.aggregateId, "aggregateId", 1, 128);
  assertIdentifier(input.requestId, "requestId", 8, 128);
  assertIdentifier(input.dedupeKey, "dedupeKey", 8, 180);
  if (!isIsoBusinessDate(input.businessDate)) {
    throw new WorkflowCommandError("INVALID_BUSINESS_DATE", "businessDate must be a real YYYY-MM-DD date.");
  }
  if (!["DEMO", "PILOT", "PRODUCTION"].includes(input.runtimeMode)) {
    throw new WorkflowCommandError("INVALID_RUNTIME_MODE", "Unknown runtime mode.");
  }
  assertState(input.fromState, "fromState");
  assertState(input.expectedState, "expectedState");
  assertState(input.successState, "successState");
  assertState(input.rejectionState, "rejectionState");
  if (input.expectedState === input.successState || input.expectedState === input.rejectionState) {
    throw new WorkflowCommandError("INVALID_STATE_TARGETS", "Expected, success and rejection states must differ.");
  }

  const actorMemberId = input.actorMemberId ?? null;
  const requestActorMemberId = input.requestActorMemberId ?? null;
  if (input.requestSource === "MEMBER") {
    if (!actorMemberId || requestActorMemberId !== actorMemberId) {
      throw new WorkflowCommandError("INVALID_MEMBER_SOURCE", "Member requests must identify the command actor.");
    }
  } else if (input.requestSource === "OPERATIONS" && !requestActorMemberId) {
    throw new WorkflowCommandError("INVALID_OPERATIONS_SOURCE", "Operations requests must identify the operator.");
  } else if (input.requestSource === "SYSTEM" && requestActorMemberId !== null) {
    throw new WorkflowCommandError("INVALID_SYSTEM_SOURCE", "System requests cannot carry a member actor.");
  }

  const providerKey = COMMAND_PROVIDER[input.commandType];
  const amountCents = input.amountCents ?? null;
  const currency = input.currency ?? null;
  if (MONEY_COMMANDS.has(input.commandType)) {
    if (!Number.isInteger(amountCents) || Number(amountCents) <= 0 || currency !== "USD") {
      throw new WorkflowCommandError("INVALID_COMMAND_MONEY", "This command requires positive integer USD cents.");
    }
  } else if (amountCents !== null || currency !== null) {
    throw new WorkflowCommandError("UNEXPECTED_COMMAND_MONEY", "This command cannot carry money.");
  }

  const expectedCompensation = COMPENSATION_ORIGINAL[input.commandType];
  const compensatesCommandId = input.compensatesCommandId ?? null;
  if (expectedCompensation && !compensatesCommandId) {
    throw new WorkflowCommandError("COMPENSATION_REQUIRED", `${input.commandType} must identify the effect it compensates.`);
  }
  if (!expectedCompensation && input.commandType !== "WAREHOUSE_CUSTODY_CONFIRM" && compensatesCommandId) {
    throw new WorkflowCommandError("UNEXPECTED_COMPENSATION", "This command type cannot compensate another command.");
  }

  const payload = await canonicalJsonWithSha256(input.payload);
  if (payload.json.length > 32768) {
    throw new WorkflowCommandError("PAYLOAD_TOO_LARGE", "Workflow command payload exceeds 32 KiB.");
  }
  const idempotencyHash = await sha256Hex([
    input.workflowType,
    input.aggregateId,
    input.commandType,
    input.dedupeKey,
  ].join(":"));
  const providerIdempotencyKey = input.providerIdempotencyKey
    ?? `ammosync-${input.commandType.toLowerCase().replaceAll("_", "-")}:${idempotencyHash}`;
  assertIdentifier(providerIdempotencyKey, "providerIdempotencyKey", 8, 180);

  const payloadVersion = input.payloadVersion ?? 1;
  const maxAttempts = input.maxAttempts ?? 8;
  if (!Number.isInteger(payloadVersion) || payloadVersion < 1 || payloadVersion > 100) {
    throw new WorkflowCommandError("INVALID_PAYLOAD_VERSION", "payloadVersion must be 1–100.");
  }
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 100) {
    throw new WorkflowCommandError("INVALID_MAX_ATTEMPTS", "maxAttempts must be 1–100.");
  }
  const createdAt = nowSeconds(input.now);
  const availableAt = nowSeconds(input.availableAt ?? createdAt);
  const sensitiveInputRef = input.sensitiveInputRef ?? null;
  if (sensitiveInputRef !== null) assertIdentifier(sensitiveInputRef, "sensitiveInputRef", 8, 255);
  const requestReasonCode = normalizeWorkflowErrorCode(input.requestReasonCode ?? "COMMAND_REQUESTED");
  const requestDetail = await canonicalJsonWithSha256(input.requestDetail ?? {});
  if (requestDetail.json.length > 16384) {
    throw new WorkflowCommandError("DETAIL_TOO_LARGE", "Workflow state detail exceeds 16 KiB.");
  }

  const commandId = crypto.randomUUID();
  return {
    command: {
      id: commandId,
      workflowType: input.workflowType,
      aggregateId: input.aggregateId,
      actorMemberId,
      clientRequestId: input.clientRequestId ?? null,
      requestId: input.requestId,
      runtimeMode: input.runtimeMode,
      businessDate: input.businessDate,
      dedupeKey: input.dedupeKey,
      predecessorCommandId: input.predecessorCommandId ?? null,
      compensatesCommandId,
      commandType: input.commandType,
      providerKey,
      providerIdempotencyKey,
      payloadVersion,
      payloadJson: payload.json,
      payloadSha256: payload.sha256,
      sensitiveInputRef,
      expectedState: input.expectedState,
      successState: input.successState,
      rejectionState: input.rejectionState,
      amountCents,
      currency,
      status: "PENDING",
      claimCount: 0,
      attemptCount: 0,
      maxAttempts,
      availableAt,
      leaseOwner: null,
      leaseToken: null,
      leaseTokenSha256: null,
      leaseExpiresAt: null,
      dispatchStartedAt: null,
      providerReference: null,
      lastAttemptEvidenceSha256: null,
      resultJson: null,
      resultSha256: null,
      lastErrorCode: null,
      createdAt,
      updatedAt: createdAt,
      completedAt: null,
    },
    fromState: input.fromState,
    requestSource: input.requestSource,
    requestActorMemberId,
    requestReasonCode,
    requestDetailJson: requestDetail.json,
    stateEventId: crypto.randomUUID(),
    stateEventDedupeKey: `workflow-state:${commandId}:requested`,
  };
}

export function workflowEnqueueStatements(
  db: D1Database,
  prepared: PreparedWorkflowCommand,
): D1PreparedStatement[] {
  const command = prepared.command;
  return [
    db.prepare(`
      INSERT INTO workflow_commands (
        id, workflow_type, aggregate_id, actor_member_id, client_request_id,
        request_id, runtime_mode, business_date, dedupe_key,
        predecessor_command_id, compensates_command_id, command_type,
        provider_key, provider_idempotency_key, payload_version, payload_json,
        payload_sha256, sensitive_input_ref, expected_state, success_state,
        rejection_state, amount_cents, currency, status, claim_count,
        attempt_count, max_attempts, available_at, created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, 'PENDING', 0, 0, ?, ?, ?, ?
      )
      ON CONFLICT(dedupe_key) DO NOTHING
    `).bind(
      command.id,
      command.workflowType,
      command.aggregateId,
      command.actorMemberId,
      command.clientRequestId,
      command.requestId,
      command.runtimeMode,
      command.businessDate,
      command.dedupeKey,
      command.predecessorCommandId,
      command.compensatesCommandId,
      command.commandType,
      command.providerKey,
      command.providerIdempotencyKey,
      command.payloadVersion,
      command.payloadJson,
      command.payloadSha256,
      command.sensitiveInputRef,
      command.expectedState,
      command.successState,
      command.rejectionState,
      command.amountCents,
      command.currency,
      command.maxAttempts,
      command.availableAt,
      command.createdAt,
      command.updatedAt,
    ),
    db.prepare(`
      INSERT INTO workflow_state_events (
        id, workflow_type, aggregate_id, workflow_sequence, dedupe_key,
        command_id, webhook_inbox_id, actor_member_id, event_type,
        from_state, to_state, source_type, request_id, reason_code,
        provider_reference, evidence_sha256, detail_json, occurred_at
      )
      SELECT ?, command.workflow_type, command.aggregate_id,
        COALESCE((
          SELECT MAX(event.workflow_sequence) + 1
          FROM workflow_state_events event
          WHERE event.workflow_type = command.workflow_type
            AND event.aggregate_id = command.aggregate_id
        ), 1),
        ?, command.id, NULL, ?, 'COMMAND_REQUESTED', ?, command.expected_state,
        ?, command.request_id, ?, NULL, command.payload_sha256, ?, command.created_at
      FROM workflow_commands command
      WHERE command.id = ? AND command.status = 'PENDING'
        AND NOT EXISTS (
          SELECT 1 FROM workflow_state_events event
          WHERE event.command_id = command.id
            AND event.event_type = 'COMMAND_REQUESTED'
        )
    `).bind(
      prepared.stateEventId,
      prepared.stateEventDedupeKey,
      prepared.requestActorMemberId,
      prepared.fromState,
      prepared.requestSource,
      prepared.requestReasonCode,
      prepared.requestDetailJson,
      command.id,
    ),
  ];
}

export async function loadWorkflowCommandByProviderCorrelation(
  db: D1Database,
  providerKey: string,
  correlationKey: string,
): Promise<WorkflowCommand | null> {
  if (!["PAYMENTS", "WAREHOUSE", "PAYOUTS"].includes(providerKey)) return null;
  assertIdentifier(correlationKey, "provider correlation key", 3, 180);
  const row = await db.prepare(`
    SELECT * FROM workflow_commands
    WHERE provider_key = ? AND provider_idempotency_key = ?
    LIMIT 1
  `).bind(providerKey, correlationKey).first<StoredCommandRow>();
  return row ? mapCommand(row) : null;
}

export async function loadVerifiedWebhookFence(input: {
  db: D1Database;
  commandId: string;
  webhookDeliveryId: string;
  providerOutcomeId: string;
}): Promise<VerifiedWebhookFence | null> {
  const row = await input.db.prepare(`
    SELECT command.*,
      dispatch.lease_owner AS webhook_lineage_lease_owner,
      dispatch.lease_token_sha256 AS webhook_lineage_lease_token_sha256,
      dispatch.claim_count AS webhook_lineage_claim_count,
      dispatch.attempt_count AS webhook_lineage_attempt_count,
      dispatch.occurred_at AS webhook_lineage_dispatch_started_at
    FROM workflow_commands command
    JOIN workflow_provider_outcomes outcome
      ON outcome.id = ? AND outcome.command_id = command.id
      AND outcome.source_type = 'WEBHOOK' AND outcome.webhook_delivery_id = ?
    JOIN workflow_command_attempt_events dispatch
      ON dispatch.command_id = command.id
      AND dispatch.event_type = 'DISPATCH_STARTED'
      AND dispatch.claim_count = outcome.claim_count
      AND dispatch.attempt_count = outcome.attempt_count
      AND dispatch.lease_token_sha256 = outcome.lease_token_sha256
    WHERE command.id = ?
    LIMIT 1
  `).bind(
    input.providerOutcomeId,
    input.webhookDeliveryId,
    input.commandId,
  ).first<StoredCommandRow & {
    webhook_lineage_lease_owner: string;
    webhook_lineage_lease_token_sha256: string;
    webhook_lineage_claim_count: number;
    webhook_lineage_attempt_count: number;
    webhook_lineage_dispatch_started_at: number;
  }>();
  if (!row) return null;
  const command = mapCommand(row);
  return {
    command,
    workerId: row.webhook_lineage_lease_owner,
    // No live lease is fabricated. This value is deliberately unusable and
    // workflowOutcomeStatements ignores it for a verified WEBHOOK source.
    leaseToken: "",
    leaseTokenSha256: row.webhook_lineage_lease_token_sha256,
    claimCount: Number(row.webhook_lineage_claim_count),
    attemptCount: Number(row.webhook_lineage_attempt_count),
    leaseExpiresAt: 0,
    dispatchStartedAt: Number(row.webhook_lineage_dispatch_started_at),
    webhookDeliveryId: input.webhookDeliveryId,
    providerOutcomeId: input.providerOutcomeId,
  };
}

/**
 * Reconstructs a read-only dispatch fence from immutable synchronous provider
 * evidence. It is used only after a live lease has been moved to a durable
 * reconciliation state; no new lease or provider call is fabricated.
 */
export async function loadStoredProviderOutcomeFence(input: {
  db: D1Database;
  commandId: string;
  providerOutcomeId: string;
}): Promise<StoredProviderOutcomeFence | null> {
  const row = await input.db.prepare(`
    SELECT command.*,
      dispatch.lease_owner AS provider_lineage_lease_owner,
      dispatch.lease_token_sha256 AS provider_lineage_lease_token_sha256,
      dispatch.claim_count AS provider_lineage_claim_count,
      dispatch.attempt_count AS provider_lineage_attempt_count,
      dispatch.occurred_at AS provider_lineage_dispatch_started_at
    FROM workflow_commands command
    JOIN workflow_provider_outcomes outcome
      ON outcome.id = ? AND outcome.command_id = command.id
      AND outcome.source_type = 'DISPATCH' AND outcome.webhook_delivery_id IS NULL
    JOIN workflow_command_attempt_events dispatch
      ON dispatch.command_id = command.id
      AND dispatch.event_type = 'DISPATCH_STARTED'
      AND dispatch.claim_count = outcome.claim_count
      AND dispatch.attempt_count = outcome.attempt_count
      AND dispatch.lease_token_sha256 = outcome.lease_token_sha256
      AND dispatch.occurred_at <= outcome.received_at
    WHERE command.id = ?
      AND command.status IN ('WAITING_PROVIDER', 'RECONCILIATION_REQUIRED')
      AND command.claim_count = outcome.claim_count
      AND command.attempt_count = outcome.attempt_count
    LIMIT 1
  `).bind(input.providerOutcomeId, input.commandId).first<StoredCommandRow & {
    provider_lineage_lease_owner: string;
    provider_lineage_lease_token_sha256: string;
    provider_lineage_claim_count: number;
    provider_lineage_attempt_count: number;
    provider_lineage_dispatch_started_at: number;
  }>();
  if (!row) return null;
  return {
    command: mapCommand(row),
    workerId: row.provider_lineage_lease_owner,
    leaseToken: "",
    leaseTokenSha256: row.provider_lineage_lease_token_sha256,
    claimCount: Number(row.provider_lineage_claim_count),
    attemptCount: Number(row.provider_lineage_attempt_count),
    leaseExpiresAt: 0,
    dispatchStartedAt: Number(row.provider_lineage_dispatch_started_at),
    providerOutcomeId: input.providerOutcomeId,
  };
}

/**
 * Enqueues a successor only while the parent terminal projection created by
 * the same D1 batch exists. A stale fence therefore remains a clean no-op and
 * can never create (or trip invariants on) an orphan successor command.
 */
export function workflowEnqueueStatementsGuarded(
  db: D1Database,
  prepared: PreparedWorkflowCommand,
  parentProjectionToken: string,
): D1PreparedStatement[] {
  const command = prepared.command;
  return [
    db.prepare(`
      INSERT INTO workflow_commands (
        id, workflow_type, aggregate_id, actor_member_id, client_request_id,
        request_id, runtime_mode, business_date, dedupe_key,
        predecessor_command_id, compensates_command_id, command_type,
        provider_key, provider_idempotency_key, payload_version, payload_json,
        payload_sha256, sensitive_input_ref, expected_state, success_state,
        rejection_state, amount_cents, currency, status, claim_count,
        attempt_count, max_attempts, available_at, created_at, updated_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
        ?, ?, 'PENDING', 0, 0, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM workflow_domain_projections projection
        WHERE projection.projection_token = ?
      )
      ON CONFLICT(dedupe_key) DO NOTHING
    `).bind(
      command.id,
      command.workflowType,
      command.aggregateId,
      command.actorMemberId,
      command.clientRequestId,
      command.requestId,
      command.runtimeMode,
      command.businessDate,
      command.dedupeKey,
      command.predecessorCommandId,
      command.compensatesCommandId,
      command.commandType,
      command.providerKey,
      command.providerIdempotencyKey,
      command.payloadVersion,
      command.payloadJson,
      command.payloadSha256,
      command.sensitiveInputRef,
      command.expectedState,
      command.successState,
      command.rejectionState,
      command.amountCents,
      command.currency,
      command.maxAttempts,
      command.availableAt,
      command.createdAt,
      command.updatedAt,
      parentProjectionToken,
    ),
    db.prepare(`
      INSERT INTO workflow_state_events (
        id, workflow_type, aggregate_id, workflow_sequence, dedupe_key,
        command_id, webhook_inbox_id, actor_member_id, event_type,
        from_state, to_state, source_type, request_id, reason_code,
        provider_reference, evidence_sha256, detail_json, occurred_at
      )
      SELECT ?, command.workflow_type, command.aggregate_id,
        COALESCE((
          SELECT MAX(event.workflow_sequence) + 1
          FROM workflow_state_events event
          WHERE event.workflow_type = command.workflow_type
            AND event.aggregate_id = command.aggregate_id
        ), 1),
        ?, command.id, NULL, ?, 'COMMAND_REQUESTED', ?, command.expected_state,
        ?, command.request_id, ?, NULL, command.payload_sha256, ?, command.created_at
      FROM workflow_commands command
      WHERE command.id = ? AND command.status = 'PENDING'
        AND EXISTS (
          SELECT 1 FROM workflow_domain_projections projection
          WHERE projection.projection_token = ?
        )
        AND NOT EXISTS (
          SELECT 1 FROM workflow_state_events event
          WHERE event.command_id = command.id
            AND event.event_type = 'COMMAND_REQUESTED'
        )
    `).bind(
      prepared.stateEventId,
      prepared.stateEventDedupeKey,
      prepared.requestActorMemberId,
      prepared.fromState,
      prepared.requestSource,
      prepared.requestReasonCode,
      prepared.requestDetailJson,
      command.id,
      parentProjectionToken,
    ),
  ];
}

export async function getWorkflowCommandByDedupeKey(
  db: D1Database,
  dedupeKey: string,
): Promise<WorkflowCommand | null> {
  const row = await db.prepare(
    "SELECT * FROM workflow_commands WHERE dedupe_key = ? LIMIT 1",
  ).bind(dedupeKey).first<StoredCommandRow>();
  return row ? mapCommand(row) : null;
}

function commandSemanticallyMatches(
  stored: WorkflowCommand,
  prepared: WorkflowCommand,
): boolean {
  return stored.workflowType === prepared.workflowType
    && stored.aggregateId === prepared.aggregateId
    && stored.actorMemberId === prepared.actorMemberId
    && stored.clientRequestId === prepared.clientRequestId
    && stored.runtimeMode === prepared.runtimeMode
    && stored.businessDate === prepared.businessDate
    && stored.dedupeKey === prepared.dedupeKey
    && stored.predecessorCommandId === prepared.predecessorCommandId
    && stored.compensatesCommandId === prepared.compensatesCommandId
    && stored.commandType === prepared.commandType
    && stored.providerKey === prepared.providerKey
    && stored.providerIdempotencyKey === prepared.providerIdempotencyKey
    && stored.payloadVersion === prepared.payloadVersion
    && stored.payloadJson === prepared.payloadJson
    && stored.payloadSha256 === prepared.payloadSha256
    && stored.sensitiveInputRef === prepared.sensitiveInputRef
    && stored.expectedState === prepared.expectedState
    && stored.successState === prepared.successState
    && stored.rejectionState === prepared.rejectionState
    && stored.amountCents === prepared.amountCents
    && stored.currency === prepared.currency;
}

export async function enqueueWorkflowCommand(
  db: D1Database,
  input: EnqueueWorkflowCommandInput,
): Promise<{ command: WorkflowCommand; replayed: boolean }> {
  const prepared = await prepareWorkflowCommand(input);
  await db.batch(workflowEnqueueStatements(db, prepared));
  const stored = await getWorkflowCommandByDedupeKey(db, prepared.command.dedupeKey);
  if (!stored) {
    throw new WorkflowCommandError("COMMAND_NOT_PERSISTED", "The workflow command was not persisted.");
  }
  if (!commandSemanticallyMatches(stored, prepared.command)) {
    throw new WorkflowCommandError(
      "IDEMPOTENCY_CONFLICT",
      "The workflow dedupe key already belongs to a different command.",
    );
  }
  return { command: stored, replayed: stored.id !== prepared.command.id };
}

function commandLeaseFromRow(row: StoredCommandRow): CommandLease {
  const command = mapCommand(row);
  if (
    command.status !== "IN_FLIGHT"
    || !command.leaseOwner
    || !command.leaseToken
    || !command.leaseTokenSha256
    || command.leaseExpiresAt === null
  ) {
    throw new WorkflowCommandError("INVALID_LEASE_ROW", "Database returned an invalid workflow lease.");
  }
  return {
    command,
    workerId: command.leaseOwner,
    leaseToken: command.leaseToken,
    leaseTokenSha256: command.leaseTokenSha256,
    claimCount: command.claimCount,
    attemptCount: command.attemptCount,
    leaseExpiresAt: command.leaseExpiresAt,
  };
}

export async function claimWorkflowCommand(
  db: D1Database,
  input: {
    providerKey: WorkflowProviderKey;
    runtimeMode: RuntimeMode;
    workerId: string;
    leaseSeconds?: number;
    now?: number;
  },
): Promise<CommandLease | null> {
  if (!WORKFLOW_PROVIDER_KEYS.includes(input.providerKey)) {
    throw new WorkflowCommandError("INVALID_PROVIDER_KEY", "Unknown workflow provider key.");
  }
  assertIdentifier(input.workerId, "workerId", 3, 120);
  const leaseSeconds = input.leaseSeconds ?? 30;
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 5 || leaseSeconds > 300) {
    throw new WorkflowCommandError("INVALID_LEASE_DURATION", "Lease duration must be 5–300 seconds.");
  }
  const now = nowSeconds(input.now);
  const leaseToken = `${crypto.randomUUID()}:${crypto.randomUUID()}`;
  const leaseTokenSha256 = await sha256Hex(leaseToken);
  const row = await db.prepare(`
    UPDATE workflow_commands
    SET status = 'IN_FLIGHT',
      claim_count = claim_count + 1,
      lease_owner = ?,
      lease_token = ?,
      lease_token_sha256 = ?,
      lease_expires_at = ?,
      dispatch_started_at = NULL,
      provider_reference = NULL,
      last_attempt_evidence_sha256 = NULL,
      result_json = NULL,
      result_sha256 = NULL,
      last_error_code = NULL,
      completed_at = NULL,
      updated_at = ?
    WHERE id = (
      SELECT id FROM workflow_commands
      WHERE provider_key = ?
        AND runtime_mode = ?
        AND status IN ('PENDING', 'RETRY_WAIT')
        AND available_at <= ?
        AND NOT (
          workflow_type = 'ORDER'
          AND command_type = 'WAREHOUSE_HOLD_CREATE'
          AND EXISTS (
            SELECT 1 FROM commerce_orders orders
            WHERE orders.id = workflow_commands.aggregate_id
              AND orders.payment_authorization_expires_at IS NOT NULL
              AND orders.payment_authorization_expires_at <= ?
          )
        )
        AND attempt_count < max_attempts
        AND claim_count < 1000
      ORDER BY available_at, created_at, id
      LIMIT 1
    )
      AND status IN ('PENDING', 'RETRY_WAIT')
      AND available_at <= ?
      AND attempt_count < max_attempts
    RETURNING *
  `).bind(
    input.workerId,
    leaseToken,
    leaseTokenSha256,
    now + leaseSeconds,
    now,
    input.providerKey,
    input.runtimeMode,
    now,
    now,
    now,
  ).first<StoredCommandRow>();
  return row ? commandLeaseFromRow(row) : null;
}

export async function renewWorkflowCommandLease(
  db: D1Database,
  lease: CommandLease,
  input: { leaseSeconds?: number; now?: number } = {},
): Promise<CommandLease | null> {
  const now = nowSeconds(input.now);
  const leaseSeconds = input.leaseSeconds ?? 30;
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 5 || leaseSeconds > 300) {
    throw new WorkflowCommandError("INVALID_LEASE_DURATION", "Lease duration must be 5–300 seconds.");
  }
  const nextExpiry = Math.max(lease.leaseExpiresAt + 1, now + leaseSeconds);
  const row = await db.prepare(`
    UPDATE workflow_commands
    SET lease_expires_at = ?, updated_at = ?
    WHERE id = ? AND status = 'IN_FLIGHT'
      AND lease_owner = ? AND lease_token = ? AND lease_token_sha256 = ?
      AND claim_count = ? AND attempt_count = ?
      AND lease_expires_at > ?
    RETURNING *
  `).bind(
    nextExpiry,
    now,
    lease.command.id,
    lease.workerId,
    lease.leaseToken,
    lease.leaseTokenSha256,
    lease.claimCount,
    lease.attemptCount,
    now,
  ).first<StoredCommandRow>();
  return row ? commandLeaseFromRow(row) : null;
}

export async function markWorkflowCommandDispatched(
  db: D1Database,
  lease: CommandLease,
  input: { now?: number } = {},
): Promise<DispatchFence | null> {
  const now = nowSeconds(input.now);
  const row = await db.prepare(`
    UPDATE workflow_commands
    SET attempt_count = attempt_count + 1,
      dispatch_started_at = ?,
      last_attempt_evidence_sha256 = NULL,
      last_error_code = NULL,
      updated_at = ?
    WHERE id = ? AND status = 'IN_FLIGHT'
      AND lease_owner = ? AND lease_token = ? AND lease_token_sha256 = ?
      AND claim_count = ? AND attempt_count = ?
      AND lease_expires_at > ?
      AND dispatch_started_at IS NULL
      AND attempt_count < max_attempts
    RETURNING *
  `).bind(
    now,
    now,
    lease.command.id,
    lease.workerId,
    lease.leaseToken,
    lease.leaseTokenSha256,
    lease.claimCount,
    lease.attemptCount,
    now,
  ).first<StoredCommandRow>();
  if (!row) return null;
  const next = commandLeaseFromRow(row);
  if (next.command.dispatchStartedAt === null) {
    throw new WorkflowCommandError("INVALID_DISPATCH_ROW", "Database returned an invalid dispatch fence.");
  }
  return {
    ...next,
    attemptCount: next.command.attemptCount,
    dispatchStartedAt: next.command.dispatchStartedAt,
  };
}

export async function releaseUndispatchedClaim(
  db: D1Database,
  lease: CommandLease,
  input: { reasonCode: string; retryAt: number; now?: number },
): Promise<boolean> {
  const now = nowSeconds(input.now);
  const retryAt = nowSeconds(input.retryAt);
  if (retryAt <= now) {
    throw new WorkflowCommandError("INVALID_RETRY_TIME", "retryAt must be later than the transition time.");
  }
  const reasonCode = normalizeWorkflowErrorCode(input.reasonCode);
  const evidence = await canonicalJsonWithSha256({
    kind: "CLAIM_RELEASED",
    reasonCode,
  });
  const result = await db.prepare(`
    UPDATE workflow_commands
    SET status = 'RETRY_WAIT',
      available_at = ?,
      lease_owner = NULL,
      lease_token = NULL,
      lease_token_sha256 = NULL,
      lease_expires_at = NULL,
      dispatch_started_at = NULL,
      last_attempt_evidence_sha256 = ?,
      last_error_code = ?,
      updated_at = ?
    WHERE id = ? AND status = 'IN_FLIGHT'
      AND lease_owner = ? AND lease_token = ? AND lease_token_sha256 = ?
      AND claim_count = ? AND attempt_count = ?
      AND lease_expires_at > ? AND dispatch_started_at IS NULL
    RETURNING id
  `).bind(
    retryAt,
    evidence.sha256,
    reasonCode,
    now,
    lease.command.id,
    lease.workerId,
    lease.leaseToken,
    lease.leaseTokenSha256,
    lease.claimCount,
    lease.attemptCount,
    now,
  ).first<{ id: string }>();
  return Boolean(result);
}

function outcomeEventSource(
  source: WorkflowOutcomeSource,
  providerReference: string | null,
) {
  if (source.sourceType === "OPERATIONS" && !source.actorMemberId) {
    throw new WorkflowCommandError("OPERATIONS_ACTOR_REQUIRED", "Operations outcomes require an operator.");
  }
  if (source.sourceType !== "OPERATIONS" && source.actorMemberId) {
    throw new WorkflowCommandError("UNEXPECTED_OUTCOME_ACTOR", "Only Operations outcomes can identify a member actor.");
  }
  if (source.sourceType === "WEBHOOK"
    && (!source.webhookInboxId || !source.webhookDeliveryId || !source.providerOutcomeId)) {
    throw new WorkflowCommandError("WEBHOOK_EVIDENCE_REQUIRED", "Webhook outcomes require a verified inbox, delivery and provider-outcome row.");
  }
  if (source.sourceType !== "WEBHOOK" && (source.webhookInboxId || source.webhookDeliveryId)) {
    throw new WorkflowCommandError("UNEXPECTED_WEBHOOK_EVIDENCE", "Only webhook outcomes can link webhook inbox and delivery rows.");
  }
  if (source.providerOutcomeId && source.sourceType !== "WEBHOOK" && source.sourceType !== "PROVIDER") {
    throw new WorkflowCommandError("UNEXPECTED_PROVIDER_EVIDENCE", "Only provider or webhook outcomes can link a provider-outcome row.");
  }
  if ((source.sourceType === "PROVIDER" || source.sourceType === "WEBHOOK") && !providerReference) {
    throw new WorkflowCommandError("PROVIDER_REFERENCE_REQUIRED", "Provider outcomes require an opaque provider reference.");
  }
}

export async function workflowOutcomeStatements(
  db: D1Database,
  fence: DispatchFence,
  outcome: WorkflowOutcome,
  source: WorkflowOutcomeSource,
  input: { now?: number } = {},
): Promise<PreparedWorkflowOutcome> {
  const now = nowSeconds(input.now);
  if (fence.dispatchStartedAt > now) {
    throw new WorkflowCommandError("INVALID_OUTCOME_TIME", "Outcome time cannot predate dispatch.");
  }
  const normalizedResult = await canonicalJsonWithSha256(outcome.result);
  const sourceDetail = await canonicalJsonWithSha256(source.detail ?? {});
  if (sourceDetail.json.length > 16384) {
    throw new WorkflowCommandError("DETAIL_TOO_LARGE", "Workflow state detail exceeds 16 KiB.");
  }

  let status: PreparedWorkflowOutcome["status"];
  let providerReference: string | null = "providerReference" in outcome
    ? outcome.providerReference ?? null
    : null;
  let lastErrorCode: string | null = null;
  let resultJson: string | null = null;
  let resultSha256: string | null = null;
  let completedAt: number | null = null;
  let availableAt = now;
  let stateEventType: PreparedWorkflowOutcome["stateEventType"] = null;
  let reasonCode = "PROVIDER_RESULT";

  if (outcome.kind === "SUCCEEDED") {
    status = "SUCCEEDED";
    resultJson = normalizedResult.json;
    resultSha256 = normalizedResult.sha256;
    completedAt = now;
    stateEventType = "COMMAND_SUCCEEDED";
    reasonCode = normalizeWorkflowErrorCode(outcome.reasonCode);
  } else if (outcome.kind === "REJECTED") {
    status = "REJECTED";
    resultJson = normalizedResult.json;
    resultSha256 = normalizedResult.sha256;
    lastErrorCode = normalizeWorkflowErrorCode(outcome.errorCode);
    completedAt = now;
    stateEventType = "COMMAND_REJECTED";
    reasonCode = normalizeWorkflowErrorCode(outcome.reasonCode);
  } else if (outcome.kind === "PENDING") {
    status = "WAITING_PROVIDER";
    providerReference = outcome.providerReference;
    availableAt = nowSeconds(outcome.nextCheckAt);
    if (availableAt <= now) {
      throw new WorkflowCommandError("INVALID_PROVIDER_CHECK_TIME", "nextCheckAt must be in the future.");
    }
  } else if (outcome.kind === "UNKNOWN") {
    status = "RECONCILIATION_REQUIRED";
    lastErrorCode = normalizeWorkflowErrorCode(outcome.errorCode);
    availableAt = nowSeconds(outcome.reconcileAt ?? now);
    stateEventType = "MANUAL_REVIEW_REQUIRED";
    reasonCode = normalizeWorkflowErrorCode(outcome.reasonCode ?? "PROVIDER_OUTCOME_UNKNOWN");
  } else {
    lastErrorCode = normalizeWorkflowErrorCode(outcome.errorCode);
    availableAt = nowSeconds(outcome.retryAt);
    if (availableAt <= now) {
      throw new WorkflowCommandError("INVALID_RETRY_TIME", "retryAt must be in the future.");
    }
    if (fence.attemptCount >= fence.command.maxAttempts) {
      status = "DEAD_LETTER";
      resultJson = normalizedResult.json;
      resultSha256 = normalizedResult.sha256;
      completedAt = now;
      stateEventType = "MANUAL_REVIEW_REQUIRED";
      reasonCode = "MAX_ATTEMPTS_EXHAUSTED";
    } else {
      status = "RETRY_WAIT";
    }
  }

  if (status === "SUCCEEDED" || status === "REJECTED") {
    if (fence.command.providerKey !== "INTERNAL" && !providerReference) {
      throw new WorkflowCommandError("PROVIDER_REFERENCE_REQUIRED", "External terminal outcomes require a provider reference.");
    }
  }
  if (status === "RETRY_WAIT") providerReference = null;
  outcomeEventSource(source, providerReference);

  if (source.sourceType === "WEBHOOK" && !["SUCCEEDED", "REJECTED"].includes(status)) {
    throw new WorkflowCommandError("WEBHOOK_TERMINAL_OUTCOME_REQUIRED", "Signed webhook projection accepts only terminal provider outcomes.");
  }
  if (source.sourceType === "WEBHOOK"
    && (source.webhookDeliveryId !== (fence as Partial<VerifiedWebhookFence>).webhookDeliveryId
      || source.providerOutcomeId !== (fence as Partial<VerifiedWebhookFence>).providerOutcomeId)) {
    throw new WorkflowCommandError("WEBHOOK_FENCE_MISMATCH", "Webhook source evidence does not match its immutable dispatch lineage.");
  }
  if (source.sourceType === "PROVIDER" && source.providerOutcomeId
    && source.providerOutcomeId !== (fence as Partial<StoredProviderOutcomeFence>).providerOutcomeId) {
    throw new WorkflowCommandError("PROVIDER_OUTCOME_FENCE_MISMATCH", "Stored provider evidence does not match its immutable dispatch lineage.");
  }
  if (source.sourceType === "PROVIDER" && source.providerOutcomeId
    && !["SUCCEEDED", "REJECTED"].includes(status)) {
    throw new WorkflowCommandError("STORED_PROVIDER_TERMINAL_OUTCOME_REQUIRED", "Stored provider recovery accepts only terminal outcomes.");
  }

  const update = source.sourceType === "WEBHOOK"
    ? db.prepare(`
      UPDATE workflow_commands
      SET status = ?, available_at = ?,
        lease_owner = NULL, lease_token = NULL, lease_token_sha256 = NULL,
        lease_expires_at = NULL, dispatch_started_at = NULL,
        provider_reference = ?, last_attempt_evidence_sha256 = ?,
        result_json = ?, result_sha256 = ?, last_error_code = ?,
        completed_at = ?, updated_at = ?
      WHERE id = ? AND status IN ('WAITING_PROVIDER', 'RECONCILIATION_REQUIRED')
        AND claim_count = ? AND attempt_count = ?
        AND EXISTS (
          SELECT 1
          FROM workflow_provider_outcomes outcome
          JOIN workflow_webhook_deliveries delivery
            ON delivery.id = outcome.webhook_delivery_id
          JOIN integration_webhook_inbox inbox ON inbox.id = delivery.inbox_id
          WHERE outcome.id = ? AND outcome.source_type = 'WEBHOOK'
            AND outcome.command_id = workflow_commands.id
            AND delivery.id = ? AND inbox.id = ?
            AND delivery.incoming_correlation_key = workflow_commands.provider_idempotency_key
            AND outcome.outcome_kind = ?
            AND outcome.result_sha256 = ?
            AND outcome.provider_reference IS ?
        )
      RETURNING id
    `).bind(
      status,
      availableAt,
      providerReference,
      normalizedResult.sha256,
      resultJson,
      resultSha256,
      lastErrorCode,
      completedAt,
      now,
      fence.command.id,
      fence.claimCount,
      fence.attemptCount,
      source.providerOutcomeId,
      source.webhookDeliveryId,
      source.webhookInboxId,
      outcome.kind,
      normalizedResult.sha256,
      providerReference,
    )
    : source.sourceType === "PROVIDER" && source.providerOutcomeId
      ? db.prepare(`
        UPDATE workflow_commands
        SET status = ?, available_at = ?,
          lease_owner = NULL, lease_token = NULL, lease_token_sha256 = NULL,
          lease_expires_at = NULL, dispatch_started_at = NULL,
          provider_reference = ?, last_attempt_evidence_sha256 = ?,
          result_json = ?, result_sha256 = ?, last_error_code = ?,
          completed_at = ?, updated_at = ?
        WHERE id = ? AND status IN ('WAITING_PROVIDER', 'RECONCILIATION_REQUIRED')
          AND claim_count = ? AND attempt_count = ?
          AND EXISTS (
            SELECT 1 FROM workflow_provider_outcomes outcome
            WHERE outcome.id = ? AND outcome.source_type = 'DISPATCH'
              AND outcome.command_id = workflow_commands.id
              AND outcome.claim_count = workflow_commands.claim_count
              AND outcome.attempt_count = workflow_commands.attempt_count
              AND outcome.lease_token_sha256 IS NOT NULL
              AND outcome.outcome_kind = ?
              AND outcome.result_json = ? AND outcome.result_sha256 = ?
              AND outcome.provider_reference IS ?
              AND outcome.error_code IS ? AND outcome.reason_code IS ?
          )
        RETURNING id
      `).bind(
        status,
        availableAt,
        providerReference,
        normalizedResult.sha256,
        resultJson,
        resultSha256,
        lastErrorCode,
        completedAt,
        now,
        fence.command.id,
        fence.claimCount,
        fence.attemptCount,
        source.providerOutcomeId,
        outcome.kind,
        normalizedResult.json,
        normalizedResult.sha256,
        providerReference,
        lastErrorCode,
        reasonCode,
      )
    : db.prepare(`
      UPDATE workflow_commands
      SET status = ?, available_at = ?,
        lease_owner = NULL, lease_token = NULL, lease_token_sha256 = NULL,
        lease_expires_at = NULL, dispatch_started_at = NULL,
        provider_reference = ?, last_attempt_evidence_sha256 = ?,
        result_json = ?, result_sha256 = ?, last_error_code = ?,
        completed_at = ?, updated_at = ?
      WHERE id = ? AND status = 'IN_FLIGHT'
        AND lease_owner = ? AND lease_token = ? AND lease_token_sha256 = ?
        AND claim_count = ? AND attempt_count = ?
        AND lease_expires_at > ?
        AND dispatch_started_at IS NOT NULL
      RETURNING id
    `).bind(
      status,
      availableAt,
      providerReference,
      normalizedResult.sha256,
      resultJson,
      resultSha256,
      lastErrorCode,
      completedAt,
      now,
      fence.command.id,
      fence.workerId,
      fence.leaseToken,
      fence.leaseTokenSha256,
      fence.claimCount,
      fence.attemptCount,
      now,
    );

  const statements: D1PreparedStatement[] = [update];
  if (stateEventType) {
    const terminalStateExpression = stateEventType === "COMMAND_SUCCEEDED"
      ? "command.success_state"
      : stateEventType === "COMMAND_REJECTED"
        ? "command.rejection_state"
        : "'MANUAL_REVIEW'";
    statements.push(db.prepare(`
      INSERT INTO workflow_state_events (
        id, workflow_type, aggregate_id, workflow_sequence, dedupe_key,
        command_id, webhook_inbox_id, actor_member_id, event_type,
        from_state, to_state, source_type, request_id, reason_code,
        provider_reference, evidence_sha256, detail_json, occurred_at
      )
      SELECT ?, command.workflow_type, command.aggregate_id,
        COALESCE((
          SELECT MAX(event.workflow_sequence) + 1
          FROM workflow_state_events event
          WHERE event.workflow_type = command.workflow_type
            AND event.aggregate_id = command.aggregate_id
        ), 1),
        ?, command.id, ?, ?, ?, COALESCE((
          SELECT event.to_state
          FROM workflow_state_events event
          WHERE event.workflow_type = command.workflow_type
            AND event.aggregate_id = command.aggregate_id
          ORDER BY event.workflow_sequence DESC LIMIT 1
        ), command.expected_state),
        ${terminalStateExpression}, ?, command.request_id, ?,
        command.provider_reference, ?,
        ?, ?
      FROM workflow_commands command
      WHERE command.id = ? AND command.status = ?
        AND command.updated_at = ?
        AND command.last_attempt_evidence_sha256 = ?
        AND NOT EXISTS (
          SELECT 1 FROM workflow_state_events event
          WHERE event.command_id = command.id
            AND event.event_type = ?
        )
    `).bind(
      crypto.randomUUID(),
      `workflow-state:${fence.command.id}:${stateEventType.toLowerCase()}`,
      source.webhookInboxId ?? null,
      source.actorMemberId ?? null,
      stateEventType,
      source.sourceType,
      reasonCode,
      normalizedResult.sha256,
      sourceDetail.json,
      now,
      fence.command.id,
      status,
      now,
      normalizedResult.sha256,
      stateEventType,
    ));
  }
  return {
    statements,
    status,
    transitionAt: now,
    evidenceSha256: normalizedResult.sha256,
    stateEventType,
  };
}

export async function applyWorkflowOutcome(
  db: D1Database,
  fence: DispatchFence,
  outcome: WorkflowOutcome,
  source: WorkflowOutcomeSource,
  input: { now?: number } = {},
): Promise<{ applied: boolean; status: PreparedWorkflowOutcome["status"] }> {
  const prepared = await workflowOutcomeStatements(db, fence, outcome, source, input);
  const results = await db.batch(prepared.statements);
  const changes = Number(results[0]?.meta?.changes ?? 0);
  return { applied: changes === 1, status: prepared.status };
}

/**
 * Quarantines an ambiguous post-dispatch attempt without inventing a domain
 * outcome. Exact-lot escrow and aggregate state remain unchanged until a
 * signed webhook, provider lookup, or Operations decision supplies evidence.
 */
export async function quarantineDispatchedWorkflow(
  db: D1Database,
  fence: DispatchFence,
  input: {
    errorCode: string;
    providerReference?: string | null;
    detail?: JsonObject;
    now?: number;
  },
): Promise<boolean> {
  const now = nowSeconds(input.now);
  const errorCode = normalizeWorkflowErrorCode(input.errorCode);
  const evidence = await canonicalJsonWithSha256({
    ...(input.detail ?? {}),
    commandId: fence.command.id,
    kind: "AMBIGUOUS_POST_DISPATCH",
    errorCode,
  });
  const stateEventId = `workflow-state:${fence.command.id}:manual-review`;
  const results = await db.batch([
    db.prepare(`
      UPDATE workflow_commands
      SET status = 'RECONCILIATION_REQUIRED',
        available_at = ?,
        lease_owner = NULL,
        lease_token = NULL,
        lease_token_sha256 = NULL,
        lease_expires_at = NULL,
        dispatch_started_at = NULL,
        provider_reference = ?,
        last_attempt_evidence_sha256 = ?,
        result_json = NULL,
        result_sha256 = NULL,
        last_error_code = ?,
        completed_at = NULL,
        updated_at = ?
      WHERE id = ? AND status = 'IN_FLIGHT'
        AND lease_owner = ? AND lease_token = ? AND lease_token_sha256 = ?
        AND claim_count = ? AND attempt_count = ?
        AND dispatch_started_at IS NOT NULL
      RETURNING id
    `).bind(
      now,
      input.providerReference ?? null,
      evidence.sha256,
      errorCode,
      now,
      fence.command.id,
      fence.workerId,
      fence.leaseToken,
      fence.leaseTokenSha256,
      fence.claimCount,
      fence.attemptCount,
    ),
    db.prepare(`
      INSERT OR IGNORE INTO workflow_state_events (
        id, workflow_type, aggregate_id, workflow_sequence, dedupe_key,
        command_id, webhook_inbox_id, actor_member_id, event_type,
        from_state, to_state, source_type, request_id, reason_code,
        provider_reference, evidence_sha256, detail_json, occurred_at
      )
      SELECT ?, command.workflow_type, command.aggregate_id,
        COALESCE((SELECT MAX(event.workflow_sequence) + 1
          FROM workflow_state_events event
          WHERE event.workflow_type = command.workflow_type
            AND event.aggregate_id = command.aggregate_id), 1),
        ?, command.id, NULL, NULL, 'MANUAL_REVIEW_REQUIRED',
        command.expected_state, 'MANUAL_REVIEW', 'SYSTEM', command.request_id,
        command.last_error_code, command.provider_reference,
        command.last_attempt_evidence_sha256, ?, ?
      FROM workflow_commands command
      WHERE command.id = ? AND command.status = 'RECONCILIATION_REQUIRED'
        AND command.updated_at = ?
        AND command.last_attempt_evidence_sha256 = ?
    `).bind(
      stateEventId,
      stateEventId,
      evidence.json,
      now,
      fence.command.id,
      now,
      evidence.sha256,
    ),
  ]);
  return Number(results[0]?.meta?.changes ?? 0) === 1;
}

export async function reapExpiredWorkflowLeases(
  db: D1Database,
  input: { batchSize?: number; retryDelaySeconds?: number; now?: number } = {},
) {
  const now = nowSeconds(input.now);
  const batchSize = input.batchSize ?? 25;
  const retryDelaySeconds = input.retryDelaySeconds ?? 5;
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new WorkflowCommandError("INVALID_REAP_BATCH", "Reap batch size must be 1–100.");
  }
  if (!Number.isInteger(retryDelaySeconds) || retryDelaySeconds < 1 || retryDelaySeconds > 3600) {
    throw new WorkflowCommandError("INVALID_RETRY_DELAY", "Retry delay must be 1–3600 seconds.");
  }
  const results = await db.batch([
    db.prepare(`
      UPDATE workflow_commands
      SET status = 'RETRY_WAIT',
        available_at = ?,
        lease_owner = NULL,
        lease_token = NULL,
        lease_token_sha256 = NULL,
        lease_expires_at = NULL,
        dispatch_started_at = NULL,
        last_attempt_evidence_sha256 = payload_sha256,
        last_error_code = 'LEASE_EXPIRED_BEFORE_DISPATCH',
        updated_at = ?
      WHERE id IN (
        SELECT id FROM workflow_commands
        WHERE status = 'IN_FLIGHT'
          AND lease_expires_at <= ?
          AND dispatch_started_at IS NULL
        ORDER BY lease_expires_at, id
        LIMIT ?
      )
      RETURNING id
    `).bind(now + retryDelaySeconds, now, now, batchSize),
    db.prepare(`
      UPDATE workflow_commands
      SET status = 'RECONCILIATION_REQUIRED',
        available_at = ?,
        lease_owner = NULL,
        lease_token = NULL,
        lease_token_sha256 = NULL,
        lease_expires_at = NULL,
        dispatch_started_at = NULL,
        last_attempt_evidence_sha256 = payload_sha256,
        last_error_code = 'LEASE_EXPIRED_AFTER_DISPATCH',
        updated_at = ?
      WHERE id IN (
        SELECT id FROM workflow_commands
        WHERE status = 'IN_FLIGHT'
          AND lease_expires_at <= ?
          AND dispatch_started_at IS NOT NULL
        ORDER BY lease_expires_at, id
        LIMIT ?
      )
      RETURNING id
    `).bind(now, now, now, batchSize),
    db.prepare(`
      INSERT OR IGNORE INTO workflow_state_events (
        id, workflow_type, aggregate_id, workflow_sequence, dedupe_key,
        command_id, webhook_inbox_id, actor_member_id, event_type,
        from_state, to_state, source_type, request_id, reason_code,
        provider_reference, evidence_sha256, detail_json, occurred_at
      )
      SELECT 'workflow-state:' || command.id || ':lease-expired-after-dispatch',
        command.workflow_type, command.aggregate_id,
        COALESCE((SELECT MAX(event.workflow_sequence) + 1
          FROM workflow_state_events event
          WHERE event.workflow_type = command.workflow_type
            AND event.aggregate_id = command.aggregate_id), 1),
        'workflow-state:' || command.id || ':lease-expired-after-dispatch',
        command.id, NULL, NULL, 'MANUAL_REVIEW_REQUIRED',
        command.expected_state, 'MANUAL_REVIEW', 'SYSTEM', command.request_id,
        command.last_error_code, command.provider_reference,
        command.last_attempt_evidence_sha256,
        '{"leaseExpiredAfterDispatch":true}', ?
      FROM workflow_commands command
      WHERE command.status = 'RECONCILIATION_REQUIRED'
        AND command.last_error_code = 'LEASE_EXPIRED_AFTER_DISPATCH'
        AND command.updated_at = ?
        AND EXISTS (
          SELECT 1 FROM workflow_command_attempt_events attempt
          WHERE attempt.command_id = command.id
            AND attempt.event_type = 'RECONCILIATION_REQUIRED'
            AND attempt.error_code = 'LEASE_EXPIRED_AFTER_DISPATCH'
            AND attempt.occurred_at = ?
        )
    `).bind(now, now, now),
  ]);
  return {
    requeuedBeforeDispatch: Number(results[0]?.meta?.changes ?? 0),
    reconciliationRequired: Number(results[1]?.meta?.changes ?? 0),
  };
}
