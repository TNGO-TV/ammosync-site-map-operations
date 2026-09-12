export type CheckState = "PASS" | "WARNING" | "FAIL";
export type DiagnosticCheck = { id: string; label: string; state: CheckState; detail: string };
export type Feed = { code: string; reportedAt: string | null; source: string | null; timeZoneKnown: boolean };
export type Quota = { key: string; limit: number | null; used: number | null; remaining: number | null; consistent: boolean };
export type TestRun = { id: string; label: string; acquiredAt: string; completedAt: string | null; httpStatus: number; expectedStatus: number; responseHash: string; attempts: number; productRequests: number };
export type DiagnosticSnapshot = { schemaVersion: 1; provider: string; endpoint: string; acquiredAt: string; httpStatus: number; responseHash: string; payload: unknown; runs: TestRun[] };
export type DiagnosticReport = { provider: string; endpoint: string; acquiredAt: string; validatedAt: string; httpStatus: number; responseHash: string; checks: DiagnosticCheck[]; feeds: Feed[]; quotas: Quota[]; runs: TestRun[]; providerRequestsDuringValidation: 0 };
