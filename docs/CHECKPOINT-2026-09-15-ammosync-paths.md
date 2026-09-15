# AmmoSync checkpoint — 15 Sep 2026

Paste this into a new thread if history gets heavy.

## Who / rules
Jonathan. Plain language. One pack at a time. No Custom Nation. No Grok Bots unless asked. No RELEASE. Site work lives in git: `zenascapetown-code/ammosync-site-map-operations`. Cloudflare Workers Builds on `main`.

Tervory Florida harvest is a different project. Do not touch VPS harvest from this site pack.

## Product paths (not the same workflow)
1. **Buy** — shelf → cart → quote → place order → vault or pickup.
2. **Group Buy** — campaign with a designated headcount. Everyone confirms commitment. Buy proceeds only when the roster is full.
3. **Trade** — offer → accept → pay → payment confirmed → custody moves seller → buyer.
4. **Buyback** — customer sells sealed vault boxes to AmmoSync. Review → inspection → settlement. 14-day hold before withdraw.
5. **Deliver** — handoff board (vault hold vs warehouse pickup).
6. **Store** — physical lots in vault.
7. **Account (queued)** — lots + money: credit, cash pending, cash available to withdraw, 14-day hold. Not started as a customer desk.

## What is on git now
- `/offers` public board + `/api/offers`
- Home Offers link → `/offers`
- `/app/buy` live desk (cart + quote + authorize)
- `/app/trade` first desk (list / take listing)
- `/app/buyback` first desk (request buyback)
- `/app/group-buy` first desk (commit boxes)
- `/app/deliver` order handoff list
- `/app/store` vault lots

Commits: `cb5ddd3` offers, `507145d` home link, `bc934a5` Buy desk, `d6041bc` other desks.

## Not done
- Group Buy roster + all-confirm board
- Trade visible stepper for accept / pay / confirm / custody
- Account wallet + 14-day withdraw hold UI
- Dealer map live pins
- PaymentCo live cards

## Test order
Sign in → Buy (storage) → Store → Buy (pickup) → Deliver → Trade → Buyback → Group Buy.
Write what errors. Amend that path. Then Account.
