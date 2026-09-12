import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { tervoryProcessingJobs } from "./tervory-schema";

export const tervoryJobWriteGuards = sqliteTable("tervory_job_write_guards", {
  jobId: text("job_id").primaryKey().references(() => tervoryProcessingJobs.id),
  leaseToken: text("lease_token").notNull(),
  cursorRecord: integer("cursor_record").notNull(),
  checkedAt: integer("checked_at").notNull(),
});

export const tervoryWorkerEvents = sqliteTable("tervory_worker_events", {
  id: text("id").primaryKey(),
  jobId: text("job_id").notNull().references(() => tervoryProcessingJobs.id),
  eventType: text("event_type", { enum: ["RETRY_SCHEDULED", "RETRY_EXHAUSTED"] }).notNull(),
  attemptNumber: integer("attempt_number").notNull(),
  cursorRecord: integer("cursor_record").notNull(),
  errorCode: text("error_code").notNull(),
  nextAttemptAt: integer("next_attempt_at"),
  occurredAt: integer("occurred_at").notNull(),
}, (t) => [
  index("tervory_worker_events_job").on(t.jobId, t.occurredAt),
  check("tervory_worker_events_type", sql`${t.eventType} in ('RETRY_SCHEDULED', 'RETRY_EXHAUSTED')`),
  check("tervory_worker_events_attempt", sql`${t.attemptNumber} >= 1`),
  check("tervory_worker_events_cursor", sql`${t.cursorRecord} >= 0`),
]);

export const tervoryCloudHeartbeat = sqliteTable("tervory_cloud_heartbeat", {
  id: text("id").primaryKey(),
  lastStartedAt: integer("last_started_at"),
  lastCompletedAt: integer("last_completed_at"),
  status: text("status").notNull(),
  completedBatches: integer("completed_batches").notNull().default(0),
  lastErrorCode: text("last_error_code"),
});
