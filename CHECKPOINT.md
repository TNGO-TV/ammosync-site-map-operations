# CHECKPOINT — AmmoSync central node (2026-09-19)

Paste this file into a new thread.

Repo: `zenascapetown-code/ammosync-site-map-operations`

## Status
**Architecture + plug-ready stubs.** Not a vendor finish.
**UI shell only** for the ops status surface. Do not enable PRODUCTION real-money capture from this pack.

AmmoSync is the **central node**. Connection contracts, map hooks, and a live-graph
pipeline sit here so Stripe, Delivery, Tervory (Base / Tiger / Market Lab), and
Dealers plug in as each completes.

## Vocabulary lock
Jonathan’s locked clerk vocabulary. Do not invent synonyms on dealer/ops shells.

- Who pays: Customer pays AmmoSync only. Four Peaks = warehouse (FP-*). Shop never checkout. Customers never see `/dealer`.
- Consumer words: Place order / Vault / Group Buy / Release a signal (`CUSTOMER_SEARCH`).
- Signals four lanes only: Customer signal (`CUSTOMER_SEARCH`) · Listed for shops (`DEALER_OFFER`) · Shop request (`DEALER_NEED`) · Sold from our vault (`CONSUMER_ORDER`).
- Buttons: Reserve at this shop → `RESERVED` on `CUSTOMER_SEARCH` only; Claim → `TAKEN` on other rows.
- Dealer rails: Dealer Buy, Bulk Batch (`/dealer/bulk-batch` — never dealer-pool), Consign, Payouts (`/dealer/payouts`).
- Do not train **Flare** / **Rescue** as desk words. Meaning lock only: looking for product vs take/supply.
- Do not brand a live **Pay the shop** product rail. Accrual on Reserve: the lot is ours; the shop is not paid yet; customer still pays AmmoSync only. Panel/nav label is **Payouts**.
- Nearest-shop routing is not live.

## How each connection plugs in

### 1. Stripe — status `sandbox`
- Module: `lib/central-node/adapters.ts` (`createStripeAdapter`) + existing `lib/stripe-sandbox.ts`.
- Attach: implement Checkout on the existing `sk_test_` helper. Keep `stripeProductionCaptureAllowed()` false.
- Graph metric: `checkout_events` (honesty `sandbox`, empty until real test events ingest).
- Do not: add `sk_live_` capture paths, fake DEMO money, or put secrets in the repo.
- PRODUCTION capture stays off.

### 2. Delivery — status `planned`
- Module: delivery adapter + `lib/central-node/map-hooks.ts`.
- Attach: warehouse/carrier sandbox that emits hub-custody → deliver series.
- Hub codes `FP-*` are a **display layer** (Four Peaks Arizona / Wyoming / Florida / Georgia / California). Allocation still runs from `FP-AZ-01`.
- Do not: dispatch a real carrier from this stub. Do not fold hub pins into the dealer map.

### 3. Tervory Base — status `planned`
- Slot: `tervory-base`. HTTPS job-snapshot / handoff: `GET /v1/overview` (and `/v1/health`) through the existing Tervory Site bridge.
- Attach: swap only this adapter when Base is ready. Engines stay on the VPS.
- Do not: invent national DB writes. Do not run the engine on this Worker.

### 4. Tervory Tiger — status `planned`
- Slot: `tervory-tiger`. Same HTTPS handoff contract, **separate adapter**.
- Attach: Tiger without rewriting Base or Market Lab.
- Do not: write the national FFL database from AmmoSync Site.

### 5. Tervory Market Lab — status `planned`
- Slot: `tervory-market-lab`. Same HTTPS handoff contract, **separate adapter**.
- Attach: when ingest is ready, hand snapshots here. Published NEWS briefs already live in `feeds` with `source=TERVORY` reserved.
- Do not: invent live headlines or hub counts on this Worker.

### 6. Dealers — status `sandbox`
- Module: `lib/central-node/dealers.ts`. Audience `dealer`. `customerVisible: false`.
- Desks stay dealer-portal-only: Signals, Reserve at this shop / Claim, Bulk Batch (`/dealer/bulk-batch`).
- Graph series use audience `dealer`. `seriesForAudience(..., "client")` never includes them.
- Do not: mix onto `/app`. Customer pays AmmoSync only. Shop never checkout.

## What this pack ships
- Durable connection registry: `lib/central-node/` (code-owned catalog + optional D1 `central_node_connection_health`).
- Typed adapter stubs that return honest empty/sandbox payloads.
- Live graph feed pipeline (`normalizeAdapterSeries` / `seriesForAudience`).
- Map hooks: FP-* display vs dealer map (dealer portal only).
- Owner surface: `/operations/central-node` + `GET /api/operations/central-node`.
- Tests: `tests/central-node-*.test.mjs`.

## What already landed (do not rewrite)
- **Client shell** (PR #38): `clients.ammosync.com` → `/app`.
- **Dealer + operations dashboard shells**: `dealers.ammosync.com` → `/dealer` (`Dealer shell`); `operations.ammosync.com` → `/operations`.
- Existing desks stay: `/dealer/signals`, `/dealer/buy`, `/dealer/consign`,
  `/dealer/bulk-batch`, `/dealer/payouts`, `/dealer/pos`, `/dealer/tiers`,
  `/dealer-map`, `/dealer-map/claim`, `/operations/feeds`,
  `/operations/provider-tests`, `/operations/research-capture`.

## Hard rules still true
- Client and dealer portals never mix.
- No secrets in repo.
- PRODUCTION capture stays off.
- Quick actions must not authorize, capture, dispatch, or publish.
- Payment to you is not live.
- No Custom Nation. No Tervory engines in this pack.
- Coming Soon stays on.

## Next pack — live/sandbox function wiring
1. Payment-provider sandbox (Stripe test / PaymentCo sandbox). Keep PRODUCTION captures blocked.
2. Delivery / warehouse sandbox for Request Delivery.
3. Attach one Tervory engine snapshot at a time to its reserved slot.
4. Wire dealer desk events into the dealer-only graph series — never onto `/app`.

## Test
Owner: `/operations/central-node` shows six connections, empty/sandbox graphs, FP-* hubs, three Tervory slots.
`GET /api/operations/central-node` is operations-gated.
Client portal must not show dealer sell. Dealer map stays on the dealer portal.
Run `node --experimental-strip-types --test tests/central-node-contracts.test.mjs tests/central-node-status.test.mjs tests/central-node-surface.test.mjs`.
