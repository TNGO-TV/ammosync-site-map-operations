# CHECKPOINT — Dealer + Ops CX parity (2026-09-19)

Paste this file into a new thread.

Repo: `zenascapetown-code/ammosync-site-map-operations`

## Status
**Dealer `/dealer` and operations `/operations` chrome match the client CX bento.** One milestone. Not merged. Not deployed.
Client portal CX from PR #44 stays intact. Sandbox Stripe + Delivery from PR #43 stay wired. Tervory slots stay **planned**.
Do not enable PRODUCTION real-money capture from this pack.
Do not dispatch a real carrier.

## Quality bar — Jonathan 2026-09-19
Custom Nation’s live UI (WordPress white tiles, uneven photos, scattered news) is the anti-pattern.
Craft reference: [bkfc.com](https://www.bkfc.com/) — uniform frames, one hero, strong hierarchy, titles stay in canvas. **Not a BKFC clone.** AmmoSync stays navy `#12243a` / `#1b3658`.
Dealer and ops use the same disciplined bento as client PR #44: hero + tape + one action rail. No scrapbook grids. No random image sizes. No empty white-tile chrome. No photos on these shells.

## What landed (dealer + ops chrome)
- Same structural language as client: collapsible left nav, 3-second KPI strip, center **hero** desk, right quick actions.
- Dealer hero: Open Flares count + lane donut (Customer Flare / Listed for shops / Shop Flare / Sold from our vault) + Rescue table. Payouts tape under it.
- Ops hero: Portal health + equal connection frames. NEWS tape under it. Not a second pile of white tiles.
- Dealer nav is dealer-only: Dashboard · Signals · Dealer Buy · Bulk Batch · Payouts · Tiers. Secondary: Consign · POS · Dealer map. Never `/app`.
- Dealer 3-second strip: Open Flares · Accrued payouts · honest book badge (`Verified` / shell — not a live KYC rank). Consign is a quiet line, not a fourth KPI.
- Ops nav: Dashboard · Feeds · Provider tests · Research capture · Central node.
- Ops 3-second strip: Feeds health · Provider tests · Portal health. Research queue is a quiet line.
- Desk chrome (`DealerChrome`, operations layout) uses the same sidebar. Desk workflows are not rewritten.
- Local layout previews stay localhost-only: `/dev/dealer-dashboard-shell`, `/dev/operations-dashboard-shell` (placeholder rows, `$0`, embedded — Rescue / refresh / provider-test do not POST). Ops preview shows all six central-node connection frames as equal honest placeholders.
- **ZERO purple.** Navy `#12243a` / `#1b3658`, find-dot red (`--bad: #b42318`), neutrals only.

## Shell action independence (sandbox)
- Dealer **Rescue a Flare** posts `POST /api/dealer/signals` `{ action: "TAKE", signalId }` on the signed-in `/dealer` book. CUSTOMER_SEARCH → `RESERVED` + accrued payout. Other open rows → `TAKEN`. Empty books stay empty. Preview / placeholder ids fail closed.
- Ops **Refresh feeds** GETs `/api/feeds?channel=NEWS&all=1`. Reloads the NEWS store. Does not publish.
- Ops **Run provider test** POSTs `/api/operations/provider-tests` (existing saved-response revalidation). Missing owner session / keys fail closed honestly. No upstream quota spend.
- Research capture still does not POST ciphertext from the shell.

## What is still stub / honest-empty
- Empty Signals / empty feeds / empty provider report show copy, not invented liquidity, money, or headlines.
- Identity-provider sandbox for a live KYC/FFL badge is not connected.
- PRODUCTION Stripe capture stays off. Client Deposit Ammo is test Checkout or honest 503.
- Request Delivery / Request Release write hub-custody sandbox events. Carrier dispatch is off.
- Payment to you is not live. Request payout records a sandbox ledger note. Status stays ACCRUED.
- Custom Nation, Tervory engines, nearest-shop routing stay out of this pack.

## Status (sandbox wire — still true)
**Portal pages wired to sandbox adapters.** Not a vendor finish.
Stripe and Delivery are **sandbox**. Tervory slots stay **planned**.

PR #44 (client CX), PR #43 (sandbox Stripe/Delivery), PR #42 (Flare/Rescue vocab), and PR #41 (central node) are already on `main`.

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
- Module: `lib/central-node/adapters.ts` (`createStripeAdapter`) + `lib/stripe-sandbox.ts` + `lib/central-node/stripe-deposit.ts`.
- Client **Deposit Ammo** posts `POST /api/app/sandbox/deposit` (CONSUMER only).
- Attach: Checkout on the existing test-key helper. Keep `stripeProductionCaptureAllowed()` false.
- Graph metric: `checkout_events` (honesty `sandbox`; points appear after a sandbox Checkout is created).
- Do not: add live capture paths, fake DEMO money, or put secrets in the repo.
- PRODUCTION capture stays off.

### 2. Delivery — status `sandbox`
- Module: `lib/delivery-sandbox.ts` + delivery adapter + `lib/central-node/map-hooks.ts`.
- Client **Request Delivery** / **Request Release** post `POST /api/app/sandbox/delivery` (CONSUMER only).
- Honest hub/custody stubs write `deliver_staged` / `release_requested` events that feed `custody_to_deliver`.
- Hub codes `FP-*` are a **display layer** (Four Peaks Arizona / Wyoming / Florida / Georgia / California). Allocation still runs from `FP-AZ-01`.
- Dealer hub pickup stays on `/dealer/buy`. Client Deliver stays on `/app/deliver`.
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
- Module: `lib/central-node/dealers.ts` + `lib/dealer-payout-sandbox.ts`. Audience `dealer`. `customerVisible: false`.
- Desks stay dealer-portal-only: Signals, Rescue a Flare, Bulk Batch (`/dealer/bulk-batch`), Payouts.
- **Rescue** from the dealer shell posts TAKE on `/api/dealer/signals` (DEALER only).
- **Request payout** posts `POST /api/dealer/payouts/request` (DEALER only). Ledger stays `ACCRUED`. Not a bank transfer.
- Graph series use audience `dealer`. `seriesForAudience(..., "client")` never includes them.
- Do not: mix onto `/app`. Customer pays AmmoSync only. Shop never checkout.
- Display names on the dealer board stay Customer Flare / Listed for shops / Shop Flare / Sold from our vault.

## What this pack ships
- Dealer and operations CX bento chrome (collapsible nav, 3-second strip, center desk, right actions).
- Dealer shell Rescue hits the existing Signals TAKE API in sandbox.
- Ops shell feed refresh + provider-test trigger hit existing APIs. Fail closed if the owner session or keys are missing.
- Client portal CX from #44 stays intact. Sandbox Stripe/Delivery from #43 stay wired.
- Tests: audience split, no PRODUCTION capture, Flare/Rescue labels intact, dealer/ops shells.

## What already landed (do not rewrite)
- **Client shell** (PR #38 + #44): `clients.ammosync.com` → `/app` CX bento.
- **Dealer + operations dashboard shells** (PR #39): `dealers.ammosync.com` → `/dealer`; `operations.ammosync.com` → `/operations`.
- **Vocab + links cleanup** (PR #42): one Flare/Rescue vocabulary, working shell links, hard client/dealer split.
- **Central node registry** (PR #41): `lib/central-node/` + `/operations/central-node`.
- **Sandbox Stripe/Delivery** (PR #43): client Deposit / Delivery / Release adapters.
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
- Payment to you is not live.
- No Custom Nation. No Tervory engines in this pack.
- Coming Soon stays on.

## What works in sandbox
1. Deposit Ammo opens Stripe **test** Checkout when a test key is on the Worker. Graph `checkout_events` records the attempt. PRODUCTION capture stays off.
2. Request Delivery / Request Release write Four Peaks hub-custody sandbox events and feed `custody_to_deliver`. Request Delivery then opens `/app/deliver`.
3. Dealer Rescue from the `/dealer` shell posts TAKE. Customer Flare → RESERVED + accrued payout. Other open rows → TAKEN.
4. Dealer Request payout records a sandbox note against accrued Rescue rows. Status stays ACCRUED. Not a bank transfer.
5. Ops Refresh feeds reloads NEWS rows. Run provider test revalidates the saved diagnostics report. Missing owner session fails closed.
6. Ops central-node board shows Stripe/Delivery sandbox health and series from those events.
7. Audience split: client APIs refuse dealer-only members; payout and TAKE APIs stay on `/dealer`.

## What still needs real keys / carrier
1. A Worker test key for Stripe Checkout to actually open. Without it, Deposit Ammo returns an honest 503. No fake success.
2. A real warehouse/carrier adapter before any lot leaves live custody. This stub does not dispatch.
3. Identity-provider sandbox for the client verification badge.
4. Live payout to a shop. Payment to you is not live.
5. Tervory / Custom Nation / Market Lab engines stay off this Worker until each reserved slot attaches.

## Test
Owner: `/operations/central-node` shows six connections, sandbox Stripe + Delivery graphs (empty until events), FP-* hubs, three Tervory slots.
`GET /api/operations/central-node` is operations-gated.
Client portal must not show dealer sell. Dealer map stays on the dealer portal.
Run `node --experimental-strip-types --test tests/central-node-contracts.test.mjs tests/central-node-status.test.mjs tests/central-node-surface.test.mjs tests/portal-sandbox-wiring.test.mjs tests/customer-dashboard-shell.test.mjs tests/dealer-operations-dashboard-shell.test.mjs tests/ops-vocab-links-cleanup.test.mjs`.

Sign in on `clients.ammosync.com` or `/app`.
Walk Dashboard → Place order → Vault → Group Buy → Trade → Deliver.
Release a Flare on an empty-hub SKU. Confirm no `/dealer` link in client chrome.
Click Deposit Ammo: Stripe test Checkout or an honest missing-key message. Never a DEMO fake success that claims live money.
Click Request Delivery / Request Release: sandbox hub-custody notice. Carrier dispatch is off.

Sign in on `dealers.ammosync.com` or `/dealer`.
Walk Dashboard → Signals → Dealer Buy → Bulk Batch → Payouts → Tiers.
Confirm the collapsible dealer-only sidebar. Confirm the 3-second strip.
Confirm lanes read Customer Flare / Listed for shops / Shop Flare / Sold from our vault.
Rescue on the dashboard table or Rescue a Flare: TAKE posts. Confirm Payouts is the ledger, not a Pay the shop storefront.
Request payout: sandbox note, ledger stays ACCRUED.

Sign in on `operations.ammosync.com` or `/operations`.
Walk Dashboard → Feeds → Provider tests → Research capture → Central node.
Click Refresh feeds: NEWS store reloads or an honest owner-session error. Does not publish.
Click Run provider test: saved-response revalidation or an honest missing-key / session error.

Local layout previews stay localhost-only: `/dev/dashboard-shell`,
`/dev/dealer-dashboard-shell`, `/dev/operations-dashboard-shell`,
`/dev/central-node-shell`.
The client preview is the CX bento (placeholder lots, honest `$0` values, Shell badge — not VERIFIED).
The dealer and ops previews are the same family (placeholder rows, honest empty money, embedded — no TAKE / no provider POST).
