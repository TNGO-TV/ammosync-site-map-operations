# Pack — List stock for shops — 17 Sep 2026 ~00:40 SAST

Status: **on git after this commit.** Place order / Vault / Group Buy were not edited.

This is the one pack after handover `docs/HANDOVER-2026-09-17-00-hard-save.md`.
Freeze tip stays `fe586eb`. This commit is desk + trainer copy only.

## Why this pack

Shop-to-shop offer write already existed (`action: "OFFER"` → `postDealerOffer`).
The Signals desk only had **Post shop request** (`DEALER_NEED`). A shop employee could not list on-hand for other licensed shops.
Customer Signal → **Reserve at this shop** (`CUSTOMER_SEARCH` → `RESERVED`) was already wired. Not recycled.

## What landed

| File | Change |
| --- | --- |
| `app/dealer/requests/signals-desk.tsx` | Button **List stock for shops** posts `{ action: "OFFER", productId, boxes }`. Badge `DEALER_OFFER` = Listed for shops. Same SKU + boxes row as Post shop request. Shop-employee trainer copy. |
| `tests/ops-m24-dealer-list-stock.test.mjs` | Source assertions for the new button, OFFER body, reserve copy, and customer-never-sees-it lock. |
| `docs/PACK-2026-09-17-00-list-stock.md` | This file. |

API unchanged. `POST /api/dealer/signals` already accepted `OFFER`. Consumers still cannot call that route.

## How a shop employee uses it

1. Sign in on https://ammosync.com/dealer/requests (FFL / owner only).
2. Pick the SKU and boxes you have on the shelf — including dead stock.
3. **List stock for shops** — other licensed shops see **Listed for shops**. Customers never see this board.
4. **Post shop request** is the other way: you need a SKU from another shop.
5. A **Customer signal** is ammo AmmoSync does not hold. **Reserve at this shop** marks the lot ours at your counter. We have not paid you yet. Delivery is not quoted.

This is not a sale to AmmoSync and not a sale on /app/buy. Payment is not live.

## How Jonathan click-proves Reserve (needs a NEW signal)

Old Florida Winchester Q3131A was claimed as **TAKEN** before RESERVED shipped. Do not reuse that row.

1. Sign in Google `zenas.capetown@gmail.com`.
2. On `/app/buy` pick Florida + Winchester Q3131A (hub display 0) → **Release a signal**. Not a purchase.
3. Open `/dealer/requests`. New row badge **Customer signal** · **Open**.
4. **Reserve at this shop** → status **RESERVED**. Notice: AmmoSync owns the lot. We have not paid you yet.
5. Then list a live SKU with **List stock for shops**. Badge **Listed for shops**. Customers cannot see it.

## What this is not

- Not nearest-shop-with-stock routing.
- Not pay-the-shop / buy-and-reserve money movement.
- Not freight at checkout.
- Not a shop on-hand ledger.
- Not a consumer view of dealer sell signals (forbidden).
- Not Place order / Vault / Group Buy.
- Not Tervory, firearms, live cards, bank withdraw, Custom Nation, or a new Grok Bot.
- Tag `save/2026-09-17-00` on `fe586eb` is still missing (no tag API). Backup branch `backup/2026-09-17-00-hard-save` holds the freeze. Do not delete older saves.

Next named pack after glance: click-prove the new Florida Winchester Reserve, or shop-to-shop Claim on a Listed-for-shops row. Do not start both plus money movement.
