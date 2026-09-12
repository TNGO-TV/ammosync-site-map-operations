# Bounded delta capture client

`delta_capture.py` is ready to call an approved exporter implementing the agreed
page-digest endpoint. It has only been tested with mocks; no live request was
made by this implementation subtask.

Request:

```text
GET EXISTING_EXPORT_ENDPOINT?action=table-digest&table=TABLE&offset=OFFSET
Authorization: Bearer (private environment token)
```

Response:

```json
{"table":"TABLE","offset":0,"nextOffset":1000,"rowCount":1000,"sha256":"64 lowercase hexadecimal characters"}
```

Compute the digest as SHA-256 of UTF-8 `JSON.stringify([table, columns, rows,
nextOffset])`. `columns` and `rows` must exactly equal the existing `table`
response, including SQL-literal strings preserving SQLite storage values and
rowids. Python uses `json.dumps(array, ensure_ascii=False, separators=(',', ':'))`.
The regression suite compares this encoding against actual Node JSON.stringify,
including Unicode, embedded control characters and quoted values.

Exactly 1000 rows means `nextOffset=offset+1000`; fewer rows means null. An empty
terminal page is required when a table has an exact multiple of 1000 rows. The
client validates pagination identities and row counts, and traverses the entire
CURRENT table inventory on both digest scans. It does not reuse obsolete trailing
pages or deleted tables. Only current pages whose digest equals the validated
preserved page are reused; all others are fetched via the original `table`
endpoint and matched to the advertised digest.

The resulting `tables/*.jsonl`, `schema.json`, `objects.json`, object `.bin` and
`.json` files, and `capture-receipt.json` retain the original capture/restore
format. `table_sha256` hashes the original sorted-key ensure_ascii=True canonical
JSONL bytes. The receipt additionally records page-digest inventories, source
receipt identity, reused/fetched counts and added/removed tables.

Objects are copied into separate files, never hard-linked to preserved files.
A prior object is reused only if its current ledger key/hash/size and live
metadata exactly match its old reference/metadata and its locally rehashed bytes
match. Otherwise it is downloaded and verified. Every selected original has
matching metadata before and after copying, and the full reference inventory
must remain identical through completion.

Run only after the coordinator established the actual application pause:

```sh
python3 /tmp/tervory-runtime-import/delta_capture.py \
  /srv/ammosync/private-data/sites-live-20260908T1545Z \
  /ABSOLUTE/NEW/sites-final-delta-capture \
  --workers 4
```

The token is read from `AMMOSYNC_MIGRATION_TOKEN`; never put its value in chat,
the source tree, command arguments or receipt. Transport allows one fixed HTTPS
endpoint and refuses redirects. The client does not deploy the exporter or
request/extend a pause. It requires a pause no longer than 30 minutes, drained
for at least 180 seconds and with at least 120 seconds remaining at every stage.
It enforces a 20,000-request default budget, per-table page limits, response/object
size limits and 90-second HTTP timeouts.

`CAPTURE_VERIFIED` is written only after two identical complete digest scans,
unchanged schema/sequences/primary bookmark, the same pause generation, and all
object checks. Any failure retains an incomplete NEW capture with no completion
receipt. No runtime writer is switched by this client. The coordinator must
restore/verify the final snapshot, rebase into another NEW engine candidate,
then select exactly one writer; a pre-cutover capture alone is insufficient.

Tests: `python3 /tmp/tervory-runtime-import/test_delta_capture.py` (19 mock and
local encoding checks passed). No live exporter availability or real cloud
pause is claimed by these tests.
