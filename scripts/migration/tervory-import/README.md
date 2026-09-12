# Sites-to-Tervory candidate import

This standalone migration helper creates one NEW Linux-engine storage candidate
from a sealed Sites SQLite snapshot and its verified object capture. It uses the
reviewed engine Linux adapters; it performs no processing, service changes or
network access. Keep `import.py` and `adapter.mjs` together.

Example on the VPS (destination must not exist):

```sh
python3 /tmp/tervory-runtime-import/import.py \
  --source-db /srv/ammosync/private-data/sites-live-restore-20260908T1545Z/live.sqlite \
  --capture-dir /srv/ammosync/private-data/sites-live-20260908T1545Z \
  --destination /ABSOLUTE/NEW/tervory-candidate \
  --engine-release /srv/ammosync/workspaces/tervory-learning-pilot \
  --expected-source-sha256 c9b6d70406af7225cda9fc7be6b51f498c85dd42ef17690ab75fb2e7ae1f4a19
```

Run tests with `python3 /tmp/tervory-runtime-import/test_import.py`.

The current cloud export has 18 Tervory tables: 17 shared ledger tables plus the
cloud dispatch heartbeat. All 17 shared ledger tables are imported preserving
explicit rowids, SQLite value types, values, source/job IDs, timestamps, statuses,
cursors, attempts, leases and `sqlite_sequence` values. The cloud heartbeat is
preserved with its SQL schema and typed rows in `import-receipt.json`, separate
from the new worker's liveness. The eight current engine-only research/document/
FFL tables are initialized empty; no fact or derived research is fabricated.

The source connection uses SQLite `mode=ro&immutable=1`. Source snapshots with
WAL/journal sidecars are rejected. The importer hashes the source before and
after, checks whole-source SQLite integrity/foreign keys, copies into exclusively
reserved NEW storage with only destination triggers temporarily suspended,
restores exact engine triggers before commit, and compares every imported table
using a typed-value SHA-256 covering column names, rowids and all values.
No ingestion function is called. FAILED and SUCCEEDED jobs remain unchanged.

Original keys are looked up in the captured `objects.json`. Captured filenames
are SHA-256(key) plus `.bin`/`.json`. Byte size, SHA-256 and metadata are checked,
then the existing append-only LinuxObjectStore adapter writes its `.object`
container. Downloads are re-read through that adapter and verified. Provider
ETag/upload/version metadata is retained in the receipt; HTTP/custom metadata
is retained by the object adapter. Non-Tervory research-console evidence remains
in its preserved source and is not imported into this separate Tervory engine.

The actual intended runtime root receives `storage.json` only after all checks
and a successful open/close through the real engine runtime. Failed candidates
are retained under `.import-pending` for diagnosis; do not run that child as a
service. Current storage and source preservation are never overwritten.

A later cloud-delta snapshot is imported by giving the same command NEW source,
capture and destination paths. It is a replacement candidate, not an in-place
merge. The cutover coordinator must establish a drained cloud-writer pause,
obtain a consistent final snapshot and complete object capture, import that
snapshot, verify newer records, stop competing processors, then publish the
single chosen authoritative runtime. This helper cannot itself prove the cloud
has stopped writing or reconcile a runtime that already accepted live writes.

Unfamiliar cloud Tervory tables, missing baseline tables, unreviewed schema
differences and generated/hidden columns fail closed. Future supported engine
tables are imported if both source and reviewed release have matching columns.
The only allowed schema differences are cloud's explicit NOT NULL on the two
durable-worker TEXT primary keys. The source snapshot must contain a complete
ledger, and the capture must contain all original objects that ledger references.

Import receipts are private data and must not be committed to Git. This helper
does not install credentials, enable services, change public Site routing, or
make its candidates authoritative.
