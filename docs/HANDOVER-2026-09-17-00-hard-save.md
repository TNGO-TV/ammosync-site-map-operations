# HANDOVER-2026-09-17-00-hard-save

Full handover. No hidden notes. Source is on git. Do not paste the repo.

## Pins

- Official home: https://ammosync.com
- Worker: ammosync-site-staging · deploys from main
- Repo: https://github.com/zenascapetown-code/ammosync-site-map-operations
- Code freeze tip: `fe586eb` Shop-to-shop offer write exists. Consumer desks cannot list it.
- Tree: https://github.com/zenascapetown-code/ammosync-site-map-operations/tree/fe586eb968456a79a82a1719096179f1d28a9297
- Backup branch: `backup/2026-09-17-00-hard-save` (points at fe586eb)
- Tag: cut `save/2026-09-17-00` on fe586eb if not already present (no tag API this session)
- This file is the later commit on main after the freeze
- Older saves stay: `432269c`, `58d515e`, `8f38955`, `save/2026-09-16-19`, `backup/2026-09-16-19-hard-save`. Do not delete them.
- Drive bundle: not cut this session. Git + backup branch is the save. Bundle later from fe586eb if needed.
- VPS: ammosync@dev has no GitHub key. Not a site failure. 15 Sep files were not overwritten.

## Owner / runtime

- Google sign-in: zenas.capetown@gmail.com (owner sees /app AND /dealer — two hats, not mixed customers)
- Stripe test key: Worker Runtime, not Builds. Sandbox only.
- Secrets not in git: AUTH_SECRET, Google OAuth, owner emails, STRIPE_SECRET_KEY

## Deadline

- NASGW Expo · Phoenix Convention Center · 13–15 October 2026
- 100 testers. Infra + workflows first. Design later.
- Tervory harvest PARKED. Firearms catalog PARKED. Live cards / bank withdraw / Custom Nation / new Grok Bot PARKED unless named.

## Product axioms (train people on these)

1. If it sold on AmmoSync, it is already in our custody (vault / hubs).
2. Customer pays AmmoSync only. One brand. One checkout.
3. We do not compete with shops by putting their stock on /app/buy.
4. Customers never see dealer sell signals.
5. Signals Uber model: customer cannot find a SKU → Release a signal → nearest networked shop with stock (including dead stock) → AmmoSync buys and reserves at that counter → lot is ours → customer pays delivery at checkout or walks. Delivery is the premium.
6. Dealers run both ways: sell to us (Signal / Consign), or sell to another shop (dealer board only).
7. Firearms later, same machine. FFL transfer, not a porch drop. 12-month industry target.
8. Tervory is the sight engine (find what exists, beat walls). Not started this session.

## Proven this session (do not recycle as new work)

| Path | Proof |
| --- | --- |
| Google sign-in | Owner session |
| Place order → ALLOCATED | AE9AP earlier |
| Stripe test checkout | Winchester Q3131A Paid · ALLOCATED |
| Vault | AE9AP ×2 then ×10 after Group Buy 8; Winchester ×1 |
| Group Buy | Commit 8/8 at $13.80 → Confirm → Vault ALLOCATED · $110.40 |
| Hub pick display | Florida AE9AP 48, Winchester/CCI 0. Place order still allocates AZ |
| Dark compact selects | Buy desk |
| Dealer Signals TAKE | AE9AP ×8 $110.40 claimed |
| Release a signal | Buy Florida Winchester Q3131A → banner not a purchase |
| Dealer board received it | Winchester Q3131A · 1 box · FP-FL-01 |

Cart + Stripe is Shopify-class checkout on our desks. Do not recycle Place order / Vault.

## Wired on git, not fully clicked

| Item | State |
| --- | --- |
| Customer Signal → RESERVED | Code live: claim on CUSTOMER_SEARCH writes status RESERVED. Old Florida Winchester was claimed as TAKEN before this pack. Needs a NEW release + Reserve at this shop. |
| Badge three lanes | Customer signal / Sold from our vault / Shop request. DEALER_OFFER write exists; desk button “List stock for shops” may still be missing (Post shop request = DEALER_NEED). |
| Bulk Batch | URL /dealer/bulk-batch. API /api/bulk-batch + /api/group-buys. Consumers 403. Unclicked commit→confirm. |
| Dealer Buy / Consign / Deliver | Wired, not the proof of this session |
| Hub allocation | Display only. Writes still FP-AZ-01 |

## Not live — do not train as live

- Nearest-shop-with-stock routing
- Pay the shop / buy-and-reserve money movement
- Freight quote at checkout address
- Shop on-hand ledger
- Consumer view of dealer sell signals (forbidden)
- Tervory harvest / Tiger / Market Lab
- Firearms SKUs
- VPS git clone (no GitHub key on ammosync@dev)

## Doors

Consumer `/app/*`:
- buy, group-buy, trade, buyback, deliver, vault, account
- Buy empty hub → Release a signal → POST `/api/signals` source CUSTOMER_SEARCH

Dealer `/dealer/*`:
- requests = Signals board GET/POST `/api/dealer/signals` (FFL / owner only)
- bulk-batch, buy, consign, map, claim
- Old `/dealer/group-buy` redirects to `/dealer/bulk-batch`

## Next agent rules

This markdown is the brief. Search the repo. Push main. One pack. Do not recycle Place order / Vault / Group Buy as new work.
Do not start Tervory, firearms catalog, live cards, bank withdraw, Custom Nation, or a new Grok Bot unless he names it.
Do not ask him to stop for the night.
Copy must train a shop employee who is not him.
Next workflow after glance: NEW customer Signal → Reserve at this shop (RESERVED), then shop-to-shop List stock button on /dealer/requests only.
