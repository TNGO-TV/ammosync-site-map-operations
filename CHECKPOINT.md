# CHECKPOINT — AmmoSync central node (2026-09-19)

Paste this file into a new thread.

Repo: `zenascapetown-code/ammosync-site-map-operations`

## Status
**Architecture + plug-ready stubs.** Not a vendor finish.
**UI shell only** for the ops status surface. Do not enable PRODUCTION real-money capture from this pack.

AmmoSync is the **central node**. Connection contracts, map hooks, and a live-graph
pipeline sit here so Stripe, Delivery, Tervory (Base / Tiger / Market Lab), and
Dealers plug in as each completes.

PR #42 (vocab + links cleanup) is already on `main`. This pack does not rewrite
that Flare/Rescue copy.

## Vocabulary lock — Jonathan 2026-09-19
Flare = client or dealer looking for product (demand sent out).
Rescue = when someone takes it or supplies to fulfill.

- Clerk lanes stay: `CUSTOMER_SEARCH` / `DEALER_OFFER` / `DEALER_NEED` / `CONSUMER_ORDER`.
- Display names: Customer Flare · Listed for shops · Shop Flare · Sold from our vault.
- Client action: **Release a Flare**. Dealer need: **Send a Flare**. Board button: **Rescue**.
- TAKE mapping unchanged: CUSTOMER_SEARCH → `RESERVED`; other open rows → `TAKEN`.
- Signals is the dealer board those rows live on. Customers never see it.
- Payouts (`/dealer/payouts`) is the accrued ledger after a customer-Flare Rescue.
  Do not brand a live **Pay the shop** product rail. Payment to you is not live.
- Nearest-shop routing is not live.
- Uniform name: **Bulk Batch** (`/dealer/bulk-batch`) — never dealer-pool.
- Who pays: Customer pays AmmoSync only. Four Peaks = warehouse (FP-*). Shop never checkout. Customers never see `/dealer`.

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
- Desks stay dealer-portal-only: Signals, Rescue a Flare, Bulk Batch (`/dealer/bulk-batch`).
- Graph series use audience `dealer`. `seriesForAudience(..., "client")` never includes them.
- Do not: mix onto `/app`. Customer pays AmmoSync only. Shop never checkout.
- Display names on the dealer board stay Customer Flare / Listed for shops / Shop Flare / Sold from our vault.

## What this pack ships
- Durable connection registry: `lib/central-node/` (code-owned catalog + optional D1 `central_node_connection_health`).
- Typed adapter stubs that return honest empty/sandbox payloads.
- Live graph feed pipeline (`normalizeAdapterSeries` / `seriesForAudience`).
- Map hooks: FP-* display vs dealer map (dealer portal only).
- Owner surface: `/operations/central-node` + `GET /api/operations/central-node`.
- Localhost-only preview: `/dev/central-node-shell`.
- Tests: `tests/central-node-*.test.mjs`.

## What already landed (do not rewrite)
- **Client shell** (PR #38): `clients.ammosync.com` → `/app`.
- **Dealer + operations dashboard shells** (PR #39): `dealers.ammosync.com` → `/dealer`; `operations.ammosync.com` → `/operations`.
- **Vocab + links cleanup** (PR #42 / cleanup pack): one Flare/Rescue vocabulary, working shell links, hard client/dealer split.
- Existing desks stay: `/dealer/signals`, `/dealer/buy`, `/dealer/consign`,
  `/dealer/bulk-batch`, `/dealer/payouts`, `/dealer/pos`, `/dealer/tiers`,
  `/dealer-map`, `/dealer-map/claim`, `/operations/feeds`,
  `/operations/provider-tests`, `/operations/research-capture`.

## Hard rules still true
- Client and dealer portals never mix.
- No secrets in repo.
- PRODUCTION capture stays off.
- Dealers never on the customer-facing site. Customers never see `/dealer`
  or dealer sell signals.
- Quick actions must not authorize, capture, dispatch, or publish.
- Payment to you is not live.
- No Custom Nation. No Tervory engines in this pack.
- Coming Soon stays on.

## Remaining sandbox-wire gaps
Jonathan named this pack as central-node / Stripe / Delivery / Tervory feed
pipelines. The next **live/sandbox function wiring** still waits on real
adapter attach — stubs here are empty/sandbox only.

Parked for later attach (not a vendor finish in this PR):
1. Payment-provider sandbox (Stripe test / PaymentCo sandbox) for Deposit Ammo,
   trade-offer funds, and dealer Request payout. Keep PRODUCTION captures blocked.
2. Delivery / warehouse sandbox for Request Release (Request Delivery already
   has the Deliver desk; freight dispatch is not live from the shell).
3. Identity-provider sandbox for the client verification badge.
4. Signal-response from the dealer *shell* (Rescue already works on
   `/dealer/signals`; the shell only links there).
5. Provider-test / feed refresh POSTs from the operations shell (desks exist;
   this pack only links to them).
6. Tervory / Custom Nation / Market Lab engines stay off this Worker until
   each reserved slot attaches.

## Test
Owner: `/operations/central-node` shows six connections, empty/sandbox graphs, FP-* hubs, three Tervory slots.
`GET /api/operations/central-node` is operations-gated.
Client portal must not show dealer sell. Dealer map stays on the dealer portal.
Run `node --experimental-strip-types --test tests/central-node-contracts.test.mjs tests/central-node-status.test.mjs tests/central-node-surface.test.mjs`.

Sign in on `clients.ammosync.com` or `/app`.
Walk Dashboard → Place order → Vault → Group Buy → Trade → Deliver.
Release a Flare on an empty-hub SKU. Confirm no `/dealer` link in client chrome.
Click Deposit Ammo and Request Release. Each must fail closed. No money movement.
Sign in on `dealers.ammosync.com` or `/dealer`.
Walk Dashboard → Signals → Dealer Buy → Bulk Batch → Payouts → Tiers.
Confirm lanes read Customer Flare / Listed for shops / Shop Flare / Sold from our vault.
Rescue on Signals. Confirm Payouts is the ledger, not a Pay the shop storefront.
Local layout previews stay localhost-only: `/dev/dashboard-shell`,
`/dev/dealer-dashboard-shell`, `/dev/operations-dashboard-shell`,
`/dev/central-node-shell`.
