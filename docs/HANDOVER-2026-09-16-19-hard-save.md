# AmmoSync hard save and handover — 16 September 2026, 19:50 SAST

Status: **saved.** This is a hard save of the site repo, not a “site finished” claim.  
Do not overwrite `docs/INCIDENT-2026-09-15-handover.md` or `docs/INCIDENT-2026-09-16-codex-handoff.md`.

Repo: `zenascapetown-code/ammosync-site-map-operations`  
Official home: **https://ammosync.com** (not `.co.za`)  
Deploy: Cloudflare Workers Builds from `main` → worker `ammosync-site-staging`  
This thread: AmmoSync site only. Tervory is the intelligence engine. Do not harvest Florida / Arizona sealed DB / RELEASE / PaymentCo live cards / Tiger prices from here.

## Save set (do not delete)

| What | Where |
| --- | --- |
| 15 Sep morning | `backup/2026-09-15-path-desks` @ `432269c` |
| 15 Sep stop | `backup/2026-09-15-23-incident-stop` @ `58d515e` |
| 16 Sep 01 Codex handoff | `backup/2026-09-16-01-codex-handoff` @ `8f38955` |
| 16 Sep 01:55 hard save | `backup/2026-09-16-01-55-hard-save` @ `8f38955` |
| This hard save | `backup/2026-09-16-19-hard-save` @ this commit |
| Tag | `save/2026-09-16-19` |
| Git bundle | `artifacts/ammosync-site-2026-09-16-19.bundle` |

`main` is also this commit. Cloudflare deploys from `main`.

## Who he is and what this site is

Jonathan is building **Tervory AI** (intelligence engine / key, not warehouse) and **AmmoSync** (buyer + dealer loop). Firearms is the first proving ground. Tagline: **If it exists we will find it.**

AmmoSync is not a brochure and not Shopify:

1. **Buy** — shelf → cart → quote → place order → vault or pickup.  
2. **Group Buy** — designated roster. All commit. All confirm. Buy proceeds only when the roster is full. This is how customers buy cheaper.  
3. **Trade** — offer → accept → pay → custody seller vault → buyer vault. No meetup.  
4. **Buyback** — sell sealed vault boxes to AmmoSync. Review → firm offer → accept credit or cash → inspection → settlement. Cash 14-day hold.  
5. **Deliver** — vault hold vs warehouse pickup.  
6. **Store / Vault** — physical lots.  
7. **Account** — lots + AmmoSync credit + cash on 14-day hold + cash available to withdraw.  
Dealer: wholesale pickup buy, Dealer Pool (same roster rule), consign into vault, map/claim, **buy signals**.

Tervory will beat Ammoseek on “find it.” This site has to be the commerce layer that is not a template.

## What Jonathan himself proved (screenshots, 16 Sep)

These are the only live-clicked facts from this thread after `8f38955`:

1. Google sign-in works (`zenas.capetown@gmail.com`, CONSUMER + owner allowlist).  
2. **https://ammosync.com/app/buy** Place order → **ALLOCATED** (internal rail, AE9AP).  
3. Stripe **test** secret added on the **Worker Runtime** table (`STRIPE_SECRET_KEY`, `sk_test_…`, Value encrypted). Build-env secret does not count.  
4. Winchester Q3131A went **through Stripe Checkout and back** → notice **Paid. Q3131A · ALLOCATED.**  
5. **https://ammosync.com/app/vault** showed:
   - Federal AE9AP — 2 sealed boxes, free  
   - Winchester Q3131A — 1 sealed box, free  

He did **not** click-prove Group Buy commit/confirm, Trade, Buyback, Deliver, Account buckets, dealer buy/pool/consign/map, or the new signals desk.

He rejected walkthroughs of cart+Stripe as Shopify-in-15-minutes. He wants cheaper ammo, dealer demand, and infrastructure that is not a Woo/PowerPoint template. That judgement stands.

## What landed on git after `8f38955` (this session)

Live tip at 01:55 was `8f38955`. After that, this thread pushed (newest last):

| SHA | What |
| --- | --- |
| `066a70a` | Stripe **test** Checkout on Buy. Live `sk_live_` rejected. Place order still works without the key. |
| `2c86053` | Five Four Peaks warehouses registered; shown on Deliver. |
| `42af023` | Public HTML + static cache. Stop recreating D1 lockers on every signed-in request. |
| `16ed621` | Signed-in `ammosync.com/` goes to `/app`, not the old dark Working Model (that was the black screen). |
| `ba5ff9c` | Official home is `.com`. `ammosync.co.za` 301s to `.com`. |
| `d4bcfe0` | First contrast pack on Buy (still dark). |
| `40e3354` | Public home is a live shelf, not “six paths” brochure. **This is the last Cloudflare success as of 17:31 UTC.** |
| `979cbfa` / `1344512` / `1cb2f82` | Light skin, HTML shelf (no client JS to draw prices), Group Buy cheaper column, dealer buy-signal board. **These three failed Cloudflare `tsc` until this save’s type repair.** |

This hard-save commit repairs:

- missing `ReviewHttpError` / `ActiveMember` import in `lib/demo-vault-order.ts`  
- `warehouses` only on AE9AP, which broke the `as const` union in `app/public-shelf.tsx`

## Cloudflare / DNS / Stripe (ops, not code)

- Worker: `ammosync-site-staging`. Runtime secrets that must stay: `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AMMOSYNC_OWNER_EMAILS`, `AMMOSYNC_OWNER_AUTH_…`, **`STRIPE_SECRET_KEY`**. Do not put the Stripe key in `wrangler.jsonc` or git. Git deploys can drop a dashboard secret if it was only on Builds, not Runtime.  
- Stripe is **sandbox only**. Test card `4242…`. No live cards until Jonathan says the loop is finished.  
- `.com` is on Cloudflare NS (`hadlee` / `lamar`). `.co.za` is on Domains.co.za NS. Apex `.co.za` hits the Worker; **www.ammosync.co.za** was still Cloudflare “Site not found” unless that hostname is on the Worker **Domains** tab. Do not fight www. Use `.com`.  
- Homepage `og:url` / metadata now `https://ammosync.com`.  
- D1 is in **Virginia (IAD)**. From Cape Town every signed-in desk that hits D1 will feel slow. Public HTML is cached ~30–60s when there is no cookie. Static hashed assets are immutable. **Do not turn on Smart Placement** (it would pull the Worker to the US D1 and make SA worse).

## What is wired vs proven

**Proven with him:** sign-in, Buy ALLOCATED, Stripe round-trip, Vault lots.

**Wired on git, not click-proven:**

- Consumer desks: `/app/buy`, `/app/group-buy`, `/app/trade`, `/app/buyback`, `/app/deliver`, `/app/vault` (store redirects here), `/app/account`  
- Dealer desks: `/dealer`, `/dealer/buy`, `/dealer/group-buy`, `/dealer/consign`, `/dealer-map`, `/dealer-map/claim`  
- **New:** `/dealer/requests` is no longer an orientation shell. It is a buy-signal desk. Consumer vault orders write `dealer_buy_signals`. Dealers can take a fill or post a need. Existing `commerce_orders` backfill on first list.  
- APIs already existed: `/api/model`, `/api/quotes`, `/api/orders/authorize`, `/api/orders/stripe/checkout|complete|status`, `/api/exchange/listings|trades|consignments`, `/api/buybacks` + accept/cancel, `/api/group-buys` + commitments + acceptances. New: `/api/dealer/signals`.  
- Unsigned hits on app routes still send to Google OAuth and `return_to` the same path. That is correct.

**Display vs D1 (honest):** AE9AP network on-hand (AZ 80 / WY 56 / FL 48 / GA 52 / CA 50) is on the **public catalog**. D1 `inventory_balances` is still one row, `federal-ae9ap` @ `FP-AZ-01` 284, because the locker PK is `product_id` only. Place order still allocates from that AZ locker. Do not tell him five warehouses are live inventory until that table is migrated.

**Group Buy cheaper:** AE9AP box **$14.28**, Group Buy **$13.80** (`group_buy_tiers` 1380¢). That is the customer reason vs Ammoseek. Roster commit/confirm was not clicked in this thread.

## What must not start unless he names it

- PaymentCo live cards / bank withdraw rail  
- Live dealer-map pins if directory is down  
- Tiers / questionnaire / POS connectors as product work  
- Tervory crawl, Florida harvest, national dump, Arizona sealed DB, RELEASE, Tiger prices  
- Custom Nation  
- Deploying this work onto a Grok Bot  
- Inventing APIs that already exist  

## Quality bar he set (do not ignore)

- Cart + Stripe is table stakes. Shopify does that.  
- Ammoseek is a dense seek board. We were shipping a dual-audience brochure. Public home is now find + price table. Density is still three live SKUs, not a million listings. Tervory is how that density comes.  
- Dark Woo-style cards were rejected. Light paper + black type + brass price is on this save.  
- Homepage must not wait on a client bundle to draw prices. Shelf is HTML.  
- Do not recycle “Place order / Vault lots” as new progress.  
- Do not go quiet after a SHA.  
- `/workspace` is scratch. Done = git on this repo. Cloudflare deploys `main`.

## VPS backup

This sandbox has **no SSH key** to `41.222.36.225`. I cannot copy onto `/srv/ammosync` from here without his VPS login.

What is prepared for that copy:

- GitHub `main` + `backup/2026-09-16-19-hard-save`  
- Tag `save/2026-09-16-19`  
- Bundle at `artifacts/ammosync-site-2026-09-16-19.bundle` (also in this commit if present)

On the VPS, when he can log in (do **not** harvest Tervory data, only store the site snapshot):

```bash
mkdir -p /srv/ammosync/site-saves/2026-09-16-19
# from a machine with git:
git clone --branch backup/2026-09-16-19-hard-save \
  git@github.com:zenascapetown-code/ammosync-site-map-operations.git \
  /srv/ammosync/site-saves/2026-09-16-19/ammosync-site-map-operations
# or:
git clone --mirror git@github.com:zenascapetown-code/ammosync-site-map-operations.git \
  /srv/ammosync/site-saves/2026-09-16-19/ammosync-site-map-operations.git
```

That is a code snapshot, not a D1 dump. A full D1 owner-backup is a different, owner-gated window (`docs/owner-backup-maintenance-runbook.md`). Do not run that unless he opens a maintenance window.

## Next pack (when he continues)

1. Confirm Cloudflare build of **this** SHA is **success** (the three before it failed `tsc`).  
2. Private window **https://ammosync.com** — HTML shelf, AE9AP Group Buy $13.80.  
3. Infrastructure, not walkthroughs: migrate `inventory_balances` so one SKU can exist at five warehouses; D1 region or replica closer than IAD.  
4. Group Buy roster as the cheaper path (commit → confirm when full).  
5. Dealer signals desk against the orders he already placed.  
6. Do not celebrate Stripe again.

## Rule for the next agent

Search the repo first. Push to `main`. One pack. After a pack, short walkthrough only if he asks. Amend that path. Do not create a new bot. Do not invent APIs. Do not tell him to stop. Custom Nation off unless he names it.
