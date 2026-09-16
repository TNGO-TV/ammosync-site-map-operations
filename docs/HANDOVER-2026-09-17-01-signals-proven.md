# HANDOVER-2026-09-17-01-signals-proven

Full handover. No hidden notes. Source is on git. Do not paste the repo.
He asked to stop clicking. Do not send another click path until he names a desk.

## Pins

- Official home: https://ammosync.com
- Worker: ammosync-site-staging · deploys from main
- Repo: https://github.com/zenascapetown-code/ammosync-site-map-operations
- Code freeze tip: `fe586eb` Shop-to-shop offer write exists. Consumer desks cannot list it.
- Pack tip (desk button): `54f9f70` List stock for shops on /dealer/requests
- Worker build for that pack: `168a3287-f0a5-480d-9555-554a0c13afbd` success · worker modified 2026-09-16T22:39:17Z
- Backup branch: `backup/2026-09-17-00-hard-save` (points at fe586eb)
- Tag `save/2026-09-17-00` on fe586eb is still missing (no tag API)
- Older saves stay: `432269c`, `58d515e`, `8f38955`, `save/2026-09-16-19`, `backup/2026-09-16-19-hard-save`. Do not delete them.
- Drive bundle: not cut. VPS ammosync@dev still has no GitHub key.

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
5. Signals Uber model: customer cannot find a SKU → Release a signal → a networked shop with stock (including dead stock) → Reserve at this shop → lot is ours → customer pays delivery at checkout or walks. Delivery is the premium. Nearest-shop routing is NOT live.
6. Dealers run both ways: sell to us (Signal / Consign), or sell to another shop (dealer board only).
7. Firearms later, same machine. FFL transfer, not a porch drop. 12-month industry target.
8. Tervory is the sight engine. Not started this session.

## Proven — do not recycle as new work. Do not ask him to click these again.

| Path | Proof |
| --- | --- |
| Google sign-in | Owner session zenas.capetown@gmail.com |
| Place order → ALLOCATED | AE9AP earlier |
| Stripe test checkout | Winchester Q3131A Paid · ALLOCATED |
| Vault | AE9AP ×2 then ×10 after Group Buy 8; Winchester ×1 |
| Group Buy | Commit 8/8 at $13.80 → Confirm → Vault ALLOCATED · $110.40 |
| Hub pick display | Florida AE9AP 48, Winchester/CCI 0. Place order still allocates AZ |
| Release a signal | 17 Sep 00:44 SAST · /app/buy · Florida · Winchester Q3131A · banner not a purchase · cart empty |
| Reserve at this shop | 17 Sep 00:46 SAST · Customer signal · Reserved at this shop · Winchester Q3131A · 1 box · FP-FL-01 |
| List stock for shops | 17 Sep 00:48 SAST · Listed for shops · Open · Federal AE9AP ×20 · FP-AZ-01 |
| Shop-to-shop TAKE | Same desk · Listed for shops · Claimed · AE9AP ×20 · DEALER_OFFER → TAKEN |
| Old FL Winchester | Customer signal · Claimed · left alone (pre-RESERVED TAKEN row) |

Cart + Stripe is Shopify-class checkout on our desks. Do not recycle Place order / Vault.
Do not ask him to Release Florida Winchester, Reserve, or List AE9AP again.

## Wired on git, leftovers

| Item | State |
| --- | --- |
| Customer Signal → RESERVED | Clicked and proven. Code: takeDealerSignal writes RESERVED for CUSTOMER_SEARCH. |
| List stock for shops | Clicked and proven. Desk button + DEALER_OFFER write. |
| Buy-desk success banner | Still says “We will match a networked shop with stock.” Oversells nearest routing. Desk file not edited this pack (Place order lives in the same file). API note is honest. |
| Listed-row warehouse | insertShopRow stamps WAREHOUSE_CODE FP-AZ-01. Customer signals honor selectedHub (Florida wrote FP-FL-01). |
| Bulk Batch | URL /dealer/bulk-batch. API live. Consumers 403. Unclicked commit→confirm. |
| Dealer Buy / Consign / Deliver | Wired, not tonight’s proof |
| Hub allocation | Display only. Place order writes still FP-AZ-01 |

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
- List stock for shops = action OFFER = DEALER_OFFER
- Post shop request = DEALER_NEED
- Reserve at this shop = TAKE on CUSTOMER_SEARCH → RESERVED
- Claim = TAKE on other sources → TAKEN
- bulk-batch, buy, consign, map, claim

## Next agent rules

This markdown is the brief. Search the repo. Push main. One pack.
Do not recycle Place order / Vault / Group Buy / Release Florida Winchester / Reserve / List AE9AP as new work.
Do not start Tervory, firearms catalog, live cards, bank withdraw, Custom Nation, or a new Grok Bot unless he names it.
Do not ask him to click around to prove a desk that already has a screenshot in this file.
Copy must train a shop employee who is not him.
Git work first until he names the next desk. He is done proving Signals.
