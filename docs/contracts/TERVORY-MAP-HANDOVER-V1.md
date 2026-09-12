# Reviewed Tervory-to-map handover, version 1

Status: proposed interchange contract prepared by the sole website owner on
9 September 2026. No engine exporter, upload endpoint or automatic publication is
activated by this document. Tervory owns research and review; central owns website
admission, participation, claims, storage migrations and release.

## Deliverable requested from the existing Tervory task

Produce a private JSON package matching tervory-map-handover-v1.schema.json and a
summary of records by review status, field and state. Use completed Arizona evidence;
do not restart search or convert all 295 candidate-bearing groups into verified
facts. Preserve follow-up cases. No account credentials, raw page bodies, personal
contacts, property-use labels or review notes belong in a public directory response.

A package identifies its source snapshot and export time. Each record identifies the
exact licence and complete legal/premise identity. Licence renewal or premise/legal
identity changes must be resolved against the current authoritative registry before
admission, not fuzzily merged. Preserve multiple licences at one location; different
branches do not share approval automatically.

Each proposed website or coordinate field carries its own review, source URL,
retained evidence hash and acquisition time. Dates must be real; missing evidence
must be reported rather than invented. A search snippet or plausible domain is a
candidate, not a verified business/location. LOCATION_REVIEW_REQUIRED contacts remain
private. A confirmed address alone does not establish coordinates. Never geocode a
residential premise and expose an exact pin merely because it is in ATF data.

The first contract supports website and coordinates only, because those are the
current public-map fields. Telephone and email research stays with Tervory until a
separate website product decision defines its permitted public projection.

## Review and publication are separate

- CANDIDATE, LOCATION_REVIEW_REQUIRED and REJECTED must have publicEligible=false.
- VERIFIED requires reviewer identity, reviewedAt, exact-location confirmation and
  a reason. publicEligible means the field may be proposed for publication; it is
  not an instruction to publish and does not establish the truth of a supplied claim.
- expiresAt is an explicit review deadline. The receiver must not use expired fields.
- For exact ADDRESS coordinates, the reviewer must affirm exactPinApproved. AREA
  precision must remain visibly labelled and never be presented as a street address.
- Source pages and hashes remain private and must resolve to evidence retained by
  Tervory. Do not fetch an arbitrary supplied URL in the importer. Evidence provenance
  is checked from the authorized private package and existing retained artifacts.
- No record contains JOINED, claimant credentials or owner-profile version. Tervory
  cannot grant participation. Central's existing audited owner review controls green.

## Receiver acceptance sequence

1. Enforce the JSON schema, 100-record and 256 KiB limits, authorized sender/source,
   real UTC dates, no future observations/reviews, observedAt <= reviewedAt <= exportedAt,
   and expiresAt > reviewedAt. Reject unknown fields rather than publicly echoing them.
2. Require the named snapshot to match the current registry for that state; re-resolve
   each exact licence and compare normalized legal name, street, city, state and ZIP.
   A mismatch holds the record for review. Do not replace the current registry.
3. Reject duplicate (licenceId, field) entries within a package. Use batchId plus the
   original package hash for idempotency; same ID/different hash is a conflict.
4. Retain all field review outcomes privately. Only VERIFIED, unexpired,
   locationConfirmed=true and publicEligible=true fields reach the owner preview.
   Unsafe URLs, embedded credentials and non-HTTPS website URLs are rejected.
5. Show the proposed difference from current website data. Existing owner decisions,
   including pin removal, win; never restore a seed or overwrite an owner profile
   implicitly. Resolve an expected-version conflict before any commit.
6. Apply an explicitly reviewed selection in one audited site-owned transaction.
   Recheck current location identity immediately before saving. No cross-engine write.
7. Verify the explicit public allowlist, including absence of reviewer identity,
   notes, street/ZIP, raw evidence and private statuses. All new locations remain
   UNJOINED unless the separate onboarding workflow confirms joining.

## Staging and reversal

The initial receiver is a private review proposal, not a public API. Both parties
must implement and test the contract before activation. Schema validity alone is
not permission, source authentication, evidence verification or publication approval.
Keep the original package and acceptance/rejection receipt immutable. Roll back a
published field through a new owner audit event, preserving history and claims.
Do not alter Tervory's authoritative registry or its research evidence on rollback.

## Acceptance cases

Test candidate/private exclusion; forged verification metadata from an unauthorized
sender; missing or changed evidence hashes; wrong snapshot/location; stale dates;
duplicate batches and conflicting batch hashes; mixed field-review outcomes; exact
residential-pin rejection without explicit approval; saved pin removal precedence;
concurrent owner edits; and zero automatic participation changes.

Website implementation is not yet complete for this proposed interchange. The
current two Nevada pilot pins and all website participation records remain unchanged.

## Receiver progress — 9 September 2026

An offline private preflight implementation is now available; see
[HANDOVER-PREFLIGHT.md](HANDOVER-PREFLIGHT.md). It checks structure, trusted package
hash, current context, evidence and review eligibility. No web import, production
writer or automatic publication has been activated. Real reviewed input acceptance
and the owner commit workflow remain outstanding.
