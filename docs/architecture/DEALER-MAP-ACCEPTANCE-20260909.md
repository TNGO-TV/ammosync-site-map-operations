# Map and claims acceptance — 9 September 2026

Website owner: AmmoSync Central Command & Website. Production remains v58.
This increment adds acceptance tests and a proposed handover contract only.

## Backend journey verified in isolation

Actual claim, review and owner-profile handlers run against isolated SQLite with
synthetic users and registry records. Actual same-origin/body-limit validation and
location resolution are used. Authentication context and the external registry are
adapters, so these tests do not establish hosted sign-in or browser-session behavior.

Checks: claim submission and idempotent retry; nonowner management denial; independent
representative verification; claimant status excluding private review notes; other
claimant isolation; explicit onboarding confirmation before JOINED; version-conflict
rejection; moved-premise invalidation; cross-origin, oversized, incorrect identity and
unattested submission rejection; anonymous rejection; ten-claim limit with existing
claim retries still allowed. No real claims or onboarding events were created.

## Local browser helper prompt: public acceptance

Use the existing laptop “Test task”; do not create another website implementation.

> Check https://ammosync.co.za/dealer-map using the actual browser controls. Read-only
> acceptance only. Test desktop and narrow/mobile layouts. Select Nevada pilot and
> verify two grey locations and Claim profile links. Select each card, use Show pins,
> zoom out to a grouped count and select it, toggle Mapped only, then try another
> state and a no-results search. Use the explicit demo map for mixed statuses and
> keyboard navigation. Confirm legends, text labels, focus and map attribution are
> readable. Check whether an unchanged minute refresh preserves your chosen view.
> Record route, viewport, exact steps, expected/actual behavior and screenshots for
> failures. Do not edit source, submit a real dealer claim, onboard a location, change
> account settings, install browser tooling or publish. Return findings to the central
> website task. Stop and report missing controls rather than repeating login setup.

## Authenticated browser acceptance still pending

A complete browser journey requires two controlled test users and an isolated fixture
location in a non-production acceptance environment. Do not attest authority over a
real dealer for a test. Exercise claim submission, own status, cross-account denial,
owner review, stale decision reload and separate onboarding. Check sign-in return URL,
logout, back navigation, expired session and public-versus-owner presentation.

Current evidence is automated handler acceptance only. The central VPS task has no
native browser read/click tools; the existing local helper demonstrated them on
FirearmDistributors. No browser findings have been returned for AmmoSync yet.

## Tervory handover

See ../contracts/TERVORY-MAP-HANDOVER-V1.md and its JSON schema. The package is private
and intended for review, not an activated ingestion endpoint. Unreviewed contacts,
property leads, private review notes and location uncertainty remain private. Website
admission and onboarding remain separate owner decisions.

## Validation receipt

- `node --experimental-strip-types --test tests/dealer-map*.test.mjs tests/public-preview.test.mjs`: 26 passed, zero failures.
- JSON Schema draft 2020-12 compiled using isolated Ajv 8.17.1 and ajv-formats 3.0.1:
  seven acceptance checks passed (candidate validity, candidate publication rejection,
  missing review rejection, unknown participation field rejection, reviewed exact pin,
  missing exact-pin approval rejection, out-of-range coordinates rejection).
- `git diff --check`: passed.
- No application runtime, dependency manifest, database migration, auth setting or
  published artifact changed. No rebuild or deployment is needed for this test/docs
  increment. These tests do not complete hosted sign-in or browser acceptance.
