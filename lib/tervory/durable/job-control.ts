import type { D1Database, D1PreparedStatement } from "./ports.ts";
import { TervoryHttpError } from "./error.ts";

export type ProcessingOptions = {
  maxAttempts?: number;
  leaseSeconds?: number;
  retryBaseSeconds?: number;
  retryMaxSeconds?: number;
  now?: () => number;
};
export function processingPolicy(options: ProcessingOptions = {}) {
  const policy = {
    maxAttempts: options.maxAttempts ?? 5,
    leaseSeconds: options.leaseSeconds ?? 90,
    retryBaseSeconds: options.retryBaseSeconds ?? 5,
    retryMaxSeconds: options.retryMaxSeconds ?? 300,
    now: options.now ?? (() => Math.floor(Date.now() / 1000)),
  };
  for (const [key,value,maximum] of [
    ["maxAttempts",policy.maxAttempts,20],
    ["leaseSeconds",policy.leaseSeconds,3600],
    ["retryBaseSeconds",policy.retryBaseSeconds,3600],
    ["retryMaxSeconds",policy.retryMaxSeconds,86400],
  ] as const) {
    if (!Number.isSafeInteger(value) || value < 1 || value > maximum) throw new Error("Invalid processing policy: " + key);
  }
  if (policy.retryMaxSeconds < policy.retryBaseSeconds) throw new Error("Retry maximum is below the base delay");
  return policy;
}
export function checkedNow(now: () => number): number {
  const value = now();
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Worker clock must return epoch seconds");
  return value;
}
export function retryDelay(attempt: number, base: number, cap: number): number {
  return Math.min(cap, base * 2 ** Math.min(Math.max(attempt - 1,0),20));
}
export function isRetryableProcessingError(error: unknown): boolean {
  if (error instanceof TervoryHttpError) return [408,425,429,500,502,503,504].includes(error.status);
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  return ["ECONNRESET","ECONNREFUSED","ETIMEDOUT","EAI_AGAIN","SQLITE_BUSY","SQLITE_LOCKED"].includes(code);
}
export function isLeaseLost(error: unknown): boolean {
  return error instanceof TervoryHttpError && error.code === "TERVORY_JOB_LEASE_LOST"
    || error instanceof Error && error.message.includes("TERVORY_JOB_LEASE_LOST");
}
/** db.batch MUST be one atomic transaction. A non-transactional adapter is invalid. */
export async function commitWithLease(
  db: D1Database,
  job: {id: string; cursorRecord: number},
  leaseToken: string,
  now: number,
  statements: D1PreparedStatement[],
): Promise<void> {
  try {
    await db.batch([
      db.prepare("INSERT INTO tervory_job_write_guards(job_id,lease_token,cursor_record,checked_at) VALUES(?,?,?,?)")
        .bind(job.id,leaseToken,job.cursorRecord,now),
      ...statements,
      db.prepare("DELETE FROM tervory_job_write_guards WHERE job_id=? AND lease_token=?").bind(job.id,leaseToken),
    ]);
  } catch (error) {
    if (isLeaseLost(error)) throw new TervoryHttpError(409,"TERVORY_JOB_LEASE_LOST","A newer worker owns this job; stale writes were rolled back.");
    throw error;
  }
}
