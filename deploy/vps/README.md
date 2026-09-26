# Real VPS runtime — 8 September 2026

This note records the 8 September 2026 runtime on the ZA box (`dev.ammosync.co.za`). That box is Tervory's. It is not AmmoSync HQ. Current company and compute home: [`docs/COMPANY.md`](../../docs/COMPANY.md).

Implemented directly on `dev.ammosync.co.za` as `ammosync`. The persistent runtime
root is `/srv/ammosync/runtime/migration-20260908`. No SSH setup or completed
preservation transfer was repeated. See the authoritative completion receipt at
`/srv/ammosync/checkpoints/AMMOSYNC-VPS-RUNTIME-20260908.json` and its Markdown companion.

## Running now

- `ammosync-tervory-standby-api.service`: the real Tervory engine, loopback
  `127.0.0.1:8808`, bearer authenticated, rejects all mutation requests. Uses
  `tervory-candidate`, containing the adopted verified cloud snapshot.
- `ammosync-market-lab-observer.service`: read-only private state observer at
  `127.0.0.1:8792`; `/health` 200, `/ready` 503 until the collector is commissioned.
  Uses Market Lab's existing state-reading interface and the private Node 24 runtime.

Both are enabled user services; the existing user manager has Linger=yes.
The existing system fixture API/worker on port 8788 remain separate and untouched.
The acceptance API/worker are stopped and disabled after testing. The installed
production Tervory worker, Market Lab collector and Tiger worker remain inactive
behind absent activation conditions. Their condition refusals were tested.

## Real-source acceptance

The importer in `scripts/migration/tervory-import/` creates a NEW engine storage
directory; it does not initialize over a preserved or existing candidate ledger.
It verified 17 shared ledger tables, 379,217 typed rows/rowids, sequences, engine
triggers, foreign keys, integrity and both original ATF files. The two previously
completed jobs retain their identities, accounting, cursors and attempt counts.
Cloud heartbeat data is retained as provenance, not represented as a VPS heartbeat.

`verify-tervory.mjs` ran one preserved Nevada source through the real HTTP API and
independent supervised worker in `tervory-validation`. The upload API was stopped
before processing. SIGKILL after 100 committed records forced automatic supervisor
recovery and normal 90-second lease expiry. The job finished with 859 accepted,
zero rejected and zero warnings. Re-upload returned the same job with no duplicate
observations. Original-download SHA, health/auth/write-fence checks, backup integrity
and serving the completed job from a NEW restored rollback ledger all passed.
This acceptance ledger is isolated from both fixtures and the production candidate.

Market Lab replayed the retained real XLSX through its parser and existing
projection: 376 candidates, the same prior projection, no added observations.
All 1,138 observations / 386 current observations and 29 preserved DB/evidence
files were retained. Its offline backup, restored-data observer and process
restart passed. This is not a new Drive collection cycle. Existing pricing and
extraction diagnostics remain; they were not cleared to manufacture readiness.
Tiger's separate initialized working store has zero jobs and no invented provider.

## Required connection and access

There is no verified Sites-compatible HTTPS origin or private tunnel binding to
the VPS. `dev.ammosync.co.za` is a local hosts-file alias; public DNS points through
`ammosync.co.za` to Cloudflare, and HTTPS probes did not establish a VPS route.
No alternative provider hostname was found. The account also lacks sudo, but
root permission alone does not supply the missing Site connection. A bare-IP
certificate cannot solve it: Cloudflare Workers prohibit direct-IP fetch URLs.
No DNS, public audience, firewall or public listener was changed.

The owner subsequently authorized a NEW dedicated authenticated backend DNS/HTTPS
connection while keeping all existing website DNS, AmmoSync.com and audience
settings unchanged. Authoritative DNS is Domains.co.za, and neither its account
access nor VPS administrator privilege is available to this task.

Required administrator action: apply the prepared
`backend-https/HOSTING-ADMIN-ACTION.md` handoff. It inspects the exact backend label,
adds only a new A record if unused, and installs the pinned Caddy user service with
only low-port binding capability. The proposed origin is
`https://tervory-api.ammosync.co.za`. Authenticated loopback TLS and reload passed;
public certificate issuance and actual website transport remain unverified.
No DNS record, root installation or public listener has been created by this task.

Market Lab separately lacks renewable impersonated Application Default
Credentials for its existing read-only reader. The owner can authenticate from
the existing VPS terminal as `ammosync` using:

```sh
sh /srv/ammosync/runtime/migration-20260908/toolchain/authenticate-market-lab-owner.sh
```

The helper pins the installed SDK; it does not launch collection. Never paste its
credentials into a task. Verify the stored impersonation target, exact Viewer
principal, read-only scope, approved folders and live preflight before collection.
Tiger still requires its engine-development task's real approved browser capture
adapter and downstream delivery implementation. Missing implementation is not an
authentication problem; no fake provider or cross-engine delivery was activated.

## Single-writer handoff still outstanding

The cloud remains authoritative. Do not activate a writer from today's stale
candidate: cloud writes since the 15:59 export have NOT yet been reconciled.
The Site bridge and delta tooling are implemented and built, but not deployed.
`TERVORY_WRITE_AUTHORITY` has three states: default/explicit `CLOUD`, `FROZEN`,
and `VPS`. Any invalid setting fails closed. Every existing Tervory route dispatches
before its legacy D1 operation; VPS transport failure never falls back to D1.
The cloud-worker endpoint refuses both reads and processing outside CLOUD.

After the connection works, perform this ordered handoff:

0. Publish the reviewed bridge/exporter with authority still CLOUD and a new private
   expiring export credential. Configure the dedicated backend origin/server token
   and call export `action=engine-probe` through the actual Site. It requires
   anonymous 401 and authenticated engine health 200 without changing write
   authority. Do not freeze/export or switch writers until this succeeds.
1. Publish the reviewed bridge/exporter with Tervory FROZEN and cloud worker disabled;
   establish the bounded application export pause and drain previously started work.
   Keep FROZEN persistent so expiry of the broad pause cannot reopen a cloud writer.
2. Run `scripts/migration/delta_capture.py PREVIOUS_CAPTURE NEW_DELTA_CAPTURE` using
   a new private expiring migration token. The tool verifies two complete digest
   scans, schema/sequences/bookmark, pause generation and originals; only changed
   pages/objects are downloaded. It rejects an expired or inconsistent capture.
3. Restore and independently verify the delta, then import another NEW engine
   candidate. Inspect all new jobs, terminal states and leases. Never merge with
   the acceptance ledger or replay the two completed production jobs.
4. Verify authenticated Site-to-engine reads and writes, health, restart, rollback
   availability, and the continuing cloud fence. Only then replace the standby API
   configuration with the real API on that final candidate and deliberately activate
   its worker and Site VPS routing. Save exact deployment/candidate/authority receipts.
5. Verify one writer, clean up export secrets and bounded pause, and leave the cloud
   Tervory writer disabled. Check original-download hashes and owner-visible state.

The absent `FINAL_WRITER_CUTOVER_VERIFIED` marker is a guard, not an automation
that proves these checks. Creating it alone is not a valid cutover. The currently
running standby API rejects writes unconditionally even if that marker appears.

Before any VPS production writes, rollback can restore the original cloud route
after stopping/draining candidate processes. After VPS writes, never simply
re-enable the stale cloud database: freeze/drain VPS first and reconcile its newer
rows, jobs and originals into the chosen rollback target. No automatic fallback
or unverified reverse migration is provided. The tested rollback is isolated VPS
backup recovery; an actual production cutover/rollback remains unperformed.

TNGO, business timezones, domains, public access, preserved data, provider backups
and unrelated infrastructure remain outside these runtime changes.
