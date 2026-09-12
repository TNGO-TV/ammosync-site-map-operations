# Owner cloud backup, 11 September 2026

Temporary read-only exporter based on published v59 (3cf798b271a4a7af0fde04a9eb47202e0e1bd638). No schema, product routes, commerce implementation, audience, DNS or VPS services changed.

The existing expiring bearer-authenticated exporter now inventories the entire R2 binding with cursor pagination, streams exact-version objects, retains metadata/checksums, and includes an explicit allowlist of 15 application runtime keys only during the bounded pause. The owner requested credentials in the encrypted transfer. Platform properties and export transport token are excluded.

Use scripts/migration/delta_capture.py --full-bucket against the verified September 8 capture. Every database page is checked twice against the current primary; unchanged saved pages may be reused only after matching fresh digests. The schema, sequences and primary bookmark must stay identical through the R2 capture. Full R2 inventories must match, all referenced bytes must match their database hashes, every downloaded file is hashed, and metadata is checked before/after. No native atomic D1 snapshot is claimed.

Run isolated restore.py and verify_restore.py plus full_bucket.verify_bucket. Include all captured artifacts in an encrypted manifest and verify decrypt/hash integrity. Remove the four AMMOSYNC_MIGRATION_* values and deploy the original v59 after capture, even if capture fails. Pause automatically expires within 30 minutes.

Validation: build/typecheck passed; existing migration Python tests (21) and new full-bucket fault tests (5) passed; exporter auth/typed-cell/restore/version/allowlist tests and artifact checks passed; changed-source lint passed. Broader fast suite passed 55/60 files. All five failures reproduced on exact unchanged v59: dealer-map-handover, v18-schema-drift, v22-market-separation, v23-market-lab-reconciliation, workflow-surface. They are preserved baseline issues, not changes made for backup. No attempt was made to alter that product behavior during data preservation.

R2 API reference: https://developers.cloudflare.com/r2/api/workers/workers-api-reference/
