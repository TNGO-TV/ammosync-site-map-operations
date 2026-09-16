# Pack — Group Buy roster (cheaper path) — 16 Sep 2026 ~21:20 SAST

Status: **on git after this commit.** Click-proof still needs Jonathan signed in as `zenas.capetown@gmail.com`.

This is the one pack after handover `docs/HANDOVER-2026-09-16-19-hard-save.md`.
Do not treat Place order / Vault screenshots as this pack.

## Already true before this pack

- `main` = tag `save/2026-09-16-19` = `569a522` (docs-only after code freeze `863645b`).
- Cloudflare Workers Builds: `863645b` SUCCESS, `569a522` SUCCESS.
- https://ammosync.com public HTML shelf: AE9AP box **$14.28**, Group Buy **$13.80**, 124 GR · FMJ, warehouse display AZ/WY/FL/GA/CA.
- Drive bundle: `ammosync-site-2026-09-16-19.bundle` (built at `863645b`).
- Cart + Stripe Buy path remains the previously proven set. Not this pack.

## What this pack changed

Same campaign `gbc-consumer-federal-ae9ap`. No new API.

| File | Change |
| --- | --- |
| `app/app/group-buy/group-buy-desk.tsx` | Prints $13.80 vs $14.28. Default commit = 8 (threshold). Stepper 4–40 step 4. Roster math in plain language. |
| `lib/group-buy-seed.ts` | Product copy matches catalog: Federal American Eagle Handgun · 9mm Luger · 124 GR · FMJ · pack 50 · AE9AP. Adds `boxPricePerBoxCents: 1428`. |
| `tests/ops-m10-consumer-group-buy.test.mjs` | Asserts price strings and catalog grain. |

Confirm path unchanged: POST `/api/group-buys/:id/acceptances` → `confirmDeskGroupBuy` → `placeDeskGroupBuyOrder` → `completeDemoVaultOrder` at 1380¢, fulfillment STORAGE.

## How Jonathan click-proves it

1. Sign in Google `zenas.capetown@gmail.com`.
2. Open https://ammosync.com/app/group-buy
3. See Federal AE9AP 124 GR · FMJ, box $14.28, Group Buy $13.80.
4. Leave the selector on **8 boxes · fills roster**. Commit to roster.
5. Confirm my share.
6. Vault should show the group-buy lot at the group price. Do not use Place order on `/app/buy` for this proof.

## Still unproven after this pack

Trade, buyback, deliver, account buckets, Pickup Buy, dealer signals / buy / pool / consign / map-claim.

Holes unchanged: D1 Virginia latency; five-warehouse split is catalog display; inventory PK still product-only; `.co.za` is not this Worker; Stripe sandbox only.

Do not start unless named: live cards, bank withdraw, Tervory harvest, Custom Nation, new Grok Bot, inventory PK, `.co.za` hostname, `/offers` rewrite.
