CREATE TABLE `market_research_capture_bridge_nonces` (
	`id` text PRIMARY KEY NOT NULL,
	`bridge_key_id` text NOT NULL,
	`request_method` text NOT NULL,
	`request_path` text NOT NULL,
	`request_body_sha256` text NOT NULL,
	`request_signature_sha256` text NOT NULL,
	`received_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`recorded_at` integer NOT NULL,
	CONSTRAINT "market_research_capture_bridge_nonces_identity" CHECK(length("market_research_capture_bridge_nonces"."id") = 36 and "market_research_capture_bridge_nonces"."id" = lower("market_research_capture_bridge_nonces"."id") and "market_research_capture_bridge_nonces"."id" not glob '*[^0-9a-f-]*' and substr("market_research_capture_bridge_nonces"."id", 15, 1) = '4' and substr("market_research_capture_bridge_nonces"."id", 20, 1) in ('8', '9', 'a', 'b')),
	CONSTRAINT "market_research_capture_bridge_nonces_key" CHECK(length("market_research_capture_bridge_nonces"."bridge_key_id") = 64 and "market_research_capture_bridge_nonces"."bridge_key_id" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_research_capture_bridge_nonces_request" CHECK("market_research_capture_bridge_nonces"."request_method" in ('GET', 'POST') and length("market_research_capture_bridge_nonces"."request_path") between 16 and 512 and substr("market_research_capture_bridge_nonces"."request_path", 1, 1) = '/' and length("market_research_capture_bridge_nonces"."request_body_sha256") = 64 and "market_research_capture_bridge_nonces"."request_body_sha256" not glob '*[^0-9a-f]*' and length("market_research_capture_bridge_nonces"."request_signature_sha256") = 64 and "market_research_capture_bridge_nonces"."request_signature_sha256" not glob '*[^0-9a-f]*'),
	CONSTRAINT "market_research_capture_bridge_nonces_time" CHECK("market_research_capture_bridge_nonces"."received_at" >= 0 and "market_research_capture_bridge_nonces"."recorded_at" = "market_research_capture_bridge_nonces"."received_at" and "market_research_capture_bridge_nonces"."expires_at" between "market_research_capture_bridge_nonces"."received_at" and "market_research_capture_bridge_nonces"."received_at" + 181)
);
--> statement-breakpoint
CREATE INDEX `market_research_capture_bridge_nonces_time_idx` ON `market_research_capture_bridge_nonces` (`received_at`,`id`);--> statement-breakpoint

CREATE TRIGGER market_research_capture_bridge_nonces_path_guard
BEFORE INSERT ON market_research_capture_bridge_nonces
WHEN NOT (
  (NEW.request_method = 'POST' AND NEW.request_path IN (
    '/api/operations/research-captures/bridge/lease',
    '/api/operations/research-captures/bridge/ack'
  ))
  OR (
    NEW.request_method = 'GET'
    AND substr(NEW.request_path, 1, length('/api/operations/research-captures/bridge/submissions/')) = '/api/operations/research-captures/bridge/submissions/'
    AND substr(NEW.request_path, -11) = '/ciphertext'
    AND length(NEW.request_path) = length('/api/operations/research-captures/bridge/submissions/') + 36 + 11
    AND substr(NEW.request_path, length('/api/operations/research-captures/bridge/submissions/') + 15, 1) = '4'
    AND substr(NEW.request_path, length('/api/operations/research-captures/bridge/submissions/') + 20, 1) IN ('8', '9', 'a', 'b')
  )
)
BEGIN
  SELECT RAISE(ABORT, 'private research capture bridge path is not allowlisted');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_bridge_nonces_clock_guard
BEFORE INSERT ON market_research_capture_bridge_nonces
WHEN NEW.received_at < CAST(strftime('%s', 'now') AS INTEGER) - 5
  OR NEW.received_at > CAST(strftime('%s', 'now') AS INTEGER) + 1
BEGIN
  SELECT RAISE(ABORT, 'private research capture bridge nonce requires the trusted current clock');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_bridge_nonces_no_update
BEFORE UPDATE ON market_research_capture_bridge_nonces
BEGIN
  SELECT RAISE(ABORT, 'private research capture bridge nonces are immutable');
END;--> statement-breakpoint

CREATE TRIGGER market_research_capture_bridge_nonces_no_delete
BEFORE DELETE ON market_research_capture_bridge_nonces
BEGIN
  SELECT RAISE(ABORT, 'private research capture bridge nonces are append-only');
END;
