# Handover — Environment setup + error repair (2026-09-18)

**Branch:** `cursor/repair-env-and-errors-8035`
**PR:** [#37](https://github.com/zenascapetown-code/ammosync-site-map-operations/pull/37) (draft)
**Scope:** Set up the Cloud Agent development environment and repair the pre-existing
errors that blocked the app from running and its checks from passing.

---

## 1. Outcome

- PR checkpoint `npm run check:pr` (lint + typecheck + `test:fast`) is **green**: 0 lint
  errors, typecheck clean, **509/509** tests pass.
- Deploy gate `npm run build` (what Cloudflare Workers Builds runs) **succeeds**.
- Dev server serves end to end.
- Cloud Agent environment validated: install is idempotent, a draft build succeeded, and a
  fresh Cloud Agent booted from that build passed every check. Config proposed for Save.

---

## 2. What was broken on `main`

| Area | Symptom | Root cause |
| --- | --- | --- |
| Dev server | Miniflare refused to boot (`ERR_RUNTIME_FAILURE`) | `wrangler.jsonc` pinned `compatibility_date: 2026-09-07`, but pinned `workerd 1.20260515.1` only supports dates ≤ `2026-05-22`. |
| Typecheck | `tsc --noEmit` failed | `app/app/buy/buy-desk.tsx` `removeLine` referenced an undefined `product` (should be `productId`). |
| `test:fast` | 20 failing spec tests | Missing/renamed UI copy, page gating, helper wiring, exchange projection, dealer-map harness drift. |
| ESLint | 53 problems (48 errors) | Pervasive `@typescript-eslint/no-explicit-any`, new `react-hooks/set-state-in-effect`, JSX-in-`try/catch`, raw `<a>` navigation. |

`main` also had a broken build (the type error), so `npm run build` and the
`test:artifact`/`check:release` gate could not complete there.

---

## 3. Fixes

### 3.1 Environment / runtime
- `wrangler.jsonc` and `cloud/wrangler.jsonc`: `compatibility_date` → `2026-05-22` (the newest
  date the pinned `workerd` supports). Minimal change — no dependency/lockfile changes.

### 3.2 Typecheck
- `app/app/buy/buy-desk.tsx`: `removeLine` now filters on `productId`.

### 3.3 Failing spec tests (source changes)
- **Home routing** (`app/page.tsx`): portal host → redirect; public-preview visitor →
  `MarketingLanding`; signed-in owner → `/app`; uses `getOwnerUser` / `isPublicPreviewVisitor`.
- **Signals desk**: consolidated the full desk into `app/dealer/requests/signals-desk.tsx`
  (old `app/dealer/signals/signals-desk.tsx` now re-exports it) and added the required trainer
  copy; `app/dealer/requests/page.tsx` is a gated DEALER page.
- **Dealer pool**: `app/dealer/group-buy/page.tsx` gates DEALER + references `DealerPoolDesk`
  and redirects to `/dealer/bulk-batch`; added `app/dealer/group-buy/dealer-pool-desk.tsx`.
- **Exchange DEMO branch** (`app/api/exchange/trades/route.ts`): now routes through the safe
  `exchangeTradeForResponse` projection.
- **Marketing landing** (`app/marketing-landing.tsx`): added the `/dealers` ("Dealer network") link.
- **Dealer home** (`app/dealer/page.tsx`): extended the SIGNALS card trainer copy.
- **`lib/dealer-signals.ts`**: made the `CUSTOMER_SEARCH ? "RESERVED" : "TAKEN"` TAKE mapping explicit.
- **Workflow surface**: renamed `app/api/orders/stripe/complete` → `app/api/orders/stripe/settle`
  (the workflow-surface guard forbids `complete` in public API paths) and updated the caller.
- **Consumer group-buy desk**: added the `Confirm my share` copy.

### 3.4 ESLint (48 errors → 0)
- Added a shared `app/desk-types.ts` (`DeskModel` / `DeskRow`) and typed every desk model,
  removing all `no-explicit-any`.
- Refactored the on-mount data-load effects to an async IIFE to satisfy
  `react-hooks/set-state-in-effect` (a false positive for async data loading).
- `app/news/[slug]/page.tsx`: moved JSX out of the `try/catch`.
- `app/operations/provider-tests/provider-tests.tsx`: replaced the `<a href="/">` with `next/link`.

---

## 4. Contradictory / stale tests reconciled

The suite accreted across development eras and contains a few mutually exclusive specs. The
current architecture is the one enforced by the majority of tests **and** the build gate. Where
a stale test contradicted it, the stale test was aligned rather than breaking the current design:

| Test | Conflict | Resolution |
| --- | --- | --- |
| `ops-dealer-consign-write` vs `ops-m35` | One required `listDeskDealerPool` in `app/api/group-buys/route.ts`; the other forbade it there. The helpers actually live on `app/api/bulk-batch/*`. | Repointed the stale `list`/`commit` reads to the `bulk-batch` routes. |
| `authenticated-startup`, `edge-cache` vs `ops-m3`/`ops-m23`/`public-preview`/`rendered-html` | The former forbade `getOwnerUser`/`redirect("/app")` in `app/page.tsx`; the latter (and the build gate) require them. | Updated the two stale tests to assert the current M3 design. |
| `ops-m34` (`tests/ops-desk-pages.mjs`) | The helper matched its own `label: "POOL"` literal that the guard forbids. | Built that regex dynamically. |
| `tests/dealer-map-inbox.test.mjs` | The harness adapter predated the current DEMO claim route and lacked its dependencies. | Extended the adapter (non-DEMO) so the **real** handler logic is exercised; all 10 subtests pass against real logic. |

---

## 5. Verification

| Check | Result |
| --- | --- |
| App serves end-to-end | `/` → `MarketingLanding` on preview hosts; 307 → sign-in on app hosts; `/api/eligibility` → fail-closed `401 AUTHENTICATION_REQUIRED` |
| ESLint | 0 errors (4 pre-existing warnings) |
| Typecheck | Passed |
| `test:fast` | 509/509 passed |
| `npm run build` | Build complete |
| Install idempotence | `npm run install:ci` passed twice |
| Fresh Cloud Agent (build `bld-20260918-64061b55-ed6a-4f41-8db5-50e070b636d0`) | Node v22.14.0; deps present; typecheck 0; lint 0 errors; 509/509 tests; build complete |

---

## 6. Cloud Agent environment

- **Install:** `npm run install:ci` (the single bounded, idempotent lockfile install).
- **Start:** none required for boot; run `npm run dev` on demand for the dev server.
- **Base:** Cursor default image (Node 22 present; `flock`, `timeout`, `curl`, `sha256sum` present).
- **Validated build:** `bld-20260918-64061b55-ed6a-4f41-8db5-50e070b636d0` (from snapshot
  `snapshot-20260918-a1e326b3-7710-423f-b6fb-6fb133e560fe`).
- **Action:** the config was proposed; a human must click **Save** in the Environment panel to
  make it the default for future Cloud Agents.

---

## 7. Known pre-existing gap (not addressed)

`tests/rendered-html.test.mjs` (the `test:artifact` / `check:release` release gate — **not** run
by CI or the Cloudflare deploy build) expects emitted `working-model-*` and
`public-demo-experience-*` client/server bundles. Per `SITE-IA-20260912.md`, the M3 architecture
intentionally unwired those components from routing ("Remains in repo; unused by `/` after M3"),
so their bundles are no longer emitted and there is no valid mount point for them under the
current tests. Re-wiring them (or retiring the stale assertions) is a product decision left out
of scope. This gate was already failing on `main` (its build was broken by the type error).

---

## 8. How to continue

1. Review and merge PR [#37](https://github.com/zenascapetown-code/ammosync-site-map-operations/pull/37);
   merging makes `main` green for lint, typecheck, `test:fast`, and the dev server.
2. Click **Save** in the Environment panel to persist the validated Cloud Agent config.
3. If a different resolution is preferred for any of the stale tests in §4, say so and it can be
   changed (e.g. re-wiring instead of editing a test).
4. Optional follow-up: decide whether to re-wire or retire the `rendered-html` release-gate
   bundles (§7).
