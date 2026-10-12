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
| CONSUMER | Client / shooter / buyer. Paths under /app. Never sees /dealer. |
| DEALER | Licensed FFL shop. Paths under /dealer. Never mixed onto the client site. |
| Owner | Operator session. May open either portal. |

A dealer function is never a client function. Vice versa.

## Consumer desks

| Name | URL | Meaning |
| --- | --- | --- |
| Place order | /app/buy | Quote, place order. Release a Flare when the hub is empty. |
| Group Buy | /app/group-buy | Client roster volume buy. Not Bulk Batch. |
| RangeSync | /app/range | Book a range day. Allocate vault boxes. |
| Trade | /app/trade | Vault to vault. |
| Buyback | /app/buyback | Sell sealed vault boxes to AmmoSync. |
| Deliver | /app/deliver | Vault hold or hub pickup. Client rail only. |
| Vault | /app/vault | Physical sealed boxes in custody. |
| Account | /app/account | Sealed boxes plus money. |

## Dealer desks

| Name | URL | Meaning |
| --- | --- | --- |
| Signals | /dealer/signals | The board. Flares and Rescues live here. Customers never see it. |
| Payouts | /dealer/payouts | Accrued obligation after a customer-Flare Rescue. Not a bank transfer. Not a live Pay the shop product rail. |
| Dealer Buy | /dealer/buy | Wholesale hub pickup. Not a shop payout. |
| Bulk Batch | /dealer/bulk-batch | FFL volume buy. Not consumer Group Buy. |
| Consign | /dealer/consign | Shop sends sealed lots into our vault. |
| Dealer map | /dealer-map | Grey until claimed. Claim turns green. |
| Claim | /dealer-map/claim | Take an unjoined listing. Not a Signals Rescue. |
| POS | /dealer/pos | Orientation only. |
| Questionnaire | /dealer/questionnaire | Orientation only. |
| Tiers | /dealer/tiers | Orientation only. |

Old URLs /dealer/requests and /dealer/group-buy redirect. Do not use those names on a page.

## Signals board

The board is **Signals**. Two clerk words:

| Name | Meaning |
| --- | --- |
| Flare | Wanting. Someone needs a SKU we do not hold. |
| Rescue | Claim. A shop takes that Flare. |

| Clerk action | Meaning |
| --- | --- |
| Send a Flare | Consumer from Buy, or a shop posting a need. |
| Rescue | Button on an open Flare. CUSTOMER_SEARCH → RESERVED. Anything else → TAKEN. |
| List stock for shops | DEALER_OFFER. Not a Flare. Other FFLs see it. Customers do not. |
| Same-hub first | Selected hub Flares list first, then the board expands. |

Internal status stays OPEN / RESERVED / TAKEN. Do not rename those columns.
Map Claim is a different word — that is claiming a shop listing, not a Rescue.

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
Hub rename (Nerve / Cache / Keep) is still an idea.

## Lot marks — Tiger

Never say hot deal, steal, or fire sale.

| Tag | Meaning | Locked |
| --- | --- | --- |
| THE PRINT | Tiger going rate for that exact SKU today. | Yes |
| DINGER | Beats the Print. Great buy. Replaces hot deal. | Yes |
| ON PRINT | Fair. Inside the day's band. | No — B.O.B is an idea |
| OVER PRINT | Asking more than the Print. | No — Strike is an idea |
| SWAP LOT | A different SKU is the better buy today. | Yes |

Tiger does not stamp live Dingers tonight. Do not invent competitor cents.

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

## Help Center and Notion

Page name = URL = API still wins. Intercom Help Center and the Notion glossary are copies of this list, not a second vocabulary. The Intercom article is **AmmoSync words** (draft until published in the Intercom UI).

Messenger boots only on signed-in `/app` (CONSUMER) and `/dealer` (DEALER). Never on `/`, `/news`, `/offers`, or `/operations`. Help is the signed-in top-bar control (`[data-intercom-help]`). The default bubble stays hidden. Unsigned visitors write support@ammosync.com.

Ops lock: `docs/INTERCOM.md`. Figma homepage file: https://www.figma.com/design/c8lRlbKv35uH2dTDDP52Nt

Fin stays off until these articles are locked. Do not let Fin invent lots, offers, shelf, hot deal, or pay-the-shop.

## Forbidden on the site

hot deal · steal · fire sale · dealer-group-buys as a public name · Group Buy on a dealer page · Bulk Batch on a consumer page · customer link to /dealer/signals · woke / blue-state copy on a desk
