# AmmoSync glossary

One vocabulary. If a name is not on this list, it is not live language.
Do not invent synonyms. URLs stay until a rename is approved.

## Live words

| Term | Meaning | Example |
| --- | --- | --- |
| Scoop *(noun)* | A great deal or worthwhile ammunition find. | “That’s a Scoop.” |
| Scoop *(verb)* | Buy ammunition through AmmoSync. | “Scoop yours.” |
| Scooped | Purchased; added to your Stack. | “Scooped. Added to your Stack.” |
| Stack | The ammunition you own through AmmoSync. | “View your Stack.” |
| Stack up | Build your supply over time, with preparedness and storage in mind. | “Stack up. Store with us.” |
| Build your Stack | Add to your ammunition holdings. | “Build your Stack over time.” |
| Get stacked | An invitation to get well supplied. | “Get stacked.” |
| Stacked | Well supplied with ammunition. | “I’m stacked.” / “He’s stacked.” |
| Vault | Where your stored ammunition is held. | “Your Stack, held in your Vault.” |
| Vaulted | Placed into storage in your Vault. | “Scooped and vaulted.” |
| Group Buy | A coordinated purchase with other buyers. Commit, then confirm. The buy starts when the roster is full. | “Start a Group Buy.” |
| Ammo Drop | A scheduled release of ammunition. | “Ammo Drop this Friday.” |
| Drop | Shorthand for an Ammo Drop when the context is clear. | “Check out the latest Drop.” |
| Dropped | Newly released and available. | “Just dropped.” |
| Float *(verb)* | Put ammunition from your Stack forward for trade. | “Float it.” |
| Float *(noun)* | A trade proposal. | “Send a Float.” |
| Floated | Offered for trade; the trade has not necessarily been agreed or completed. | “You’ve floated 10 boxes from your Stack.” |
| Hit | A positive intelligence assessment of current pricing or a recommendation: favorable value or an opportunity worth acting on. Also used when something meets defined assessment criteria. | “Price assessment: Hit. Worth a Scoop.” |
| Miss | An intelligence assessment indicating weak current value or an opportunity to pass on for now. Also used when something falls short of defined assessment criteria. | “Price assessment: Miss. Wait for a better Drop.” |
| Flare | A request that signals demand for ammunition you cannot find available. | “Can’t find it? Release a Flare.” |
| Signals | The dealer board where Flares and demand are surfaced. | “Check Signals for new Flares.” |
| Rescue | A dealer’s claim on a Flare to respond to that demand. | “Claim a Rescue.” |

## Parked

| Term | Why it is off |
| --- | --- |
| Inner Circle | Club language. It does not fit Group Buy. Group Buy is a roster: commit, then confirm. The buy starts when the roster is full. Do not put Inner Circle on a page until a different use is named. |
| Share Box | Share is the wrong verb. Nobody splits a box. Group Buy is a roster: commit, then confirm. The unit is already box. The path is already Group Buy. Do not put Share Box on a page. |
| Share Can | Can is a SKU, not a product word. The unit is already box. Do not put Share Can on a page. |

## Word to URL

Paths are not renamed yet. The word on the page is the live language.

| Word | URL |
| --- | --- |
| Scoop | /app/buy |
| Stack | /app/vault |
| Vault | /app/vault |
| Group Buy | /app/group-buy |
| Float | /app/trade |
| Deliver | /app/deliver |
| Buyback | /app/buyback |
| Account | /app/account |
| RangeSync | /app/range |
| Signals | /dealer/signals |
| Rescue | /dealer/signals |
| Dealer Buy | /dealer/buy |
| Bulk Batch | /dealer/bulk-batch |
| Consign | /dealer/consign |
| Payouts | /dealer/payouts |

Deliver, Buyback, Account, and the dealer paths stay until those words are replaced.

## Audiences

| Name | Who |
| --- | --- |
| CONSUMER | Client / shooter / buyer. Paths under /app. Never sees /dealer. |
| DEALER | Licensed FFL shop. Paths under /dealer. Never mixed onto the client site. |
| Owner | Operator session. May open either portal and the Control room. |

## Sections

| Section | Who | URL |
| --- | --- | --- |
| Client Portal | CONSUMER | /app |
| Dealer Portal | DEALER | /dealer |
| Control room | Owner / staff | /operations |

Portal is the door for Client and Dealer. Control room is staff. It is never a portal.
Do not put Portal on Scoop, Signals, or a Control room path. URLs stay.

A dealer function is never a client function. Vice versa.
Signals, Rescue, and shop paths are never on the client site.
Scoop, Stack, Float, and Ammo Drop are never on a dealer page.
Group Buy is consumer. Bulk Batch is dealer.

## Engines

| Name | What it is |
| --- | --- |
| AmmoSync | The company. Customer pays AmmoSync. Your Stack stays in our custody. |
| Four Peaks | The merchant / warehouse operator. Hub codes start FP-. |
| Tervory | Off-box AI. Map enrich + news + prices. Does not run harvest on this Worker. |
| Tiger | Tervory crawler for competitor and market prices. Public assessment is Hit or Miss. |
| Market Lab | Tervory news + shortage engine. Stamps chain and hub tags. |
| PaymentCo | Payment rail. Conversation parked. Do not invent an integration. |
| RangeSync | Consumer range-day booking against vaulted Stack. Partner ranges later. |

## Dealer paths

| Name | URL | Meaning |
| --- | --- | --- |
| Signals | /dealer/signals | The board. Flares and Rescues live here. Customers never see it. |
| Payouts | /dealer/payouts | Accrued obligation after a customer-Flare Rescue. Not a bank transfer. |
| Dealer Buy | /dealer/buy | Wholesale hub pickup. Not a shop payout. |
| Bulk Batch | /dealer/bulk-batch | FFL volume buy. Not consumer Group Buy. |
| Consign | /dealer/consign | Shop sends sealed boxes into our Vault. |
| Dealer map | /dealer-map | Grey until claimed. Claim turns green. |
| Claim | /dealer-map/claim | Take an unjoined listing. Not a Signals Rescue. |

Old URLs /dealer/requests and /dealer/group-buy redirect. Do not use those names on a page.

## Signals board

| Clerk action | Meaning |
| --- | --- |
| Release a Flare | Consumer from Scoop when the hub is empty. |
| Send a Flare | A shop posting a need. |
| Rescue | Button on an open Flare. CUSTOMER_SEARCH → RESERVED. Anything else → TAKEN. |
| List stock for shops | DEALER_OFFER. Not a Flare. Other FFLs see it. Customers do not. |

Internal status stays OPEN / RESERVED / TAKEN.
Map Claim is not a Rescue.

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
If the destination hub is short and another Vault holds the Stack, the sale stands. That is a **Hub Move**.
Scoop still allocates Arizona until that lock is named off.

## Assessment — public

Never say hot deal, steal, fire sale, or DINGER on a public page.

| Word | Meaning |
| --- | --- |
| Hit | Favorable value. Worth a Scoop. |
| Miss | Weak value. Wait for a better Drop. |

THE PRINT, ON PRINT, OVER PRINT, and SWAP LOT stay internal Tiger stamps until they are renamed.

## Market Lab — Tervory news

| Tag | Meaning |
| --- | --- |
| CHAIN NOTE | Industry news that can move supply. |
| POWDER WATCH | Guncotton, alpha cellulose, powder production. |
| HUB SHORT | A hub is thin on an exact SKU. |
| HUB MOVE | Move custody to the short hub because we already hold the Stack. |

Live headlines and live Texas counts are not on this Worker.

## Map

| Name | Meaning |
| --- | --- |
| ATF file | Monthly public FFL list. Name + address only. |
| Grey | Unjoined. Claimable. |
| Green | Claimed. On the network. |
| Nevada pilot | Two reviewed pins. Not a live FFL headcount. |

## Money

Live money stays off until the site is fully ready. That is last. Do not wait on money to finish Figma, Intercom, chrome, vocabulary, identity, warehouse, carrier, or a TEST walk.

`stripeProductionCaptureAllowed()` stays false. Stripe TEST and sandbox rails stay. PaymentCo stays parked. Do not invent an integration.

| Name | Meaning |
| --- | --- |
| Customer pays AmmoSync | No pay-the-shop storefront. |
| ACCRUED | We owe the shop. Money has not moved. |
| PAID | Reserved status. Not a live rail. |
| STORAGE | Keep in Vault. Vaulted. |
| PICKUP | Hub or FFL counter. |

## Help Center and Notion

Intercom Help Center and the Notion dictionary are copies of this list. The Intercom article is **AmmoSync words** (draft until published in the Intercom UI).

Messenger boots only on signed-in `/app` (CONSUMER) and `/dealer` (DEALER). Never on `/`, `/news`, `/offers`, or `/operations`. Help is `[data-intercom-help]`. Unsigned visitors write support@ammosync.com.

Ops lock: `docs/INTERCOM.md`. Figma site: https://www.figma.com/design/bVqvNlazATZxZRQiWl0N4f

Fin stays off until these articles are locked. Do not let Fin invent lots, offers, shelf, hot deal, Place order, or pay-the-shop.

## Forbidden on the site

hot deal · steal · fire sale · DINGER on a public page · lots as a product name · offers as a product name · shelf · demo · Place order · Trade as a product name · dealer-group-buys as a public name · Group Buy on a dealer page · Bulk Batch on a consumer page · customer link to /dealer/signals
