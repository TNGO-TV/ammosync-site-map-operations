# Private map handover preflight

The central website task now has an offline review tool. It accepts the v1 handover
contract and produces a private JSON report with READY_FOR_OWNER_REVIEW or HOLD for
each proposed field. It performs no network calls, database writes or publication.
This is not an owner web inbox or a completed import/commit workflow.

Run from the website checkout after installing its pinned development dependencies:

```sh
node scripts/dealer-map/review-handover.mjs PACKAGE.json TRUSTED_CONTEXT.json NEW_REPORT.json
```

The original package is bounded to 256 KiB. The output is created exclusively with
0600 permissions; existing reports are never overwritten. Stdout contains aggregate
counts only. A held field omits its proposed value from the report. The report is
private even when every field is eligible.

## Independently supplied context

The operator supplies a separate context JSON (maximum 2 MiB) from trusted current
registry, owner-state and delivery receipts. Do not use context supplied by the
package sender or copied from the package itself. No keys or service credentials
belong in either file.

```json
{
  "authorizedPackageSha256": "SHA256_FROM_THE_TRUSTED_DELIVERY_RECEIPT",
  "capturedAt": "CURRENT_UTC_TIMESTAMP",
  "priorBatches": [],
  "locations": [],
  "evidenceRoot": "/private/retained/evidence",
  "evidenceFiles": []
}
```

This skeleton is documentation, not a usable live context. The first real Arizona
package was subsequently received and independently checked on 9 September 2026;
see the private receipt described below.

- authorizedPackageSha256 binds the exact original bytes to a separately approved
  delivery receipt. Merely calculating the submitted file hash does not establish
  the sender's authority. This local tool does not implement a signed-delivery service.
- capturedAt must be a valid UTC timestamp no more than 15 minutes old. Capture the
  underlying data in a consistent read; do not refresh the timestamp on stale data.
- priorBatches entries are `{batchId, sha256}` from retained acceptance receipts.
  Exact repeats are identified as replay; ID/hash conflicts fail. The tool does not
  maintain a durable receipt ledger, so the caller must supply complete history.
- locations entries contain `{record, snapshotId, sourcePeriod, profile}`. record is
  the current RegistryLocation shape in lib/dealer-map/contracts.ts. profile is the
  current saved owner MapProfile or null. Capture it faithfully: omitting an existing
  owner profile defeats override assessment. No owner state is inferred from a package.
- evidenceFiles entries are `{url, file}`. file resolves inside evidenceRoot; symlink
  escapes are rejected. The CLI reads original bytes (8 MiB maximum per file, 200
  manifest entries) and hashes them itself. A caller-supplied evidence hash list is
  ignored. source URL is attribution, not a destination the tool fetches.

Semantic checks supplement JSON schema: duplicate licence/field entries; exact
current location/snapshot matching; UTC and ordered acquisition/review/export times;
unexpired review; safe HTTPS URLs without embedded credentials; retained source
hash corroboration; and existing owner coordinate decisions. All proposed fields
still need explicit website-owner approval, fresh identity/version checks and an
implemented atomic commit path. The tool cannot turn a dealer green.

## Validation and remaining work

The tests use fictional package/registry fixtures. They cover mixed review states,
expiry, mismatched snapshot/location/evidence, existing owner pin removal, authorization,
replay/conflict, duplicate/unknown fields, coordinate approval, URL safety and actual
CLI file behavior (hashing, tampering, permissions, exclusive output, symlink escape).
The focused map/claims/public-boundary/preflight suite passes 33 tests; TypeScript and
targeted ESLint pass. No application routes or runtime imports reference this tool.
Ajv draft 2020-12 reference: https://ajv.js.org/json-schema.html#draft-2020-12

## Human review packet

```sh
node scripts/dealer-map/create-handover-packet.mjs PACKAGE.json TRUSTED_RECEIVER_REPORT.json NEW_PRIVATE_DIRECTORY
```

Use the original package and the central task's retained report, never a replacement
report supplied by the sender. The formatter checks package hash, batch, field coverage,
values and summary counts; it does not authenticate reports or repeat the preflight.
It creates a new 0700 directory containing two 0600 files:

- `REVIEW.md`: dealer name, license, city/state, before/proposed values, evidence URL,
  review expiry, and a separate held table. Untrusted text is escaped for Markdown.
- `decisions.pending.json`: package/report hashes and one PENDING draft decision per
  eligible field. Held values are excluded. No owner approval is prefilled.

The packet is a historical review aid. Its timestamp is not refreshed. Editing the
draft is not executable authorization: there is no importer, web approval inbox or
atomic apply path yet. Fresh identity, evidence/expiry, owner-version and replay checks
must precede any future publication. The CLI has no database or network operations.

The first private receiver assessment at 2026-09-09T09:50:43.405Z covers 67 Arizona
website proposals: 66 ready for owner review and 1 held; zero coordinates. The package
hash is `552dce3584b8ff1045941f2964392ed66623eea9d1da71513e86ff8d22d8e22b`.
Original receiver artifacts are in
`/srv/ammosync/private-data/ammosync-map-handover-review-20260909`.
No proposals have been published. The website remains on v59 with By state browsing.
