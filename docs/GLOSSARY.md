# AmmoSync glossary — 17 Sep 2026

One vocabulary. Page name = URL = API. Do not invent synonyms.
If a name is not on this list, it is not live language.

## Engines

| Name | What it is |
| --- | --- |
| AmmoSync | The company. Customer pays AmmoSync. Lots stay in our custody. |
| Four Peaks | The merchant / warehouse operator. Hub codes start FP-. |
| Tervory | Off-box AI. Map enrich + news + prices. Does not run harvest on this Worker. |
| Tiger | Tervory crawler for competitor and market prices. Stamps lot marks. |
| Market Lab | Tervory news + shortage engine. Stamps chain and hub tags. |
| PaymentCo | Payment rail. Conversation parked. Do not invent an integration. |
| RangeSync | Consumer range-day booking against vault boxes. Partner ranges later. |

## Audiences

| Name | Who |
| --- | --- |
| CONSUMER | Shooter / buyer. Paths under /app. |
| DEALER | Licensed FFL shop. Paths under /dealer. |
| Owner | Operator session. May open either portal. |

A dealer function is never a consumer function. Vice versa.

## Consumer desks

| Name | URL | Meaning |
| --- | --- | --- |
| Buy | /app/buy | Shelf, quote, place order. |
| Group Buy | /app/group-buy | Consumer roster volume buy. Not Bulk Batch. |
| RangeSync | /app/range | Book a range day. Allocate vault boxes. |
| Trade | /app/trade | Vault to vault. |
| Buyback | /app/buyback | Sell sealed vault boxes to AmmoSync. |
| Deliver | /app/deliver | Vault hold or hub pickup. Dealer pickup uses this path too. |
| Vault | /app/vault | Physical lots in custody. |
| Account | /app/account | Lots plus money. |

## Dealer desks

| Name | URL | Meaning |
| --- | --- | --- |
| Signals | /dealer/signals | Shared board. Customers never see it. |
| Pay the shop | /dealer/payouts | Accrued obligation after Reserve. Not a bank transfer. |
| Dealer buy | /dealer/buy | Wholesale hub pickup. Not pay-the-shop. |
| Bulk Batch | /dealer/bulk-batch | FFL volume buy. Not consumer Group Buy. |
| Consign | /dealer/consign | Shop sends sealed lots into our vault. |
| Dealer map | /dealer-map | Grey until claimed. Claim turns green. |
| Claim | /dealer-map/claim | Take an unjoined listing. |
| POS | /dealer/pos | Orientation only. |
| Questionnaire | /dealer/questionnaire | Orientation only. |
| Tiers | /dealer/tiers | Orientation only. |

Old URLs /dealer/requests and /dealer/group-buy redirect. Do not use those names on a page.

## Signals board

| Name | Meaning |
| --- | --- |
| Signal | Customer wants a SKU we do not hold. |
| Release a Signal | Consumer action from Buy when stock is missing. |
| Customer signal | Row source CUSTOMER_SEARCH. |
| Reserve at this shop | CUSTOMER_SEARCH → RESERVED. Lot is ours at that counter. |
| Claim | Any other open row → TAKEN. |
| List stock for shops | DEALER_OFFER. Other FFLs see it. Customers do not. |
| Post shop request | DEALER_NEED. Shop needs boxes. Not a sale. |
| Same-hub first | Selected hub rows list first, then the board expands. |
| OPEN | Waiting. |
| RESERVED | Customer signal taken. Accrues Pay the shop. |
| TAKEN | Shop-to-shop claim. Does not accrue Pay the shop. |

## Hubs

A hub is three roles at once: **Vault + Distribution + Pickup**.

| Code | Name |
| --- | --- |
| FP-AZ-01 | Four Peaks Arizona |
| FP-WY-01 | Four Peaks Wyoming |
| FP-FL-01 | Four Peaks Florida |
| FP-GA-01 | Four Peaks Georgia |
| FP-CA-01 | Four Peaks California |

California is pickup-only. No home delivery.
If the destination hub is short and another vault holds the lot, the sale stands. That is a **Hub Move**.
Place order still allocates Arizona until that lock is named off.

## Lot marks — Tiger

Never say hot deal, steal, or fire sale.

| Tag | Meaning |
| --- | --- |
| THE PRINT | Tiger going rate for that exact SKU today. |
| ON PRINT | Fair. Inside the day's band. |
| UNDER PRINT | Our lot beats the Print. Replaces hot deal. |
| OVER PRINT | Asking more than the Print. |
| SWAP LOT | A different SKU is the better buy today. |

Proposed alias if the founder prefers tape-of-the-day language: THE MARK / ON THE MARK / UNDER THE MARK. Not swapped in code until he says so.

## Market Lab — Tervory news

| Tag | Meaning |
| --- | --- |
| CHAIN NOTE | Industry news that can move supply. |
| POWDER WATCH | Guncotton, alpha cellulose, powder production. |
| HUB SHORT | A hub is thin on an exact SKU. |
| HUB MOVE | Move custody to the short hub because we already hold the lot. |

Live headlines and live Texas counts are not on this Worker.

## Map

| Name | Meaning |
| --- | --- |
| ATF file | Monthly public FFL list. Name + address only. ~76,000 shops. |
| Grey | Unjoined. Claimable. |
| Green | Claimed. On the network. |
| Nevada pilot | Two reviewed pins. Not 76k live pins. |

## Money

| Name | Meaning |
| --- | --- |
| Customer pays AmmoSync | No pay-the-shop storefront. |
| ACCRUED | We owe the shop. Money has not moved. |
| PAID | Reserved status. Not a live rail. |
| STORAGE | Keep in vault. |
| PICKUP | Hub or FFL counter. |

## Forbidden on the site

hot deal · steal · fire sale · dealer-group-buys as a public name · Group Buy on a dealer page · Bulk Batch on a consumer page · customer link to /dealer/signals · woke / blue-state copy on a desk
