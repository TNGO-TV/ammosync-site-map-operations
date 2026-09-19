# CHECKPOINT — Dealer + operations dashboard shells (2026-09-19)

Paste this file into a new thread.

Repo: `zenascapetown-code/ammosync-site-map-operations`

## Status
**UI shell only.** Do not enable PRODUCTION real-money capture from this pack.

AmmoSync is moving from DEMO theater to LIVE. The next function pack uses
**payment-provider and delivery sandboxes** — not more fake DEMO-only money
movement.

## What already landed
- **Client shell** (PR #38): `clients.ammosync.com` → `/app`
  (`app/customer-dashboard.tsx`, `app/app/customer-dashboard-home.tsx`,
  `app/customer-dashboard.module.css`, `/dev/dashboard-shell`).

## What this pack ships
- **Dealer shell**: `dealers.ammosync.com` → `/dealer`
  (`app/dealer-dashboard.tsx`, `app/dealer/dealer-dashboard-home.tsx`).
  Left nav: Dashboard, Signals, Buy, Bulk Batch, Payouts, Tiers.
  KPI row: open requests, signals awaiting, consign value, payouts pending.
  Quick actions fail-closed: Respond to signal, Create consign lot, Request payout.
  70/30 bento: open requests/signals table · payouts / tier status / contact.
- **Operations shell**: `operations.ammosync.com` → `/operations`
  (`app/operations-dashboard.tsx`, `app/operations/operations-dashboard-home.tsx`).
  Left nav: Dashboard, Feeds, Provider tests, Research capture.
  KPI row: feeds health, provider tests, open research captures, portal health.
  Quick actions fail-closed: Run provider test, Open research capture, Refresh feeds.
  70/30 bento: ops activity/feeds · system notices / existing desk links.
- Shared chrome primitives in `app/portal-dashboard-shell.tsx` (light navy CSS reused).
- Honest empty states on the real signed-in books.
- Localhost-only labelled previews: `/dev/dealer-dashboard-shell`, `/dev/operations-dashboard-shell`.
- Existing desks stay: `/dealer/signals`, `/dealer/buy`, `/dealer/consign`,
  `/dealer/bulk-batch`, `/dealer/payouts`, `/dealer/pos`, `/dealer/tiers`,
  `/dealer-map`, `/dealer-map/claim`, `/operations/feeds`,
  `/operations/provider-tests`, `/operations/research-capture`.
- Auth/gates unchanged (`requireAudienceAccess("DEALER")`, `requireOwnerUser`).

## Hard rules still true
- No secrets in repo.
- PRODUCTION capture stays off.
- Quick actions must not authorize, capture, dispatch, or publish.
- Payment to you is not live.
- No Custom Nation. No Tervory engines in this pack.

## Next pack — live/sandbox function wiring
1. Payment-provider sandbox (Stripe test / PaymentCo sandbox) for dealer
   Request payout and consign proceeds. Keep PRODUCTION captures blocked.
2. Signal-response sandbox for Respond to signal (no live reserve from the shell).
3. Provider-test / feed / research-capture sandboxes for operations stubs.
4. Wire those sandboxes into the fail-closed hooks already commented in
   `app/dealer-dashboard.tsx` and `app/operations-dashboard.tsx`.

## Test
Sign in on `dealers.ammosync.com` or `/dealer`. Walk Dashboard → Signals → Buy → Bulk Batch → Payouts → Tiers.
Click Respond to signal, Create consign lot, Request payout. Each must fail closed. No money movement.
Sign in on `operations.ammosync.com` or `/operations`. Walk Dashboard → Feeds → Provider tests → Research capture.
Click Run provider test, Open research capture, Refresh feeds. Each must fail closed.
Local layout previews: `/dev/dealer-dashboard-shell` and `/dev/operations-dashboard-shell` on localhost only.
