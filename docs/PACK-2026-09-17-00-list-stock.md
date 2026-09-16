# Pack — List stock for shops — 17 Sep 2026 ~00:40 SAST

Status: **on git and click-proven.** Place order / Vault / Group Buy were not edited.

This is the one pack after handover `docs/HANDOVER-2026-09-17-00-hard-save.md`.
Freeze tip stays `fe586eb`. Desk commit `54f9f70`. Worker build `168a3287` success.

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

API unchanged in the desk commit. `POST /api/dealer/signals` already accepted `OFFER`. Consumers still cannot call that route.

## Click-proof — 17 Sep 2026 00:44–00:48 SAST · do not ask again

Signed in `zenas.capetown@gmail.com` on https://ammosync.com.

| Step | Result |
| --- | --- |
| /app/buy · hub Four Peaks Florida · Winchester Q3131A · Release a signal | Banner: not a purchase. Cart empty. Place order not used. |
| /dealer/requests · Reserve at this shop | **Customer signal · Reserved at this shop · Winchester Q3131A · 1 box · FP-FL-01** |
| Same desk · List stock for shops · AE9AP ×20 | Banner: Listed for shops. Other licensed shops can see this. Customers cannot. Card **Listed for shops · Open · FP-AZ-01**. |
| Shop-to-shop TAKE on a listed row | **Listed for shops · Claimed · AE9AP ×20** |

Old Florida Winchester customer signal stayed **Claimed** (pre-RESERVED TAKEN). Left alone.

## How a shop employee uses it

1. Sign in on https://ammosync.com/dealer/requests (FFL / owner only).
2. Pick the SKU and boxes you have on the shelf — including dead stock.
3. **List stock for shops** — other licensed shops see **Listed for shops**. Customers never see this board.
4. **Post shop request** is the other way: you need a SKU from another shop.
5. A **Customer signal** is ammo AmmoSync does not hold. **Reserve at this shop** marks the lot ours at your counter. We have not paid you yet. Delivery is not quoted.

This is not a sale to AmmoSync and not a sale on /app/buy. Payment is not live.

## What this is not

- Not nearest-shop-with-stock routing.
- Not pay-the-shop / buy-and-reserve money movement.
- Not freight at checkout.
- Not a shop on-hand ledger.
- Not a consumer view of dealer sell signals (forbidden).
- Not Place order / Vault / Group Buy.
- Not Tervory, firearms, live cards, bank withdraw, Custom Nation, or a new Grok Bot.
- Listed rows still stamp `WAREHOUSE_CODE` FP-AZ-01. Customer signals honor the Buy hub picker.
- Tag `save/2026-09-17-00` on `fe586eb` is still missing (no tag API). Backup branch `backup/2026-09-17-00-hard-save` holds the freeze. Do not delete older saves.

Next agent brief: `docs/HANDOVER-2026-09-17-01-signals-proven.md`. Do not ask him to click Reserve or List stock again.
