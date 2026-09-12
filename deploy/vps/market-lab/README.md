# Market Lab and Tiger runtime preparation

This package prepares separate working copies and commissions the real Market
Lab collector after verification. The adoption tools themselves perform no
network access or processing. The production startup guard, observer and exact
activation requirements are documented in [PRODUCTION.md](PRODUCTION.md).

`adopt-completed-batch.py` combines a verified completed Drive batch with retained
pricing history into a new staging directory. It preserves source/runtime replay
identity, refuses conflicting records and active work, verifies typed rows and
raw evidence, and records the only permitted attempt-ID remapping. Both inputs
remain untouched. It does not treat combined records as independent evidence.

Run directly on the VPS, as the final data-owning user:

```sh
/usr/local/bin/node adopt-market-lab.mjs /absolute/market-lab-release /absolute/preserved/pricing /absolute/new/market-lab-data
MARKET_LAB_REPO=/absolute/market-lab-release MARKET_LAB_DATA=/absolute/new/market-lab-data /usr/local/bin/node market-lab-observer.mjs
```

The helper pins the verified original database hash, copies every evidence file,
reconstructs the original marker from the saved source receipt, verifies its
request hash, and changes only the new copy's operational config hash. Existing
source/rights receipts, observations and historical paths remain unchanged.
The reconstructed config uses staging mode and a deliberately absent private
Google identity directory. Running the real `serve` command fails closed in that
mode. Do not change it to service or enable collection without validating the
renewable reader and coordinating the source/writer handoff.

`market-lab-observer.mjs` uses existing `readCloudStatus`, opening SQLite read-only.
It binds only IPv4 loopback (default 8792), provides aggregate health without
private source text, rejects mutations, and does not run an engine tick.
`GET /health` returns 200 when this observer and database are working.
In staging, `GET /ready` returns 503 and collection flags remain false. In service
mode, the observer verifies the pinned activation, live collector process and
recent database heartbeat. Unsupported files, retained documents and backup gaps
remain visible and keep full readiness at 503 even when collection is operational.

The `.service.disabled` templates are reviewable inputs only. No unit is installed
or enabled. An administrator must substitute the exact release/data/package paths.
The collector template intentionally has no Install section and requires a
separate activation marker; the adopted staging config also refuses `serve`.
The observer template may serve preserved state while that collector remains off.

Offline verification:

```sh
/usr/local/bin/node verify-offline.mjs
```

The verification creates new directories on every run, parses the actual retained
Norma workbook with the existing Python/JavaScript extractor, checks 376 candidates,
then calls the existing projection twice across runtime reopen and requires replay
with zero database-row changes. It tests the original backup/restore interfaces,
all evidence/citation integrity, private health, restart, mutation rejection and
fresh separate Tiger storage. This is an offline retained-evidence/replay check;
it is not a new market observation or a successful live Drive ingestion cycle.
Review `LATEST-VERIFICATION.json` for the exact receipt and generated data paths.

## Tiger

Tiger's fresh data is completely separate from Market Lab and Tervory. The existing
status command creates its schema; there are no preserved production Tiger jobs.
No fake browser module is supplied and no job is submitted.

Once a real source-permitted adapter has been commissioned, its exact invocation is:

```sh
TIGER_REPO=/absolute/tiger-release TIGER_DB=/absolute/tiger-data/tiger.sqlite TIGER_EVIDENCE_ROOT=/absolute/tiger-data/evidence TIGER_PROVIDER_MODULE=/absolute/provider.mjs ./tiger-worker-once.sh
```

The provider exports `async capture(job)` and owns its browser/session lifecycle.
A ready result contains `title`, `renderedText: Buffer`, `screenshot: Buffer`,
`finalUrl`, `capturedAt`, `sourceDate` only when stated, `adapter`,
`adapterVersion`, and `unknownFields`. Non-ready results preserve an explicit gate
and optional expiring session. Human verification requires owner authorization;
a timeout never establishes verification. Read the existing Tiger
`docs/PROVIDER_CONTRACT.md` before integrating. Downstream `market_lab` and
`tervory` envelopes remain independent; no delivery transport exists here.

Market Lab requires renewable impersonated ADC for the existing
`ammosync-market-lab-reader@project-5c062aed-a412-45a8-b8c.iam.gserviceaccount.com`
principal using `drive.readonly`, plus the Google CLI runtime. The VPS migration
has verified these; the exact current status is recorded in its completion
checkpoints. Missing Tiger
capability is its real approved browser adapter and source-permitted access.
Installing these service templates alone does not resolve either missing item.
