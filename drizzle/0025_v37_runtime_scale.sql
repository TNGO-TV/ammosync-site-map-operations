CREATE INDEX `group_buy_campaigns_due_close_idx` ON `group_buy_campaigns` (`closes_at`,`id`) WHERE "group_buy_campaigns"."status" = 'OPEN';--> statement-breakpoint
CREATE INDEX `group_buy_close_snapshots_finalization_idx` ON `group_buy_close_snapshots` (`updated_at`,`id`) WHERE "group_buy_close_snapshots"."status" in ('ACCEPTING', 'READY');--> statement-breakpoint
CREATE INDEX `group_buy_acceptances_due_expiry_idx` ON `group_buy_participant_acceptances` (`decision_expires_at`,`id`) WHERE "group_buy_participant_acceptances"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX `integration_outbox_status_lease_idx` ON `integration_outbox` (`status`,`lease_expires_at`);--> statement-breakpoint
CREATE INDEX `integration_outbox_unhashed_idx` ON `integration_outbox` (`created_at`,`id`) WHERE "integration_outbox"."payload_sha256" is null;--> statement-breakpoint
CREATE INDEX `workflow_webhook_resolution_events_delivery_resolution_idx` ON `workflow_webhook_resolution_events` (`delivery_id`,`resolution`);
