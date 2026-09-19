# CHECKPOINT — Dealer + operations dashboard shells (2026-09-19)

Paste this file into a new thread.

Repo: `zenascapetown-code/ammosync-site-map-operations`
Portals:
- `clients.ammosync.com` → `/app` — **client shell done** (PR #38)
- `dealers.ammosync.com` → `/dealer` — **this pack**
- `operations.ammosync.com` → `/operations` — **this pack**

## Status
**UI shell only.** Do not enable PRODUCTION real-money capture from this pack.

AmmoSync is moving from DEMO theater to LIVE. The next function pack uses
**payment-provider and delivery sandboxes** — not more fake DEMO-only money
movement. Client layout shipped first. This pack adds the matching dealer and
operations shells. Sandbox function wiring is next.

## What shipped earlier — client
- Light task-oriented client dashboard (`app/customer-dashboard.tsx` + CSS).
- `/app` renders `CustomerDashboardHome`.
- Left nav: Dashboard, Vault, Group Buys, Trade, Compliance.
- KPI row: vault value, vault rounds, verification, AmmoSync credit.
- Fail-closed: Deposit Ammo, Request Delivery, Create Trade Offer.
- `/dev/dashboard-shell` localhost-only labelled preview.

## What shipped this pack — dealer + operations
- Same light-navy primitives (left nav, KPI row, fail-closed quick actions, 70/30 bento).
- Dealer (`app/dealer-dashboard.tsx`): FFL/dealer role. Nav to existing `/dealer/*` desks
  (Signals, Buy, Consign, Group Buys → Bulk Batch, Payouts, POS/Tiers) plus map/claim.
  KPI stubs: open requests, signals waiting, consign value, payouts pending.
  Fail-closed: Respond to signal, Create consign lot, Request payout.
  Bento: primary requests/signals · secondary payouts/tier.
- Operations (`app/operations-dashboard.tsx`): staff ops role. Nav to existing
  `/operations/*` (Feeds, Provider tests, Research capture) plus portal health.
  KPI stubs: feeds health, provider tests, research captures, portal health.
  Fail-closed: Publish feed draft, Revalidate provider evidence, Queue research capture.
  Bento: primary feeds/activity · secondary notices/links.
- Honest empty states on the real books. GET-only loaders. No POST from the shells.
- Localhost-only labelled previews: `/dev/dealer-dashboard-shell`, `/dev/operations-dashboard-shell`.
- Existing desks and auth gates stay: DEALER `requireAudienceAccess`, ops `requireOwnerUser`.

## Hard rules still true
- No secrets in repo.
- PRODUCTION capture stays off.
- Quick actions must not authorize, capture, dispatch, reserve, publish, or store intake.
- No Custom Nation. No Tervory engines.

## Next pack — live/sandbox function wiring
1. Payment-provider sandbox (Stripe test / PaymentCo sandbox) for client deposit/trade
   and dealer Request payout. Keep PRODUCTION captures blocked.
2. Delivery / warehouse sandbox for client Request Delivery / Request Release.
3. Signal / consign sandboxes for dealer Respond to signal and Create consign lot.
4. Ops sandboxes for feed publish, saved-response provider revalidation, and research intake.
5. Identity-provider sandbox for the client compliance badge.
6. Wire those sandboxes into the hooks already commented in the three dashboard files.

## Test
Dealer: sign in on `dealers.ammosync.com` or `/dealer`.
Walk Dashboard → Signals → Buy → Consign → Group Buys → Payouts → POS / Tiers.
Click Respond to signal, Create consign lot, Request payout. Each must fail closed. No money movement.

Operations: sign in as owner on `operations.ammosync.com` or `/operations`.
Walk Dashboard → Feeds → Provider tests → Research capture → Portal health.
Click the three quick actions. Each must fail closed. No publish / provider pull / capture write.

Local layout previews: `/dev/dealer-dashboard-shell` and `/dev/operations-dashboard-shell` on localhost only.
