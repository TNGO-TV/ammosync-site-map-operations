CREATE TABLE `tervory_cloud_heartbeat` (
	`id` text PRIMARY KEY NOT NULL,
	`last_started_at` integer,
	`last_completed_at` integer,
	`status` text NOT NULL,
	`completed_batches` integer DEFAULT 0 NOT NULL,
	`last_error_code` text
);
--> statement-breakpoint
CREATE TABLE `tervory_job_write_guards` (
	`job_id` text PRIMARY KEY NOT NULL,
	`lease_token` text NOT NULL,
	`cursor_record` integer NOT NULL,
	`checked_at` integer NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `tervory_processing_jobs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `tervory_worker_events` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`event_type` text NOT NULL,
	`attempt_number` integer NOT NULL,
	`cursor_record` integer NOT NULL,
	`error_code` text NOT NULL,
	`next_attempt_at` integer,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `tervory_processing_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "tervory_worker_events_type" CHECK("tervory_worker_events"."event_type" in ('RETRY_SCHEDULED', 'RETRY_EXHAUSTED')),
	CONSTRAINT "tervory_worker_events_attempt" CHECK("tervory_worker_events"."attempt_number" >= 1),
	CONSTRAINT "tervory_worker_events_cursor" CHECK("tervory_worker_events"."cursor_record" >= 0)
);
--> statement-breakpoint
CREATE INDEX `tervory_worker_events_job` ON `tervory_worker_events` (`job_id`,`occurred_at`);--> statement-breakpoint
ALTER TABLE `tervory_processing_jobs` ADD `batch_attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `tervory_processing_jobs` ADD `total_attempts` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `tervory_processing_jobs` ADD `next_attempt_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `tervory_jobs_worker_due` ON `tervory_processing_jobs` (`status`,`next_attempt_at`,`lease_expires_at`);
--> statement-breakpoint
CREATE TRIGGER tervory_job_write_guard
BEFORE INSERT ON tervory_job_write_guards
WHEN NOT EXISTS (
  SELECT 1 FROM tervory_processing_jobs j
  WHERE j.id = NEW.job_id AND j.status = 'RUNNING'
    AND j.lease_token = NEW.lease_token
    AND j.lease_expires_at > NEW.checked_at
    AND j.cursor_record = NEW.cursor_record
)
BEGIN
  SELECT RAISE(ABORT, 'TERVORY_JOB_LEASE_LOST');
END;
