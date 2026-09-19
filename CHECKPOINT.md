# CHECKPOINT — Vocab + links cleanup (2026-09-19)

Paste this file into a new thread.

Repo: `zenascapetown-code/ammosync-site-map-operations`

## Status
**Cleanup pack.** Layout shells already landed (PR #38 / #39). This pack
aligns one Flare/Rescue vocabulary, working links, and hard client/dealer
separation. Do not enable PRODUCTION real-money capture from this pack.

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

## What this pack cleaned
- **Client shell** (`/app`): nav + mobile nav are Dashboard, Place order, Vault,
  Group Buy, Trade, Deliver — each a real desk link. Release a Flare and Request
  Delivery link to existing desks. Deposit Ammo and Request Release stay
  fail-closed stubs that name the next sandbox pack.
- **Client desks**: Place order (`/app/buy`) Flare copy; PathChrome labels match
  the shell; marketing / news / offers no longer send clients to `/dealer` or
  `/dealer-map`.
- **Dealer shell + chrome**: Signals / Dealer Buy / Bulk Batch / Payouts / Tiers
  deep-link to the live desks. Rescue a Flare and List stock for shops open
  Signals. Request payout stays fail-closed (no transfer).
- **Signals / Payouts desks**: one Flare/Rescue family. Payouts is the ledger
  name. Honest accrual copy. No Pay the shop nav rail.
- **Hard split**: client surfaces do not link `/dealer`. Dealer Buy / Bulk Batch
  no longer send shops to `/app/deliver` or `/app/vault`. Group Buy HTTP
  acceptances refuse the Bulk Batch campaign (`USE_BULK_BATCH`).
- **Code names**: `listDeskBulkBatch` / `commitDeskBulkBatch` /
  `confirmDeskBulkBatch` / `placeDeskBulkBatchOrder` / `BULK_BATCH_CAMPAIGN_ID`.
- Shared display helper: `lib/clerk-vocab.ts`.

## Hard rules still true
- No secrets in repo.
- PRODUCTION capture stays off.
- Dealers never on the customer-facing site. Customers never see `/dealer`
  or dealer sell signals.
- No Custom Nation. No Tervory / Market Lab engines in this pack.

## Remaining sandbox-wire gaps
**Separate milestone. Do not start from this PR.** Jonathan named the next
work as central-node / Stripe / Delivery / Tervory feed pipelines. This pack
stops at vocab + links.

Parked for that later pack (not this one):
1. Payment-provider sandbox (Stripe test / PaymentCo sandbox) for Deposit Ammo,
   trade-offer funds, and dealer Request payout. Keep PRODUCTION captures blocked.
2. Delivery / warehouse sandbox for Request Release (Request Delivery already
   has the Deliver desk; freight dispatch is not live from the shell).
3. Identity-provider sandbox for the client verification badge.
4. Signal-response from the dealer *shell* (Rescue already works on
   `/dealer/signals`; the shell only links there).
5. Provider-test / feed refresh POSTs from the operations shell (desks exist;
   this pack only links to them).
6. Tervory / Custom Nation / Market Lab engines stay off this Worker.

## Test
Sign in on `clients.ammosync.com` or `/app`.
Walk Dashboard → Place order → Vault → Group Buy → Trade → Deliver.
Release a Flare on an empty-hub SKU. Confirm no `/dealer` link in client chrome.
Click Deposit Ammo and Request Release. Each must fail closed. No money movement.
Sign in on `dealers.ammosync.com` or `/dealer`.
Walk Dashboard → Signals → Dealer Buy → Bulk Batch → Payouts → Tiers.
Confirm lanes read Customer Flare / Listed for shops / Shop Flare / Sold from our vault.
Rescue on Signals. Confirm Payouts is the ledger, not a Pay the shop storefront.
Local layout previews stay localhost-only: `/dev/dashboard-shell`,
`/dev/dealer-dashboard-shell`, `/dev/operations-dashboard-shell`.
