# HANDOVER-2026-09-17-04-desk-model-speed

Full handover. No hidden notes. Source is on git. Do not paste the repo.
This is the session after HANDOVER-2026-09-17-03-shop-clerk-copy.
Do not ask him to click proven desks.

## Pins

- Official home: https://ammosync.com
- Worker: ammosync-site-staging · deploys from main
- Repo: https://github.com/zenascapetown-code/ammosync-site-map-operations
- Code freeze tip (shop-to-shop write): `fe586eb`
- Strong finish pack: `8a4b166`
- Shop-clerk copy pack: `832ed82`
- This pack: parallel desk-model reads + opening-balance JOIN + GET dedupe
- Backup: cut `backup/2026-09-17-05-desk-model-speed` on this tip if missing.
- Older saves stay: `432269c`, `58d515e`, `8f38955`, `save/2026-09-16-19`, `backup/2026-09-16-19-hard-save`, `backup/2026-09-17-00-hard-save`, `backup/2026-09-17-03-strong-finish`, `backup/2026-09-17-04-shop-clerk-copy`. Do not delete them.
- Tag `save/2026-09-17-00` on fe586eb still missing.
- Drive bundle: not cut. VPS ammosync@dev still has no GitHub key.

## Owner / runtime

- Google sign-in: zenas.capetown@gmail.com (owner sees /app AND /dealer — two hats)
- Stripe test key: Worker Runtime, not Builds. Sandbox only.
- Secrets not in git: AUTH_SECRET, Google OAuth, owner emails, STRIPE_SECRET_KEY

## Deadline

- NASGW Expo · Phoenix Convention Center · 13–15 October 2026
- 100 testers. Infra + workflows first. Design later.

## Product axioms

1. If it sold on AmmoSync, it is already in our custody.
2. Customer pays AmmoSync only. One brand. One checkout.
3. We do not put shop stock on /app/buy.
4. Customers never see dealer sell signals.
5. Signals: Release a signal → Reserve at this shop → lot is ours. Nearest-shop routing is NOT live. Pay-the-shop is NOT live.
6. Dealers: sell to us (Signal / Consign) or sell to another shop (dealer board only).
7. Firearms later, same machine. FFL transfer. 12-month target.
8. Tervory is the sight engine. Not started.

## Proven — do not recycle, do not ask him to click again

| Path | Proof |
| --- | --- |
| Place order → ALLOCATED | AE9AP |
| Stripe test checkout | Winchester Q3131A Paid · ALLOCATED |
| Vault | AE9AP after Group Buy 8; Winchester ×1 |
| Group Buy | 8/8 @ $13.80 → Confirm → $110.40 |
| Hub display | Florida AE9AP 48, Winchester 0. Place order still AZ |
| Release a signal | Florida Winchester Q3131A · not a purchase |
| Reserve at this shop | Customer signal · RESERVED · Q3131A · FP-FL-01 |
| List stock for shops | Listed for shops · AE9AP ×20 |
| Shop-to-shop TAKE | DEALER_OFFER → Claimed |

## Wired this session (git, no click required)

| Item | State |
| --- | --- |
| Desk model reads | Seven D1 reads in Promise.all |
| Vault sealedBoxes | Member-scoped LEFT JOIN, same MAX(0, sealed - opening) |
| /api/model | No duplicate consumer-account seed |
| path-api GET | In-flight dedupe by path + query. Writes untouched |
| Model cache | Still private, no-store |

## Still not live — do not train as live

- Nearest-shop-with-stock routing
- Pay the shop / buy-and-reserve money movement
- Freight quote at checkout address
- Shop on-hand ledger
- Place order allocation from selected hub (still FP-AZ-01)
- Consumer view of dealer sell signals (forbidden)
- Tervory harvest / Tiger / Market Lab
- Firearms SKUs
- Live cards / bank withdraw / Custom Nation / new Grok Bot
- VPS git clone (no GitHub key)
- Dealer Deliver page (does not exist; use /app/deliver)
- Public CSS split (globals.css still rides every route)

## Next agent rules

This markdown is the brief. Search the repo. Push main. One pack.
Do not recycle Place order / Vault / Group Buy / Florida Winchester Reserve / List AE9AP.
Do not start Tervory, firearms, live cards, bank withdraw, Custom Nation, or a new Grok Bot unless he names it.
Do not ask him to click a desk that is already in the proven table.
Copy trains a shop employee who is not him.
Do not invent pay-the-shop or nearest-shop match as live.
Do not rewrite buy-desk.tsx as a stub (incident 5cea0db).
Git work first until he names a desk.
Speed work next if named: CSS split so marketing does not pay for desk styles; do not edge-cache /api/model.
