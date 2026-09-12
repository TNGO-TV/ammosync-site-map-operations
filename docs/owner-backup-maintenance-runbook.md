# AmmoSync complete owner-backup maintenance runbook

## Scope

This procedure creates the missing full live-record backup for the exact existing AmmoSync Site and D1 database. It does not create a second Site, change the domain, enable real provider activity, publish the market-analysis engine or alter customer records.

The maintenance exporter is temporary, owner-only and read-only. It must not be deployed while the Site is public.

## Known source and schema boundary

- Site: `AmmoSync Working Model`
- Sites project: `appgprj_6a88d7e0d4888191af5cda84deb2351c`
- Canonical domain: `https://ammosync.co.za`
- Current production deployment: Sites Version 21 from commit `eaadd22c56d29d18ef6d69a732b10b3544d5ece7`
- Historical saved version, not deployed and not selected for post-backup promotion: Sites Version 23 from commit `0e67a5eab7621b82ccdfc61fa85fadfc088374c0`. The post-backup candidate is not predetermined and must be newly saved from the exact reviewed source after the maintenance surface is removed.
- Live pre-upgrade migration head: `0015_v19_shadow_integrity_gates.sql`
- Expected live application tables before V21: 89
- Migration-ledger tables: exported separately when present
- Schema objects: all queryable application and migration-ledger tables, views, indexes and triggers
- Platform exclusions: only inaccessible Cloudflare-reserved and SQLite-internal objects; every exclusion is named and hashed into the catalogue

The current deployment record and the live database viewer agree on this boundary. In the viewer, `exchange_settlement_states` is followed immediately by `exchange_trades`; the five V21 `exchange_trade_*` tables that would sort between them are absent. The ordinary Sites database reader and owner UI stop after the first 50 application tables. A package made only from that reader is not a complete live-record backup.

The existing local baseline copies of `DEPLOYMENT/current-production-deployment.json` and `DEPLOYMENT/site-version-history.json` have lowercase SHA-256 values `5df13e5e0f5904956b4db6d5ff15cb56e807548b076021086f210deef9adaca4` and `d305a65d2491f4483f364aef31a24c273c0739da7e8747eaff6dd1ceec0f144a`. They are hashed local evidence, not signed or provider-attested proof. Refresh and hash checkpoint captures during the private window.

## Preconditions

Do not begin the maintenance window until all of the following are true:

- local owner-backup tests, complete regression suite, lint and production build pass;
- the temporary maintenance branch starts from exact deployed commit `eaadd22c56d29d18ef6d69a732b10b3544d5ece7`;
- the deployable archive contains migrations `0000` through `0015` only, with no `0016`, `0017`, V21 schema snapshot or new migration;
- the existing Site still points to the same project ID and domain;
- the owner is signed in as `zenas.capetown@gmail.com` with the existing active Operations identity;
- no private acceptance tester is using the Site;
- the public Site can be placed into owner-only custom access for the short window.

## Owner-only maintenance sequence

1. Copy `DEPLOYMENT/current-production-deployment.json` and `DEPLOYMENT/site-version-history.json` from the existing owner package into the checkpoint evidence directory. Capture the current access policy and the non-secret value-or-unset state of every environment key that the window may change as `pre-cutover-access-policy.json` and `pre-cutover-environment.json`. For every attachment, record its relative filename, byte length, capture time and lowercase SHA-256 in the outer manifest. These are hashed local evidence copies; do not describe them as signed or provider-attested evidence.
2. Change the exact existing Site from `public` to `custom` with only the owner allowed. Clear every viewer and group allowlist. Verify a signed-out browser cannot enter.
3. Set the temporary environment exactly:

   - `AMMOSYNC_OWNER_BACKUP_EXPORT=ENABLED`
   - `AMMOSYNC_OWNER_BACKUP_EXPECTED_TABLES=89`
   - `AMMOSYNC_OWNER_BACKUP_EXPORT_EXPIRES_AT=<Unix epoch seconds no more than 30 minutes ahead>`
   - `AMMOSYNC_RUNTIME_MODE=DEMO`
   - `AMMOSYNC_PUBLIC_PREVIEW_MODE=ISOLATED_DEMO`
   - `AMMOSYNC_ARIZONA_PILOT_ENABLED=false`

4. Build the temporary owner-backup surface on the migration-free maintenance branch derived from `eaadd22`. Inspect the packaged archive and prove that it contains no migration after `0015`.
5. Save that exact commit as a new Sites version and record the returned version ID, commit and archive hash in the outer owner package manifest. The logical database artifact deliberately does not claim a Sites version or source commit; the outer manifest provides that authoritative deployment mapping.
6. Privately deploy only that saved maintenance version. Do not deploy historical saved Version 23 before the backup, and do not apply or add a migration before the backup.
7. Before entering the confirmation phrase, perform the authentication-header canary. The signed-in owner must receive the owner-backup page, while a signed-out session must receive `404`. A successful owner render proves that both `oai-authenticated-user-id` and `oai-authenticated-user-email` reached the temporary backup surface and that the email passed the code-owned owner check; it does not by itself prove the database Operations membership. If the owner receives `404`, abort without weakening authentication or manually supplying headers.
8. As the signed-in owner, open `https://ammosync.co.za/owner-backup`.
9. Enter the exact confirmation phrase shown on the page and create the backup.
10. Wait for both independent passes and the final database checks. Pass 2 compares independently recomputed chunk proofs and discards each chunk immediately; it must not hold a second database copy. A download must not be offered if any table, page, digest, catalogue or integrity check disagrees.
11. Download both files:

   - `ammosync-d1-complete-records-<timestamp>.json`
   - the matching `.sha256` sidecar

12. Compute SHA-256 locally for the JSON and compare it character-for-character with the sidecar. Open the JSON only with a local tool that will not upload its contents.
13. Confirm the artifact reports:

    - `complete: true`;
    - 89 application tables;
    - every discovered migration-ledger table;
    - matching first-pass backup and second-pass chunk proofs;
    - `quickCheck: ok`;
    - `foreignKeys: ok`;
    - a non-empty global backup hash and exact-file SHA-256.
    - `source` contains exactly these four fields and values, with no missing, additional or changed field:
      - `binding: "DB"`;
      - `exporterBuildId: "ammosync-v19-pre-upgrade-owner-backup-20260901-a"`;
      - `schemaBoundary: "V19_PRE_V21_89"`;
      - `sitesProjectId: "appgprj_6a88d7e0d4888191af5cda84deb2351c"`.

14. Copy the verified JSON and sidecar into the owner package with the source archive, maintenance build, Git bundle, hashed deployment/access/environment evidence and a draft restore procedure. Recalculate the outer manifest and package checksum. Record `recordCaptureStatus: "VERIFIED_LOGICAL_EXPORT"`, `restoreReadiness: "NOT_PROVEN"` and `restoreDrillStatus: "NOT_RUN"`.
15. Remove all three backup-only values: `AMMOSYNC_OWNER_BACKUP_EXPORT`, `AMMOSYNC_OWNER_BACKUP_EXPECTED_TABLES` and `AMMOSYNC_OWNER_BACKUP_EXPORT_EXPIRES_AT`. For an abort, restore the exact pre-window value-or-unset state of `AMMOSYNC_RUNTIME_MODE`, `AMMOSYNC_PUBLIC_PREVIEW_MODE` and `AMMOSYNC_ARIZONA_PILOT_ENABLED`. For a successful transition, apply only the separately recorded private-acceptance environment. Hash the resulting environment evidence and verify that no backup-only key remains.
16. Remove the temporary route and page, rerun validation, and save a new clean V21 Sites version from that reviewed source. Version 23 remains historical and must not be deployed merely because it already exists. Record the new candidate's version ID, deployment ID, source commit and archive SHA-256 only after Sites returns them.
17. Privately deploy only that newly reviewed candidate. Only then may migrations `0016` and `0017` be applied. Confirm 94 application tables, all five V21 tables, and `404` from both backup paths even for the owner before adding testers.
18. Only after the complete backup, upgrade evidence and endpoint-removal evidence are archived may the private full-circle acceptance configuration and tester allowlist be applied.

## Fail-closed rules

Abort without releasing a file if any of these occurs:

- the Site is public or any non-owner viewer/group remains allowed;
- the maintenance expiry is missing, expired or more than 30 minutes ahead;
- the runtime is not exact Demo, the public-preview isolation flag is absent, or the Arizona pilot flag is not exact `false`;
- the authenticated platform ID is absent, the email is not the exact code-owned owner address, or that address does not match an active Operations record;
- the maintenance archive contains `0016`, `0017` or any migration after `0015`;
- the live application-table count is not exactly 89 before the V21 deployment;
- the catalogue changes during any chunk;
- a row page is short, duplicated, out of order or over a configured limit;
- a table count changes during a page;
- the two complete passes differ;
- any of the four exact artifact source fields differs;
- SQLite quick check or foreign-key check fails;
- a required evidence attachment is absent from the hashed outer manifest;
- a response exceeds the bounded size or D1 query budget.

The browser export also stops before release if either the aggregate database exceeds 100,000 rows or the canonical artifact exceeds 64 MiB. If either limit is reached, stop without weakening the browser limit. A native D1 export requires a separate, reviewed procedure with exact database targeting, credential handling, checksum verification and restore rehearsal before it may be treated as the replacement backup.

The exporter uses only `SELECT` and read-only `PRAGMA` statements. It never calls D1 `run()` or `batch()`, never updates identity activity, never writes an audit event, never logs record values and never stores the backup in local or session storage.

## Partial failure and recovery branches

- Before a verified JSON/sidecar pair exists: no backup exists. Keep the Site owner-only, remove every backup-only environment value, restore the recorded pre-window environment and redeploy the last known clean production source. If any rollback step fails, leave access owner-only.
- After the JSON and sidecar verify but before the outer package and manifest verify: preserve the loose files, mark packaging incomplete and do not upgrade.
- If the checksum, source fields, catalogue, table count, evidence attachment or manifest disagrees: reject the package and repeat from a fresh expiring window.
- If failure occurs before migrations `0016` and `0017`: remove the maintenance surface and return privately to the recorded clean pre-upgrade deployment.
- If either migration may have started: do not deploy the V19 maintenance build over the changed schema, delete tables, edit migration rows or claim an in-place rollback. Keep the Site owner-only, preserve all evidence and choose a reviewed forward repair or separately approved restore procedure.
- If endpoint removal, environment cleanup, access-policy verification or the V21 deployment fails: keep the Site owner-only and do not add testers or reopen public access.
- If private acceptance is abandoned: keep the verified package, remove all temporary gates and surfaces, restore the recorded intended access/environment state and document the decision before any later reopening.

A complete logical export proves capture and integrity, not restoration. Restore readiness remains `NOT_PROVEN` until a reviewed importer restores the artifact into an isolated disposable environment and reproduces the schema, 89 application tables, migration ledgers, row counts, table hashes, `quick_check`, foreign-key checks and an application smoke test. Attach and hash that drill evidence before changing restore readiness to proven.
