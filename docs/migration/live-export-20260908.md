# Temporary Sites migration exporter

Authorized by NEW-LAPTOP-CONTINUE-20260908.md and the active handover.
Source is the existing AmmoSync Sites project, DB and RESEARCH_EVIDENCE. No
personal Cloudflare database is involved. No schema migration is introduced.

The temporary route requires a random 256-bit owner-held bearer credential and
an absolute expiry; it rejects browser-origin and non-GET requests. Do not put
credentials in URLs, source, logs, or receipts. No public export UI is added.

Before activating a pause, verify local restore tests, production build,
authenticated schema/object access and anonymous rejection. Configure only the
four AMMOSYNC_MIGRATION_* runtime keys. Pause intervals longer than 30 minutes
are rejected; normal request handling resumes automatically at the deadline.
A pause gates ALL dynamic requests and scheduled handlers, including GETs that
can initialize member records. Public dynamic pages temporarily return 503.
Existing provider schedules remain configured; their requests cannot process
batches while the gate is active. No DNS, audience or timezone changes apply.

After the pause deployment succeeds, allow at least three minutes for old
requests to drain. Run capture.py on the VPS with the secret in its process
environment and a NEW private destination. Capture uses primary-first D1
sessions, two identical complete ordered scans, schema/sequence comparison,
and exact referenced R2 bytes plus HTTP/custom metadata. This is a quiesced
application export, not a native transactional D1 snapshot. It assumes there
are no writers bypassing this Site Worker; provider/admin writes must not run
during the interval. Internal sqlite_* and _cf_* schema definitions are excluded;
SQLite sequence values are exported separately. Virtual tables fail closed.

Each table page uses SQLite-produced SQL literals to preserve int64, NUL text,
BLOB, NULL and real values. The SQLite restore creates tables first, inserts
rows before creating triggers (no event replay), restores sequence high-water
marks, and verifies integrity, foreign keys, row counts and object hashes. The
restore refuses an existing destination. Failed or incomplete capture folders
remain evidence and must never be labelled consistent backups.

After verification, remove the temporary runtime keys and redeploy the saved
version to release the pause and disable the exporter. The unchanged v51 saved
version remains the rollback baseline. Keep all restored data isolated; no
writer cutover, runtime initialization or production commissioning is implied.
