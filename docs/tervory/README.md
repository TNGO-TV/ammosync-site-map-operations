# Tervory Phases 2–5

Tervory is a private, owner-only FFL registry inside the existing AmmoSync Site. It is an independent implementation boundary with its own routes, services, tables, migration, source-file binding, evidence ledger, tests, and Operations interface.

## Implemented boundary

- Foundations: immutable source evidence, processing jobs and append-only events, durable organization/location/licence identities, and monthly observations.
- ATF ingestion: original files are stored content-addressed under Tervory's prefix in the shared `RESEARCH_EVIDENCE` binding; every nonblank data row receives an accepted, rejected, or duplicate disposition; accepted rows receive a normalized observation.
- Reconciliation: an independently uploaded state file is compared with the same-state selection from the national file by durable licence identity, exact observed licence number, canonical fields, total rows, and FFL-type totals.
- Working registry: `/tervory` exposes six private state registries and a controlled enrichment evidence queue.
- Enrichment states: candidate → verified or rejected; verified → stale. Only verified facts appear as current registry data.

The current target states are Arizona, Nevada, Texas, Georgia, Florida, and California.

## Publication rule

A monthly state snapshot is published only when both sources are fully ingested without rejected or duplicate rows, every accepted source row has one observation, both state record sets are exact, all type totals match, and every database guard agrees. Any exception leaves the reconciliation visible but produces no registry snapshot.

The migration adds database triggers that independently block unclean snapshots, invalid source relationships, evidence mutation/deletion, invalid job/source transitions, and invalid enrichment transitions.

## Uploaded evidence checkpoint

`2026-08-source-register.json` records the exact SHA-256, byte size, record count, type totals, and clean reconciliation result for the supplied August national file and all six supplied August state files. The January Arizona file remains separate historical evidence and is not used as an August control.

The source register is a reproducible implementation checkpoint, not a substitute for preserving and ingesting the original files through Tervory after hosting changes are authorized.

## Operational sequence

After an explicit authorization to migrate and publish:

1. Apply migration `0026` and provision the shared `RESEARCH_EVIDENCE` R2 binding.
2. Open the owner-only `/tervory` route.
3. Preserve the national file and each matching state file as separate source evidence.
4. Run each resumable processing job to completion.
5. Select one ingested national source and one same-month state source.
6. Run reconciliation. Tervory publishes the monthly snapshot only if it is clean.
7. Search the state registry, record evidence-backed enrichment candidates, and separately verify or reject them.

No deployment, production migration, source upload to production, external enrichment service, or access change is part of this source implementation commit.
