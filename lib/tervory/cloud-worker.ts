import { timingSafeEqual } from "node:crypto";
import type { D1Database, TervoryObjectStore } from "./durable/ports.ts";
import { assertTervoryWorkerSchema, runTervoryWorkerCycle } from "./durable/worker.ts";

export const TERVORY_CLOUD_PATH = "/api/tervory/cloud-worker";
export type TervoryCloudEnvironment = {
  DB: D1Database;
  RESEARCH_EVIDENCE: TervoryObjectStore;
  TERVORY_CLOUD_WORKER_TOKEN?: string;
  TERVORY_CLOUD_WORKER_ENABLED?: string;
  TERVORY_WRITE_AUTHORITY?: string;
};

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { "cache-control": "private, no-store" } });
}

export async function getTervoryCloudStatus(db: D1Database, enabled: boolean) {
  const heartbeat = await db.prepare(`SELECT last_started_at AS lastStartedAt,
    last_completed_at AS lastCompletedAt, status, last_error_code AS lastErrorCode,
    completed_batches AS completedBatches FROM tervory_cloud_heartbeat WHERE id = 'ingestion'`).first();
  return { enabled, heartbeat };
}

/** A single bounded Tervory cloud batch. No browser loop or external research. */
export async function handleTervoryCloudRequest(request: Request, env: TervoryCloudEnvironment): Promise<Response> {
  const token = env.TERVORY_CLOUD_WORKER_TOKEN;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!token || token.length < 32 || !/^[\x21-\x7e]+$/.test(supplied) || supplied.length !== token.length
    || !timingSafeEqual(new TextEncoder().encode(supplied), new TextEncoder().encode(token))) {
    return json({ code: "TERVORY_CLOUD_AUTH_REQUIRED" }, 401);
  }
  const url = new URL(request.url);
  if (request.headers.has("origin") || url.search || url.pathname !== TERVORY_CLOUD_PATH) {
    return json({ code: "TERVORY_CLOUD_REQUEST_INVALID" }, 403);
  }
  if (!["GET", "POST"].includes(request.method)) return json({ code: "METHOD_NOT_ALLOWED" }, 405);
  // Fence both inspection and processing before any D1 access during handoff.
  if (env.TERVORY_WRITE_AUTHORITY !== undefined && env.TERVORY_WRITE_AUTHORITY !== "CLOUD") {
    return json({ code: "TERVORY_CLOUD_WRITER_FENCED" }, 503);
  }
  const enabled = env.TERVORY_CLOUD_WORKER_ENABLED === "ENABLED";
  if (request.method === "GET") {
    const sources = await env.DB.prepare(`SELECT id, original_filename AS filename, sha256,
      byte_size AS byteSize, status, total_records AS totalRecords, accepted_records AS acceptedRecords,
      rejected_records AS rejectedRecords, duplicate_records AS duplicateRecords FROM tervory_source_files
      ORDER BY received_at DESC LIMIT 80`).all();
    return json({ ...await getTervoryCloudStatus(env.DB, enabled), sources: sources.results });
  }
  if (!enabled) return json({ code: "TERVORY_CLOUD_PAUSED" }, 503);
  const now = Math.floor(Date.now() / 1000);
  try {
    await assertTervoryWorkerSchema(env.DB);
    await env.DB.prepare(`INSERT INTO tervory_cloud_heartbeat(id, last_started_at, status, completed_batches)
      VALUES('ingestion', ?, 'RUNNING', 0) ON CONFLICT(id) DO UPDATE SET
      last_started_at = excluded.last_started_at, status = 'RUNNING', last_error_code = NULL`).bind(now).run();
    // Preserve the existing source owner's identity in the evidence ledger.
    const creator = await env.DB.prepare(`SELECT created_by_user_id AS id FROM tervory_processing_jobs
      WHERE job_type = 'ATF_INGEST' AND status IN ('PENDING', 'RUNNING')
      AND next_attempt_at <= ? AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
      ORDER BY updated_at, created_at, id LIMIT 1`).bind(now, now).first<{ id: string }>();
    const result = creator ? await runTervoryWorkerCycle(env.DB, env.RESEARCH_EVIDENCE,
      { id: creator.id, email: "zenas.capetown@gmail.com", displayName: "Tervory cloud ingestion" },
      { maxBatches: 1 }) : { processed: 0, skipped: 0, failed: 0, stopped: false };
    await env.DB.prepare(`UPDATE tervory_cloud_heartbeat SET last_completed_at = ?,
      status = ?, completed_batches = completed_batches + ?, last_error_code = ? WHERE id = 'ingestion'`)
      .bind(Math.floor(Date.now() / 1000), result.failed ? "REVIEW_REQUIRED" : "READY", result.processed,
        result.failed ? "TERVORY_JOB_FAILED" : null).run();
    const response = json(result);
    response.headers.set("x-tervory-batches", String(result.processed));
    if (result.failed) response.headers.set("x-tervory-review-required", "1");
    return response;
  } catch {
    await env.DB.prepare(`UPDATE tervory_cloud_heartbeat SET status = 'ERROR',
      last_error_code = 'TERVORY_CLOUD_BATCH_FAILED' WHERE id = 'ingestion'`).run().catch(() => undefined);
    return json({ code: "TERVORY_CLOUD_BATCH_FAILED" }, 503);
  }
}
