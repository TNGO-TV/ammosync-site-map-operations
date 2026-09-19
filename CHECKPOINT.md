# CHECKPOINT — Customer dashboard shell (2026-09-19)

Paste this file into a new thread.

Repo: `zenascapetown-code/ammosync-site-map-operations`
Portal: `clients.ammosync.com` → `/app` (`lib/portal-hosts.ts`)

## Status
**UI shell only.** Do not enable PRODUCTION real-money capture from this pack.

AmmoSync is moving from DEMO theater to LIVE. The next function pack uses
**payment-provider and delivery sandboxes** — not more fake DEMO-only money
movement. This pack rebuilt the customer dashboard layout. Functions wait.

## What shipped
- Light task-oriented client dashboard (`app/customer-dashboard.tsx` + CSS).
- `/app` (clients portal) renders the shell via `CustomerDashboardHome`.
- Left nav: Dashboard, Vault, Group Buys, Trade, Compliance.
- KPI row: vault value, vault rounds, verification badge, AmmoSync credit.
- Quick actions: Deposit Ammo, Request Delivery, Create Trade Offer — **fail-closed stubs**.
- 70/30 bento: vault allocation + market tape · live group buys + quick actions.
- Four panels: vault table (Request Release/Delivery stubs), group-buy tiles, bid/ask list, compliance badge + ledger stub.
- Honest empty states on a real book; `/dev/dashboard-shell` is localhost-only labelled placeholder layout (404 elsewhere).
- Existing desks stay: `/app/buy`, `/app/vault`, `/app/group-buy`, `/app/trade`, `/app/deliver`, `/app/account`, `/app/range`.

## Hard rules still true
- No secrets in repo.
- PRODUCTION capture stays off.
- Quick actions must not authorize, capture, or dispatch.

## Next pack — live/sandbox function wiring
1. Payment-provider sandbox (Stripe test / PaymentCo sandbox) for Deposit Ammo and trade-offer funds. Keep PRODUCTION captures blocked.
2. Delivery / warehouse sandbox for Request Delivery and Request Release.
3. Identity-provider sandbox for the compliance badge (today it is membership-book status, not live KYC).
4. Wire those sandboxes into the hooks already commented in `app/customer-dashboard.tsx`.

## Test
Sign in on `clients.ammosync.com` or `/app`.
Walk Dashboard → Vault → Group Buys → Trade → Compliance.
Click Deposit Ammo, Request Delivery, Create Trade Offer. Each must fail closed with a notice. No money movement.
Local layout preview: `/dev/dashboard-shell` on localhost only.
