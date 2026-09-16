# AmmoSync hard save and full handover — 16 September 2026, 21:00 SAST

Status: **saved on git. Site is not finished.**  
No hidden notes. 15 Sep incident files were not overwritten.

Repo: `zenascapetown-code/ammosync-site-map-operations`  
Full SHA: `863645ba0a2f3b3335f818fd04f409f77b39332a`  
Short: `863645b`  
Official home: **https://ammosync.com** (not `.co.za`)  
Worker: `ammosync-site-staging`  
Deploy: Cloudflare Workers Builds from `main`  
This thread: AmmoSync site only. Tervory is the intelligence engine.

## Where the source is (the whole tree)

There is no second copy and no private gist. The entire source is:

- GitHub `main` @ `863645b`  
  https://github.com/zenascapetown-code/ammosync-site-map-operations/tree/863645ba0a2f3b3335f818fd04f409f77b39332a  
- Branch `backup/2026-09-16-19-hard-save` (same SHA)  
  https://github.com/zenascapetown-code/ammosync-site-map-operations/tree/backup/2026-09-16-19-hard-save  
- Tag `save/2026-09-16-19`  
- Drive git bundle (5.4 MB, full history): https://drive.google.com/file/d/1WgqaBAlBkehdFylQU_ureqFYA4GpmEu9/view  
- This file: `docs/HANDOVER-2026-09-16-19-hard-save.md`

VPS copy at `/srv/ammosync/site-saves/2026-09-16-19` **did not land**. `git@github.com` from `ammosync@dev` = Permission denied (publickey). Deploy key was offered; Jonathan has not done that before. Not required for `.com`.

Older saves still exist. Do not delete:

| Save | Ref |
| --- | --- |
| 15 Sep morning | `backup/2026-09-15-path-desks` @ `432269c` |
| 15 Sep stop | `backup/2026-09-15-23-incident-stop` @ `58d515e` |
| 16 Sep 01 Codex | `backup/2026-09-16-01-codex-handoff` @ `8f38955` |
| 16 Sep 01:55 | `backup/2026-09-16-01-55-hard-save` @ `8f38955` |
| This save | `backup/2026-09-16-19-hard-save` @ `863645b` |

Also on git, do not overwrite: `docs/INCIDENT-2026-09-15.md`, `docs/INCIDENT-2026-09-15-handover.md`, `docs/INCIDENT-2026-09-16-codex-handoff.md`, `docs/HANDOVER-2026-09-15.md`.

## Who he is

Jonathan is building **Tervory AI** (intelligence engine / key, not warehouse) and **AmmoSync** (buyer + dealer loop). Firearms first proving ground. Tagline: **If it exists we will find it.**

He is not a daily coder. Command in plain language. One pack at a time. Do not tell him to stop. Custom Nation off unless he names it. Do not deploy this work to Grok Bots unless he asks. `/workspace` is scratch. Done = git on this repo.

Do **not** touch from this thread: Tervory Florida harvest, national dump, Arizona sealed DB, RELEASE, PaymentCo live cards, Tiger prices.

## Product (what the site is supposed to be)

Consumer:

1. Buy — shelf → cart → quote → place order → vault or pickup.  
2. Group Buy — designated roster. All commit. All confirm. Buy starts only when full. **This is how customers buy cheaper.**  
3. Trade — offer → accept → pay → payment confirmed → custody seller vault → buyer vault. No meetup.  
4. Buyback — sell sealed vault boxes to AmmoSync. Review → firm offer → accept credit or cash → inspection → settlement. Cash 14-day hold before withdraw.  
5. Deliver — handoff board (vault hold vs warehouse pickup).  
6. Store / Vault — physical lots. `/app/store` redirects to `/app/vault`.  
7. Account — lots + AmmoSync credit (spend on site) + cash on 14-day hold + cash available to withdraw.

Dealer: wholesale pickup buy, Dealer Pool (same roster rule), consign into vault, map/claim, **buy signals** (consumer demand → shop can take a fill).

Ammoseek is a search engine. AmmoSync is supposed to be cheaper (group volume) + custody + dealer fills. Cart + Stripe is Shopify. He said that out loud. Do not celebrate it again.

## Proven with him (screenshots, 16 Sep) — nothing else

1. Google sign-in as `zenas.capetown@gmail.com` (CONSUMER + owner allowlist).  
2. `https://ammosync.com/app/buy` Place order → **ALLOCATED** (AE9AP, internal rail).  
3. Stripe **test** key on Worker **Runtime** (`STRIPE_SECRET_KEY`, encrypted). Builds-env secret does not count.  
4. Winchester Q3131A through Stripe Checkout and back → **Paid. Q3131A · ALLOCATED.**  
5. `https://ammosync.com/app/vault`: Federal AE9AP 2 free boxes; Winchester Q3131A 1 free box.

That is the full proven set. Everything below is **unproven**.

## Unproven — full list (wired on git unless marked hollow)

### Consumer (not click-proven in this thread)

| Path | Code | API | Honest state |
| --- | --- | --- | --- |
| `/app/group-buy` | `app/app/group-buy/group-buy-desk.tsx` | GET `/api/group-buys?audience=CONSUMER` · POST `.../commitments` · POST `.../acceptances` | Seed campaign `gbc-consumer-federal-ae9ap`. Commit/confirm **not clicked**. Cheaper price **$13.80** vs box **$14.28** is catalog/tier only. |
| `/app/trade` | `app/app/trade/trade-desk.tsx` | `/api/exchange/listings` · `/api/exchange/trades` | DEMO helpers exist. Offer → accept → pay → vault-to-vault **not clicked**. |
| `/app/buyback` | `app/app/buyback/buyback-desk.tsx` | POST `/api/buybacks` · `.../accept` · `.../cancel` | Request / accept credit or cash / cancel **not clicked**. Cash 14-day hold unproven. |
| `/app/deliver` | `app/app/deliver/deliver-desk.tsx` | `/api/model` recentOrders + DEMO pickup writes | Pickup request / confirm **not clicked**. |
| `/app/account` | `app/app/account/account-desk.tsx` | `/api/model` balances | Three buckets (credit / cash hold / cash withdraw) **not clicked**. |
| `/app` hub | `app/app/page.tsx` + `audience-shell.tsx` | — | Hub cards exist. Not a finish line. |
| Pickup Buy (fulfillment=PICKUP) | `app/app/buy/buy-desk.tsx` | quotes + authorize | Vault path proven. Pickup path **not proven**. |

### Dealer (not click-proven)

| Path | Code | API | Honest state |
| --- | --- | --- | --- |
| `/dealer/requests` | `app/dealer/requests/signals-desk.tsx` **new this save** | GET/POST `/api/dealer/signals` | Orientation shell **removed**. Buy-signal board. Backfills from `commerce_orders`. **Never opened live.** |
| `/dealer/buy` | `app/dealer/buy/dealer-buy-desk.tsx` | `/api/model?audience=DEALER` · quotes · authorize PICKUP | Wholesale pickup **not clicked**. |
| `/dealer/group-buy` | `app/dealer/group-buy/dealer-pool-desk.tsx` | group-buys DEALER | Pool roster **not clicked**. |
| `/dealer/consign` | `app/dealer/consign/consign-desk.tsx` | `/api/exchange/consignments` | Consign → LISTED **not clicked**. |
| `/dealer-map` | dealer-map pages | directory / DEMO Nevada pins if down | Live pins if directory down = later unless he names it. |
| `/dealer-map/claim` | claim page | `requireOwnerUser` / claim APIs | **not clicked**. |
| `/dealer/tiers` `/dealer/questionnaire` `/dealer/pos` | still leftover orientation shells | — | **Do not start** unless he names them. |

### Infrastructure holes (not opinions)

- D1 is in **Virginia (IAD)**. Cape Town signed-in desks round-trip the Atlantic. Public HTML cached ~30–60s **without cookie**. Do **not** enable Smart Placement.  
- `inventory_balances` PK is `product_id` only. D1 still has AE9AP **284 @ FP-AZ-01**. Public table AZ/WY/FL/GA/CA split is **catalog display**, not live warehouse rows. Place order still allocates from AZ locker. **Do not tell him five warehouses are live inventory.**  
- Three Cloudflare builds failed `tsc` (`979cbfa`, `1344512`, `1cb2f82`). Repair is in `863645b`. Confirm **that** SHA is a **success** before treating `.com` as this snapshot. Last known success before the repair was `40e3354`.  
- `www.ammosync.co.za` was Cloudflare “Site not found” unless that hostname is on the Worker Domains tab. Use `.com`. Apex `.co.za` 301s to `.com` in `worker/index.ts`.  
- Stripe is **sandbox only**. Live `sk_live_` is rejected in code. No live cards until he says the loop is finished.  
- Runtime secrets that must stay on the **Worker Variables and Secrets** table (not Builds): `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AMMOSYNC_OWNER_EMAILS`, owner auth keys, **`STRIPE_SECRET_KEY`**. Not in git. Not in `wrangler.jsonc`.  
- Public shelf SKUs: three only (AE9AP, Q3131A, CCI 0030). Tervory is how density comes. Not this repo.  
- Dealer signals table `dealer_buy_signals` is created at runtime. Not in old migrations.  
- VPS git clone failed. I sent `git@github.com` without a deploy key. That was lazy. GitHub + Drive still hold the save.

## Source map (every live surface)

Public:

- `app/page.tsx` — unsigned marketing; signed-in redirects `/app`  
- `app/marketing-landing.tsx` + `app/marketing-landing.module.css`  
- `app/public-shelf.tsx` + `app/public-shelf.module.css` — **server HTML table**, GET find  
- `app/offers/page.tsx`  
- `lib/buy-shelf-catalog.ts` — the three SKUs + AE9AP warehouse display + groupBuyPriceCents 1380  
- `app/globals.css` — light paper tokens  
- `app/layout.tsx` — title “If it exists we will find it.” metadataBase `https://ammosync.com`  
- `worker/index.ts` — `.co.za` 301, public cache, signed-in no-store  

Consumer desks:

- `app/app/buy/buy-desk.tsx` + `buy-desk.module.css`  
- `app/app/group-buy/group-buy-desk.tsx`  
- `app/app/trade/trade-desk.tsx`  
- `app/app/buyback/buyback-desk.tsx`  
- `app/app/deliver/deliver-desk.tsx`  
- `app/app/store/page.tsx` → vault  
- `app/app/vault/page.tsx` → `StoreDesk`  
- `app/app/account/account-desk.tsx`  
- `app/app/path-chrome.tsx` + `path-desk.module.css` + `path-api.ts`  

Dealer:

- `app/dealer/page.tsx` — hub now leads with SIGNALS  
- `app/dealer/dealer-chrome.tsx`  
- `app/dealer/requests/page.tsx` + `signals-desk.tsx`  
- `app/dealer/buy/dealer-buy-desk.tsx`  
- `app/dealer/group-buy/dealer-pool-desk.tsx`  
- `app/dealer/consign/consign-desk.tsx`  

Engine / writes:

- `lib/demo-vault-order.ts` — ALLOCATED / PICKUP_RESERVED + **recordBuySignal**  
- `lib/dealer-signals.ts` — **new**  
- `app/api/dealer/signals/route.ts` — **new**  
- `lib/demo-desk-writes.ts` `lib/demo-dealer-writes.ts` `lib/group-buy-seed.ts`  
- `lib/commerce-locker.ts` `lib/commerce-locker-orders.ts` `lib/locker-once.ts`  
- `lib/edge-cache.ts`  
- `lib/warehouse-network.ts` — five Four Peaks codes  
- Existing APIs: `/api/model` `/api/quotes` `/api/orders/authorize` `/api/orders/stripe/checkout|complete|status` `/api/exchange/listings|trades|consignments` `/api/buybacks` `/api/group-buys`  

Unsigned app routes still Google OAuth `return_to` the same path. Correct.

## Commits after previous hard save `8f38955`

Includes incident docs, DEMO desk helpers, then this thread’s live work. Newest last: `16ca03f` … `9e554c1` test/SQL repairs, `066a70a` Stripe test, `2c86053` warehouses, `42af023` cache/lockers, `16ed621` signed-in `/` → `/app`, `ba5ff9c` `.com` home, `d4bcfe0` dark contrast, `40e3354` live shelf (last CF success before tsc break), `979cbfa` light skin, `1344512` HTML shelf, `1cb2f82` Group Buy price + dealer signals, `863645b` tsc repair + this handover.

89 files changed vs `8f38955` (3743 / 1876).

## Do not start unless he names it

PaymentCo live / bank withdraw. Live dealer-map pins if directory down (as product). Tiers / questionnaire / POS. Tervory. Custom Nation. New Grok Bot. Inventing APIs that exist.

## Quality bar he set

Cart + Stripe is table stakes. Homepage was a brochure; it is now a seek table with three SKUs. Dark Woo look was rejected. Light skin is on this SHA. Do not recycle Place order / Vault as new progress. Do not go quiet after a SHA. Do not send VPS git commands that need keys he does not have.

## Next (when he continues)

1. Cloudflare build **success** for `863645b`.  
2. Private window https://ammosync.com — HTML shelf, AE9AP Group Buy $13.80.  
3. Inventory PK so one SKU can exist at five warehouses in D1.  
4. Group Buy roster (the cheaper path).  
5. Dealer signals against orders already placed.  
6. Do not celebrate Stripe.

Next agent: search the repo first. Push `main`. One pack. Amend the path. Do not create a new bot.
